/**
 * Allocation settings (supervisor portal part 7, prompt 3.7): max open cases per counsellor, wind-down, minimum
 * counsellors per hour, early grace, fallback languages and the time to open a new case by band.
 *
 * The settings live in the scoring config (`allocationPolicy`, AL-D4), which is versioned. Saving creates a new
 * version with only the allocation settings changed and activates it, so every change stays in the history. The
 * scoring settings are copied unchanged, so nothing needs re-scoring (rule 3: scores still come from the same rules).
 * When nobody is on duty a case stays in the pool and supervisors are told (unchanged behaviour, not a setting).
 */
import mongoose from "mongoose";
import { record } from "@/core/audit/record";
import { activeConfig, clearConfigCache } from "@/core/scoring/activeConfig";
import { validateConfig } from "@/core/scoring/config";
import type { AllocationPolicyConfig } from "@/core/scoring/types";
import { ApiError } from "@/lib/problem";
import { ScoringConfig } from "@/models";

export interface AllocationSettingsView {
  version: number;
  policy: AllocationPolicyConfig;
}

export async function allocationSettings(): Promise<AllocationSettingsView> {
  const c = await activeConfig();
  return { version: c.version, policy: c.allocationPolicy };
}

/** Pure: the names of the settings that differ. */
export function changedSettings(before: AllocationPolicyConfig, after: AllocationPolicyConfig): string[] {
  return (Object.keys(after) as (keyof AllocationPolicyConfig)[]).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
}

export async function saveAllocationSettings(supervisorId: string, policy: AllocationPolicyConfig): Promise<AllocationSettingsView> {
  clearConfigCache();
  const current = await activeConfig();
  const changed = changedSettings(current.allocationPolicy, policy);
  if (!changed.length) return { version: current.version, policy: current.allocationPolicy };
  const next = ((await ScoringConfig.findOne().sort({ version: -1 }).select("version").lean())?.version ?? 0) + 1;
  const checked = validateConfig({ ...JSON.parse(JSON.stringify(current)), allocationPolicy: policy, version: next });
  if (!checked.ok) throw new ApiError("INVALID_CONFIG", checked.errors.join("; "));
  const plain = JSON.parse(JSON.stringify(checked.config)) as Record<string, unknown>;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const [doc] = await ScoringConfig.create([{ ...plain, version: next, isActive: false, notes: `Allocation settings changed: ${changed.join(", ")}`, createdById: supervisorId }], { session });
      await ScoringConfig.updateMany({ isActive: true }, { $set: { isActive: false } }, { session });
      await ScoringConfig.updateOne({ _id: doc!._id }, { $set: { isActive: true } }, { session });
      await record({ actorType: "USER", actorId: supervisorId, action: "allocation.settings", entityType: "scoringConfig", entityId: String(doc!._id), metadata: { version: next, fromVersion: current.version, changed } }, session);
    });
  } finally {
    await session.endSession();
  }
  clearConfigCache();
  return allocationSettings();
}

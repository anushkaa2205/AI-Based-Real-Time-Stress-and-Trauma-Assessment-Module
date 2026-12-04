/**
 * npm run db:retire-roles (four roles only, Hasini, 4 Dec 2026; docs/four-roles-plan.md).
 *
 *   npm run db:retire-roles -- --dry-run   counts only, changes nothing
 *   npm run db:retire-roles                back up to web/.backup/, then change everything in one transaction
 *
 * Afterwards nothing in the database points at a removed role:
 * - system admin and auditor accounts become NHAA supervisors (same account, password and history);
 * - district officer, welfare officer, state admin and ministry admin accounts are deleted;
 * - recommendations and referrals that named a district or welfare officer name the counsellor (handled inside the
 *   helpline; referral assignees who were deleted are cleared);
 * - follow-ups still scheduled for a deleted account are cancelled;
 * - the active scoring config gets the next version (same settings, the four support rules for the counsellor,
 *   escalation stopping at supervisors), which is activated. Older versions are kept as history.
 * One audit entry per converted account, plus one summary entry (SYSTEM, counts only). Run it again safely: it only
 * changes what still names a removed role. Prints counts only, never names or e-mail addresses.
 */
import "./load-env";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import mongoose from "mongoose";
import { record } from "@/core/audit/record";
import { INTERNAL_ROLE, REMOVED_ROLES, SUPERVISOR_ROLE, TO_DELETE, TO_SUPERVISOR, configNeedsRetire, retireConfig } from "@/core/maintenance/retire-roles";
import { validateConfig } from "@/core/scoring/config";
import { db } from "@/lib/db";

const EJSON = mongoose.mongo.BSON.EJSON;
const DRY = process.argv.includes("--dry-run");
const removed = [...REMOVED_ROLES] as string[];

async function main() {
  await db();
  const c = mongoose.connection.db!;
  const users = c.collection("users");
  const recs = c.collection("recommendations");
  const refs = c.collection("referrals");
  const followUps = c.collection("follow_ups");
  const configs = c.collection("scoring_configs");

  const toSupervisor = await users.find({ role: { $in: [...TO_SUPERVISOR] } }).project({ _id: 1, role: 1 }).toArray();
  const toDelete = await users.find({ role: { $in: [...TO_DELETE] } }).toArray();
  const deletedIds = toDelete.map((u) => u._id);
  const recFilter = { responsibleRole: { $in: removed } };
  const refFilter = { targetRole: { $in: removed } };
  const refAssigneeFilter = { assignedToId: { $in: deletedIds } };
  const fuFilter = { assignedToId: { $in: deletedIds }, status: "SCHEDULED" };
  const active = await configs.findOne({ isActive: true });
  const needsConfig = !!active && configNeedsRetire(active as Record<string, unknown>);

  const byRole = (rows: Record<string, unknown>[]) =>
    Object.entries(rows.reduce<Record<string, number>>((m, u) => ({ ...m, [String(u.role)]: (m[String(u.role)] ?? 0) + 1 }), {}))
      .map(([r, n]) => `${r} ${n}`)
      .join(", ") || "none";
  const counts = {
    toSupervisor: toSupervisor.length,
    deleted: toDelete.length,
    recommendations: await recs.countDocuments(recFilter),
    referrals: await refs.countDocuments(refFilter),
    referralAssigneesCleared: deletedIds.length ? await refs.countDocuments(refAssigneeFilter) : 0,
    followUpsCancelled: deletedIds.length ? await followUps.countDocuments(fuFilter) : 0,
  };
  console.log(`${DRY ? "DRY RUN, nothing changed. " : ""}Four roles: what ${DRY ? "would change" : "changes"}`);
  console.log(`  accounts → supervisor: ${counts.toSupervisor} (${byRole(toSupervisor)})`);
  console.log(`  accounts deleted:      ${counts.deleted} (${byRole(toDelete)})`);
  console.log(`  recommendations → ${INTERNAL_ROLE}: ${counts.recommendations}`);
  console.log(`  referrals → ${INTERNAL_ROLE}: ${counts.referrals}; deleted assignees cleared: ${counts.referralAssigneesCleared}`);
  console.log(`  follow-ups cancelled:  ${counts.followUpsCancelled}`);
  console.log(`  scoring config:        ${!active ? "no active config (the built-in default is used)" : needsConfig ? `v${active.version} → a new version` : `v${active.version} already uses only the four roles`}`);
  if (DRY) return;

  const nothing = !counts.toSupervisor && !counts.deleted && !counts.recommendations && !counts.referrals && !counts.followUpsCancelled && !needsConfig;
  if (nothing) {
    console.log("Nothing to change.");
    return;
  }

  // The new config is built and checked before anything is written.
  let newConfig: Record<string, unknown> | null = null;
  if (active && needsConfig) {
    const version = ((await configs.find().sort({ version: -1 }).limit(1).next())?.version ?? 0) + 1;
    const owner = toSupervisor[0]?._id ?? (await users.findOne({ role: SUPERVISOR_ROLE, isActive: true }, { sort: { createdAt: 1 } }))?._id ?? active.createdById;
    newConfig = retireConfig(active as Record<string, unknown>, version, null);
    const checked = validateConfig(newConfig);
    if (!checked.ok) throw new Error(`the new scoring config is invalid: ${checked.errors.join("; ")}`);
    newConfig = { ...newConfig, createdById: owner, createdAt: new Date() };
  }

  // Backup first (git-ignored), so the change can be checked or put back by hand.
  const dir = resolve(process.cwd(), ".backup");
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, `retire-roles-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  const backup = {
    createdAt: new Date().toISOString(),
    usersToSupervisor: await users.find({ _id: { $in: toSupervisor.map((u) => u._id) } }).toArray(),
    usersDeleted: toDelete,
    recommendations: await recs.find(recFilter).project({ _id: 1, responsibleRole: 1 }).toArray(),
    referrals: await refs.find({ $or: [refFilter, ...(deletedIds.length ? [refAssigneeFilter] : [])] }).project({ _id: 1, targetRole: 1, assignedToId: 1 }).toArray(),
    followUps: deletedIds.length ? await followUps.find(fuFilter).project({ _id: 1, status: 1 }).toArray() : [],
    activeConfigBefore: active ? { _id: active._id, version: active.version } : null,
  };
  writeFileSync(file, EJSON.stringify(backup, undefined, 0, { relaxed: false }), { mode: 0o600 });
  console.log(`backup written: ${file}`);

  const now = new Date();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      if (toSupervisor.length) {
        await users.updateMany({ _id: { $in: toSupervisor.map((u) => u._id) } }, { $set: { role: SUPERVISOR_ROLE, districtId: null, stateId: null, updatedAt: now } }, { session });
      }
      if (deletedIds.length) {
        await refs.updateMany(refAssigneeFilter, { $unset: { assignedToId: "" } }, { session });
        await followUps.updateMany(fuFilter, { $set: { status: "CANCELLED", updatedAt: now } }, { session });
        await users.deleteMany({ _id: { $in: deletedIds } }, { session });
      }
      await recs.updateMany(recFilter, { $set: { responsibleRole: INTERNAL_ROLE } }, { session });
      await refs.updateMany(refFilter, { $set: { targetRole: INTERNAL_ROLE, updatedAt: now } }, { session });
      if (newConfig) {
        const { insertedId } = await configs.insertOne(newConfig, { session });
        await configs.updateMany({ isActive: true }, { $set: { isActive: false } }, { session });
        await configs.updateOne({ _id: insertedId }, { $set: { isActive: true } }, { session });
      }
      for (const u of toSupervisor) {
        await record({ actorType: "SYSTEM", actorId: "maintenance", action: "user.role.change", entityType: "user", entityId: String(u._id), metadata: { from: String(u.role), to: SUPERVISOR_ROLE, reason: "four roles" } }, session);
      }
      await record(
        {
          actorType: "SYSTEM",
          actorId: "maintenance",
          action: "roles.retire",
          entityType: "system",
          entityId: "roles",
          metadata: { ...counts, ...(newConfig ? { configVersion: newConfig.version as number, fromVersion: active!.version as number } : {}) },
        },
        session,
      );
    });
  } finally {
    await session.endSession();
  }
  console.log(`done${newConfig ? `; scoring config v${newConfig.version as number} is active` : ""}. Re-seeding is optional (it no longer creates removed roles).`);
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err: unknown) => {
    console.error(`db:retire-roles failed: ${(err as Error).message}`);
    await mongoose.disconnect().catch(() => undefined);
    process.exit(1);
  });

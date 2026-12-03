/**
 * Complaint registration in the module (4 Dec 2026, API_CONTRACTS §6.6, NIVARA_FLOW_AND_UI_PLAN.md §6.3).
 *
 * - `draftComplaint` organises the person's account (messages they already sent, so the safety check
 *   and analysis have run on them) into fields of their own words. Only with text-analysis consent
 *   (rule 6), only on redacted text (rule 9), and never fails because of the AI (rule 4): without
 *   consent or a model the draft is empty and the person fills it in.
 * - `saveComplaint` stores what the person confirmed: the complaint encrypted on the case, and the
 *   contact details in the PII vault only (rule 9). No complaint text goes to logs or the audit trail.
 */
import { createHmac, randomUUID } from "node:crypto";
import { ComplaintDraft, type ComplaintSubmission } from "@/contracts/complaint";
import { extractComplaint } from "@/core/analysis-client/client";
import { record } from "@/core/audit/record";
import { allowsTextAnalysis } from "@/core/consent/mode";
import { decrypt, encrypt } from "@/core/privacy/crypto";
import { redact } from "@/core/privacy/redact";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { piiDb } from "@/lib/pii-db";
import { ApiError } from "@/lib/problem";
import { Case, Interaction, Message } from "@/models";
import { SubjectIdentity } from "@/models/subject-identity";
import { checkExtraction, fallbackDraft, incidentProblems, storedComplaint } from "./draft";

export type ComplaintActor = { type: "API_CLIENT"; id: string };

/** The person's account: the named messages of this interaction, their own words only, in order. */
export async function loadAccount(interactionId: string, messageIds: readonly string[]): Promise<string> {
  await db();
  const rows = await Message.find({ _id: { $in: messageIds }, interactionId, sender: "VICTIM" }).sort({ seq: 1 }).select("textEnc").lean();
  if (rows.length !== new Set(messageIds).size) throw new ApiError("VALIDATION_FAILED", "Unknown message for this interaction");
  return rows.map((r) => decrypt(r.textEnc)).join(" ").trim();
}

export async function draftComplaint(interactionId: string, messageIds: readonly string[], actor: ComplaintActor): Promise<ComplaintDraft> {
  await db();
  const interaction = await Interaction.findById(interactionId).select("caseId mode uiLanguage status").lean();
  if (!interaction) throw new ApiError("NOT_FOUND");
  if (interaction.status !== "ACTIVE") throw new ApiError("INTERACTION_ENDED");
  const account = await loadAccount(interactionId, messageIds);

  let draft = fallbackDraft();
  let reason = "no-consent";
  if (account && allowsTextAnalysis(interaction.mode)) {
    const r = await extractComplaint({ requestId: randomUUID(), text: redact(account).text, languageHint: interaction.uiLanguage });
    if (r.degraded) reason = r.reason;
    else {
      draft = checkExtraction(r.result, account);
      reason = "ok";
    }
  }
  // Kept so the stored complaint can show staff which words came from the account.
  await Case.updateOne({ _id: interaction.caseId }, { $set: { complaintDraftEnc: encrypt(JSON.stringify(draft)) } });
  await record({
    actorType: actor.type,
    actorId: actor.id,
    action: "complaint.draft",
    entityType: "interaction",
    entityId: interactionId,
    metadata: { organised: draft.organised, reason, statuses: Object.fromEntries(Object.entries(draft.fields).map(([k, f]) => [k, f.status])) },
  });
  return ComplaintDraft.parse(draft);
}

/** HMAC of the phone number, to find the same person again without decrypting (DATABASE §8.2). */
export function phoneHash(phone: string): string {
  const e = env();
  const key = e.ENCRYPTION_KEYS[e.ENCRYPTION_ACTIVE_KEY];
  return createHmac("sha256", key ?? e.AUTH_SECRET).update(`phone:${phone}`).digest("hex");
}

export async function saveComplaint(interactionId: string, submission: ComplaintSubmission, actor: ComplaintActor, now = new Date()): Promise<{ savedAt: string }> {
  await db();
  const interaction = await Interaction.findById(interactionId).select("caseId subjectId status").lean();
  if (!interaction) throw new ApiError("NOT_FOUND");
  if (interaction.status !== "ACTIVE") throw new ApiError("INTERACTION_ENDED");
  const problems = incidentProblems(submission.incident, now);
  if (problems.length) throw new ApiError("VALIDATION_FAILED", `Check: ${problems.join(", ")}`);

  const description = await loadAccount(interactionId, submission.narrativeMessageIds);
  const caseDoc = await Case.findById(interaction.caseId).select("complaintDraftEnc").lean();
  let draft: ComplaintDraft | null = null;
  try {
    draft = caseDoc?.complaintDraftEnc ? ComplaintDraft.parse(JSON.parse(decrypt(caseDoc.complaintDraftEnc))) : null;
  } catch {
    draft = null;
  }
  const stored = storedComplaint({ submission, description, draft, submittedAt: now });

  // Contact details: the PII vault only (rule 9). Same _id as the Subject.
  await piiDb();
  const c = submission.complainant;
  await SubjectIdentity().updateOne(
    { _id: interaction.subjectId },
    {
      $set: {
        fullNameEnc: encrypt(c.fullName),
        phoneEnc: encrypt(c.phone),
        phoneHash: phoneHash(c.phone),
        ...(c.email ? { emailEnc: encrypt(c.email) } : {}),
      },
      ...(c.email ? {} : { $unset: { emailEnc: 1 } }),
    },
    { upsert: true },
  );
  await Case.updateOne({ _id: interaction.caseId }, { $set: { complaintEnc: encrypt(JSON.stringify(stored)), complaintAt: now } });
  await record({
    actorType: actor.type,
    actorId: actor.id,
    action: "complaint.save",
    entityType: "case",
    entityId: String(interaction.caseId),
    // Sources only: never the person's words or contact details (rule 9).
    metadata: {
      organised: submission.organised,
      sources: Object.fromEntries(Object.entries(submission.incident).map(([k, v]) => [k, v.source])),
      whenChoice: submission.incident.when.choice,
      attachmentsNotSubmitted: submission.attachmentsNotSubmitted,
    },
  });
  return { savedAt: now.toISOString() };
}

/**
 * Real-time channels and events (task 5.1, API_CONTRACTS §7). Pure.
 *
 * Staff channels only: calling systems get `emergency.show` from the integration SSE stream
 * (API_CONTRACTS §6), never from a Pusher channel. One deliberate difference from §7, for privacy:
 *  - `transcript.appended` carries ids only, no message text: the transport may
 *    be a third-party service (Pusher); staff fetch the text over our own API.
 */
import type { ReferralDto } from "@/contracts/staff";
import type { EmergencyPanel } from "@/contracts/interaction";
import type { RiskBand, Role } from "@/models/enums";

export const ONCALL = "private-oncall";
export const SUPERVISORS = "private-supervisors";
export const QUEUE_NATIONAL = "private-queue-national";

export const interactionChannel = (interactionId: string) => `private-interaction-${interactionId}`;
export const queueChannel = (districtId: string) => `private-queue-${districtId}`;
export const roleChannel = (role: Role, districtId: string) => `private-role-${role}-${districtId}`;
/** A.6b (AL-D17, AL-D18): one person's own channel: their cases' updates and alerts. Only that user may join. */
export const userChannel = (userId: string) => `private-user-${userId}`;

export type ParsedChannel =
  | { kind: "interaction"; id: string }
  | { kind: "queue"; districtId: string | null }
  | { kind: "oncall" }
  | { kind: "supervisors" }
  | { kind: "role"; role: string; districtId: string }
  | { kind: "user"; userId: string };

const OID = "[a-f0-9]{24}";

export function parseChannel(name: string): ParsedChannel | null {
  if (name === ONCALL) return { kind: "oncall" };
  if (name === SUPERVISORS) return { kind: "supervisors" };
  if (name === QUEUE_NATIONAL) return { kind: "queue", districtId: null };
  let m = new RegExp(`^private-interaction-(${OID})$`).exec(name);
  if (m) return { kind: "interaction", id: m[1]! };
  m = new RegExp(`^private-queue-(${OID})$`).exec(name);
  if (m) return { kind: "queue", districtId: m[1]! };
  m = new RegExp(`^private-role-([A-Z_]+)-(${OID})$`).exec(name);
  if (m) return { kind: "role", role: m[1]!, districtId: m[2]! };
  m = new RegExp(`^private-user-(${OID})$`).exec(name);
  if (m) return { kind: "user", userId: m[1]! };
  return null;
}

export interface EventMap {
  "assessment.updated":
    | {
        interactionId: string;
        assessmentId: string;
        seq: number;
        svi: number;
        band: RiskBand;
        previousBand: RiskBand | null;
        overridesFired: string[];
        topEvidence: { dimension: string; label: string }[];
        confidence: number;
        limitedConfidence: boolean;
      }
    | { caseId: string; band: RiskBand | null; svi: number | null };
  "transcript.appended": { interactionId: string; messageId: string; seq: number; sender: string; language: string };
  "emergency.show": { emergency: EmergencyPanel };
  "case.created": CaseEventData;
  "case.updated": CaseEventData;
  "alert.created": { alertId: string; caseId: string; docketNumber: string; level: "HIGH" | "CRITICAL"; reason: string; createdAt: string };
  "alert.acknowledged": { alertId: string; caseId: string; acknowledgedBy: { id: string; name: string }; acknowledgedAt: string };
  "alert.escalated": { alertId: string; caseId: string; docketNumber: string; level: "HIGH" | "CRITICAL"; escalationLevel: number; waitingSec: number };
  "recommendation.created": { recommendationId: string; type: string; urgency: string; status: string };
  /** ReferralDto, already minimal (§7); goes to role-{ROLE}-{district} only. */
  "referral.created": ReferralDto;
  "referral.updated": ReferralDto;
  /**
   * AL-D9 (hasini_allocation.md §3.6): a case is waiting with no counsellor (a staffing gap). Supervisors' channel
   * only; sent when the waiting reason changes, not on every sweep. Docket, band and reason code only.
   */
  "allocation.unassigned": { caseId: string; docketNumber: string; band: RiskBand | null; reason: string; at: string };
  /** Supervisor portal 3.1/3.5: a counsellor whose shift ended, or who went off duty, still holds open cases. Supervisors only. */
  "staff.shiftEnded": { userId: string; name: string; role: string; openCases: number; at: string };
  "staff.offDutyWithCases": { userId: string; name: string; role: string; openCases: number; at: string };
  /** Follow-up reminder (FR-REC-09); ids and time only. */
  "followup.due": { followUpId: string; caseId: string; docketNumber: string; dueAt: string };
  /** Staff-only (interaction channel): one voice window's features for the operator console (task 7.5). */
  "voice.window": {
    interactionId: string;
    voiceWindowId: string;
    windowIndex: number;
    startMs: number;
    pauses: { count: number; meanMs: number; maxMs: number; silenceRatio: number };
    pitch: { meanHz: number; stdHz: number; rangeHz: number } | null;
    speechRateWpm: number | null;
    emotion: { label: string; confidence: number };
    fusedEmotion: { label: string; confidence: number } | null;
    events: string[];
  };
}

export interface CaseEventData {
  caseId: string;
  docketNumber: string;
  band: RiskBand | null;
  svi: number | null;
  status: string;
  assignedToId: string | null;
  waitingSince: string;
}

export type EventName = keyof EventMap;

export interface OutboundEvent<E extends EventName = EventName> {
  channel: string;
  event: E;
  data: EventMap[E];
}

/** Envelope sent to clients (§7). */
export interface Envelope {
  event: EventName;
  id: string;
  at: string;
  data: unknown;
}

/**
 * Channels for a case update: its district queue (if any), the national queue, and (A.6b) the assigned
 * counsellor's own channel, because counsellors no longer join the queue channels.
 */
export function queueChannelsFor(districtId: string | null | undefined, assigneeId?: string | null): string[] {
  return [...(districtId ? [queueChannel(districtId), QUEUE_NATIONAL] : [QUEUE_NATIONAL]), ...(assigneeId ? [userChannel(assigneeId)] : [])];
}

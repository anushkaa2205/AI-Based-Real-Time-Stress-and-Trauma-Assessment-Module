/**
 * Case oversight (supervisor portal part 6, Hasini, 3 Dec 2026): reasons for manual assignment, flag / unflag
 * high-risk, escalate to police (referral only), queue filters. Models, encryption and the audit are in-memory
 * stand-ins; the rules under test are real. Synthetic ids and wording only.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const store = vi.hoisted(() => ({
  cases: new Map<string, Record<string, unknown>>(),
  notes: [] as Record<string, unknown>[],
  recs: [] as Record<string, unknown>[],
  referrals: [] as Record<string, unknown>[],
  audits: [] as Record<string, unknown>[],
  hasAssessment: true,
}));

const q = <T,>(v: T) => ({ select: () => q(v), sort: () => q(v), lean: async () => v, then: (r: (x: T) => unknown) => Promise.resolve(v).then(r) });

vi.mock("@/core/privacy/crypto", () => ({ encrypt: (s: string) => `enc(${s})` }));
vi.mock("@/core/audit/record", () => ({ record: async (e: Row) => void store.audits.push(e) }));
vi.mock("mongoose", async (orig) => {
  const real = (await orig()) as typeof import("mongoose");
  const startSession = async () => ({ withTransaction: async (fn: () => Promise<void>) => fn(), endSession: async () => undefined });
  return { ...real, default: { ...real.default, startSession }, startSession };
});
vi.mock("@/models", () => ({
  Case: {
    findById: (id: string) => q(store.cases.get(String(id)) ?? null),
    updateOne: async (f: { _id: string }, u: { $set?: Row; $unset?: Row }) => {
      const c = store.cases.get(String(f._id));
      if (!c) return;
      Object.assign(c, u.$set ?? {});
      for (const k of Object.keys(u.$unset ?? {})) delete c[k];
    },
  },
  CaseNote: {
    create: async (docs: Row | Row[]) => {
      for (const d of Array.isArray(docs) ? docs : [docs]) store.notes.push(d);
    },
  },
  User: { findById: () => q({ name: "Sup One" }) },
  Assessment: { findOne: () => q(store.hasAssessment ? { _id: "a1", interactionId: "i1" } : null) },
  Recommendation: { create: async (docs: Row[]) => void store.recs.push(...docs) },
  Referral: {
    find: (f: { caseId: string }) => q(store.referrals.filter((r) => String(r.caseId) === String(f.caseId))),
    findOne: (f: { caseId: string }) => q(store.referrals.filter((r) => String(r.caseId) === String(f.caseId)).at(-1) ?? null),
    collection: { insertOne: async (d: Row) => void store.referrals.push(d) },
  },
}));

const { requireReason, setHighRiskFlag, escalateToPolice, oversightView } = await import("@/core/cases/oversight");
const { AssignRequest } = await import("@/contracts/shifts");
const { CaseFlagRequest, CaseQueueQuery, PoliceEscalationRequest } = await import("@/contracts/staff");
const { AGE_FILTERS, queueQuery } = await import("@/components/staff/case-queue");
const { can } = await import("@/core/policies/rbac");

const CASE = "c".repeat(24);
const SUP = "a".repeat(24);
const DISTRICT = "d".repeat(24);

beforeEach(() => {
  store.cases.clear();
  store.cases.set(CASE, { _id: CASE, docketNumber: "NHAA-2026-000123", status: "UNDER_REVIEW", districtId: DISTRICT, currentBand: "MODERATE" });
  store.notes.length = 0;
  store.recs.length = 0;
  store.referrals.length = 0;
  store.audits.length = 0;
  store.hasAssessment = true;
});

describe("reasons", () => {
  it("requires at least 5 characters after trimming", () => {
    expect(() => requireReason("")).toThrow(expect.objectContaining({ code: "REASON_REQUIRED" }));
    expect(() => requireReason("  ok  ")).toThrow(expect.objectContaining({ code: "REASON_REQUIRED" }));
    expect(() => requireReason(undefined)).toThrow(expect.objectContaining({ code: "REASON_REQUIRED" }));
    expect(requireReason("  Needs a Tamil speaker  ")).toBe("Needs a Tamil speaker");
  });
  it("a manual assignment needs a reason in the request", () => {
    expect(AssignRequest.safeParse({ counsellorId: null }).success).toBe(false);
    expect(AssignRequest.safeParse({ counsellorId: CASE, reason: "Language match" }).success).toBe(true);
  });
});

describe("flag high-risk (attention only)", () => {
  it("flags with a reason note, never touches the band, and audits without text", async () => {
    const v = await setHighRiskFlag(SUP, CASE, true, "Repeated calls tonight");
    expect(v).toMatchObject({ flagged: true, flaggedBy: "Sup One", hasDistrict: true });
    expect(store.cases.get(CASE)).toMatchObject({ currentBand: "MODERATE", flaggedById: expect.anything() });
    expect(store.notes).toEqual([expect.objectContaining({ kind: "FLAG", bodyEnc: "enc(Repeated calls tonight)" })]);
    expect(store.audits.at(-1)).toMatchObject({ action: "case.flag", entityId: CASE });
    expect(JSON.stringify(store.audits)).not.toContain("Repeated calls");
  });
  it("unflags with a reason; a repeat does nothing", async () => {
    await setHighRiskFlag(SUP, CASE, true, "Repeated calls tonight");
    await setHighRiskFlag(SUP, CASE, true, "Second time, same state");
    expect(store.notes).toHaveLength(1);
    const v = await setHighRiskFlag(SUP, CASE, false, "Spoke to the counsellor; settled");
    expect(v.flagged).toBe(false);
    expect(store.cases.get(CASE)?.flaggedAt).toBeUndefined();
    expect(store.notes.at(-1)).toMatchObject({ kind: "UNFLAG" });
    expect(store.audits.at(-1)).toMatchObject({ action: "case.unflag" });
  });
  it("refuses without a reason, or on a closed case", async () => {
    await expect(setHighRiskFlag(SUP, CASE, true, "no")).rejects.toMatchObject({ code: "REASON_REQUIRED" });
    store.cases.get(CASE)!.status = "CLOSED";
    await expect(setHighRiskFlag(SUP, CASE, true, "Repeated calls tonight")).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    expect(store.notes).toHaveLength(0);
  });
  it("only supervisors may oversee", () => {
    expect(can({ id: SUP, role: "NHAA_SUPERVISOR" }, "case.oversee")).toBe(true);
    for (const role of ["COUNSELLOR", "OPERATOR", "POLICE_LIAISON", "WELFARE_OFFICER", "SYS_ADMIN"] as const) expect(can({ id: SUP, role }, "case.oversee")).toBe(false);
  });
});

describe("escalate to police (referral only)", () => {
  const body = { actionRequested: "Please visit and check on safety", locationHint: "Ward 4", urgency: "WITHIN_24_H" as const, reason: "Threats mentioned twice" };

  it("creates an approved police recommendation and a minimal referral in the case's district", async () => {
    const v = await escalateToPolice(SUP, CASE, body);
    expect(store.recs).toEqual([expect.objectContaining({ type: "POLICE_INTERVENTION", status: "APPROVED", responsibleRole: "POLICE_LIAISON", ruleId: "SUP-ESCALATE-POLICE" })]);
    const ref = store.referrals[0]!;
    expect(ref).toMatchObject({ targetRole: "POLICE_LIAISON", districtId: DISTRICT, status: "PENDING", urgency: "WITHIN_24_H", docketNumber: "NHAA-2026-000123" });
    expect(ref.dueAt).toBeInstanceOf(Date);
    // The supervisor's reason is a note on the case, never on the referral police see.
    expect(JSON.stringify(ref)).not.toContain("Threats");
    expect(store.notes).toEqual([expect.objectContaining({ kind: "POLICE", bodyEnc: "enc(Threats mentioned twice)" })]);
    expect(store.audits.at(-1)).toMatchObject({ action: "case.escalatePolice", metadata: { urgency: "WITHIN_24_H" } });
    expect(JSON.stringify(store.audits)).not.toContain("Threats");
    expect(v.police).toMatchObject({ status: "PENDING" });
  });
  it("refuses a second open referral, a case with no district, a closed case or no assessment", async () => {
    await escalateToPolice(SUP, CASE, body);
    await expect(escalateToPolice(SUP, CASE, body)).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    store.referrals.length = 0;
    delete store.cases.get(CASE)!.districtId;
    await expect(escalateToPolice(SUP, CASE, body)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    store.cases.get(CASE)!.districtId = DISTRICT;
    store.hasAssessment = false;
    await expect(escalateToPolice(SUP, CASE, body)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    store.cases.get(CASE)!.status = "CLOSED";
    await expect(escalateToPolice(SUP, CASE, body)).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    expect(store.referrals).toHaveLength(0);
  });
  it("a closed earlier referral allows a new one", async () => {
    await escalateToPolice(SUP, CASE, body);
    store.referrals[0]!.status = "DONE";
    await escalateToPolice(SUP, CASE, body);
    expect(store.referrals).toHaveLength(2);
    expect((await oversightView(CASE)).police?.status).toBe("PENDING");
  });
  it("the request needs an action, an allowed urgency and a reason", () => {
    expect(PoliceEscalationRequest.safeParse(body).success).toBe(true);
    expect(PoliceEscalationRequest.safeParse({ ...body, urgency: "NONE" }).success).toBe(false);
    expect(PoliceEscalationRequest.safeParse({ ...body, reason: "" }).success).toBe(false);
    expect(PoliceEscalationRequest.safeParse({ ...body, actionRequested: "go" }).success).toBe(false);
    expect(CaseFlagRequest.safeParse({ flagged: true, reason: "Repeated calls" }).success).toBe(true);
    expect(CaseFlagRequest.safeParse({ flagged: true }).success).toBe(false);
  });
});

describe("queue filters", () => {
  const base = { mine: false, docket: "", band: "" as const, cursor: null };
  it("adds counsellor, age and flagged to the query; 'mine' wins over a counsellor", () => {
    const qs = new URLSearchParams(queueQuery({ ...base, counsellor: SUP, waitingOver: 24, flagged: true }));
    expect(qs.get("assignedTo")).toBe(SUP);
    expect(qs.get("waitingOver")).toBe("24");
    expect(qs.get("flagged")).toBe("true");
    expect(new URLSearchParams(queueQuery({ ...base, mine: true, counsellor: SUP })).get("assignedTo")).toBe("me");
    const none = new URLSearchParams(queueQuery(base));
    expect(none.has("waitingOver") || none.has("flagged") || none.has("assignedTo")).toBe(false);
    expect([...AGE_FILTERS]).toEqual([4, 24, 72]);
  });
  it("the contract accepts the new filters", () => {
    expect(CaseQueueQuery.safeParse({ waitingOver: "72", flagged: "true" }).success).toBe(true);
    expect(CaseQueueQuery.safeParse({ waitingOver: "0" }).success).toBe(false);
    expect(CaseQueueQuery.safeParse({ flagged: "yes" }).success).toBe(false);
  });
});

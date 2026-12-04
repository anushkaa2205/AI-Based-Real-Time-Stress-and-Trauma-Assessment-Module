/**
 * Four roles (4 Dec 2026): referrals go to the police liaison, or stay inside the helpline as support tasks for the
 * case's counsellor. Models, the audit and real-time publishing are in-memory stand-ins; the service and rbac rules
 * under test are real. Synthetic ids and wording only.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const store = vi.hoisted(() => ({
  cases: [] as Record<string, unknown>[],
  referrals: [] as Record<string, unknown>[],
  published: [] as unknown[],
}));

const S = (v: unknown) => String(v);
/** The few filter shapes the service uses: equality, `$in`, and ObjectIds compared as strings. */
function matches(row: Row, filter: Row): boolean {
  return Object.entries(filter).every(([k, want]) => {
    const have = row[k];
    if (want && typeof want === "object" && "$in" in (want as Row)) return ((want as { $in: unknown[] }).$in).map(S).includes(S(have));
    if (want && typeof want === "object" && "$lt" in (want as Row)) return true;
    return S(have) === S(want);
  });
}
const chain = <T,>(v: T) => {
  const c = { select: () => c, sort: () => c, skip: () => c, limit: () => c, lean: async () => v, distinct: async (f: string) => (v as Row[]).map((r) => r[f]) };
  return c;
};

vi.mock("@/core/audit/record", () => ({ record: async () => undefined }));
vi.mock("@/lib/realtime/publish", () => ({ publish: async (events: unknown[]) => void store.published.push(...events) }));
vi.mock("@/models", () => ({
  Case: { find: (f: Row) => chain(store.cases.filter((c) => matches(c, f))) },
  District: { find: () => chain([]) },
  Recommendation: {},
  User: {},
  Referral: {
    find: (f: Row) => chain(store.referrals.filter((r) => matches(r, f))),
    findById: async (id: string) => {
      const r = store.referrals.find((x) => S(x._id) === S(id));
      return r ? { ...r, toObject: () => r } : null;
    },
    findOneAndUpdate: (f: Row, u: { $set: Row }) => ({
      lean: async () => {
        const r = store.referrals.find((x) => S(x._id) === S(f._id) && x.status === f.status);
        if (!r) return null;
        Object.assign(r, u.$set);
        return r;
      },
    }),
  },
}));

const { listReferrals, updateReferral } = await import("@/core/referrals/service");
const { can } = await import("@/core/policies/rbac");
const { ForbiddenError } = await import("@/core/policies/serializers");

const OWN = "c".repeat(24);
const OTHER = "e".repeat(24);
const D = "d".repeat(24);
const counsellor = { id: "1".repeat(24), role: "COUNSELLOR" as const, districtId: null };
const otherCounsellor = { id: "2".repeat(24), role: "COUNSELLOR" as const, districtId: null };
const supervisor = { id: "3".repeat(24), role: "NHAA_SUPERVISOR" as const, districtId: null };
const police = { id: "4".repeat(24), role: "POLICE_LIAISON" as const, districtId: D };

const referral = (id: string, caseId: string, targetRole: string, type: string): Row => ({
  _id: id.repeat(24),
  caseId,
  docketNumber: `NHAA-2026-MH-99${id}${id}${id}`,
  type,
  targetRole,
  districtId: D,
  actionRequested: "Synthetic action",
  contactRoute: "Via NHAA 14566 desk",
  urgency: "WITHIN_24_H",
  status: "PENDING",
  createdAt: new Date("2026-12-04T10:00:00Z"),
});

beforeEach(() => {
  store.cases = [
    { _id: OWN, assignedCounsellorId: counsellor.id },
    { _id: OTHER, assignedCounsellorId: otherCounsellor.id },
  ];
  store.referrals = [
    referral("a", OWN, "COUNSELLOR", "MEDICAL_ASSISTANCE"),
    referral("b", OWN, "POLICE_LIAISON", "POLICE_INTERVENTION"),
    referral("f", OTHER, "COUNSELLOR", "LEGAL_AID"),
  ];
  store.published = [];
});

describe("four roles: internal support tasks", () => {
  it("the case page lists only this case's internal tasks", async () => {
    const { items } = await listReferrals(supervisor, { caseId: OWN, internal: "true", limit: 50 });
    expect(items.map((r) => r.type)).toEqual(["MEDICAL_ASSISTANCE"]);
  });

  it("a counsellor sees their own case's tasks and nothing from another counsellor's case", async () => {
    expect((await listReferrals(counsellor, { caseId: OWN, internal: "true", limit: 50 })).items).toHaveLength(1);
    expect((await listReferrals(counsellor, { caseId: OTHER, internal: "true", limit: 50 })).items).toEqual([]);
  });

  it("the case's counsellor can move an internal task along", async () => {
    const out = await updateReferral(counsellor, "a".repeat(24), { status: "ACCEPTED" });
    expect(out.status).toBe("ACCEPTED");
    expect(store.published).toEqual([]); // internal tasks send nothing outside the helpline
  });

  it("another counsellor cannot, and a counsellor cannot move a police task", async () => {
    await expect(updateReferral(otherCounsellor, "a".repeat(24), { status: "ACCEPTED" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateReferral(counsellor, "b".repeat(24), { status: "ACCEPTED" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("supervisors can move any task; police tasks still reach only the district's police liaisons", async () => {
    await updateReferral(supervisor, "b".repeat(24), { status: "ACCEPTED" });
    expect(store.published).toEqual([expect.objectContaining({ channel: `private-role-POLICE_LIAISON-${D}`, event: "referral.updated" })]);
  });

  it("the police never see internal tasks (rule 8)", async () => {
    expect((await listReferrals(police, { internal: "true", limit: 50 })).items).toEqual([]);
    expect((await listReferrals(police, { limit: 50 })).items.map((r) => r.type)).toEqual(["POLICE_INTERVENTION"]);
    expect(can(police, "referral.update", { districtId: D, referralTargetRole: "COUNSELLOR" })).toBe(false);
  });
});

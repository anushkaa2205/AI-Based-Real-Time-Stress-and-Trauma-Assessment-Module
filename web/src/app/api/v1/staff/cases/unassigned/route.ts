/**
 * GET /api/v1/staff/cases/unassigned (FR-CASE-02, hasini_allocation.md §3.6): every open case with no counsellor,
 * highest risk then longest waiting, with the counsellors a supervisor can assign to. Supervisors only
 * (`case.assign`): a counsellor gets 403. `?limit=0` returns only the counts (the menu badge).
 */
import { UnassignedQuery } from "@/contracts/shifts";
import { unassignedCases } from "@/core/allocation/unassigned";
import { route } from "@/lib/route";

export const GET = route({ auth: "staff", action: "case.assign", query: UnassignedQuery }, async ({ query }) =>
  unassignedCases({ limit: query.limit, withCounsellors: query.limit > 0 }),
);

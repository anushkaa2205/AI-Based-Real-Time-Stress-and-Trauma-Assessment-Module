/**
 * Automatic allocation, end to end (task A.11, FR-CASE-02; docs/hasini_allocation.md §12): a case arrives through
 * the integration API, is assigned to the right on-duty counsellor, and that counsellor's queue shows it without a
 * reload; the case page says which rule decided. Synthetic, calm text only.
 *
 * The test database is shared, so the test makes the demo counsellor the only counsellor on duty with room for a
 * case, and puts everything back afterwards (duty flags, the counsellor's earlier assignments, no shift pattern).
 */
import { expect, test } from "@playwright/test";
import mongoose from "mongoose";
import { portalUser, dropIntegrationKeys, integrationSession, staffLogin, withDb } from "./helpers";

test.describe.configure({ mode: "serial" });

const OPEN = ["NEW", "UNDER_REVIEW", "ACTION_TAKEN"];
let counsellorId: mongoose.Types.ObjectId;
let dutyBefore: { _id: mongoose.Types.ObjectId; isOnDuty: boolean }[] = [];
let heldBefore: mongoose.Types.ObjectId[] = [];
let hadPattern = false;
let createdCaseId: mongoose.Types.ObjectId | null = null;

test.beforeAll(async () => {
  await withDb(async (db) => {
    const me = await db.collection("users").findOne({ email: portalUser("COUNSELLOR").email }, { projection: { _id: 1 } });
    if (!me) throw new Error("demo counsellor missing: run npm run seed");
    counsellorId = me._id as mongoose.Types.ObjectId;
    dutyBefore = (await db.collection("users").find({ role: "COUNSELLOR" }, { projection: { isOnDuty: 1 } }).toArray()) as typeof dutyBefore;
    heldBefore = (await db.collection("cases").find({ assignedCounsellorId: counsellorId, status: { $in: OPEN } }, { projection: { _id: 1 } }).toArray()).map((c) => c._id as mongoose.Types.ObjectId);
    hadPattern = (await db.collection("shift_patterns").countDocuments({ userId: counsellorId })) > 0;
    // Only this counsellor on duty, with room for a case, and not limited by a shift (no pattern, AL-D21).
    await db.collection("users").updateMany({ role: "COUNSELLOR", _id: { $ne: counsellorId } }, { $set: { isOnDuty: false } });
    await db.collection("users").updateOne({ _id: counsellorId }, { $set: { isOnDuty: true } });
    if (heldBefore.length) await db.collection("cases").updateMany({ _id: { $in: heldBefore } }, { $unset: { assignedCounsellorId: "" } });
    if (hadPattern) test.skip(true, "the demo counsellor has a shift pattern on this database; the test needs one without");
  });
});

test.afterAll(async () => {
  await withDb(async (db) => {
    for (const u of dutyBefore) await db.collection("users").updateOne({ _id: u._id }, { $set: { isOnDuty: u.isOnDuty === true } });
    if (heldBefore.length) await db.collection("cases").updateMany({ _id: { $in: heldBefore } }, { $set: { assignedCounsellorId: counsellorId } });
    if (createdCaseId) await db.collection("cases").updateOne({ _id: createdCaseId }, { $set: { status: "CLOSED", closedAt: new Date() } });
  });
  await dropIntegrationKeys();
});

test("a new case is assigned to the on-duty counsellor and appears in their queue without a reload (FR-CASE-02)", async ({ page, request }) => {
  test.setTimeout(180_000); // the message path includes the AI call (fallback when the analysis service is down)
  await staffLogin(page, "COUNSELLOR");
  // Going on duty at sign-in hands the counsellor the most urgent backlog cases on the shared database, filling them
  // to the limit; give those back to the pool so this case can be assigned (restored in afterAll).
  await withDb(async (db) => {
    const now = (await db.collection("cases").find({ assignedCounsellorId: counsellorId, status: { $in: OPEN } }, { projection: { _id: 1 } }).toArray()).map((c) => c._id as mongoose.Types.ObjectId);
    for (const id of now) if (!heldBefore.some((h) => String(h) === String(id))) heldBefore.push(id);
    if (now.length) await db.collection("cases").updateMany({ _id: { $in: now } }, { $unset: { assignedCounsellorId: "" } });
  });
  await page.goto("/counsellor");
  await expect(page.getByTestId("queue").or(page.getByText("No cases are waiting"))).toBeVisible();
  // A counsellor's queue holds only their own cases: no "Only my cases" filter (A.6b).
  await expect(page.getByText(/only my cases/i)).toHaveCount(0);
  await page.waitForTimeout(1500); // let the real-time subscription settle

  const v = await integrationSession(request);
  expect((await v.say("I am worried about the hearing next week.")).status()).toBe(201);

  // Live: the personal channel (or the 10 s fallback poll) brings the row in, no reload.
  const row = page.getByTestId("queue-row").filter({ hasText: v.docketNumber });
  await expect(row).toBeVisible({ timeout: 15_000 });

  const stored = await withDb((db) => db.collection("cases").findOne({ docketNumber: v.docketNumber }, { projection: { status: 1, assignedCounsellorId: 1, assignment: 1 } }));
  createdCaseId = stored!._id as mongoose.Types.ObjectId;
  expect(String(stored!.assignedCounsellorId)).toBe(String(counsellorId));
  expect(stored!.assignment).toMatchObject({ rule: "ONLY_ELIGIBLE", trigger: "NEW_CASE", manual: false });
  expect(stored!.status).toBe("NEW"); // assigning never changes the stage (H.2)

  // The case page says which rule decided.
  await page.goto(`/counsellor/case/${String(createdCaseId)}`);
  await expect(page.getByTestId("decided-by")).toContainText(/assigned automatically/i, { timeout: 60_000 }); // the case page is slow in dev
});

test("a counsellor cannot open a case that is not assigned to them (A.6b)", async ({ page }) => {
  await staffLogin(page, "COUNSELLOR");
  const other = await withDb((db) => db.collection("cases").findOne({ assignedCounsellorId: null, status: { $in: OPEN } }, { projection: { _id: 1 } }));
  test.skip(!other, "no unassigned open case on this database");
  const res = await page.request.get(`/api/v1/staff/cases/${String(other!._id)}`);
  expect(res.status()).toBe(403);
});

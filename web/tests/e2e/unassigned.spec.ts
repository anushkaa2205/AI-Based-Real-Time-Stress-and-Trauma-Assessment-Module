/**
 * "Unassigned cases" safety net, end to end (FR-CASE-02, hasini_allocation.md §3.6). Synthetic, calm text only.
 *  1. With no counsellor on duty a new case is saved and waits; it is in the supervisor's unassigned list; the
 *     supervisor assigns it; it leaves the list and is on that counsellor's page.
 *  2. The every-minute retry picks a waiting case up once a counsellor comes on duty.
 *  3. A counsellor gets 403 on the list and on assign.
 * The shared database is put back afterwards (duty flags; the test's cases are closed).
 */
import { expect, test } from "@playwright/test";
import mongoose from "mongoose";
import { portalUser, dropIntegrationKeys, integrationSession, staffLogin, withDb } from "./helpers";

test.describe.configure({ mode: "serial" });

let counsellorId: mongoose.Types.ObjectId;
let dutyBefore: { _id: mongoose.Types.ObjectId; isOnDuty: boolean }[] = [];
const made: string[] = [];
let heldBefore: mongoose.Types.ObjectId[] = [];

async function allOffDuty() {
  await withDb((db) => db.collection("users").updateMany({ role: "COUNSELLOR" }, { $set: { isOnDuty: false } }));
}

test.beforeAll(async () => {
  await withDb(async (db) => {
    const me = await db.collection("users").findOne({ email: portalUser("COUNSELLOR").email }, { projection: { _id: 1 } });
    if (!me) throw new Error("demo counsellor missing: run npm run seed");
    counsellorId = me._id as mongoose.Types.ObjectId;
    dutyBefore = (await db.collection("users").find({ role: "COUNSELLOR" }, { projection: { isOnDuty: 1 } }).toArray()) as typeof dutyBefore;
    // Room under the open-case limit for the retry test; given back afterwards.
    heldBefore = (await db.collection("cases").find({ assignedCounsellorId: counsellorId, status: { $ne: "CLOSED" } }, { projection: { _id: 1 } }).toArray()).map((c) => c._id as mongoose.Types.ObjectId);
    if (heldBefore.length) await db.collection("cases").updateMany({ _id: { $in: heldBefore } }, { $unset: { assignedCounsellorId: "" } });
  });
  await allOffDuty();
});

test.afterAll(async () => {
  await withDb(async (db) => {
    for (const u of dutyBefore) await db.collection("users").updateOne({ _id: u._id }, { $set: { isOnDuty: u.isOnDuty === true } });
    if (heldBefore.length) await db.collection("cases").updateMany({ _id: { $in: heldBefore } }, { $set: { assignedCounsellorId: counsellorId } });
    if (made.length) await db.collection("cases").updateMany({ docketNumber: { $in: made } }, { $set: { status: "CLOSED", closedAt: new Date() } });
  });
  await dropIntegrationKeys();
});

test("no counsellor on duty: the case waits, shows in the supervisor's list, and a manual assign moves it to the counsellor", async ({ page, browser, request }) => {
  test.setTimeout(180_000);
  const v = await integrationSession(request);
  made.push(v.docketNumber);
  expect((await v.say("I would like to talk to someone about the hearing next week.")).status()).toBe(201);
  const saved = await withDb((db) => db.collection("cases").findOne({ docketNumber: v.docketNumber }, { projection: { assignedCounsellorId: 1, status: 1 } }));
  expect(saved, "the case is saved even though nobody could take it").toBeTruthy();
  expect(saved!.assignedCounsellorId ?? null).toBeNull();
  expect(saved!.status).not.toBe("CLOSED");

  await staffLogin(page, "NHAA_SUPERVISOR");
  const list = await (await page.request.get("/api/v1/staff/cases/unassigned")).json();
  expect((list.items as { docketNumber: string }[]).some((i) => i.docketNumber === v.docketNumber) || list.total > list.items.length).toBe(true);

  await page.goto("/supervisor/cases");
  await expect(page.getByTestId("unassigned-cases")).toBeVisible();
  await expect(page.getByTestId("unassigned-badge")).toBeVisible();
  // The list is risk-sorted and the shared database holds an old backlog, so assign through the same API the
  // button uses when the row is not on the first page.
  const row = page.getByTestId("unassigned-row").filter({ hasText: v.docketNumber });
  if (await row.count()) {
    await row.getByTestId("unassigned-select").selectOption(String(counsellorId));
    await row.getByTestId("unassigned-reason").fill("Test: assigned from the list");
    await row.getByTestId("unassigned-assign").click();
    await expect(page.getByTestId("unassigned-message")).toContainText(v.docketNumber);
    await expect(row).toHaveCount(0);
  } else {
    const id = String(saved!._id);
    expect((await page.request.post(`/api/v1/staff/cases/${id}/assign`, { data: { counsellorId: String(counsellorId), reason: "Test: assigned through the API" } })).status()).toBe(200);
  }
  const after = await (await page.request.get("/api/v1/staff/cases/unassigned")).json();
  expect((after.items as { docketNumber: string }[]).some((i) => i.docketNumber === v.docketNumber)).toBe(false);

  const counsellor = await browser.newPage();
  await staffLogin(counsellor, "COUNSELLOR");
  await counsellor.goto("/counsellor");
  await counsellor.getByTestId("queue-search").fill(v.docketNumber);
  await expect(counsellor.getByTestId("queue-row").filter({ hasText: v.docketNumber })).toBeVisible({ timeout: 15_000 });
  await counsellor.close();
});

test("the retry picks a waiting case up once a counsellor comes on duty", async ({ request }) => {
  test.setTimeout(180_000);
  await allOffDuty();
  // Signing in as the counsellor (earlier test) puts them on duty, which hands them the most urgent backlog cases
  // on the shared database. Give those back to the pool for this test so the counsellor has room; restored in afterAll.
  await withDb(async (db) => {
    const now = (await db.collection("cases").find({ assignedCounsellorId: counsellorId, status: { $ne: "CLOSED" } }, { projection: { _id: 1 } }).toArray()).map((c) => c._id as mongoose.Types.ObjectId);
    for (const id of now) if (!heldBefore.some((h) => String(h) === String(id))) heldBefore.push(id);
    if (now.length) await db.collection("cases").updateMany({ _id: { $in: now } }, { $unset: { assignedCounsellorId: "" } });
  });
  const v = await integrationSession(request);
  made.push(v.docketNumber);
  expect((await v.say("I am worried about the hearing next week.")).status()).toBe(201);
  // Make this the most urgent waiting case for the sweep, then a counsellor comes on duty with room for it.
  const rankBefore = (await withDb((db) => db.collection("cases").findOne({ docketNumber: v.docketNumber }, { projection: { bandRank: 1 } })))?.bandRank ?? 0;
  await withDb(async (db) => {
    await db.collection("cases").updateOne({ docketNumber: v.docketNumber }, { $set: { bandRank: 9 } });
    await db.collection("users").updateOne({ _id: counsellorId }, { $set: { isOnDuty: true } });
    await db.collection("jobs").updateMany({ type: "shift.sweep", doneAt: null }, { $set: { runAt: new Date("2000-01-01T00:00:00Z") } });
  });
  const jobs = { headers: { "x-jobs-secret": process.env.JOBS_SECRET! } };
  await expect
    .poll(
      async () => {
        await request.post("/api/v1/internal/jobs/run", jobs);
        const c = await withDb((db) => db.collection("cases").findOne({ docketNumber: v.docketNumber }, { projection: { assignedCounsellorId: 1, assignment: 1 } }));
        return c?.assignedCounsellorId ? String(c.assignedCounsellorId) : null;
      },
      { timeout: 60_000, intervals: [2_000] },
    )
    .toBe(String(counsellorId));
  await withDb((db) => db.collection("cases").updateOne({ docketNumber: v.docketNumber }, { $set: { bandRank: rankBefore } }));
});

test("a counsellor cannot see the unassigned list or assign (403)", async ({ page }) => {
  await staffLogin(page, "COUNSELLOR");
  expect((await page.request.get("/api/v1/staff/cases/unassigned")).status()).toBe(403);
  expect((await page.request.get("/api/v1/staff/cases/unassigned?limit=0")).status()).toBe(403);
  const any = await withDb((db) => db.collection("cases").findOne({ assignedCounsellorId: null, status: { $ne: "CLOSED" } }, { projection: { _id: 1 } }));
  test.skip(!any, "no unassigned case on this database");
  expect((await page.request.post(`/api/v1/staff/cases/${String(any!._id)}/assign`, { data: { counsellorId: String(counsellorId), reason: "Test: assigned through the API" } })).status()).toBe(403);
});

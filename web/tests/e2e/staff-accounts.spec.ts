/**
 * Staff accounts end to end (Hasini, 2 Dec 2026). Synthetic `@example.test` addresses; the account is deleted
 * afterwards. E-mail is not really sent: without SMTP settings the dev server saves each e-mail to
 * web/.mail-output/, which this test reads (it is skipped when SMTP is configured).
 *  supervisor adds a counsellor → the counsellor signs in → must change the password → signs in again →
 *  "forgot password" → follows the e-mailed link once → signs in with the new password.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { freshIp, staffLogin, withDb } from "./helpers";

test.describe.configure({ mode: "serial" });

const MAIL_DIR = resolve(__dirname, "../../.mail-output");
const email = `e2e.counsellor.${Date.now()}@example.test`;
const first = "first-River-2026";
const chosen = "chosen-Lake-2027";
const afterReset = "reset-Hill-2028";

test.afterAll(async () => {
  await withDb(async (db) => {
    const u = await db.collection("users").findOne({ email }, { projection: { _id: 1 } });
    if (!u) return;
    await db.collection("password_resets").deleteMany({ userId: u._id });
    await db.collection("users").deleteOne({ _id: u._id });
  });
});

/** The newest saved e-mail to this address with a reset link, written after `since`. */
function resetLinkFor(to: string, since: number): string | null {
  let files: string[] = [];
  try {
    files = readdirSync(MAIL_DIR).filter((f) => f.endsWith(".json"));
  } catch {
    return null;
  }
  const mails = files
    .map((f) => ({ f, t: statSync(resolve(MAIL_DIR, f)).mtimeMs }))
    .filter((m) => m.t >= since)
    .sort((a, b) => b.t - a.t)
    .map((m) => JSON.parse(readFileSync(resolve(MAIL_DIR, m.f), "utf8")) as { to: string; text: string });
  const mail = mails.find((m) => m.to === to && /reset-password\?token=/.test(m.text));
  return mail ? mail.text.match(/https?:\/\/\S+reset-password\?token=\S+/)![0] : null;
}

async function signInAs(page: Page, password: string) {
  await page.context().clearCookies();
  await page.setExtraHTTPHeaders({ "x-forwarded-for": freshIp() });
  return page.request.post("/api/v1/staff/auth/login", { data: { email, password } });
}

test("supervisor adds a counsellor; first sign-in forces a password change; forgot password works once", async ({ page }) => {
  test.setTimeout(240_000);

  // 1. The supervisor adds the counsellor from the Staff accounts page.
  await staffLogin(page, "NHAA_SUPERVISOR");
  await page.goto("/supervisor/staff");
  const form = page.getByTestId("add-staff-form");
  await expect(form).toBeVisible({ timeout: 60_000 });
  await form.locator('input[name="name"]').fill("E2E Counsellor (synthetic)");
  await form.locator('input[name="email"]').fill(email);
  await form.locator('select[name="role"]').selectOption("COUNSELLOR");
  await form.locator('input[name="password"]').fill(first);
  await form.locator('input[name="confirm"]').fill(first);
  await page.getByTestId("add-staff-submit").click();
  await expect(page.getByTestId("accounts-message")).toContainText(email, { timeout: 30_000 });
  await expect(page.getByTestId("staff-row").filter({ hasText: email })).toBeVisible();

  // A counsellor may not use the supervisor API.
  // (checked after the counsellor has signed in, below)

  // 2. The counsellor signs in and is sent to change the password before anything else.
  expect((await signInAs(page, first)).status()).toBe(200);
  expect((await page.request.get("/api/v1/staff/supervisor/users")).status()).toBe(403);
  const blocked = await page.request.get("/api/v1/staff/me/shift");
  expect(blocked.status()).toBe(403);
  expect((await blocked.json()).code).toBe("PASSWORD_CHANGE_REQUIRED");
  await page.goto("/counsellor");
  await expect(page).toHaveURL(/\/change-password$/, { timeout: 60_000 });
  const change = page.getByTestId("change-password-form");
  await change.locator('input[name="currentPassword"]').fill(first);
  await change.locator('input[name="newPassword"]').fill(chosen);
  await change.locator('input[name="confirm"]').fill(chosen);
  await change.getByRole("button").click();
  await expect(page).toHaveURL(/\/login\?notice=changed/, { timeout: 30_000 });
  await expect(page.getByTestId("login-notice")).toBeVisible();

  // 3. The old password no longer works; the chosen one does and opens the queue.
  expect((await signInAs(page, first)).status()).toBe(401);
  expect((await signInAs(page, chosen)).status()).toBe(200);
  expect((await page.request.get("/api/v1/staff/me/shift")).status()).toBe(200);

  // 4. Forgot password: same reply as for an unknown address; the link arrives and works once.
  await page.context().clearCookies();
  const since = Date.now() - 1000;
  const unknown = await page.request.post("/api/v1/staff/auth/forgot", { data: { email: `nobody.${Date.now()}@example.test` }, headers: { "x-forwarded-for": freshIp() } });
  await page.goto("/forgot-password");
  await page.getByTestId("forgot-form").locator('input[name="email"]').fill(email);
  await page.getByTestId("forgot-form").getByRole("button").click();
  await expect(page.getByTestId("forgot-sent")).toBeVisible({ timeout: 30_000 });
  expect(unknown.status()).toBe(200);
  expect(await unknown.json()).toEqual({ message: "If an account exists for that email, a reset link has been sent." });

  let link: string | null = null;
  await expect.poll(() => (link = resetLinkFor(email, since)), { timeout: 30_000, intervals: [1_000] }).not.toBeNull();
  test.skip(!link, "SMTP is configured, so no e-mail was saved locally");
  const path = new URL(link!).pathname + new URL(link!).search;
  await page.goto(path);
  await expect(page).toHaveURL(/\/reset-password$/); // the token is taken out of the address bar
  const reset = page.getByTestId("reset-form");
  await reset.locator('input[name="newPassword"]').fill(afterReset);
  await reset.locator('input[name="confirm"]').fill(afterReset);
  await reset.getByRole("button").click();
  await expect(page).toHaveURL(/\/login\?notice=reset/, { timeout: 30_000 });

  // The same link does not work twice.
  const token = new URL(link!).searchParams.get("token")!;
  const again = await page.request.post("/api/v1/staff/auth/reset", { data: { token, newPassword: "another-Path-2029" }, headers: { "x-forwarded-for": freshIp() } });
  expect(again.status()).toBe(400);
  expect((await again.json()).code).toBe("RESET_LINK_INVALID");

  // 5. Only the newest password works.
  expect((await signInAs(page, chosen)).status()).toBe(401);
  expect((await signInAs(page, afterReset)).status()).toBe(200);

  // Nothing stores the token or a password in plain text.
  await withDb(async (db) => {
    const u = await db.collection("users").findOne({ email });
    expect(JSON.stringify(u)).not.toContain(afterReset);
    const rows = await db.collection("password_resets").find({ userId: u!._id }).toArray();
    expect(JSON.stringify(rows)).not.toContain(token);
    const audit = await db.collection("audit_logs").find({ entityId: String(u!._id) }).toArray();
    expect(JSON.stringify(audit)).not.toContain(token);
    expect(JSON.stringify(audit)).not.toMatch(new RegExp(`${first}|${chosen}|${afterReset}`));
  });
});

/**
 * Accessibility (task 9.4, AC-ACC-01, NFR-ACC-01; extended in N.11): axe-core WCAG 2.1 A/AA rules on the
 * public pages (home, the portal journey, track), the sign-in page and the staff dashboards, plus a keyboard-only
 * pass on sign-in. A screen-reader session still needs a person.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { freshIp, staffLogin } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function audit(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const problems = r.violations.map((v) => `${v.impact} ${v.id}: ${v.help} (${v.nodes.length}×) ${v.nodes[0]?.target.join(" ") ?? ""}`);
  expect(problems, `${label}\n${problems.join("\n")}`).toEqual([]);
}

test("public pages, sign-in and staff dashboards have no WCAG 2.1 AA violations (AC-ACC-01)", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setExtraHTTPHeaders({ "x-forwarded-for": freshIp() });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await audit(page, "home");
  if (process.env.PORTAL_ENABLED === "true") {
    // The complaint registration journey (4 Dec 2026): every stage up to Review (nothing is submitted).
    await page.goto("/start");
    await expect(page.getByTestId("begin")).toBeVisible();
    await audit(page, "portal: before you begin");
    await page.getByTestId("consent-core").locator("label").click();
    await page.getByTestId("continue").click();
    await expect(page.getByTestId("tell")).toBeVisible();
    await audit(page, "portal: tell us what happened");
    await page.getByTestId("account").fill("Some people from the next lane keep shouting at my door in the evening.");
    await page.getByTestId("continue").click();
    await expect(page.getByTestId("organise")).toBeVisible({ timeout: 60_000 });
    await audit(page, "portal: organise");
    await page.getByTestId("continue").click();
    await expect(page.getByTestId("clarify")).toBeVisible();
    await audit(page, "portal: details");
    if (await page.getByTestId("clarify-when").isVisible()) await page.getByTestId("when-UNKNOWN").check();
    await page.getByTestId("full-name").fill("Test Person");
    await page.getByTestId("phone").fill("9876543210");
    await page.getByTestId("continue").click();
    await expect(page.getByTestId("review")).toBeVisible();
    await audit(page, "portal: review");
    await page.goto("/start/write"); // old URL: back to the start
    await expect(page).toHaveURL(/\/start$/);
    await page.goto("/track");
    await audit(page, "track");
  }
  await page.goto("/login");
  await audit(page, "login");

  await staffLogin(page, "COUNSELLOR");
  await page.goto("/counsellor");
  await expect(page.getByTestId("queue").or(page.getByText("No cases are waiting"))).toBeVisible();
  await audit(page, "counsellor queue");

  await staffLogin(page, "OPERATOR");
  await page.goto("/operator");
  await audit(page, "operator console");
});

test("keyboard only: the sign-in form is reachable and focus is always visible", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": freshIp() });
  await page.goto("/login");
  const seen: string[] = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    // Skip the page body (focus wraps after the last control) and the dev-mode overlay (not in production).
    if (await page.evaluate(() => ["NEXTJS-PORTAL", "BODY"].includes(document.activeElement?.tagName ?? "BODY"))) continue;
    seen.push(
      await page.evaluate(() => {
        const el = document.activeElement as HTMLInputElement | HTMLButtonElement | null;
        return `${el?.tagName ?? ""}:${(el as HTMLInputElement | null)?.name ?? ""}:${(el?.textContent ?? "").trim()}`;
      }),
    );
    const outline = await page.evaluate(() => getComputedStyle(document.activeElement as Element).outlineStyle);
    expect(outline, seen.at(-1)).not.toBe("none");
  }
  expect(seen.some((s) => s.startsWith("INPUT:email")), seen.join(" | ")).toBe(true);
  expect(seen.some((s) => s.startsWith("INPUT:password")), seen.join(" | ")).toBe(true);
  expect(seen.some((s) => s.startsWith("BUTTON:")), seen.join(" | ")).toBe(true);
});

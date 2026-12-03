/**
 * Speak on the portal (Phase P, tasks P.4, P.7, P.9; earlier M.12, N.7). Edge plays the synthetic TTS
 * fixture as its microphone (`--use-file-for-fake-audio-capture`), so the real recorder, MediaRecorder
 * and /audio path run, turn by turn. Public: no sign-in. Needs PORTAL_ENABLED and the analysis service;
 * skipped otherwise. Synthetic audio only.
 */
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import mongoose from "mongoose";
import { freshIp, staffLogin, withDb } from "./helpers";

const VOICE = resolve(__dirname, "../../../analysis-service/tests/fixtures/audio/pauses_en.wav");
const CONSENT = { noticeVersion: "2026-11-v1", language: "en", textAnalysis: true, voiceAnalysis: true, shareWithCounsellor: true, followUpContact: false, audioRetention: false };
const START = { mode: "LIVE_AUDIO", language: "en", consent: CONSENT, districtCode: "MH-PUN" };

test.describe.configure({ mode: "serial" });
test.use({
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${VOICE}`] },
  permissions: ["microphone"],
});

test.beforeAll(async () => {
  test.skip(process.env.PORTAL_ENABLED !== "true", "Nivara portal switched off");
});

test("Speak on \"Tell us what happened\": choosing Speak claims the mic line (which starts the case), windows go to /audio as the caller's channel, and the words heard land in the same account box (4 Dec 2026)", async ({ page, baseURL }) => {
  test.setTimeout(240_000);
  const url = process.env.ANALYSIS_URL;
  const ok = url ? await fetch(new URL("/v1/health", url), { signal: AbortSignal.timeout(3000) }).then((r) => r.ok).catch(() => false) : false;
  test.skip(!ok, "analysis service not running");
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": freshIp(), origin: baseURL ?? "http://localhost:3000" });
  // Browser live captions depend on the browser's own provider; this test pins Nivara's own transcription
  // (the fallback), so it gives the same result in every browser. Captions are covered by unit tests.
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: undefined });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined });
  });
  await page.goto("/start");
  await page.getByTestId("consent-core").locator("label").click();
  await page.getByTestId("consent-voiceAnalysis").locator("label").click();
  await page.getByTestId("continue").click();
  await expect(page.getByTestId("tell")).toBeVisible();
  await page.getByTestId("mode-speak").click(); // listening starts at once
  await expect(page.getByTestId("voice-recorder")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("captions-fallback")).toBeVisible();
  await expect(page.getByTestId("speak-language-tip")).toBeVisible();
  await page.waitForTimeout(11_000); // two 5 s windows
  await page.getByTestId("voice-stop").click(); // Done

  // What was heard is in the account box, where the person can correct it; nothing about the assessment.
  await expect(page.getByTestId("heard-added")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId("account")).not.toHaveValue("", { timeout: 60_000 });
  await page.getByTestId("account").press("End");
  await page.getByTestId("account").pressSequentially(" This happened near my home.");
  await expect(page.locator("[data-band]")).toHaveCount(0);
  await page.getByTestId("continue").click();
  await expect(page.getByTestId("organise")).toBeVisible({ timeout: 60_000 });
  await page.getByTestId("continue").click();
  if (await page.getByTestId("clarify-when").isVisible()) await page.getByTestId("when-UNKNOWN").check();
  await page.getByTestId("full-name").fill("Test Speaker");
  await page.getByTestId("phone").fill("9876543210");
  await page.getByTestId("continue").click();
  await page.getByTestId("mine").check();
  await page.getByTestId("submit").click();
  await page.getByTestId("confirm-yes").click();
  const docket = ((await page.getByTestId("docket").textContent({ timeout: 60_000 })) ?? "").trim();
  expect(docket).toMatch(/^NHAA-/);
  await withDb(async (db) => {
    const c = await db.collection("cases").findOne({ docketNumber: docket });
    expect(c?.isPortal).toBe(true);
    const i = await db.collection("interactions").findOne({ caseId: c?._id });
    expect(i?.channel).toBe("CHATBOT"); // one case, Write and Speak together
    const ws = await db.collection("voice_windows").find({ interactionId: i?._id }).toArray();
    expect(ws.length).toBeGreaterThanOrEqual(1);
    for (const w of ws) expect(w).toMatchObject({ audioSource: "CALLER_ONLY", inputMethod: "LIVE_AUDIO" });
    expect(await db.collection("messages").countDocuments({ interactionId: i?._id, sender: "OPERATOR" })).toBe(0);
    expect(await db.collection("stored_audio").countDocuments({ interactionId: i?._id })).toBe(0);
  });
});

test("one live call at a time, kept alive by any activity for 60 s; a supervisor may take it over (plan §7)", async ({ page, browser, baseURL }) => {
  const origin = baseURL ?? "http://localhost:3000";
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": freshIp(), origin });
  await page.goto("/");
  const opened = await page.request.post("/api/portal/interactions", { data: START });
  expect(opened.status()).toBe(201); // otherwise the checks below would test an empty line
  const first = (await opened.json()) as { interactionId: string };
  const setIdle = (ms: number) => withDb((db) => db.collection("interactions").updateOne({ _id: new mongoose.Types.ObjectId(first.interactionId) }, { $set: { updatedAt: new Date(Date.now() - ms) } }));

  // 45 s since the last activity (the person is reading a question): still busy.
  await setIdle(45_000);
  const other = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": freshIp(), origin } });
  const busy = await other.request.post(`${origin}/api/portal/interactions`, { data: START });
  expect(busy.status()).toBe(409);
  expect(((await busy.json()) as { code: string }).code).toBe("LINE_BUSY");

  // A next-question request is activity: it keeps the call alive.
  await setIdle(59_000);
  expect((await page.request.post(`/api/portal/interactions/${first.interactionId}/next-question`)).status()).toBe(200);
  expect((await other.request.post(`${origin}/api/portal/interactions`, { data: START })).status()).toBe(409);
  await other.close();

  // A supervisor takes the line over: the older call is ended.
  const sup = await browser.newPage();
  await sup.context().setExtraHTTPHeaders({ "x-forwarded-for": freshIp(), origin });
  await staffLogin(sup, "NHAA_SUPERVISOR");
  const taken = (await (await sup.request.post("/api/portal/interactions", { data: { ...START, takeover: true } })).json()) as { interactionId: string };
  await withDb(async (db) => {
    const get = (id: string) => db.collection("interactions").findOne({ _id: new mongoose.Types.ObjectId(id) });
    expect((await get(first.interactionId))?.status).not.toBe("ACTIVE");
    expect((await get(taken.interactionId))?.status).toBe("ACTIVE");
  });
  expect((await sup.request.post(`/api/portal/interactions/${taken.interactionId}/end`)).status()).toBe(200);
  await sup.close();
});

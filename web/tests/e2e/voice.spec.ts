/**
 * Voice end to end (tasks 7.5, 7.10): AC-CH-02, AC-VOI-06, voice part of AC-SVI-02.
 * Needs the analysis service running (ANALYSIS_URL); skipped otherwise.
 * Audio is the synthetic text-to-speech fixture, cut into 5-second WAV windows.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { assignToDemoCounsellor, dropIntegrationKeys, integrationSession, releaseDemoAssignments, staffLogin, withDb } from "./helpers";

test.describe.configure({ mode: "serial" });

const FIXTURE = resolve(__dirname, "../../../analysis-service/tests/fixtures/audio/pauses_en.wav");
const TWO_VOICES = resolve(__dirname, "../../../analysis-service/tests/fixtures/audio/two_voices_en.wav");
const WINDOW_S = 5;

/** Splits a 16-bit mono PCM WAV into standalone WAV files of WINDOW_S seconds. */
function wavWindows(path: string): Buffer[] {
  const wav = readFileSync(path);
  let pos = 12;
  let fmt: Buffer | null = null;
  let data: Buffer | null = null;
  while (pos + 8 <= wav.length) {
    const id = wav.toString("ascii", pos, pos + 4);
    const size = wav.readUInt32LE(pos + 4);
    if (id === "fmt ") fmt = wav.subarray(pos + 8, pos + 8 + size);
    if (id === "data") data = wav.subarray(pos + 8, pos + 8 + size);
    pos += 8 + size + (size % 2);
  }
  if (!fmt || !data) throw new Error("bad wav");
  const byteRate = fmt.readUInt32LE(8);
  const step = byteRate * WINDOW_S;
  const out: Buffer[] = [];
  for (let i = 0; i < data.length; i += step) {
    const pcm = data.subarray(i, Math.min(i + step, data.length));
    if (pcm.length < byteRate) break; // skip a tail under 1 s
    const h = Buffer.alloc(44);
    h.write("RIFF", 0);
    h.writeUInt32LE(36 + pcm.length, 4);
    h.write("WAVE", 8);
    h.write("fmt ", 12);
    h.writeUInt32LE(16, 16);
    fmt.copy(h, 20, 0, 16);
    h.write("data", 36);
    h.writeUInt32LE(pcm.length, 40);
    out.push(Buffer.concat([h, pcm]));
  }
  return out;
}

test.afterAll(dropIntegrationKeys);
test.afterAll(releaseDemoAssignments);

test.beforeAll(async () => {
  const url = process.env.ANALYSIS_URL;
  const ok = url ? await fetch(new URL("/v1/health", url), { signal: AbortSignal.timeout(3000) }).then((r) => r.ok).catch(() => false) : false;
  test.skip(!ok, "analysis service not running");
});

test("a simulated voice call updates the operator console every window; no audio is kept (AC-CH-02, AC-VOI-06)", async ({ page, request }) => {
  test.setTimeout(180_000);
  // A helpline call sent by the calling system through the integration API (the caller's channel only).
  const v = await integrationSession(request, { channel: "VOICE_CALL", consent: { voiceAnalysis: true } });

  await staffLogin(page, "OPERATOR");
  expect((await page.request.post(`/api/v1/staff/interactions/${v.interactionId}/claim`)).status()).toBe(200);
  await page.goto("/operator");
  const row = page.getByTestId("live-row").filter({ hasText: v.docketNumber });
  await row.getByRole("button", { name: "Open" }).click();
  await expect(page.getByTestId("call-view")).toBeVisible();
  await page.waitForTimeout(1500); // let the real-time subscription settle

  const windows = wavWindows(FIXTURE);
  expect(windows.length).toBeGreaterThanOrEqual(4);
  const headers = v.headers;
  const timings: number[] = [];
  for (const [i, wav] of windows.entries()) {
    const t0 = Date.now();
    const r = await request.post(`${v.base}/audio`, {
      headers,
      multipart: { audio: { name: `w${i}.wav`, mimeType: "audio/wav", buffer: wav }, windowIndex: String(i), startMs: String(i * WINDOW_S * 1000) },
    });
    timings.push(Date.now() - t0);
    expect(r.status()).toBe(202);
    const body = await r.json();
    expect(body.analysed).toBe(true);
    // The audio response carries no scores (rule 1).
    expect(Object.keys(body).sort()).toEqual(["analysed", "emergency", "showEmergencyPanel", "transcript", "windowIndex"]);
  }
  console.log(`voice window ms: ${timings.join(", ")}`);
  // Voice part of AC-SVI-02: each window is scored and pushed within 5 s.
  for (const ms of timings) expect(ms).toBeLessThan(5_000);

  // The console shows the live transcript and voice strip without a refresh.
  await expect(page.getByTestId("live-transcript")).toContainText(/village|meeting|school/i, { timeout: 10_000 });
  await expect(page.getByTestId("voice-strip")).toBeVisible();

  // A retried window is answered without analysing it again.
  const again = await request.post(`${v.base}/audio`, {
    headers,
    multipart: { audio: { name: "w0.wav", mimeType: "audio/wav", buffer: windows[0]! }, windowIndex: "0", startMs: "0" },
  });
  expect(again.headers()["idempotent-replay"]).toBe("true");

  await v.call("/end", { reason: "COMPLETED" });
  await withDb(async (db) => {
    const iid = new (await import("mongoose")).Types.ObjectId(v.interactionId);
    const vw = await db.collection("voice_windows").find({ interactionId: iid }).toArray();
    expect(vw).toHaveLength(windows.length);
    // SVI recomputed once per voice window (AC-CH-02).
    expect(await db.collection("assessments").countDocuments({ interactionId: iid, trigger: "VOICE_WINDOW" })).toBe(windows.length);
    // AC-VOI-06: features only; no audio anywhere.
    for (const w of vw) expect(Object.keys(w).some((k) => /audio|wav|raw|blob/i.test(k))).toBe(false);
    expect(await db.collection("stored_audio").countDocuments({ interactionId: iid })).toBe(0);
    // FR-VOI-08: voice indicators carry no safety-override flags.
    const voice = await db.collection("indicators").find({ interactionId: iid, source: "VOICE" }).toArray();
    for (const i of voice) expect(i.flags ?? []).toEqual([]);
  });
});

test("a two-voice call is separated: only the caller's words are scored (AC-VOI-08, FR-VOI-10, task M.10)", async ({ request }) => {
  test.setTimeout(240_000);
  // Synthetic text-to-speech: an operator voice and a caller voice taking turns (fixture README).
  const v = await integrationSession(request, { channel: "VOICE_CALL", consent: { voiceAnalysis: true } });
  const windows = wavWindows(TWO_VOICES);
  const transcripts: string[] = [];
  for (const [i, wav] of windows.entries()) {
    const r = await request.post(`${v.base}/audio`, {
      headers: v.headers,
      multipart: {
        audio: { name: `w${i}.wav`, mimeType: "audio/wav", buffer: wav },
        windowIndex: String(i),
        startMs: String(i * WINDOW_S * 1000),
        audioSource: "MIXED",
        firstSpeaker: "OPERATOR",
      },
    });
    expect(r.status()).toBe(202);
    const body = await r.json();
    expect(body.analysed).toBe(true);
    transcripts.push(body.transcript ?? "");
  }
  // Window 0 holds only the operator's greeting: with one voice heard so far it is treated as the
  // caller's and marked limited (the single-voice rule). From the second voice on, separation applies.
  const later = transcripts.slice(1).join(" ");
  expect(later).toMatch(/complaint|sister|village/i);
  expect(later).not.toMatch(/are you safe|anything else you would like|how can i help/i);

  await v.call("/end", { reason: "COMPLETED" });
  await withDb(async (db) => {
    const iid = new (await import("mongoose")).Types.ObjectId(v.interactionId);
    // The operator's spoken questions are stored as OPERATOR turns, never scored.
    const msgs = await db.collection("messages").find({ interactionId: iid }).toArray();
    expect(msgs.filter((m) => m.sender === "OPERATOR" && m.modality === "VOICE_TRANSCRIPT").length).toBeGreaterThanOrEqual(2);
    const operatorIds = new Set(msgs.filter((m) => m.sender === "OPERATOR").map((m) => String(m._id)));
    const inds = await db.collection("indicators").find({ interactionId: iid }).toArray();
    for (const i of inds) expect(operatorIds.has(String(i.messageId))).toBe(false);
    // Every window after the first was separated with confidence; the call is not marked unseparated.
    const vw = await db.collection("voice_windows").find({ interactionId: iid }).sort({ windowIndex: 1 }).toArray();
    expect(vw).toHaveLength(windows.length);
    for (const w of vw) expect(w.audioSource).toBe("MIXED");
    for (const w of vw.slice(1)) expect(w.speakers).toMatchObject({ separated: true, confident: true });
    const inter = await db.collection("interactions").findOne({ _id: iid });
    expect(inter?.voiceUnseparated ?? false).toBe(false);
    expect(inter?.speakerStateEnc).toBeUndefined(); // cleared when the call ends
  });
});

test("a two-voice call whose first window never arrived: no anchor, so nothing is dropped and the call is limited (FR-VOI-10, rule 4)", async ({ request }) => {
  test.setTimeout(240_000);
  // Without window 0 (the operator's greeting) the first voice heard is the caller's. Labelling it as the
  // operator would drop the caller's words, so the module must score all speech as the caller's.
  const v = await integrationSession(request, { channel: "VOICE_CALL", consent: { voiceAnalysis: true } });
  const windows = wavWindows(TWO_VOICES);
  const transcripts: string[] = [];
  for (const [i, wav] of windows.entries()) {
    if (i === 0) continue;
    const r = await request.post(`${v.base}/audio`, {
      headers: v.headers,
      multipart: { audio: { name: `w${i}.wav`, mimeType: "audio/wav", buffer: wav }, windowIndex: String(i), startMs: String(i * WINDOW_S * 1000), audioSource: "MIXED" },
    });
    expect(r.status()).toBe(202);
    transcripts.push((await r.json()).transcript ?? "");
  }
  const all = transcripts.join(" ");
  expect(all).toMatch(/sister/i); // the caller's words are kept…
  expect(all).toMatch(/are you safe/i); // …and so is everything else, scored as the caller's
  await v.call("/end", { reason: "COMPLETED" });
  await withDb(async (db) => {
    const iid = new (await import("mongoose")).Types.ObjectId(v.interactionId);
    expect(await db.collection("messages").countDocuments({ interactionId: iid, sender: "OPERATOR", modality: "VOICE_TRANSCRIPT" })).toBe(0);
    expect((await db.collection("interactions").findOne({ _id: iid }))?.voiceUnseparated).toBe(true);
  });
});

test("voice without voice consent is refused before any analysis (FR-CON-02)", async ({ request }) => {
  const v = await integrationSession(request, { consent: { voiceAnalysis: false, shareWithCounsellor: false } });
  const r = await request.post(`${v.base}/audio`, {
    headers: v.headers,
    multipart: { audio: { name: "w0.wav", mimeType: "audio/wav", buffer: wavWindows(FIXTURE)[0]! }, windowIndex: "0", startMs: "0" },
  });
  expect(r.status()).toBe(409);
  expect((await r.json()).code).toBe("CONSENT_REQUIRED");
});

test("the case page shows the voice and emotion analysis from stored windows (voice analysis section)", async ({ page, request }) => {
  test.setTimeout(180_000);
  const v = await integrationSession(request, { channel: "VOICE_CALL", consent: { voiceAnalysis: true, shareWithCounsellor: true } });
  for (const [i, wav] of wavWindows(FIXTURE).entries()) {
    const r = await request.post(`${v.base}/audio`, {
      headers: v.headers,
      multipart: { audio: { name: `w${i}.wav`, mimeType: "audio/wav", buffer: wav }, windowIndex: String(i), startMs: String(i * WINDOW_S * 1000) },
    });
    expect(r.status()).toBe(202);
  }
  const caseId = await assignToDemoCounsellor(v.docketNumber);
  await staffLogin(page, "COUNSELLOR");
  await page.goto(`/counsellor/case/${caseId}`);
  const section = page.getByTestId("voice-analysis");
  await expect(section).toBeVisible();
  // Panel 1: one bar per window and the four cards.
  await expect(section.getByTestId("speech-strip")).toBeVisible({ timeout: 15_000 });
  await expect(section.getByTestId("speech-strip").locator("rect")).toHaveCount(wavWindows(FIXTURE).length);
  for (const card of ["card-rate", "card-pauses", "card-pitch", "card-steadiness"]) await expect(section.getByTestId(card)).toBeVisible();
  await expect(section.getByTestId("voice-header")).toContainText(v.docketNumber);
  // Panels 3 and 5: the radar over the eight dimensions and the SVI gauge with the stored SVI.
  await expect(section.getByTestId("dimension-radar")).toBeVisible();
  await expect(section.getByTestId("dimension-ranked").locator("li")).toHaveCount(8);
  await expect(section.getByTestId("svi-semicircle")).toBeVisible();
  const svi = await page.request.get(`/api/v1/staff/cases/${caseId}`).then(async (r) => (await r.json()).svi as number | null);
  await expect(section.getByTestId("svi-semicircle")).toHaveAttribute("data-svi", String(svi ?? ""));
  await expect(section.getByTestId("voice-supporting")).toBeVisible();
  // Every chart is labelled for screen readers.
  for (const id of ["speech-strip", "dimension-radar", "svi-semicircle", "emotion-timeline"]) {
    await expect(section.getByTestId(id)).toHaveAttribute("role", "img");
    await expect(section.getByTestId(id)).toHaveAttribute("aria-label", /.+/);
  }
});

test("without voice consent the case page shows one calm line instead of the voice panels", async ({ page, request }) => {
  const v = await integrationSession(request, { consent: { voiceAnalysis: false, shareWithCounsellor: true } });
  expect((await v.say("I am worried about my family after the meeting in the village.")).status()).toBeLessThan(300);
  const caseId = await assignToDemoCounsellor(v.docketNumber);
  await staffLogin(page, "COUNSELLOR");
  await page.goto(`/counsellor/case/${caseId}`);
  const section = page.getByTestId("voice-analysis");
  await expect(section.getByTestId("voice-no-consent").first()).toHaveText("Voice analysis was not consented to.");
  await expect(section.getByTestId("speech-strip")).toHaveCount(0);
  await expect(section.getByTestId("emotion-timeline")).toHaveCount(0);
  await expect(section.getByTestId("voice-supporting")).toHaveCount(0);
});

/**
 * `npx tsx scripts/sample-signal-cases.ts [--base http://localhost:3000]` (Hasini, 4 Dec 2026).
 *
 * Makes three synthetic cases with warning signs in several dimensions, so the case page's
 * "What drives the score" list, the voice and emotion analysis section and the SVI gauge have
 * something real to show. Everything goes through the integration API, like an NHAA chatbot:
 * start with consent → scripted questions (OPERATOR turns) → the person's messages → case context →
 * end. The scores, bands and warning signs are what the module's own rules produce (rule 3):
 * nothing is typed in by hand.
 *
 * - Without the analysis service only the rules run: the safety word list and the case context
 *   (6 of the 8 dimensions; Low mood and Acute stress come from the AI analysis or the voice).
 * - With the analysis service running (ANALYSIS_URL), the AI analyses the text too, and case S-A also
 *   gets the synthetic test recording as voice windows, so the voice panels fill.
 *
 * Synthetic, calm, non-graphic text; no names, no caste or community (rules 10, 11).
 * Re-run safe: a docket that already exists is skipped. Prints only docket numbers, counts and the
 * staff-side SVI and band, never message text. Never touches staff accounts or passwords.
 * Needs the dev server running and an integration key (INTEGRATION_API_KEY or `npm run api:client`).
 */
import "./load-env";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import mongoose from "mongoose";
import { apiKey } from "./integration-key";

const i = process.argv.indexOf("--base");
const BASE = (i > 0 ? process.argv[i + 1] : undefined) ?? "http://localhost:3000";
const RECORDING = resolve(__dirname, "../../analysis-service/tests/fixtures/audio/pauses_en.wav");
const WINDOW_S = 5;

type Turn = { op: string } | { me: string };
interface Sample {
  docket: string;
  channel: "VOICE_CALL" | "CHATBOT";
  voice: boolean;
  turns: Turn[];
  context: Record<string, unknown>;
}

/** Reserved range NHAA-2026-MH-9901xx (the planned H.5 sample cases use 9900xx). */
const SAMPLES: Sample[] = [
  {
    docket: "NHAA-2026-MH-990101",
    channel: "VOICE_CALL",
    voice: true,
    turns: [
      { op: "Can you tell me what happened after the complaint?" },
      { me: "After I filed the complaint, some people from the other side warned me to stay quiet." },
      { me: "They keep telling me to withdraw the complaint, or my family will face trouble." },
      { op: "Do you feel safe where you are now?" },
      { me: "I do not feel safe at home any more." },
      { me: "We were forced out of our village last month and now we stay in a small rented room." },
      { me: "There is no one to turn to here. Nobody talks to us." },
    ],
    context: { offenceCategory: "THREAT_INTIMIDATION", ageGroup: "18_59", ongoingThreats: true, displaced: true, supportPersonPresent: false },
  },
  {
    docket: "NHAA-2026-MH-990102",
    channel: "CHATBOT",
    voice: false,
    turns: [
      { op: "Can you tell me what happened?" },
      { me: "My father was stopped on the road near the market yesterday." },
      { me: "He is injured and needs a doctor, but we could not reach the hospital." },
      { me: "The same group threatened us again this morning." },
      { op: "Is anyone with you now?" },
      { me: "Our neighbours have stopped speaking to us. We have been socially boycotted." },
      { me: "I am not safe here and I do not know what to do." },
    ],
    context: { offenceCategory: "PHYSICAL_ATTACK", ageGroup: "60_PLUS", hasDisability: true, ongoingThreats: true },
  },
  {
    docket: "NHAA-2026-MH-990103",
    channel: "CHATBOT",
    voice: false,
    turns: [
      { op: "How have you been feeling since the incident?" },
      { me: "It has been very hard since the complaint. They threatened me again last week." },
      { me: "I cannot go on like this." },
      { me: "Some days I feel there is no point in living." },
      { op: "Is there someone you can talk to?" },
      { me: "No one will help me. My family has stopped speaking to me." },
    ],
    context: { offenceCategory: "SOCIAL_BOYCOTT", ageGroup: "18_59", supportPersonPresent: false, pressureToWithdraw: true },
  },
];

async function call(method: string, path: string, body?: unknown, init?: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(`${BASE}/api/v1/integration${path}`, {
    method,
    headers: { authorization: `ApiKey ${apiKey()}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    ...init,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(`${method} ${path.replace(/[a-f0-9]{24}/, "{id}")} → ${res.status} ${String(data.code ?? "")}`);
  return data;
}

/** Splits a 16-bit mono PCM WAV into standalone WAV files of WINDOW_S seconds (as in tests/e2e/voice.spec.ts). */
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
  for (let k = 0; k < data.length; k += step) {
    const pcm = data.subarray(k, Math.min(k + step, data.length));
    if (pcm.length < byteRate) break;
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

async function analysisUp(): Promise<boolean> {
  const url = process.env.ANALYSIS_URL;
  if (!url) return false;
  return fetch(new URL("/v1/health", url), { signal: AbortSignal.timeout(3000) })
    .then((r) => r.ok)
    .catch(() => false);
}

async function main() {
  const conn = await mongoose.createConnection(process.env.MONGODB_URI!, { dbName: process.env.MONGODB_DB ?? "nhaa_assess" }).asPromise();
  const cases = conn.db!.collection("cases");
  const withAi = await analysisUp();
  console.log(withAi ? "Analysis service is running: AI text analysis and voice included." : "Analysis service not running: rules only (no Low mood, Acute stress or voice panels).");
  try {
    for (const s of SAMPLES) {
      if (await cases.findOne({ docketNumber: s.docket }, { projection: { _id: 1 } })) {
        console.log(`${s.docket}: already there, skipped`);
        continue;
      }
      const start = await call("POST", "/interactions", {
        channel: s.channel,
        language: "en",
        docketNumber: s.docket,
        districtCode: "MH-PUN",
        externalRef: "sample-signal-cases",
        consent: { noticeVersion: "2026-11-v1", language: "en", textAnalysis: true, voiceAnalysis: s.voice, shareWithCounsellor: true, followUpContact: false },
      });
      const id = String(start.interactionId);
      let sent = 0;
      for (const t of s.turns) {
        await call("POST", `/interactions/${id}/messages`, "op" in t ? { text: t.op, sender: "OPERATOR" } : { text: t.me, sender: "VICTIM" });
        sent++;
      }
      await call("PUT", `/interactions/${id}/context`, s.context);
      let windows = 0;
      if (s.voice && withAi) {
        for (const [k, wav] of wavWindows(RECORDING).entries()) {
          const form = new FormData();
          form.append("audio", new Blob([new Uint8Array(wav)], { type: "audio/wav" }), `w${k}.wav`);
          form.append("windowIndex", String(k));
          form.append("startMs", String(k * WINDOW_S * 1000));
          await call("POST", `/interactions/${id}/audio`, undefined, { body: form });
          windows++;
        }
      }
      await call("POST", `/interactions/${id}/end`, { reason: "COMPLETED" });
      const c = await cases.findOne({ docketNumber: s.docket }, { projection: { currentSvi: 1, currentBand: 1, latestAssessmentId: 1 } });
      const a = c?.latestAssessmentId ? await conn.db!.collection("assessments").findOne({ _id: c.latestAssessmentId }, { projection: { dimensions: 1 } }) : null;
      const dims = Object.values((a?.dimensions ?? {}) as Record<string, { score?: number }>).filter((d) => (d?.score ?? 0) > 0).length;
      console.log(`${s.docket}: ${sent} messages, ${windows} voice windows, SVI ${c?.currentSvi ?? "–"}, band ${c?.currentBand ?? "–"}, ${dims} of 8 dimensions above 0`);
    }
  } finally {
    await conn.close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

/**
 * Pure helpers for the case page's voice and emotion analysis section (Hasini, 4 Dec 2026).
 * No React, no fetch, no clock: numbers in, numbers out, so they are unit-tested.
 *
 * Nothing here makes up a score. Every value is read from stored voice windows, the latest
 * assessment or the scoring config; the only thresholds are the scoring code's own
 * (DEVIATION_Z, MIN_EMOTION_CONFIDENCE) and the config's band thresholds.
 */
import { DEVIATION_Z, MIN_EMOTION_CONFIDENCE } from "@/core/scoring/voice";

export { DEVIATION_Z, MIN_EMOTION_CONFIDENCE };

/** The eight SVI dimensions, in the order the radar and lists draw them. */
export const DIMENSIONS = [
  "ACUTE_STRESS",
  "SEVERE_TRAUMA",
  "FEAR_ANXIETY",
  "DEPRESSION",
  "SUICIDAL_IDEATION",
  "INTIMIDATION",
  "SOCIAL_ISOLATION",
  "EXTREME_VULNERABILITY",
] as const;
export type DimensionKey = (typeof DIMENSIONS)[number];

/** Emotions the voice model and the fusion produce (core/scoring/voice.ts), without "other". */
export const EMOTIONS = ["fear", "sadness", "anger", "neutral", "flat", "happy"] as const;
/** Emotions that count as distress for the timeline's height. */
const DISTRESS_EMOTIONS = new Set(["fear", "sadness", "anger", "flat"]);
/** Sounds that count as distress on the speech strip (LONG_SILENCE is a pause, not distress). */
const DISTRESS_EVENTS = new Set(["CRYING", "SOBBING", "SIGH", "SHARP_BREATH"]);

export interface Emo {
  label: string;
  confidence: number;
  distribution?: Record<string, number> | null;
}
export interface VoiceWin {
  windowIndex: number;
  startMs: number;
  endMs: number;
  pauses: { count: number; meanMs: number; maxMs: number; silenceRatio: number };
  pitch: { meanHz: number; stdHz: number; rangeHz?: number } | null;
  speechRateWpm: number | null;
  voiceQuality: { jitter: number | null; shimmer: number | null } | null;
  events: { type: string; startMs?: number; endMs?: number; confidence: number }[];
  emotion: Emo | null;
  fusedEmotion: Emo | null;
  /** z-scores against the caller's own baseline; null until the baseline is set */
  baselineDeviation: { pitchStdZ?: number | null; speechRateZ?: number | null; silenceRatioZ?: number | null; energyZ?: number | null } | null;
}
export interface VoiceBaseline {
  speechRateWpm: number | null;
  pitchMeanHz: number | null;
  pitchStdHz: number | null;
  silenceRatio: number | null;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const finite = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x);
export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** A deviation counts once it passes DEVIATION_Z either way, as in core/scoring/voice.ts. */
export const deviates = (z: number | null | undefined) => finite(z) && Math.abs(z) >= DEVIATION_Z;

/** Events per minute of audio; null when there is no audio. */
export function perMinute(count: number, ms: number): number | null {
  if (!(ms > 0)) return null;
  return Math.round((count / (ms / 60_000)) * 10) / 10;
}

/** Audio covered by the windows, in ms (windows do not overlap). */
export const audioMs = (ws: VoiceWin[]) => ws.reduce((s, w) => s + Math.max(0, w.endMs - w.startMs), 0);

/** "m:ss" from milliseconds. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The emotion a window is coloured by: the fused one, else the voice one. */
export const windowEmotion = (w: VoiceWin): Emo | null => w.fusedEmotion ?? w.emotion ?? null;

/**
 * Speech strip colour of one window:
 * - "danger": a distress sound, or a fear/sadness emotion the model is sure enough of;
 * - "pause": a long silence, or many more pauses than at the start (silence z past DEVIATION_Z);
 * - "normal": anything else.
 */
export function barTone(w: VoiceWin): "danger" | "pause" | "normal" {
  const sure = (c: number) => c >= MIN_EMOTION_CONFIDENCE;
  if (w.events.some((e) => DISTRESS_EVENTS.has(e.type) && sure(e.confidence))) return "danger";
  const emo = windowEmotion(w);
  if (emo && (emo.label === "fear" || emo.label === "sadness") && sure(emo.confidence)) return "danger";
  const z = w.baselineDeviation?.silenceRatioZ;
  if (w.events.some((e) => e.type === "LONG_SILENCE" && sure(e.confidence)) || (finite(z) && z >= DEVIATION_Z)) return "pause";
  return "normal";
}

/** The most recent z-score for one baseline key, or null. */
export function latestZ(ws: VoiceWin[], key: "pitchStdZ" | "speechRateZ" | "silenceRatioZ" | "energyZ"): number | null {
  for (let i = ws.length - 1; i >= 0; i--) {
    const z = ws[i]!.baselineDeviation?.[key];
    if (finite(z)) return z;
  }
  return null;
}

export interface VoiceCards {
  rate: { wpm: number | null; baselineWpm: number | null; z: number | null };
  pauses: { perMinute: number | null; meanMs: number | null; z: number | null };
  pitch: { meanHz: number | null; stdHz: number | null; baselineStdHz: number | null; z: number | null };
  steadiness: { jitterPct: number | null; shimmerPct: number | null };
}

const round1 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);
const round2 = (x: number | null) => (x === null ? null : Math.round(x * 100) / 100);

/** The four cards under the strip, from the stored windows and the caller's own baseline. */
export function voiceCards(ws: VoiceWin[], baseline: VoiceBaseline | null): VoiceCards {
  const pauseCount = ws.reduce((s, w) => s + w.pauses.count, 0);
  const pauseMs = ws.reduce((s, w) => s + w.pauses.count * w.pauses.meanMs, 0);
  const jit = ws.map((w) => w.voiceQuality?.jitter).filter(finite);
  const shim = ws.map((w) => w.voiceQuality?.shimmer).filter(finite);
  const jm = mean(jit);
  const sm = mean(shim);
  return {
    rate: { wpm: round1(mean(ws.map((w) => w.speechRateWpm).filter(finite))), baselineWpm: round1(baseline?.speechRateWpm ?? null), z: latestZ(ws, "speechRateZ") },
    pauses: { perMinute: perMinute(pauseCount, audioMs(ws)), meanMs: pauseCount ? Math.round(pauseMs / pauseCount) : null, z: latestZ(ws, "silenceRatioZ") },
    pitch: {
      meanHz: round1(mean(ws.map((w) => w.pitch?.meanHz).filter(finite))),
      stdHz: round1(mean(ws.map((w) => w.pitch?.stdHz).filter(finite))),
      baselineStdHz: round1(baseline?.pitchStdHz ?? null),
      z: latestZ(ws, "pitchStdZ"),
    },
    // Praat's local jitter and shimmer are fractions; shown as percentages.
    steadiness: { jitterPct: jm === null ? null : round2(jm * 100), shimmerPct: sm === null ? null : round2(sm * 100) },
  };
}

/** Share of each emotion across the windows (fused, else voice), over EMOTIONS; sums to 1 when any. */
export function emotionMix(ws: VoiceWin[]): Record<(typeof EMOTIONS)[number], number> {
  const total = Object.fromEntries(EMOTIONS.map((e) => [e, 0])) as Record<(typeof EMOTIONS)[number], number>;
  let n = 0;
  for (const w of ws) {
    const e = windowEmotion(w);
    if (!e) continue;
    const dist = e.distribution && Object.keys(e.distribution).length ? e.distribution : { [e.label]: 1 };
    const known = Object.entries(dist).filter(([k, v]) => (EMOTIONS as readonly string[]).includes(k) && finite(v) && v > 0);
    const sum = known.reduce((s, [, v]) => s + v, 0);
    if (!sum) continue;
    for (const [k, v] of known) total[k as (typeof EMOTIONS)[number]] += v / sum;
    n++;
  }
  if (n) for (const k of EMOTIONS) total[k] = Math.round((total[k] / n) * 100) / 100;
  return total;
}

/** Timeline bar height (0–1): how much of the window's emotion is distress (fear, sadness, anger, flat). */
export function emotionIntensity(w: VoiceWin): number {
  const e = windowEmotion(w);
  if (!e) return 0;
  if (e.distribution && Object.keys(e.distribution).length) {
    const all = Object.values(e.distribution).filter(finite).reduce((s, v) => s + v, 0);
    if (!all) return 0;
    const distress = Object.entries(e.distribution)
      .filter(([k, v]) => DISTRESS_EMOTIONS.has(k) && finite(v))
      .reduce((s, [, v]) => s + v, 0);
    return Math.round(clamp(distress / all, 0, 1) * 100) / 100;
  }
  return DISTRESS_EMOTIONS.has(e.label) ? Math.round(clamp(e.confidence, 0, 1) * 100) / 100 : 0;
}

/** Index of the strongest window, if any reaches MIN_EMOTION_CONFIDENCE; else null. */
export function peakIndex(intensities: number[]): number | null {
  let best = -1;
  for (let i = 0; i < intensities.length; i++) if (best < 0 || intensities[i]! > intensities[best]!) best = i;
  return best >= 0 && intensities[best]! >= MIN_EMOTION_CONFIDENCE ? best : null;
}

/** The dimension of the voice indicator nearest to a moment, within maxGapMs; null if none. */
export function nearestDimension(atMs: number, indicators: { dimension: string; startMs?: number | null }[], maxGapMs = 15_000): string | null {
  let best: { d: string; gap: number } | null = null;
  for (const i of indicators) {
    if (!finite(i.startMs)) continue;
    const gap = Math.abs(i.startMs - atMs);
    if (gap <= maxGapMs && (!best || gap < best.gap)) best = { d: i.dimension, gap };
  }
  return best?.d ?? null;
}

// --- gauge (semicircle, 0 on the left, 100 on the right) ---------------------------------

/** Angle in degrees for a value on the semicircle: 0 → 180°, 100 → 0°. */
export const gaugeAngle = (v: number) => 180 - (clamp(v, 0, 100) / 100) * 180;

/** Point on the gauge circle for a value (SVG y grows downwards). */
export function gaugePoint(v: number, r: number, cx: number, cy: number): { x: number; y: number } {
  const a = (gaugeAngle(v) * Math.PI) / 180;
  return { x: Math.round((cx + r * Math.cos(a)) * 100) / 100, y: Math.round((cy - r * Math.sin(a)) * 100) / 100 };
}

/** SVG arc path along the gauge from one value to another. */
export function gaugeArc(from: number, to: number, r: number, cx: number, cy: number): string {
  const a = gaugePoint(from, r, cx, cy);
  const b = gaugePoint(to, r, cx, cy);
  return `M ${a.x} ${a.y} A ${r} ${r} 0 0 1 ${b.x} ${b.y}`;
}

/** The four band ranges from the config's thresholds. */
export function bandSegments(t: { moderate: number; high: number; critical: number }) {
  return [
    { band: "LOW", from: 0, to: t.moderate },
    { band: "MODERATE", from: t.moderate, to: t.high },
    { band: "HIGH", from: t.high, to: t.critical },
    { band: "CRITICAL", from: t.critical, to: 100 },
  ] as const;
}

// --- radar ------------------------------------------------------------------------------

/** Radar vertex for value v (0–1) on axis i of n, starting at the top and going clockwise. */
export function radarPoint(i: number, n: number, v: number, r: number, cx: number, cy: number): { x: number; y: number } {
  const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
  const k = clamp(v, 0, 1) * r;
  return { x: Math.round((cx + k * Math.cos(a)) * 100) / 100, y: Math.round((cy + k * Math.sin(a)) * 100) / 100 };
}

/** The radar polygon's points attribute. */
export const radarPolygon = (values: number[], r: number, cx: number, cy: number) =>
  values.map((v, i) => radarPoint(i, values.length, v, r, cx, cy)).map((p) => `${p.x},${p.y}`).join(" ");

/**
 * Voice and emotion analysis section (Hasini, 4 Dec 2026): the pure chart helpers.
 * Per-minute rates, gauge angle, bar colouring, cards, emotion mix and radar points. Synthetic numbers only.
 */
import { describe, expect, it } from "vitest";
import {
  audioMs,
  bandSegments,
  barTone,
  clock,
  DEVIATION_Z,
  deviates,
  emotionIntensity,
  emotionMix,
  gaugeAngle,
  gaugeArc,
  gaugePoint,
  nearestDimension,
  peakIndex,
  perMinute,
  radarPoint,
  voiceCards,
  type VoiceWin,
} from "@/components/staff/voice-analysis/charts";

const win = (over: Partial<VoiceWin> = {}): VoiceWin => ({
  windowIndex: 0,
  startMs: 0,
  endMs: 10_000,
  pauses: { count: 2, meanMs: 500, maxMs: 700, silenceRatio: 0.1 },
  pitch: { meanHz: 200, stdHz: 20 },
  speechRateWpm: 120,
  voiceQuality: { jitter: 0.01, shimmer: 0.04 },
  events: [],
  emotion: null,
  fusedEmotion: null,
  baselineDeviation: null,
  ...over,
});

describe("per-minute rates and times", () => {
  it("counts per minute of audio, null without audio", () => {
    expect(perMinute(6, 60_000)).toBe(6);
    expect(perMinute(3, 30_000)).toBe(6);
    expect(perMinute(1, 45_000)).toBe(1.3);
    expect(perMinute(4, 0)).toBeNull();
  });
  it("adds window lengths and prints m:ss", () => {
    expect(audioMs([win(), win({ startMs: 10_000, endMs: 25_000 })])).toBe(25_000);
    expect(clock(0)).toBe("0:00");
    expect(clock(65_400)).toBe("1:05");
  });
});

describe("speech strip colouring", () => {
  it("distress sounds and sure fear or sadness are danger", () => {
    expect(barTone(win({ events: [{ type: "SOBBING", confidence: 0.8 }] }))).toBe("danger");
    expect(barTone(win({ fusedEmotion: { label: "fear", confidence: 0.6 } }))).toBe("danger");
    expect(barTone(win({ emotion: { label: "sadness", confidence: 0.5 } }))).toBe("danger");
  });
  it("unsure signals are not danger", () => {
    expect(barTone(win({ events: [{ type: "CRYING", confidence: 0.2 }] }))).toBe("normal");
    expect(barTone(win({ fusedEmotion: { label: "fear", confidence: 0.3 } }))).toBe("normal");
    expect(barTone(win({ fusedEmotion: { label: "anger", confidence: 0.9 } }))).toBe("normal");
  });
  it("the fused emotion wins over the voice emotion", () => {
    expect(barTone(win({ emotion: { label: "fear", confidence: 0.9 }, fusedEmotion: { label: "neutral", confidence: 0.7 } }))).toBe("normal");
  });
  it("long silences and many more pauses than at the start are grey", () => {
    expect(barTone(win({ events: [{ type: "LONG_SILENCE", confidence: 0.9 }] }))).toBe("pause");
    expect(barTone(win({ baselineDeviation: { silenceRatioZ: DEVIATION_Z } }))).toBe("pause");
    expect(barTone(win({ baselineDeviation: { silenceRatioZ: DEVIATION_Z - 0.1 } }))).toBe("normal");
    expect(barTone(win({ baselineDeviation: { silenceRatioZ: -3 } }))).toBe("normal");
  });
});

describe("cards", () => {
  it("averages the windows and compares with the caller's own baseline", () => {
    const ws = [
      win({ speechRateWpm: 100, voiceQuality: { jitter: 0.01, shimmer: 0.03 }, baselineDeviation: { speechRateZ: 0.2 } }),
      win({ startMs: 10_000, endMs: 20_000, speechRateWpm: 140, pauses: { count: 4, meanMs: 800, maxMs: 1500, silenceRatio: 0.3 }, voiceQuality: { jitter: 0.02, shimmer: 0.05 }, baselineDeviation: { speechRateZ: 1.8, pitchStdZ: null } }),
    ];
    const c = voiceCards(ws, { speechRateWpm: 110, pitchMeanHz: 190, pitchStdHz: 18, silenceRatio: 0.1 });
    expect(c.rate).toEqual({ wpm: 120, baselineWpm: 110, z: 1.8 });
    expect(c.pauses).toEqual({ perMinute: 18, meanMs: 700, z: null });
    expect(c.pitch).toMatchObject({ meanHz: 200, stdHz: 20, baselineStdHz: 18, z: null });
    expect(c.steadiness).toEqual({ jitterPct: 1.5, shimmerPct: 4 });
  });
  it("is empty without windows and without a baseline", () => {
    const c = voiceCards([], null);
    expect(c.rate).toEqual({ wpm: null, baselineWpm: null, z: null });
    expect(c.pauses.perMinute).toBeNull();
    expect(c.steadiness).toEqual({ jitterPct: null, shimmerPct: null });
  });
  it("warns only past DEVIATION_Z", () => {
    expect(deviates(DEVIATION_Z)).toBe(true);
    expect(deviates(-DEVIATION_Z - 0.5)).toBe(true);
    expect(deviates(DEVIATION_Z - 0.01)).toBe(false);
    expect(deviates(null)).toBe(false);
  });
});

describe("emotions", () => {
  it("mixes the windows' distributions over the six emotions", () => {
    const mix = emotionMix([
      win({ fusedEmotion: { label: "fear", confidence: 0.6, distribution: { fear: 0.6, neutral: 0.4 } } }),
      win({ emotion: { label: "sadness", confidence: 0.7 } }),
      win(),
    ]);
    expect(mix).toEqual({ fear: 0.3, sadness: 0.5, anger: 0, neutral: 0.2, flat: 0, happy: 0 });
  });
  it("intensity is the distress share; neutral and happy are calm", () => {
    expect(emotionIntensity(win({ fusedEmotion: { label: "fear", confidence: 0.5, distribution: { fear: 0.5, anger: 0.2, neutral: 0.3 } } }))).toBe(0.7);
    expect(emotionIntensity(win({ emotion: { label: "neutral", confidence: 0.9 } }))).toBe(0);
    expect(emotionIntensity(win({ emotion: { label: "flat", confidence: 0.45 } }))).toBe(0.45);
    expect(emotionIntensity(win())).toBe(0);
  });
  it("a peak needs MIN_EMOTION_CONFIDENCE", () => {
    expect(peakIndex([0.1, 0.7, 0.5])).toBe(1);
    expect(peakIndex([0.1, 0.2])).toBeNull();
    expect(peakIndex([])).toBeNull();
  });
  it("names the nearest voice indicator's dimension, never a made-up label", () => {
    const inds = [
      { dimension: "FEAR_ANXIETY", startMs: 20_000 },
      { dimension: "SEVERE_TRAUMA", startMs: 41_000 },
      { dimension: "DEPRESSION", startMs: null },
    ];
    expect(nearestDimension(38_000, inds)).toBe("SEVERE_TRAUMA");
    expect(nearestDimension(90_000, inds)).toBeNull();
  });
});

describe("gauge and radar geometry", () => {
  it("maps 0–100 onto the semicircle", () => {
    expect(gaugeAngle(0)).toBe(180);
    expect(gaugeAngle(50)).toBe(90);
    expect(gaugeAngle(100)).toBe(0);
    expect(gaugeAngle(-5)).toBe(180);
    expect(gaugeAngle(140)).toBe(0);
    expect(gaugePoint(0, 10, 50, 50)).toEqual({ x: 40, y: 50 });
    expect(gaugePoint(50, 10, 50, 50)).toEqual({ x: 50, y: 40 });
    expect(gaugeArc(0, 100, 10, 50, 50)).toBe("M 40 50 A 10 10 0 0 1 60 50");
  });
  it("band ranges come from the config's thresholds", () => {
    expect(bandSegments({ moderate: 25, high: 50, critical: 80 }).map((s) => [s.band, s.from, s.to])).toEqual([
      ["LOW", 0, 25],
      ["MODERATE", 25, 50],
      ["HIGH", 50, 80],
      ["CRITICAL", 80, 100],
    ]);
  });
  it("radar starts at the top and goes clockwise", () => {
    expect(radarPoint(0, 4, 1, 10, 50, 50)).toEqual({ x: 50, y: 40 });
    expect(radarPoint(1, 4, 0.5, 10, 50, 50)).toEqual({ x: 55, y: 50 });
    expect(radarPoint(2, 4, 2, 10, 50, 50)).toEqual({ x: 50, y: 60 });
  });
});

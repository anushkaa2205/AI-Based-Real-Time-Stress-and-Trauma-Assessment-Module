"use client";

/**
 * Panel 1: speech activity, one bar per voice window, and four cards comparing the call with the
 * caller's own baseline. Only stored features are shown; warning colour only past DEVIATION_Z.
 */
import { useTranslations } from "next-intl";
import { audioMs, barTone, clock, deviates, voiceCards, type VoiceBaseline, type VoiceWin } from "./charts";
import { TONE_FILL } from "./palette";

const dash = "–";
const fmt = (v: number | null | undefined, digits = 0) => (v === null || v === undefined ? dash : v.toFixed(digits));

function Card({ title, value, sub, z, testId }: { title: string; value: string; sub?: string; z: number | null; testId: string }) {
  const t = useTranslations("staff.voice");
  const warn = deviates(z);
  return (
    <div data-testid={testId} data-warn={warn ? "true" : "false"} className={`rounded-lg border p-3 ${warn ? "border-warn bg-warn-soft" : "border-line bg-surface"}`}>
      <div className="text-xs font-medium text-ink-3">{title}</div>
      <div className="num mt-1 text-base font-semibold text-ink">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-ink-2">{sub}</div>}
      {z !== null && <div className={`mt-1 text-xs ${warn ? "font-medium text-warn" : "text-ink-3"}`}>{warn ? t("deviated") : t("usual")}</div>}
    </div>
  );
}

export function SpeechStrip({ windows, baseline }: { windows: VoiceWin[]; baseline: VoiceBaseline | null }) {
  const t = useTranslations("staff.voice");
  const tones = windows.map(barTone);
  const cards = voiceCards(windows, baseline);
  const n = windows.length;
  const W = Math.max(240, n * 10);
  const H = 56;
  const bw = W / Math.max(1, n);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{t("activityTitle")}</h3>
        <div className="flex flex-wrap gap-3 text-xs text-ink-3">
          {(["normal", "danger", "pause"] as const).map((k) => (
            <span key={k} className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: TONE_FILL[k], opacity: k === "pause" ? 0.45 : 1 }} />
              {t(`legend_${k}`)}
            </span>
          ))}
        </div>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="h-14 w-full"
        role="img"
        data-testid="speech-strip"
        aria-label={t("activityAria", { n, danger: tones.filter((x) => x === "danger").length, pause: tones.filter((x) => x === "pause").length })}
      >
        {windows.map((w, i) => {
          // Height: how much of the window was speech (1 − silence), so pauses read as low bars.
          const h = Math.max(4, (H - 4) * (1 - Math.min(1, Math.max(0, w.pauses.silenceRatio))));
          const tone = tones[i]!;
          return (
            <rect key={w.windowIndex} x={i * bw + 1} y={H - h} width={Math.max(1, bw - 2)} height={h} rx="1.5" fill={TONE_FILL[tone]} fillOpacity={tone === "pause" ? 0.45 : tone === "normal" ? 0.8 : 1}>
              <title>{t("windowTitle", { start: clock(w.startMs), end: clock(w.endMs), wpm: fmt(w.speechRateWpm), pauses: w.pauses.count })}</title>
            </rect>
          );
        })}
      </svg>
      <div className="flex justify-between text-xs text-ink-3">
        <span>{clock(windows[0]?.startMs ?? 0)}</span>
        <span>{clock(windows.at(-1)?.endMs ?? audioMs(windows))}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="voice-cards">
        <Card
          testId="card-rate"
          title={t("rateTitle")}
          value={t("rateValue", { wpm: fmt(cards.rate.wpm) })}
          sub={cards.rate.baselineWpm !== null ? t("rateBaseline", { wpm: fmt(cards.rate.baselineWpm) }) : t("noBaselineShort")}
          z={cards.rate.z}
        />
        <Card
          testId="card-pauses"
          title={t("pausesTitle")}
          value={t("pausesValue", { n: fmt(cards.pauses.perMinute, 1) })}
          sub={t("pausesMean", { s: cards.pauses.meanMs === null ? dash : (cards.pauses.meanMs / 1000).toFixed(1) })}
          z={cards.pauses.z}
        />
        <Card testId="card-pitch" title={t("pitchTitle")} value={t("pitchValue", { hz: fmt(cards.pitch.meanHz) })} sub={t("pitchSpread", { hz: fmt(cards.pitch.stdHz) })} z={cards.pitch.z} />
        <Card
          testId="card-steadiness"
          title={t("steadinessTitle")}
          value={t("steadinessValue", { j: fmt(cards.steadiness.jitterPct, 2), s: fmt(cards.steadiness.shimmerPct, 2) })}
          sub={t("steadinessHint")}
          z={null}
        />
      </div>
    </div>
  );
}

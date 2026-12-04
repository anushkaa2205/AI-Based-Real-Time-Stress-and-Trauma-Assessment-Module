"use client";

/**
 * Panel 4: emotion over time, one bar per voice window; height is how much of the window's (fused)
 * emotion is distress, the peak in the danger colour. Labels are only start, peak time, end, and the
 * dimension of the voice warning sign nearest the peak, if there is one. No invented labels.
 */
import { useTranslations } from "next-intl";
import { useEnumLabel } from "../use-labels";
import { clock, emotionIntensity, MIN_EMOTION_CONFIDENCE, nearestDimension, peakIndex, windowEmotion, type VoiceWin } from "./charts";
import { TONE_FILL } from "./palette";

export function EmotionTimeline({ windows, voiceIndicators }: { windows: VoiceWin[]; voiceIndicators: { dimension: string; startMs?: number | null }[] }) {
  const t = useTranslations("staff.voice");
  const te = useTranslations("staff.enums.emotions");
  const e = useEnumLabel();
  const values = windows.map(emotionIntensity);
  const peak = peakIndex(values);
  const n = windows.length;
  const W = Math.max(240, n * 10);
  const H = 70;
  const bw = W / Math.max(1, n);
  const peakWin = peak !== null ? windows[peak]! : null;
  const near = peakWin ? nearestDimension(peakWin.startMs, voiceIndicators) : null;
  const emoLabel = (w: VoiceWin) => {
    const x = windowEmotion(w)?.label;
    return x ? (te.has(x) ? te(x) : x) : "–";
  };
  return (
    <div className="flex flex-col gap-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="h-20 w-full"
        role="img"
        data-testid="emotion-timeline"
        aria-label={t("timelineAria", { values: values.map((v) => `${Math.round(v * 100)}%`).join(", ") })}
      >
        <line x1="0" x2={W} y1={H - 1 - (H - 6) * MIN_EMOTION_CONFIDENCE} y2={H - 1 - (H - 6) * MIN_EMOTION_CONFIDENCE} stroke="currentColor" strokeOpacity="0.15" strokeDasharray="4 3" />
        {windows.map((w, i) => {
          const h = Math.max(2, (H - 6) * values[i]!);
          const strong = values[i]! >= MIN_EMOTION_CONFIDENCE;
          return (
            <rect key={w.windowIndex} x={i * bw + 1} y={H - 1 - h} width={Math.max(1, bw - 2)} height={h} rx="1.5" fill={strong ? TONE_FILL.danger : TONE_FILL.normal} fillOpacity={i === peak ? 1 : strong ? 0.7 : 0.35}>
              <title>{t("timelineBar", { time: clock(w.startMs), emotion: emoLabel(w), v: Math.round(values[i]! * 100) })}</title>
            </rect>
          );
        })}
      </svg>
      <div className="flex flex-wrap justify-between gap-2 text-xs text-ink-3">
        <span>
          {t("start")} {clock(windows[0]?.startMs ?? 0)}
        </span>
        <span className={peakWin ? "font-medium text-danger" : ""} data-testid="emotion-peak">
          {peakWin ? (near ? t("peakNear", { time: clock(peakWin.startMs), dimension: e("dimensions", near) }) : t("peakAt", { time: clock(peakWin.startMs) })) : t("noPeak")}
        </span>
        <span>
          {t("end")} {clock(windows.at(-1)?.endMs ?? 0)}
        </span>
      </div>
    </div>
  );
}

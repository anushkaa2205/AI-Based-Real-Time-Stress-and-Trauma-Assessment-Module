"use client";

/**
 * Panel 3: the latest assessment's eight dimension scores as a radar and a ranked list, and the
 * mix of emotions heard in the voice. Scores are the stored ones (0–1, shown as %); nothing is computed here.
 */
import { useTranslations } from "next-intl";
import { useEnumLabel } from "../use-labels";
import { DIMENSIONS, EMOTIONS, emotionMix, radarPoint, radarPolygon, type VoiceWin } from "./charts";
import { dimTint, EMO_FILL } from "./palette";

type Dims = Partial<Record<string, { score: number; contribution: number }>>;
const pct = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100);

export function DimensionRadar({ dimensions }: { dimensions: Dims }) {
  const t = useTranslations("staff.voice");
  const e = useEnumLabel();
  const values = DIMENSIONS.map((d) => dimensions[d]?.score ?? 0);
  const W = 440;
  const H = 250;
  const cx = W / 2;
  const cy = H / 2;
  const r = 82;
  const ranked = DIMENSIONS.map((d, i) => ({ d, v: values[i]! })).sort((a, b) => b.v - a.v);
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,440px)_1fr]">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mx-auto w-full max-w-[440px]"
        role="img"
        data-testid="dimension-radar"
        aria-label={t("radarAria", { values: DIMENSIONS.map((d, i) => `${e("dimensions", d)} ${pct(values[i]!)}%`).join(", ") })}
      >
        {[0.25, 0.5, 0.75, 1].map((k) => (
          <polygon key={k} points={radarPolygon(DIMENSIONS.map(() => k), r, cx, cy)} fill="none" stroke="var(--line)" />
        ))}
        {DIMENSIONS.map((d, i) => {
          const p = radarPoint(i, DIMENSIONS.length, 1, r, cx, cy);
          const l = radarPoint(i, DIMENSIONS.length, 1, r + 12, cx, cy);
          const anchor = l.x < cx - 4 ? "end" : l.x > cx + 4 ? "start" : "middle";
          const dy = l.y < cy - r ? -6 : l.y > cy + r ? 8 : 0;
          return (
            <g key={d}>
              <line x1={cx} y1={cy} x2={p.x} y2={p.y} stroke="var(--line)" />
              <text x={l.x} y={l.y + dy} fontSize="10" textAnchor={anchor} dominantBaseline="middle" fill="var(--ink-2)">
                {e("dimensions", d)} <tspan fill="var(--ink-3)">{pct(values[i]!)}%</tspan>
              </text>
            </g>
          );
        })}
        <polygon points={radarPolygon(values, r, cx, cy)} fill="var(--brand)" fillOpacity="0.18" stroke="var(--brand)" strokeWidth="2" strokeLinejoin="round" />
        {values.map((v, i) => {
          const p = radarPoint(i, DIMENSIONS.length, v, r, cx, cy);
          return <circle key={DIMENSIONS[i]} cx={p.x} cy={p.y} r="3" fill={dimTint(DIMENSIONS[i]!).solid} />;
        })}
      </svg>
      <ol className="flex flex-col gap-1.5" data-testid="dimension-ranked">
        {ranked.map(({ d, v }) => (
          <li key={d} className="text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-ink">{e("dimensions", d)}</span>
              <span className="num text-ink-2">{pct(v)}%</span>
            </div>
            <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full" style={{ width: `${pct(v)}%`, background: dimTint(d).solid }} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function EmotionMix({ windows }: { windows: VoiceWin[] }) {
  const t = useTranslations("staff.voice");
  const te = useTranslations("staff.enums.emotions");
  const mix = emotionMix(windows);
  const any = EMOTIONS.some((k) => mix[k] > 0);
  if (!any) return <p className="text-sm text-ink-3">{t("noMix")}</p>;
  const label = (k: string) => (te.has(k) ? te(k) : k);
  return (
    <div role="img" data-testid="emotion-mix" aria-label={t("mixAria", { values: EMOTIONS.map((k) => `${label(k)} ${pct(mix[k])}%`).join(", ") })} className="flex flex-col gap-1.5">
      {EMOTIONS.map((k) => (
        <div key={k} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-2 text-xs">
          <span className="text-ink-2">{label(k)}</span>
          <span className="h-2 overflow-hidden rounded-full bg-surface-2">
            <span className="block h-full rounded-full" style={{ width: `${pct(mix[k])}%`, background: EMO_FILL[k] }} />
          </span>
          <span className="num text-right text-ink-3">{pct(mix[k])}%</span>
        </div>
      ))}
    </div>
  );
}

"use client";

/**
 * Panel 5: the SVI on a semicircle, with the band ranges from the scoring config the assessment used,
 * each dimension's weight and contribution, and the reviewer's locked band if one is set.
 * The SVI and band are the stored ones (core/scoring); nothing is computed here.
 */
import { useTranslations } from "next-intl";
import { BandBadge } from "../band-badge";
import { useEnumLabel } from "../use-labels";
import { bandSegments, DIMENSIONS, gaugeArc, gaugePoint } from "./charts";
import { BAND_STROKE, dimTint } from "./palette";

export interface ScoringSettings {
  version: number;
  dimensionWeights: Partial<Record<string, number>>;
  bandThresholds: { moderate: number; high: number; critical: number };
}

export function SviGauge({
  svi,
  band,
  lockedBand,
  dimensions,
  scoring,
}: {
  svi: number | null;
  band: string | null;
  lockedBand: string | null;
  dimensions: Partial<Record<string, { score: number; contribution: number }>>;
  scoring: ScoringSettings;
}) {
  const t = useTranslations("staff.voice");
  const e = useEnumLabel();
  const W = 220;
  const cx = W / 2;
  const cy = 112;
  const r = 90;
  const th = scoring.bandThresholds;
  const v = svi ?? 0;
  const needle = gaugePoint(v, r - 14, cx, cy);
  const rows = DIMENSIONS.map((d) => ({ d, w: scoring.dimensionWeights[d] ?? 0, c: dimensions[d]?.contribution ?? 0 })).sort((a, b) => b.c - a.c || b.w - a.w);
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,240px)_1fr]">
      <div className="flex flex-col items-center gap-2">
        <svg
          viewBox={`0 0 ${W} ${cy + 12}`}
          className="w-full max-w-[240px]"
          role="img"
          data-testid="svi-semicircle"
          data-svi={svi ?? ""}
          aria-label={svi === null ? t("noScore") : t("gaugeAria", { svi, band: band ? e("bands", band) : "–" })}
        >
          {bandSegments(th).map((s) => (
            <path key={s.band} d={gaugeArc(s.from, s.to, r, cx, cy)} fill="none" stroke={BAND_STROKE[s.band]} strokeWidth="14" />
          ))}
          {svi !== null && (
            <>
              <line x1={cx} y1={cy} x2={needle.x} y2={needle.y} stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
              <circle cx={cx} cy={cy} r="5" fill="var(--ink)" />
            </>
          )}
          <text x={cx} y={cy - 26} textAnchor="middle" fontSize="28" fontWeight="700" fill="var(--ink)">
            {svi ?? "–"}
          </text>
          <text x={cx - r} y={cy + 11} textAnchor="middle" fontSize="9" fill="var(--ink-3)">
            0
          </text>
          <text x={cx + r} y={cy + 11} textAnchor="middle" fontSize="9" fill="var(--ink-3)">
            100
          </text>
        </svg>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <BandBadge band={band} />
          {lockedBand && (
            <span className="tag tag-brand" data-testid="gauge-locked">
              {t("lockedNote", { band: e("bands", lockedBand) })}
            </span>
          )}
        </div>
        <p className="text-center text-xs text-ink-3">{t("thresholdsNote", { m: th.moderate, h: th.high, c: th.critical, v: scoring.version })}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <h3 className="text-sm font-semibold text-ink">{t("contribTitle")}</h3>
        <table className="w-full text-sm" data-testid="svi-contributions">
          <thead>
            <tr className="text-left text-xs text-ink-3">
              <th className="py-1 font-medium">{t("colDimension")}</th>
              <th className="py-1 text-right font-medium">{t("colWeight")}</th>
              <th className="py-1 text-right font-medium">{t("colContribution")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ d, w, c }) => (
              <tr key={d} className="border-t border-line">
                <td className="py-1">
                  <span className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: dimTint(d).solid }} />
                  {e("dimensions", d)}
                </td>
                <td className="num py-1 text-right text-ink-2">{Math.round(w * 100)}%</td>
                <td className="num py-1 text-right text-ink">+{c.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

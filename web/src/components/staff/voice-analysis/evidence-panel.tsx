"use client";

/**
 * Panel 2: what the person said, with each warning sign's words highlighted in its dimension's colour,
 * and the top evidence beside it (label, dimension, confidence, the exact quote). Rendered as React
 * elements, never as HTML strings, so nothing the person wrote can become markup.
 */
import { useTranslations } from "next-intl";
import { useEnumLabel } from "../use-labels";
import { dimTint } from "./palette";

export interface EvidenceIndicator {
  id: string;
  dimension: string;
  confidence: number;
  negated: boolean;
  status: string;
  label: string | null;
  score: number;
  review?: { score?: number | null } | null;
  evidence: { type: string; messageId?: string; spanStart?: number; spanEnd?: number; quote?: string | null; startMs?: number | null };
}
export interface NarrativeMessage {
  id: string;
  sender: string;
  text: string;
}

type Span = { start: number; end: number; dim: string; negated: boolean };

function DimensionHighlighted({ text, spans }: { text: string; spans: Span[] }) {
  const e = useEnumLabel();
  const t = useTranslations("staff.case");
  const sorted = [...spans].filter((s) => s.end <= text.length && s.end > s.start).sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let pos = 0;
  for (const s of sorted) {
    if (s.start < pos) continue; // overlapping span: keep the first
    parts.push(text.slice(pos, s.start));
    const tint = dimTint(s.dim);
    parts.push(
      <mark
        key={`${s.start}-${s.dim}`}
        data-dimension={s.dim}
        title={`${e("dimensions", s.dim)}${s.negated ? ` (${t("negatedShort")})` : ""}`}
        className={s.negated ? "bg-surface-2 line-through decoration-ink-3" : "rounded-sm px-0.5 text-ink"}
        style={s.negated ? undefined : { background: tint.bg, boxShadow: `inset 0 -2px 0 ${tint.solid}` }}
      >
        {text.slice(s.start, s.end)}
      </mark>,
    );
    pos = s.end;
  }
  parts.push(text.slice(pos));
  return <>{parts}</>;
}

export function EvidencePanel({ messages, indicators, noShare }: { messages: NarrativeMessage[]; indicators: EvidenceIndicator[]; noShare: boolean }) {
  const t = useTranslations("staff.voice");
  const e = useEnumLabel();
  const active = indicators.filter((i) => i.status !== "REJECTED" && !i.negated);
  const spans = new Map<string, Span[]>();
  for (const i of indicators) {
    if (i.evidence.type !== "TEXT_SPAN" || !i.evidence.messageId || i.status === "REJECTED") continue;
    const list = spans.get(i.evidence.messageId) ?? [];
    list.push({ start: i.evidence.spanStart ?? 0, end: i.evidence.spanEnd ?? 0, dim: i.dimension, negated: i.negated });
    spans.set(i.evidence.messageId, list);
  }
  const said = messages.filter((m) => m.sender === "VICTIM" && m.text?.trim());
  const top = [...active].sort((a, b) => (b.review?.score ?? b.score) * b.confidence - (a.review?.score ?? a.score) * a.confidence).slice(0, 5);
  const dimsUsed = [...new Set(active.map((i) => i.dimension))];

  return (
    <div className="grid gap-4 lg:grid-cols-[1.3fr_0.7fr]" data-testid="voice-narrative">
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-ink">{t("narrativeTitle")}</h3>
        {noShare ? (
          <p className="text-sm text-ink-3">{t("notShared")}</p>
        ) : said.length === 0 ? (
          <p className="text-sm text-ink-3">{t("noNarrative")}</p>
        ) : (
          <div className="max-h-72 overflow-y-auto rounded-lg border border-line bg-surface p-3 text-[0.9375rem] leading-relaxed text-ink">
            {said.map((m) => (
              <p key={m.id} className="mb-2 last:mb-0">
                <DimensionHighlighted text={m.text} spans={spans.get(m.id) ?? []} />
              </p>
            ))}
          </div>
        )}
        {dimsUsed.length > 0 && !noShare && (
          <div className="flex flex-wrap gap-2 text-xs text-ink-2">
            {dimsUsed.map((d) => (
              <span key={d} className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: dimTint(d).solid }} />
                {e("dimensions", d)}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-ink">{t("evidenceTitle")}</h3>
        {top.length === 0 && <p className="text-sm text-ink-3">{noShare ? t("notShared") : t("noEvidence")}</p>}
        <ul className="flex flex-col gap-2">
          {top.map((i) => (
            <li key={i.id} className="rounded-lg border border-line p-2.5 text-sm" style={{ borderLeft: `3px solid ${dimTint(i.dimension).solid}` }} data-testid="voice-evidence">
              <div className="font-medium text-ink">{i.label ?? e("dimensions", i.dimension)}</div>
              <div className="text-xs text-ink-3">{t("evidenceMeta", { dimension: e("dimensions", i.dimension), c: i.confidence.toFixed(2) })}</div>
              {i.evidence.quote && <q className="mt-1 block text-[0.875rem] italic text-ink-2">{i.evidence.quote}</q>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

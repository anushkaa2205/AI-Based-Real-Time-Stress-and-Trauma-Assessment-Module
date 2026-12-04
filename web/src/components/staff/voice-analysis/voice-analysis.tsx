"use client";

/**
 * Voice and emotion analysis on the case page (Hasini, 4 Dec 2026). Five panels, laid out like the
 * design screenshots but showing only stored data:
 *  1. speech activity and four cards against the caller's own baseline (voice windows);
 *  2. what the person said, with warning-sign words highlighted, and the top evidence (indicators);
 *  3. the eight dimension scores (latest assessment) and the emotion mix in the voice;
 *  4. emotion over time (voice windows);
 *  5. the SVI gauge with the real band thresholds, weights and contributions (scoring config).
 * Voice panels need the person's voice-analysis consent; police and welfare never reach this page's
 * data (the APIs refuse them). Updates live on voice.window and assessment.updated.
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRealtime } from "@/components/realtime/realtime-provider";
import { useEnumLabel } from "../use-labels";
import { audioMs, clock, type VoiceBaseline, type VoiceWin } from "./charts";
import { DimensionRadar, EmotionMix } from "./dimension-radar";
import { EmotionTimeline } from "./emotion-timeline";
import { EvidencePanel, type EvidenceIndicator, type NarrativeMessage } from "./evidence-panel";
import { SpeechStrip } from "./speech-strip";
import { SviGauge, type ScoringSettings } from "./svi-gauge";

/** Channels that carry a live voice; any other channel may still send audio (e.g. the portal's Speak). */
const VOICE_CHANNELS = new Set(["VOICE_CALL", "IVRS", "OPERATOR_ASSISTED"]);

export interface VoiceAnalysisCase {
  docketNumber: string;
  svi: number | null;
  band: string | null;
  overrideLockedBand: string | null;
  consent: { textAnalysis: boolean; voiceAnalysis: boolean; shareWithCounsellor: boolean };
  interactions: { id: string; channel: string }[];
  latestAssessment: { dimensions?: Partial<Record<string, { score: number; contribution: number }>> } | null;
  scoring?: ScoringSettings;
}

type VoiceData = { interactionId: string; channel: string; windows: VoiceWin[]; baseline: VoiceBaseline | null; voiceIndicators: { dimension: string; startMs?: number | null }[] };

async function getJson<T>(url: string): Promise<T | null> {
  const r = await fetch(url, { cache: "no-store" }).catch(() => null);
  return r?.ok ? ((await r.json()) as T) : null;
}

function Panel({ title, children, testId }: { title: string; children: React.ReactNode; testId?: string }) {
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-4 first:border-t-0 first:pt-0" data-testid={testId}>
      <h3 className="section-title">{title}</h3>
      {children}
    </div>
  );
}

export function VoiceAnalysis({ c, indicators, messages, noShare }: { c: VoiceAnalysisCase; indicators: EvidenceIndicator[]; messages: NarrativeMessage[]; noShare: boolean }) {
  const t = useTranslations("staff.voice");
  const e = useEnumLabel();
  const [voice, setVoice] = useState<VoiceData | null>(null);
  const [loaded, setLoaded] = useState(false);
  const voiceOk = c.consent.voiceAnalysis;
  const ids = useMemo(() => c.interactions.map((i) => i.id), [c.interactions]);

  const load = useCallback(async () => {
    if (!voiceOk) return;
    const res = await Promise.all(ids.map((id) => getJson<{ items: VoiceWin[]; baseline?: VoiceBaseline | null }>(`/api/v1/staff/interactions/${id}/voice`)));
    // The most recent interaction that has voice windows.
    let pick = -1;
    for (let i = res.length - 1; i >= 0 && pick < 0; i--) if (res[i]?.items.length) pick = i;
    if (pick < 0) {
      setVoice(null);
      setLoaded(true);
      return;
    }
    const id = ids[pick]!;
    const ind = await getJson<{ items: EvidenceIndicator[] }>(`/api/v1/staff/interactions/${id}/indicators`);
    setVoice({
      interactionId: id,
      channel: c.interactions[pick]!.channel,
      windows: res[pick]!.items,
      baseline: res[pick]!.baseline ?? null,
      voiceIndicators: (ind?.items ?? []).filter((i) => i.status !== "REJECTED" && i.evidence.type === "ACOUSTIC_EVENT").map((i) => ({ dimension: i.dimension, startMs: i.evidence.startMs ?? null })),
    });
    setLoaded(true);
  }, [voiceOk, ids, c.interactions]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  const channels = useMemo(() => ids.map((id) => `private-interaction-${id}`), [ids]);
  useRealtime(channels, (env) => {
    if (env.event === "voice.window" || env.event === "assessment.updated") void load();
  });

  const dims = c.latestAssessment?.dimensions;
  const hasVoiceChannel = c.interactions.some((i) => VOICE_CHANNELS.has(i.channel));
  const windows = voice?.windows ?? [];
  const noBaseline = windows.length > 0 && !windows.some((w) => w.baselineDeviation);
  const hasVoice = !!voice && windows.length > 0;

  const voiceEmpty = !voiceOk ? (
    <p className="text-sm text-ink-2" data-testid="voice-no-consent">
      {t("noConsent")}
    </p>
  ) : !loaded ? (
    <div className="skeleton h-14 w-full" aria-busy="true" />
  ) : (
    <p className="text-sm text-ink-3" data-testid="voice-empty">
      {hasVoiceChannel ? t("noWindows") : t("textOnly")}
    </p>
  );

  return (
    <section className="card card-pad flex flex-col gap-4" data-testid="voice-analysis" aria-labelledby="voice-analysis-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="voice-analysis-title" className="section-title">
          {t("title")}
        </h2>
        {hasVoice && (
          <span className="text-xs text-ink-2" data-testid="voice-header">
            {t("header", { docket: c.docketNumber, length: clock(audioMs(windows)), channel: e("channels", voice!.channel) })}
          </span>
        )}
      </div>

      <Panel title={t("panelSpeech")} testId="voice-panel-speech">
        {hasVoice ? (
          <>
            {noBaseline && (
              <p className="text-xs text-ink-3" data-testid="voice-no-baseline">
                {t("noBaseline")}
              </p>
            )}
            <SpeechStrip windows={windows} baseline={voice!.baseline} />
          </>
        ) : (
          voiceEmpty
        )}
      </Panel>

      <Panel title={t("panelNarrative")}>
        <EvidencePanel messages={messages} indicators={indicators} noShare={noShare} />
      </Panel>

      <Panel title={t("panelProfile")}>
        {dims ? <DimensionRadar dimensions={dims} /> : <p className="text-sm text-ink-3">{c.consent.textAnalysis ? t("noScore") : t("textNoConsent")}</p>}
        {/* Voice-only parts appear only with voice data; the reason it is missing is said once, above. */}
        {hasVoice && (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-ink">{t("mixTitle")}</h3>
            <EmotionMix windows={windows} />
          </div>
        )}
      </Panel>

      {hasVoice && (
        <Panel title={t("panelTimeline")}>
          <EmotionTimeline windows={windows} voiceIndicators={voice!.voiceIndicators} />
        </Panel>
      )}

      {voiceOk && (
        <p className="text-xs text-ink-3" data-testid="voice-supporting">
          {t("supporting")}
        </p>
      )}

      <Panel title={t("panelGauge")} testId="voice-panel-gauge">
        {c.scoring && c.svi !== null ? (
          <SviGauge svi={c.svi} band={c.band} lockedBand={c.overrideLockedBand} dimensions={dims ?? {}} scoring={c.scoring} />
        ) : (
          <p className="text-sm text-ink-3">{t("noScore")}</p>
        )}
      </Panel>
    </section>
  );
}

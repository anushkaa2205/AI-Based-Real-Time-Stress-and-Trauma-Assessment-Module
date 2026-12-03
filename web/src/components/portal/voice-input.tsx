"use client";

/**
 * VoiceInput (plan §6.3; live captions since 4 Dec 2026): speaking into the same account box as Write.
 *
 * Choosing Speak opens the microphone at once. Two things then run side by side, both covered by the
 * "Speaking, and how you speak" consent (without it, Speak explains and the person writes):
 * 1. **Live captions** (`speech-captions.ts`): the browser's speech recognition, in the site language,
 *    never translated. Unconfirmed words show grey at the end of the box; confirmed words are added to
 *    the box for good.
 * 2. **Nivara's audio service**: the recorder sends 5-second pieces for the safety check and voice
 *    analysis (and the emergency options), as before. The audio is never stored.
 *
 * Fallback (Anushka, 4 Dec 2026): browser captions first; if the browser has none or they fail, the words
 * Nivara's own service hears in each piece are added to the box instead, a few seconds behind. Pieces
 * that began before the switch are skipped, so no words are added twice. If neither works, the page says
 * so plainly. Nothing already in the box is ever removed. Pause stops both; Done ends both and leaves the
 * text in the box for editing and Continue. The box is read-only only while listening.
 */
import { MicOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { LiveRecorder, type RecorderLabels } from "@/components/audio/live-recorder";
import type { PortalAudioReceipt } from "@/contracts/portal";
import { MAX_LIVE_CALL_MS } from "@/core/portal/limits";
import { usePortal } from "./portal-provider";
import { pieceAfterSwitch, recognitionCtor, useSpeechCaptions } from "./speech-captions";

type MicPermission = "granted" | "prompt" | "denied" | "unknown";
type Problem = "micRefused" | "unavailable" | "needsConsent" | "ended" | "busy" | null;
export type Listening = "off" | "listening" | "paused";
/** How spoken words reach the box: the browser's live captions, or Nivara's own chunk transcription */
type Method = "captions" | "chunks";

function useMicPermission(): MicPermission {
  const [state, setState] = useState<MicPermission>("unknown");
  useEffect(() => {
    let status: PermissionStatus | null = null;
    const update = () => status && setState(status.state as MicPermission);
    navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((s) => {
        status = s;
        update();
        s.addEventListener("change", update);
      })
      .catch(() => setState("unknown")); // some browsers cannot be asked; the browser will prompt anyway
    return () => status?.removeEventListener("change", update);
  }, []);
  return state;
}

export function VoiceInput({
  canTakeOver,
  onListeningChange,
  onInterim,
  onDone,
}: {
  canTakeOver: boolean;
  onListeningChange: (state: Listening) => void;
  /** Words not yet confirmed, shown grey at the end of the box ("" when none) */
  onInterim: (words: string) => void;
  onDone: () => void;
}) {
  const p = usePortal();
  const t = useTranslations("portal");
  const locale = useLocale();
  const permission = useMicPermission();
  const [problem, setProblem] = useState<Problem>(null);
  const [listening, setListening] = useState<Listening>("off");
  const [method, setMethod] = useState<Method>(() => (recognitionCtor() ? "captions" : "chunks"));
  const [switched, setSwitched] = useState(false);
  /** Captions were running and failed (so the chunk words follow); read by callbacks the recorder keeps */
  const switchedRef = useRef(false);
  const methodRef = useRef<Method>(method);
  const switchedAt = useRef(0);
  const failedPieces = useRef(0);
  const listeningRef = useRef<Listening>("off");

  const setState = useCallback(
    (s: Listening) => {
      listeningRef.current = s;
      setListening(s);
      onListeningChange(s);
    },
    [onListeningChange],
  );

  const toChunks = useCallback(() => {
    methodRef.current = "chunks";
    switchedAt.current = Date.now();
    setMethod("chunks");
  }, []);

  const captions = useSpeechCaptions({
    lang: locale,
    onFinal: p.appendSpoken,
    onInterim: (w) => methodRef.current === "captions" && onInterim(w),
    onFailed: (reason) => {
      // The browser cannot caption here: keep listening and let Nivara's own transcription take over.
      if (reason !== "unsupported") {
        switchedRef.current = true;
        setSwitched(true);
      }
      toChunks();
      if (listeningRef.current !== "off") onInterim(t("speak.listeningEmpty"));
    },
  });

  // Chunk fallback: a quiet "Listening…" at the end of the box while words are on their way.
  useEffect(() => {
    if (method === "chunks") onInterim(listening === "listening" ? t("speak.listeningEmpty") : "");
  }, [method, listening, onInterim, t]);

  if (!p.consent.voiceAnalysis) {
    return (
      <div className="flex items-start gap-3 rounded-xl bg-sand-soft px-4 py-3 text-sm leading-relaxed text-ink-2" data-testid="speak-needs-consent">
        <MicOff className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden />
        <p>{t("speak.needsConsent")}</p>
      </div>
    );
  }

  const labels: RecorderLabels = {
    speak: t("speak.start"),
    recording: t("speak.recording"),
    muted: t("speak.muted"),
    sending: t("speak.sending"),
    mute: t("speak.mute"),
    unmute: t("speak.unmute"),
    stop: t("speak.done"),
    cancel: t("speak.cancel"),
    level: t("speak.level"),
  };

  const problemText: Record<Exclude<Problem, null>, string> = {
    micRefused: permission === "denied" ? t("speak.micBlocked") : t("speak.micRefused"),
    unavailable: t("speak.unavailable"),
    needsConsent: t("speak.needsConsent"),
    ended: t("errors.INTERACTION_ENDED"),
    busy: t("speak.busy"),
  };

  async function claim(takeover = false): Promise<boolean> {
    setProblem(null);
    const code = await p.claimMic(takeover);
    if (code) {
      setProblem(code === "LINE_BUSY" ? "busy" : code === "INTERACTION_ENDED" ? "ended" : "unavailable");
      return false;
    }
    return true;
  }

  /** One piece's reply: the emergency options always; its words only in the chunk fallback. */
  function onPiece(r: PortalAudioReceipt, sentAt: number) {
    p.audioReply(r);
    if (methodRef.current !== "chunks") return;
    // Neither captions nor Nivara's transcription work: say so (the text already in the box stays).
    failedPieces.current = r.analysed || r.heard ? 0 : failedPieces.current + 1;
    if (failedPieces.current >= 2) setProblem("unavailable");
    if (r.heard && (!switchedRef.current || pieceAfterSwitch(sentAt, switchedAt.current))) p.appendSpoken(r.heard);
  }

  function end() {
    captions.stop(); // the last words on screen are kept: confirmed by the browser, or as shown
    if (methodRef.current === "chunks") onInterim(""); // captions clear their own grey words once kept
    setState("off");
  }

  return (
    <div className="flex flex-col items-start gap-3" data-testid="voice-input" data-method={method}>
      <LiveRecorder
        interactionId={p.currentId}
        labels={labels}
        maxTotalMs={MAX_LIVE_CALL_MS}
        autoStart
        keepGoingWhenUnanalysed
        beforeStart={() => claim()}
        onStarted={() => {
          failedPieces.current = 0;
          setState("listening");
          if (methodRef.current === "captions") captions.start();
        }}
        onMutedChange={(paused) => {
          setState(paused ? "paused" : "listening");
          if (methodRef.current !== "captions") return;
          if (paused) captions.pause();
          else captions.resume();
        }}
        send={async (form) => {
          const id = p.currentId();
          if (!id) return null;
          const sentAt = Date.now();
          const res = await fetch(`/api/portal/interactions/${id}/audio`, { method: "POST", body: form, credentials: "same-origin" }).catch(() => null);
          if (res && (res.status === 200 || res.status === 202)) {
            void res
              .clone()
              .json()
              .then((r: PortalAudioReceipt) => onPiece(r, sentAt))
              .catch(() => undefined);
          }
          return res;
        }}
        onEmergency={() => undefined}
        onStopping={() => {
          // Done: stop the captions now (the last pieces may take a moment to reach Nivara's service).
          if (methodRef.current === "captions") captions.stop();
        }}
        onFinished={async () => {
          end();
          onDone();
        }}
        onFallback={(reason) => {
          end();
          setProblem(reason);
        }}
      />

      <div className="flex w-full flex-col gap-1 text-xs leading-relaxed text-ink-3">
        <p className="font-medium text-ink-2" data-testid="speak-language-tip">
          {t("speak.languageTip")}
        </p>
        {method === "captions" ? (
          <p data-testid="captions-on">{t("speak.captionsOn")}</p>
        ) : switched ? (
          <p className="text-ink-2" role="status" data-testid="captions-stopped">
            {t("speak.captionsStopped")}
          </p>
        ) : (
          <p data-testid="captions-fallback">{t("speak.captionsFallback")}</p>
        )}
        {listening === "off" && !problem && (
          <p>
            {permission === "prompt" ? `${t("speak.micPrompt")} ` : permission === "denied" ? `${t("speak.micBlocked")} ` : ""}
            {t("speak.hint")}
          </p>
        )}
      </div>

      {problem && (
        <div className="flex w-full flex-col items-start gap-2">
          <p role="alert" className="w-full rounded-xl bg-sand-soft px-4 py-2.5 text-sm text-ink-2" data-testid="voice-problem">
            {problemText[problem]} {t("speak.textKept")}
          </p>
          {problem === "busy" && canTakeOver && (
            <button type="button" onClick={() => void claim(true)} className="btn btn-secondary btn-sm" data-testid="takeover">
              {t("speak.takeover")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

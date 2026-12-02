"use client";

/**
 * VoiceInput (plan §6.3, 2 Dec 2026): the Speak side of the composer. Three separate things are kept
 * apart: the voice permission (consent, given on step 1), the browser's microphone permission, and
 * the one live microphone line (claimed on the first Start). Start → Listening (level meter, timer,
 * Mute, Done, Cancel) → the heard words join the same timeline as written ones. Speech is sent in
 * 5-second pieces as the person talks; while they speak, the words heard so far are shown (the
 * transcription preview); audio is never stored (FR-VOI-09, audioRetention is always
 * false from the portal). Nothing about the assessment is shown (rule 1).
 */
import { MicOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { LiveRecorder, type RecorderLabels } from "@/components/audio/live-recorder";
import type { PortalAudioReceipt } from "@/contracts/portal";
import { MAX_LIVE_CALL_MS } from "@/core/portal/limits";
import { usePortal } from "./portal-provider";

type MicPermission = "granted" | "prompt" | "denied" | "unknown";
type Problem = "micRefused" | "unavailable" | "needsConsent" | "ended" | "busy" | null;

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

export function VoiceInput({ canTakeOver, onRecordingChange }: { canTakeOver: boolean; onRecordingChange: (recording: boolean) => void }) {
  const p = usePortal();
  const t = useTranslations("portal");
  const permission = useMicPermission();
  const [problem, setProblem] = useState<Problem>(null);
  const [cancelled, setCancelled] = useState(false);
  const [listening, setListening] = useState(false);
  const recordingChange = (v: boolean) => {
    setListening(v);
    onRecordingChange(v);
  };

  if (!p.consent.voiceAnalysis) {
    return (
      <div className="flex items-start gap-3 rounded-xl bg-sand-soft px-4 py-3 text-sm leading-relaxed text-ink-2" data-testid="speak-needs-consent">
        <MicOff className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden />
        <p>{t("speak.needsConsent")}</p>
      </div>
    );
  }
  const id = p.interactionId;
  if (!id) return null;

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
    setCancelled(false);
    const code = await p.claimMic(takeover);
    if (code) {
      if (code === "LINE_BUSY") setProblem("busy");
      else if (code === "INTERACTION_ENDED") setProblem("ended");
      return false;
    }
    recordingChange(true);
    return true;
  }

  return (
    <div className="flex flex-col items-start gap-3" data-testid="voice-input">
      <LiveRecorder
        interactionId={id}
        labels={labels}
        maxTotalMs={MAX_LIVE_CALL_MS}
        beforeStart={() => claim()}
        send={(form) => fetch(`/api/portal/interactions/${id}/audio`, { method: "POST", body: form, credentials: "same-origin" }).catch(() => null)}
        onReply={(r) => p.audioReply(r as PortalAudioReceipt)}
        onEmergency={() => undefined}
        onFinished={async () => {
          recordingChange(false);
          await p.finishAnswer();
        }}
        onCancelled={() => {
          recordingChange(false);
          p.cancelAnswer();
          setCancelled(true);
        }}
        onFallback={(reason) => {
          recordingChange(false);
          setProblem(reason);
        }}
      />
      {listening && p.liveHeard && (
        <p className="w-full rounded-xl bg-sage-soft px-3 py-2 text-sm leading-relaxed text-ink" aria-live="polite" data-testid="voice-live">
          <span className="mr-1.5 text-xs font-semibold text-ink-2">{t("speak.liveHeard")}</span>
          {p.liveHeard}
        </p>
      )}
      {problem ? (
        <div className="flex w-full flex-col items-start gap-2">
          <p role="alert" className="w-full rounded-xl bg-sand-soft px-4 py-2.5 text-sm text-ink-2" data-testid="voice-problem">
            {problemText[problem]}
          </p>
          {problem === "busy" && canTakeOver && (
            <button type="button" onClick={() => void claim(true)} className="btn btn-secondary btn-sm" data-testid="takeover">
              {t("speak.takeover")}
            </button>
          )}
        </div>
      ) : cancelled ? (
        <p className="text-sm text-ink-2" role="status" data-testid="voice-cancelled">
          {t("speak.cancelNote")}
        </p>
      ) : (
        !listening && <p className="max-w-lg text-xs leading-relaxed text-ink-3">
          {permission === "prompt" ? `${t("speak.micPrompt")} ` : permission === "denied" ? `${t("speak.micBlocked")} ` : ""}
          {t("speak.hint")}
        </p>
      )}
    </div>
  );
}

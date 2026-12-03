"use client";

/**
 * Live microphone recorder (task 7.1, FR-CH-03, C-TEC-04, NFR-REL-02), used by the portal's Speak
 * conversation (tasks M.12, N.7, P.7). It knows nothing about the module's API: the caller passes
 * `send`, which delivers one window (the portal relays it server-side with its own API key, so no key
 * ever reaches the browser) and returns the HTTP response; `onReply` receives each window's reply
 * (since Phase P it carries the person's own heard words for "We heard"). It shows nothing about the
 * assessment, only the emergency options (CLAUDE.md rule 1).
 *
 * Phase P, turn by turn: the person taps to speak, then Done. `windowIndex` and `startMs` continue
 * across turns, and `startMs` counts speech only (not the time spent reading a question), so the
 * three-minute cap is a cap on speech (`maxTotalMs`).
 *
 * Records in 5-second windows. Each window is a complete, separately decodable file
 * (the recorder is restarted every 5 s, because MediaRecorder timeslices after the
 * first are not playable on their own). Windows upload in order with retries.
 * A clear recording indicator is always visible, with Mute and Stop.
 * If the microphone is refused, voice consent is missing, the line is busy, or voice
 * analysis keeps failing, it stops and calls `onFallback`. Nothing about risk is shown
 * except the emergency options (CLAUDE.md rule 1).
 *
 * 2 Dec 2026 (portal redesign): `beforeStart` runs before the microphone is opened (the portal claims
 * the live line there); Cancel stops listening and drops the piece not yet sent (pieces already sent
 * have reached the helpline); a simple level meter shows while listening, and only then.
 */
import { Mic, MicOff, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { EmergencyPanel } from "@/contracts/interaction";

const WINDOW_MS = 5_000;
/** Bars in the waveform shown while listening */
const BARS = 28;
const RETRIES = [500, 1_500];
/** Two windows in a row that could not be analysed: switch to typing (NFR-REL-02). */
const MAX_UNANALYSED = 2;

interface AudioReply {
  analysed: boolean;
  showEmergencyPanel: boolean;
  emergency: EmergencyPanel | null;
}

/**
 * windowIndex and the speech clock must be unique across the whole interaction, not one recording.
 * Held in memory only (the conversation is too): a reload starts a new conversation anyway.
 */
const clocks = new Map<string, { next: number; spokenMs: number }>();
function clockFor(id: string) {
  let state = clocks.get(id);
  if (!state) {
    state = { next: 0, spokenMs: 0 };
    clocks.set(id, state);
  }
  const s = state;
  return {
    nextIndex: () => s.next++,
    /** Speech sent so far in this interaction, in ms */
    spokenMs: () => s.spokenMs,
    addSpoken: (ms: number) => {
      s.spokenMs += Math.max(0, ms);
    },
  };
}

function pickMime(): string {
  for (const m of ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm"]) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) return m;
  }
  return "";
}

export interface RecorderLabels {
  speak: string;
  recording: string;
  muted: string;
  sending: string;
  mute: string;
  unmute: string;
  stop: string;
  cancel: string;
  /** Accessible name of the level meter */
  level: string;
}

const ENGLISH: RecorderLabels = {
  speak: "Start speaking",
  recording: "Recording",
  muted: "Muted",
  sending: "Sending…",
  mute: "Mute",
  unmute: "Unmute",
  stop: "Stop",
  cancel: "Cancel",
  level: "Microphone level",
};

export function LiveRecorder({
  interactionId,
  send,
  onEmergency,
  onReply,
  onFinished,
  onFallback,
  onCancelled,
  beforeStart,
  labels = ENGLISH,
  maxTotalMs,
  autoStart,
  onStarted,
  onMutedChange,
  onStopping,
  keepGoingWhenUnanalysed,
}: {
  /**
   * Keeps window numbers and the speech clock unique across the turns of one interaction. A function is
   * read when recording starts (after `beforeStart`), for pages that start the interaction on the first Speak.
   */
  interactionId: string | (() => string | null);
  /** Delivers one window (fields `audio`, `windowIndex`, `startMs`); null on network failure. */
  send: (form: FormData) => Promise<Response | null>;
  onEmergency: (panel: EmergencyPanel) => void;
  /** Each window's reply as the relay sent it */
  onReply?: (reply: unknown) => void;
  onFinished: () => Promise<void>;
  onFallback: (reason: "micRefused" | "unavailable" | "needsConsent" | "ended" | "busy") => void;
  /** Shows Cancel: stops without finishing the answer (the unsent piece is dropped) */
  onCancelled?: () => void;
  /** Runs before the microphone opens; false stops the start (e.g. the line is busy) */
  beforeStart?: () => Promise<boolean>;
  labels?: RecorderLabels;
  /** Stops by itself once this much speech has been sent in the interaction (the portal caps it at three minutes). */
  maxTotalMs?: number;
  /** 4 Dec 2026: start listening as soon as it appears (the person already chose Speak) */
  autoStart?: boolean;
  /** 4 Dec 2026: recording has begun (the microphone is open) */
  onStarted?: () => void;
  /** 4 Dec 2026: Pause / Resume (the portal labels Mute as Pause) */
  onMutedChange?: (muted: boolean) => void;
  /** 4 Dec 2026: Done was pressed (the last pieces may still be on their way; `onFinished` follows) */
  onStopping?: () => void;
  /**
   * 4 Dec 2026: keep recording when windows cannot be analysed (the portal's live captions do not
   * depend on the analysis service); without it, two failed windows in a row stop the recorder.
   */
  keepGoingWhenUnanalysed?: boolean;
}) {
  const t = (k: keyof RecorderLabels) => labels[k];
  const [phase, setPhase] = useState<"idle" | "recording" | "finishing">("idle");
  const [muted, setMuted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  /** Recent loudness levels (0–1), oldest first, for the waveform */
  const [levels, setLevels] = useState<number[]>([]);

  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const running = useRef(false);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const unanalysed = useRef(0);
  const clock = useRef<ReturnType<typeof clockFor> | null>(null);
  const timers = useRef<number[]>([]);
  /** Cancel: the window being recorded is not sent */
  const discard = useRef(false);
  const meter = useRef<{ ctx: AudioContext; raf: number } | null>(null);

  useEffect(
    () => () => {
      running.current = false;
      timers.current.forEach((x) => clearTimeout(x));
      if (meter.current) {
        cancelAnimationFrame(meter.current.raf);
        void meter.current.ctx.close().catch(() => undefined);
        meter.current = null;
      }
      stream.current?.getTracks().forEach((tr) => tr.stop());
    },
    [],
  );

  // 4 Dec 2026: the person already chose Speak, so listening starts at once (still inside their tap).
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    autoStarted.current = true;
    void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  function stopMeter() {
    if (meter.current) {
      cancelAnimationFrame(meter.current.raf);
      void meter.current.ctx.close().catch(() => undefined);
      meter.current = null;
    }
    setLevels([]);
  }

  /** A rough loudness level (0–1) while listening, for the meter. Nothing is kept or sent. */
  function startMeter(s: MediaStream) {
    try {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(s).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      let last = 0;
      const tick = (now: number) => {
        if (!meter.current) return;
        if (now - last > 90) {
          last = now;
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (const v of data) sum += ((v - 128) / 128) ** 2;
          const v = Math.min(1, Math.sqrt(sum / data.length) * 4);
          setLevels((l) => [...l.slice(-(BARS - 1)), v]);
        }
        meter.current.raf = requestAnimationFrame(tick);
      };
      meter.current = { ctx, raf: requestAnimationFrame(tick) };
    } catch {
      meter.current = null; // no meter in this browser; recording still works
    }
  }

  function release() {
    running.current = false;
    timers.current.forEach((x) => clearTimeout(x));
    timers.current = [];
    stopMeter();
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
  }

  async function upload(blob: Blob, windowIndex: number, startMs: number): Promise<void> {
    const form = new FormData();
    form.append("audio", blob, `w${windowIndex}.webm`);
    form.append("windowIndex", String(windowIndex));
    form.append("startMs", String(startMs));
    for (let attempt = 0; ; attempt++) {
      const res = await send(form).catch(() => null);
      if (res?.status === 202 || res?.status === 200) {
        const r = (await res.json()) as AudioReply;
        onReply?.(r);
        if (r.showEmergencyPanel && r.emergency) onEmergency(r.emergency);
        unanalysed.current = r.analysed ? 0 : unanalysed.current + 1;
        if (unanalysed.current >= MAX_UNANALYSED && !keepGoingWhenUnanalysed) {
          release();
          setPhase("idle");
          onFallback("unavailable");
        }
        return;
      }
      if (res?.status === 409) {
        const code = ((await res.json().catch(() => null)) as { code?: string } | null)?.code;
        release();
        setPhase("idle");
        onFallback(code === "INTERACTION_ENDED" ? "ended" : code === "LINE_BUSY" ? "busy" : "needsConsent");
        return;
      }
      if (attempt >= RETRIES.length || (res && res.status >= 400 && res.status < 500 && res.status !== 429)) {
        unanalysed.current += 1;
        if (unanalysed.current >= MAX_UNANALYSED && !keepGoingWhenUnanalysed) {
          release();
          setPhase("idle");
          onFallback("unavailable");
        }
        return;
      }
      await new Promise((r) => setTimeout(r, RETRIES[attempt]));
    }
  }

  function recordWindow(mime: string) {
    if (!running.current || !stream.current) return;
    const rec = new MediaRecorder(stream.current, mime ? { mimeType: mime } : undefined);
    recorder.current = rec;
    const parts: Blob[] = [];
    const startMs = clock.current!.spokenMs();
    const began = Date.now();
    rec.ondataavailable = (e) => {
      if (e.data.size) parts.push(e.data);
    };
    rec.onstop = () => {
      clock.current!.addSpoken(Math.min(WINDOW_MS, Date.now() - began));
      const blob = new Blob(parts, { type: rec.mimeType || mime || "audio/webm" });
      if (blob.size > 0 && !discard.current) {
        const idx = clock.current!.nextIndex();
        queue.current = queue.current.then(() => upload(blob, idx, startMs)); // in order
      }
      if (running.current) recordWindow(mime); // next window straight away
    };
    rec.start();
    timers.current.push(window.setTimeout(() => rec.state === "recording" && rec.stop(), WINDOW_MS));
  }

  async function start() {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onFallback("micRefused");
      return;
    }
    if (beforeStart && !(await beforeStart())) return;
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch {
      onFallback("micRefused"); // refused or no microphone: switch to text (C-TEC-04)
      return;
    }
    const id = typeof interactionId === "function" ? interactionId() : interactionId;
    if (!id) {
      stream.current.getTracks().forEach((tr) => tr.stop());
      stream.current = null;
      onFallback("unavailable");
      return;
    }
    clock.current = clockFor(id);
    if (maxTotalMs && clock.current.spokenMs() >= maxTotalMs) {
      stream.current.getTracks().forEach((tr) => tr.stop());
      stream.current = null;
      onFallback("ended");
      return;
    }
    unanalysed.current = 0;
    discard.current = false;
    running.current = true;
    startMeter(stream.current);
    const before = clock.current.spokenMs();
    setElapsed(Math.floor(before / 1000));
    setPhase("recording");
    setMuted(false);
    onStarted?.();
    const t0 = Date.now();
    const tick = () => {
      if (!running.current) return;
      const total = before + (Date.now() - t0);
      setElapsed(Math.floor(total / 1000));
      if (maxTotalMs && total >= maxTotalMs) {
        void stop();
        return;
      }
      timers.current.push(window.setTimeout(tick, 1000));
    };
    tick();
    recordWindow(pickMime());
  }

  function toggleMute() {
    const next = !muted;
    stream.current?.getAudioTracks().forEach((tr) => (tr.enabled = !next));
    setMuted(next);
    onMutedChange?.(next);
  }

  async function stop() {
    onStopping?.();
    setPhase("finishing");
    running.current = false;
    const rec = recorder.current;
    if (rec && rec.state === "recording") {
      await new Promise<void>((resolve) => {
        rec.addEventListener("stop", () => resolve(), { once: true });
        rec.stop();
      });
    }
    release();
    await queue.current; // every window is analysed before moving on
    await onFinished();
    setPhase("idle");
  }

  async function cancel() {
    setPhase("finishing");
    discard.current = true;
    running.current = false;
    const rec = recorder.current;
    if (rec && rec.state === "recording") {
      await new Promise<void>((resolve) => {
        rec.addEventListener("stop", () => resolve(), { once: true });
        rec.stop();
      });
    }
    release();
    await queue.current; // pieces already sent finish arriving
    discard.current = false;
    setPhase("idle");
    onCancelled?.();
  }

  if (phase === "idle") {
    return (
      <button type="button" onClick={start} className="btn btn-primary h-10 min-h-10 rounded-full px-5" data-testid="voice-start">
        <Mic className="size-4" aria-hidden /> {t("speak")}
      </button>
    );
  }

  const mm = Math.floor(elapsed / 60);
  const ss = String(elapsed % 60).padStart(2, "0");
  const level = levels.at(-1) ?? 0;
  const bars = Array.from({ length: BARS }, (_, i) => levels[levels.length - BARS + i] ?? 0);
  return (
    <div className="flex w-full flex-col gap-3" data-testid="voice-recorder">
      <div className="flex items-center gap-3">
        <span className={`grid size-10 shrink-0 place-items-center rounded-full ${muted ? "bg-surface-2 text-ink-3" : "listening bg-brand text-white"}`} aria-hidden>
          {muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
        </span>
        <span
          role="meter"
          aria-label={t("level")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(level * 100)}
          className="flex h-8 min-w-0 flex-1 items-center gap-[3px]"
          data-testid="voice-level"
        >
          {bars.map((v, i) => (
            <span key={i} className={`w-1 flex-1 rounded-full transition-[height] duration-100 ${muted || phase !== "recording" ? "bg-line" : "bg-brand/70"}`} style={{ height: `${Math.max(10, Math.min(100, v * 130))}%` }} />
          ))}
        </span>
        <p role="status" aria-live="polite" className="flex shrink-0 flex-col items-end leading-tight">
          <span className="text-xs font-semibold text-ink">{phase === "finishing" ? t("sending") : muted ? t("muted") : t("recording")}</span>
          <span className="num text-sm text-ink-2">
            {mm}:{ss}
            {maxTotalMs ? <span className="text-xs text-ink-3"> / {Math.floor(maxTotalMs / 60_000)}:00</span> : null}
          </span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={stop} disabled={phase !== "recording"} className="btn btn-primary h-9 min-h-9 rounded-full px-4" data-testid="voice-stop">
          <Square className="size-3.5" aria-hidden /> {t("stop")}
        </button>
        <button type="button" onClick={toggleMute} disabled={phase !== "recording"} className="btn btn-secondary h-9 min-h-9 rounded-full px-4">
          {muted ? <Mic className="size-4" aria-hidden /> : <MicOff className="size-4" aria-hidden />} {muted ? t("unmute") : t("mute")}
        </button>
        {onCancelled && (
          <button type="button" onClick={cancel} disabled={phase !== "recording"} className="btn btn-quiet h-9 min-h-9 rounded-full px-3" data-testid="voice-cancel">
            {t("cancel")}
          </button>
        )}
      </div>
    </div>
  );
}

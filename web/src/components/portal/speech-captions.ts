"use client";

/**
 * Live captions for Speak (4 Dec 2026, NIVARA_FLOW_AND_UI_PLAN.md §6.3): the browser's own speech
 * recognition turns speech into text as the person talks, in the site language, **never translated**.
 * Depending on the browser, device and settings, the audio may be processed by an outside provider:
 * the "Speaking, and how you speak" consent says so, and captions run only with it.
 *
 * Rules (Anushka, 4 Dec 2026):
 * - Confirmed words are committed to the account box once and never removed; unconfirmed words show
 *   grey while the person is speaking.
 * - What the person saw is what they keep: when they pause or press Done, the browser gets a moment
 *   (SETTLE_MS) to confirm the last words; whatever is still unconfirmed then is added as shown. Some
 *   browsers never confirm the words of a session that is stopped, which used to leave the box empty.
 * - Results are tracked per recognition session (`resultIndex`), so a restart never commits a word twice.
 * - The browser ends sessions on its own (silence, time limits): while listening, a new one starts.
 * - A language change stops the session and starts a new one in the new language; the text stays.
 * - If recognition is missing or fails for good, `onFailed` tells the page to fall back to Nivara's own
 *   chunk-based transcription.
 */
import { useCallback, useEffect, useRef, useState } from "react";

/** The site language → the recognition language (Indian variants). */
export const RECOGNITION_LANG: Record<string, string> = { en: "en-IN", hi: "hi-IN", mr: "mr-IN", ta: "ta-IN", bn: "bn-IN" };

/** Errors after which captions cannot continue in this browser; others ("no-speech", "aborted") just restart. */
const FATAL = new Set(["not-allowed", "service-not-allowed", "audio-capture", "language-not-supported", "network", "bad-grammar"]);
/** More restarts than this within RESTART_WINDOW_MS means the browser keeps failing: fall back. */
const MAX_RESTARTS = 6;
const RESTART_WINDOW_MS = 10_000;
/** After Pause or Done, how long the browser gets to confirm the last words before they are kept as shown */
export const SETTLE_MS = 1_200;

/** Lifecycle notes in the browser console (no words, only events and error codes), for diagnosing Speak. */
function note(event: string, detail?: string) {
  if (typeof console !== "undefined") console.info(`[Nivara Speak] ${event}${detail ? `: ${detail}` : ""}`);
}

/* Minimal typings: the Web Speech API is not in TypeScript's DOM library in every version. */
interface Alternative {
  transcript: string;
}
interface Result {
  readonly isFinal: boolean;
  readonly length: number;
  [i: number]: Alternative;
}
interface ResultList {
  readonly length: number;
  [i: number]: Result;
}
interface RecognitionEvent {
  resultIndex: number;
  results: ResultList;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart?: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

export function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Pure: the words in one recognition session that became final since `committed` (each result is
 * committed once, in order), and the words not yet final (shown grey, never stored).
 */
export function readResults(results: ResultList, committed: number): { finals: string[]; interim: string; committed: number } {
  const finals: string[] = [];
  let next = committed;
  // Results become final in order; commit the leading final ones not yet committed.
  while (next < results.length && results[next]!.isFinal) {
    const words = (results[next]![0]?.transcript ?? "").trim();
    if (words) finals.push(words);
    next++;
  }
  const interim = [];
  for (let i = next; i < results.length; i++) if (!results[i]!.isFinal) interim.push((results[i]![0]?.transcript ?? "").trim());
  return { finals, interim: interim.filter(Boolean).join(" "), committed: next };
}

/** Pure: adds spoken words to the end of the account with one space between, never changing what is there. */
export function joinSpoken(account: string, words: string): string {
  const w = words.trim();
  if (!w) return account;
  if (!account) return w;
  return /\s$/.test(account) ? `${account}${w}` : `${account} ${w}`;
}

/** Length of one piece sent to Nivara's audio service (as in `core/portal/limits.ts`). */
const PIECE_MS = 5_000;

/**
 * Pure: after captions failed mid-session, a piece's words are added only if the piece began after the
 * switch, so words the captions already added are never added twice (a piece is sent when it ends).
 */
export function pieceAfterSwitch(sentAtMs: number, switchedAtMs: number): boolean {
  return sentAtMs - PIECE_MS >= switchedAtMs - 250;
}

export type CaptionState = "off" | "listening" | "paused";

export function useSpeechCaptions({
  lang,
  onFinal,
  onInterim,
  onFailed,
}: {
  /** The site language (en, hi, mr, ta, bn) */
  lang: string;
  /** Confirmed words, to be committed to the account box */
  onFinal: (words: string) => void;
  /** Unconfirmed words ("" when there are none) */
  onInterim: (words: string) => void;
  /** Captions cannot run: the browser's error code, or "unsupported" */
  onFailed: (reason: string) => void;
}) {
  const [supported] = useState(() => recognitionCtor() !== null);
  const [state, setState] = useState<CaptionState>("off");
  const rec = useRef<Recognition | null>(null);
  const want = useRef<CaptionState>("off");
  const committed = useRef(0);
  /** The words on screen not yet confirmed in the current session */
  const shown = useRef("");
  const restarts = useRef<number[]>([]);
  const failed = useRef(false);
  const langRef = useRef(lang);
  /** The latest `open`, for restarting from a finished session's own handler */
  const reopen = useRef<() => void>(() => undefined);
  const cb = useRef({ onFinal, onInterim, onFailed });
  useEffect(() => {
    cb.current = { onFinal, onInterim, onFailed };
  }, [onFinal, onInterim, onFailed]);

  /** Adds the words on screen that were never confirmed (once), so nothing the person saw is lost. */
  const keepShown = useCallback(() => {
    const words = shown.current;
    shown.current = "";
    if (words) cb.current.onFinal(words);
  }, []);

  const fail = useCallback((reason: string) => {
    if (failed.current) return;
    note("captions failed", reason);
    failed.current = true;
    want.current = "off";
    const r = rec.current;
    rec.current = null;
    if (r) {
      r.onresult = null;
      r.onend = null;
      r.onerror = null;
      r.abort();
    }
    keepShown();
    cb.current.onInterim("");
    setState("off");
    cb.current.onFailed(reason);
  }, [keepShown]);

  const open = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor) return fail("unsupported");
    const now = Date.now();
    restarts.current = [...restarts.current.filter((t) => now - t < RESTART_WINDOW_MS), now];
    if (restarts.current.length > MAX_RESTARTS) return fail("restarts");
    const r = new Ctor();
    r.lang = RECOGNITION_LANG[langRef.current] ?? "en-IN";
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
    committed.current = 0; // results are counted per session
    shown.current = "";
    r.onstart = () => note("listening", r.lang);
    r.onresult = (e) => {
      if (rec.current !== r) return;
      const out = readResults(e.results, committed.current);
      committed.current = out.committed;
      for (const words of out.finals) cb.current.onFinal(words);
      shown.current = out.interim;
      cb.current.onInterim(out.interim);
    };
    r.onerror = (e) => {
      note("browser error", e.error);
      if (FATAL.has(e.error)) fail(e.error);
    };
    r.onend = () => {
      if (rec.current !== r) return;
      rec.current = null;
      keepShown(); // the browser ended the session with words still unconfirmed: keep them
      cb.current.onInterim("");
      if (want.current === "listening" && !failed.current) reopen.current(); // keep listening
    };
    rec.current = r;
    try {
      r.start();
    } catch (err) {
      fail(`start (${err instanceof Error ? err.message : "unknown"})`);
    }
  }, [fail, keepShown]);
  useEffect(() => {
    reopen.current = open;
  }, [open]);

  /**
   * Stops the current session without losing a word. The browser gets SETTLE_MS to confirm the words still
   * on screen (they stay grey meanwhile); when it does, the confirmed words are added, and whatever it
   * has not confirmed by then (or when it ends the session) is added as shown. Each word is added once.
   * `now` settles at once (a language change, where the next session starts straight away).
   */
  const close = useCallback((now = false) => {
    const r = rec.current;
    rec.current = null;
    if (!r) {
      cb.current.onInterim("");
      return;
    }
    let seen = committed.current;
    let pending = shown.current;
    shown.current = "";
    let settled = false;
    let timer = 0;
    const settle = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      r.onresult = null;
      r.onend = null;
      r.onerror = null;
      if (pending) cb.current.onFinal(pending);
      cb.current.onInterim("");
    };
    r.onresult = (e) => {
      const out = readResults(e.results, seen);
      seen = out.committed;
      for (const words of out.finals) cb.current.onFinal(words);
      pending = out.interim;
      cb.current.onInterim(pending);
    };
    r.onend = settle;
    r.onerror = settle;
    try {
      r.stop();
    } catch {
      /* already stopped */
    }
    // Wait for the browser to end the session (it sends any last words first), or SETTLE_MS at most.
    if (now) settle();
    else timer = window.setTimeout(settle, SETTLE_MS);
  }, []);

  const start = useCallback(() => {
    if (!supported) {
      fail("unsupported");
      return false;
    }
    failed.current = false;
    restarts.current = [];
    want.current = "listening";
    setState("listening");
    open();
    return true;
  }, [supported, open, fail]);

  const pause = useCallback(() => {
    if (want.current !== "listening") return;
    want.current = "paused";
    setState("paused");
    close();
  }, [close]);

  const resume = useCallback(() => {
    if (want.current !== "paused" || failed.current) return;
    want.current = "listening";
    setState("listening");
    open();
  }, [open]);

  const stop = useCallback(() => {
    want.current = "off";
    setState("off");
    close();
  }, [close]);

  // A language change while listening: stop this session, keep the text, start again in the new language.
  useEffect(() => {
    if (langRef.current === lang) return;
    langRef.current = lang;
    if (want.current === "listening") {
      close(true);
      restarts.current = [];
      open();
    }
  }, [lang, close, open]);

  useEffect(
    () => () => {
      want.current = "off";
      const r = rec.current;
      rec.current = null;
      if (r) {
        r.onresult = null;
        r.onend = null;
        r.onerror = null;
        r.abort();
      }
    },
    [],
  );

  return { supported, state, start, pause, resume, stop };
}

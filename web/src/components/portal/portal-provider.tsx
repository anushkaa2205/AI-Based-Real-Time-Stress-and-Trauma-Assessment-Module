"use client";

/**
 * The portal journey's state (plan §6.3; redesigned 2 Dec 2026). Four steps on one page, `/start`:
 * Before we begin → Conversation → Review → Registered. One conversation takes both Write and Speak.
 * It lives in the `/start` layout and is held in memory only: a reload, Exit or Quick exit clears it.
 * Going back a step keeps everything.
 *
 * Every assistant line is the text of a scripted question the module returned and the server recorded
 * as an OPERATOR turn (P-D4); the page never writes one. The page never learns anything about the
 * assessment beyond the emergency panel (rule 1).
 *
 * The unsent draft, the picked files and the words heard so far while speaking also live here, so they
 * survive switching between Write, Speak and Attach and going to Review and back (2 Dec 2026).
 * Picked files never leave the browser: there is no upload route yet (see `attachments.ts`).
 *
 * Task P.11 (plan §6.7): when the site language changes during a conversation, the conversation
 * follows it. The relay stores the new language and returns the questions asked so far, re-worded
 * in it, and they replace the assistant's lines in order. The person's own words are never changed.
 */
import { useLocale } from "next-intl";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { PortalAudioReceipt, PortalLanguageResult, PortalMicResult, PortalNextQuestion, PortalQuestion, PortalReceipt, PortalStarted } from "@/contracts/portal";
import { toVictimLang, type EmergencyPanel, type VictimLang } from "@/contracts/interaction";
import { consentRequest, DEFAULT_CONSENT, DEFAULT_DISTRICT, type PortalConsent } from "./consent-fields";
import type { PickedFile } from "./attachments";
import { markLastSkipped, type StepKey, type Turn } from "./journey-model";
import { errorKey, postJson, type KNOWN_ERRORS } from "./portal-api";
import { relabel } from "./relabel";

export type { Turn } from "./journey-model";
type ErrorCode = (typeof KNOWN_ERRORS)[number];

interface PortalState {
  district: string;
  setDistrict(v: string): void;
  consent: PortalConsent;
  setConsent(v: PortalConsent): void;
  /** The core part of consent was agreed (required to start) */
  agreed: boolean;
  setAgreed(v: boolean): void;

  stage: StepKey;
  language: VictimLang | null;
  interactionId: string | null;
  turns: Turn[];
  emergency: EmergencyPanel | null;
  docketNumber: string | null;
  /** Waiting for the server (a message, the next question, the start or the submit) */
  busy: boolean;
  /** Waiting for the assistant's next question (the typing indicator) */
  thinking: boolean;
  error: ErrorCode | null;
  setError(code: ErrorCode | null): void;
  /** No more scripted questions in this conversation */
  closed: boolean;
  /** This conversation holds the live microphone line */
  micClaimed: boolean;
  /** The unsent written answer */
  draft: string;
  setDraft(v: string): void;
  /** Files picked in the composer (previews only, never uploaded) */
  files: PickedFile[];
  setFiles(update: (files: PickedFile[]) => PickedFile[]): void;
  /** Speak: the person's own words heard so far in the current answer */
  liveHeard: string;

  /** Step 1 → 2: starts the conversation the first time; afterwards just goes back to it. */
  begin(): Promise<boolean>;
  sendText(text: string): Promise<void>;
  skip(): Promise<void>;
  /** Speak: claims the live microphone line before the first recording. Null when it is ours. */
  claimMic(takeover?: boolean): Promise<ErrorCode | null>;
  /** Speak: one window's reply (the emergency panel, and the person's own heard words) */
  audioReply(r: PortalAudioReceipt): void;
  /** Speak: Done. The heard words become one answer, then the next question comes. */
  finishAnswer(): Promise<void>;
  /** Speak: Cancel. What was already heard stays (it has reached the helpline); no next question. */
  cancelAnswer(): void;
  goTo(stage: "begin" | "conversation" | "review"): void;
  submit(note: string): Promise<void>;
  reset(): void;
}

const Ctx = createContext<PortalState | null>(null);

export function usePortal(): PortalState {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePortal must be used inside <PortalProvider>");
  return c;
}

let seq = 0;
const key = () => `t${Date.now().toString(36)}${(seq++).toString(36)}`;
const assistant = (q: PortalQuestion): Turn => ({ key: key(), who: "assistant", text: q.text, state: "sent" });
const closingTurn = (): Turn => ({ key: key(), who: "assistant", text: "", state: "sent", closing: true });
/** The words heard since the last answer, as one answer; the buffer is emptied. */
const takeHeard = (heard: { current: string[] }) => {
  const words = heard.current.join(" ").trim();
  heard.current = [];
  return words;
};

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const locale = useLocale();
  const [district, setDistrict] = useState(DEFAULT_DISTRICT);
  const [consent, setConsent] = useState<PortalConsent>(DEFAULT_CONSENT);
  const [agreed, setAgreed] = useState(false);
  const [stage, setStage] = useState<StepKey>("begin");
  const [language, setLanguage] = useState<VictimLang | null>(null);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [emergency, setEmergency] = useState<EmergencyPanel | null>(null);
  const [docketNumber, setDocket] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [closed, setClosed] = useState(false);
  const [micClaimed, setMicClaimed] = useState(false);
  const [draft, setDraft] = useState("");
  const [files, setFilesState] = useState<PickedFile[]>([]);
  const [liveHeard, setLiveHeard] = useState("");
  const heard = useRef<string[]>([]);
  const closedRef = useRef(false);
  const submitting = useRef(false);

  const base = interactionId ? `/api/portal/interactions/${interactionId}` : "";

  // Task P.11: the site language changed mid-conversation → the conversation follows it.
  const switchingTo = useRef<VictimLang | null>(null);
  useEffect(() => {
    const lang = toVictimLang(locale);
    if (!base || !language || lang === language || stage === "registered" || switchingTo.current === lang) return;
    switchingTo.current = lang;
    void postJson<PortalLanguageResult>(`${base}/language`, { language: lang }).then((r) => {
      switchingTo.current = null;
      const data = r.data;
      if (!r.ok || !data) return setError(errorKey(r.code));
      setLanguage(lang);
      setTurns((ts) => relabel(ts, data.questions));
    });
  }, [locale, base, language, stage]);

  const raise = useCallback((r: { showEmergencyPanel: boolean; emergency: EmergencyPanel | null } | null | undefined) => {
    if (r?.showEmergencyPanel && r.emergency) setEmergency(r.emergency);
  }, []);

  /** Adds the next question, or the closing line once nothing is left. */
  const follow = useCallback((q: PortalQuestion | null) => {
    if (q) setTurns((ts) => [...ts, assistant(q)]);
    else if (!closedRef.current) {
      closedRef.current = true;
      setClosed(true);
      setTurns((ts) => [...ts, closingTurn()]);
    }
  }, []);

  const begin = useCallback<PortalState["begin"]>(async () => {
    setError(null);
    if (interactionId) {
      setStage("conversation"); // already started: consent is fixed, everything shared is kept
      return true;
    }
    setBusy(true);
    const lang = toVictimLang(locale); // the conversation's language is the site language now (P-D7)
    const r = await postJson<PortalStarted>("/api/portal/interactions", {
      mode: "LIVE_TEXT", // one conversation; the microphone line is claimed only when Speak is used
      language: lang,
      districtCode: district,
      consent: consentRequest(consent, lang),
    });
    setBusy(false);
    if (!r.data?.interactionId) {
      setError(errorKey(r.code));
      return false;
    }
    heard.current = [];
    closedRef.current = false;
    setLanguage(lang);
    setInteractionId(r.data.interactionId);
    setTurns(r.data.question ? [assistant(r.data.question)] : []);
    setEmergency(null);
    setDocket(null);
    setClosed(false);
    setMicClaimed(false);
    setStage("conversation");
    return true;
  }, [interactionId, locale, district, consent]);

  const sendText = useCallback<PortalState["sendText"]>(
    async (text) => {
      const clean = text.trim();
      if (!base || !clean) return;
      const k = key();
      setTurns((ts) => [...ts, { key: k, who: "person", text: clean, state: "sending", via: "write" }]);
      setBusy(true);
      setThinking(true);
      setError(null);
      const r = await postJson<PortalReceipt>(`${base}/messages`, { text: clean });
      setBusy(false);
      setThinking(false);
      setTurns((ts) => ts.map((x) => (x.key === k ? { ...x, state: r.ok ? "sent" : "failed" } : x)));
      if (!r.ok || !r.data) return setError(errorKey(r.code));
      raise(r.data);
      follow(r.data.question);
    },
    [base, raise, follow],
  );

  /** Reads, records and shows the next question (the server decides which). */
  const askNext = useCallback(async () => {
    if (!base) return;
    setBusy(true);
    setThinking(true);
    setError(null);
    const r = await postJson<PortalNextQuestion>(`${base}/next-question`);
    setBusy(false);
    setThinking(false);
    if (!r.ok || !r.data) return setError(errorKey(r.code));
    follow(r.data.question);
  }, [base, follow]);

  const skip = useCallback<PortalState["skip"]>(async () => {
    setTurns((ts) => markLastSkipped(ts));
    await askNext();
  }, [askNext]);

  const claimMic = useCallback<PortalState["claimMic"]>(
    async (takeover) => {
      if (!base) return "NOT_FOUND";
      if (micClaimed && !takeover) return null;
      setError(null);
      const r = await postJson<PortalMicResult>(`${base}/mic`, takeover ? { takeover: true } : {});
      if (!r.ok) {
        const code = errorKey(r.code);
        if (code !== "LINE_BUSY") setError(code); // a busy line is shown beside the microphone
        return code;
      }
      setMicClaimed(true);
      return null;
    },
    [base, micClaimed],
  );

  const audioReply = useCallback<PortalState["audioReply"]>(
    (r) => {
      raise(r);
      if (r.heard) {
        heard.current.push(r.heard);
        setLiveHeard(heard.current.join(" "));
      }
    },
    [raise],
  );

  const finishAnswer = useCallback<PortalState["finishAnswer"]>(async () => {
    const words = takeHeard(heard);
    setLiveHeard("");
    setTurns((ts) => [...ts, { key: key(), who: "person", text: words, state: "sent", via: "speak" }]);
    await askNext(); // the next question is asked the same way as after a written answer
  }, [askNext]);

  const cancelAnswer = useCallback<PortalState["cancelAnswer"]>(() => {
    const words = takeHeard(heard);
    setLiveHeard("");
    if (words) setTurns((ts) => [...ts, { key: key(), who: "person", text: words, state: "sent", via: "speak" }]);
  }, []);

  const submit = useCallback<PortalState["submit"]>(
    async (note) => {
      if (!base || submitting.current) return; // never twice
      submitting.current = true;
      setBusy(true);
      setError(null);
      const n = note.trim();
      if (n) {
        const r = await postJson<PortalReceipt>(`${base}/messages`, { text: n, note: true });
        if (!r.ok) {
          submitting.current = false;
          setBusy(false);
          return setError(errorKey(r.code));
        }
        setTurns((ts) => [...ts, { key: key(), who: "person", text: n, state: "sent", via: "write" }]);
        raise(r.data);
      }
      const end = await postJson<{ docketNumber: string }>(`${base}/end`);
      setBusy(false);
      if (!end.ok || !end.data?.docketNumber) {
        submitting.current = false;
        return setError(errorKey(end.code));
      }
      setDocket(end.data.docketNumber);
      setStage("registered");
    },
    [base, raise],
  );

  const reset = useCallback(() => {
    heard.current = [];
    closedRef.current = false;
    submitting.current = false;
    setConsent(DEFAULT_CONSENT);
    setAgreed(false);
    setStage("begin");
    setLanguage(null);
    setInteractionId(null);
    setTurns([]);
    setEmergency(null);
    setDocket(null);
    setError(null);
    setClosed(false);
    setMicClaimed(false);
    setDraft("");
    setLiveHeard("");
    setFilesState((fs) => {
      fs.forEach((f) => f.url && URL.revokeObjectURL(f.url));
      return [];
    });
  }, []);

  const setFiles = useCallback<PortalState["setFiles"]>((update) => {
    setFilesState((prev) => {
      const next = update(prev);
      // Free the preview of every file that was removed.
      for (const f of prev) if (f.url && !next.some((n) => n.id === f.id)) URL.revokeObjectURL(f.url);
      return next;
    });
  }, []);

  const goTo = useCallback<PortalState["goTo"]>((s) => {
    setError(null);
    setStage(s);
  }, []);

  const value = useMemo<PortalState>(
    () => ({
      district,
      setDistrict,
      consent,
      setConsent,
      agreed,
      setAgreed,
      stage,
      language,
      interactionId,
      turns,
      emergency,
      docketNumber,
      busy,
      thinking,
      error,
      setError,
      closed,
      micClaimed,
      draft,
      setDraft,
      files,
      setFiles,
      liveHeard,
      begin,
      sendText,
      skip,
      claimMic,
      audioReply,
      finishAnswer,
      cancelAnswer,
      goTo,
      submit,
      reset,
    }),
    [district, consent, agreed, stage, language, interactionId, turns, emergency, docketNumber, busy, thinking, error, closed, micClaimed, draft, files, setFiles, liveHeard, begin, sendText, skip, claimMic, audioReply, finishAnswer, cancelAnswer, goTo, submit, reset],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

"use client";

/**
 * The complaint registration journey's state (4 Dec 2026, NIVARA_FLOW_AND_UI_PLAN.md §6.3). Six steps
 * on one page, `/start`: Before you begin → Tell us what happened → Organise → Clarify → Review →
 * Registered. It lives in the `/start` layout and is held in memory only (no drafts are saved anywhere):
 * a reload, Exit or Quick exit clears it. Going back a step keeps everything.
 *
 * - The case is started only when it is first needed: the first Speak, or Continue on "Tell us what
 *   happened". Until then nothing has reached the helpline.
 * - The account is sent only when the person presses Continue (never while they type), so the safety
 *   check reads it then; if they change it later, the new version is sent the next time.
 * - Organising returns the person's own words per field; the form starts from them and marks what the
 *   person changes. The page never learns anything about the assessment beyond the emergency panel
 *   (rule 1).
 * - Submit stores the complaint, then ends the case for its docket number. Registered is shown only
 *   after the module confirmed both; a failed submit can be retried and never registers twice.
 * - Picked files never leave the browser (preview only, `attachments.ts`).
 * - Speak (4 Dec 2026): spoken words go straight into the same account box (`appendSpoken`), from the
 *   browser's live captions or, without them, from Nivara's own chunk transcription. The box is the single
 *   source of truth: what it holds is exactly what is sent, and every organised quote is traced to it.
 */
import { useLocale, useTranslations } from "next-intl";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ComplaintDraft, NatureCategory } from "@/contracts/complaint";
import type { PortalAudioReceipt, PortalComplaintReceipt, PortalLanguageResult, PortalMicResult, PortalNarrativeReceipt, PortalStarted } from "@/contracts/portal";
import { toVictimLang, type EmergencyPanel, type VictimLang } from "@/contracts/interaction";
import { consentRequest, DEFAULT_CONSENT, DEFAULT_DISTRICT, type PortalConsent } from "./consent-fields";
import type { PickedFile } from "./attachments";
import { joinSpoken } from "./speech-captions";
import {
  addedText,
  clarifyFields,
  emptyForm,
  formFromDraft,
  formProblems,
  incidentFrom,
  MAX_ACCOUNT,
  todayIso,
  traceDraft,
  type ClarifyField,
  type ComplaintForm,
  type StepKey,
} from "./journey-model";
import { errorKey, postJson, type KNOWN_ERRORS } from "./portal-api";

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
  /** The interaction id as soon as it exists (for the recorder, which reads it mid-start) */
  currentId(): string | null;
  emergency: EmergencyPanel | null;
  docketNumber: string | null;
  submittedAt: Date | null;
  /** Waiting for the server */
  busy: boolean;
  error: ErrorCode | null;
  setError(code: ErrorCode | null): void;
  micClaimed: boolean;

  /** "Tell us what happened": the person's account as it stands in the box */
  account: string;
  setAccount(v: string): void;
  /** The account as last sent (null: not sent yet) */
  sentAccount: string | null;
  /** Organising: waiting for the draft */
  organising: boolean;
  draft: ComplaintDraft | null;
  form: ComplaintForm;
  setForm(update: (f: ComplaintForm) => ComplaintForm): void;
  /** The questions Clarify asks, fixed when the person reaches it (so a question never vanishes while answered) */
  clarify: ClarifyField[];

  /** Files picked (previews only, never uploaded) */
  files: PickedFile[];
  setFiles(update: (files: PickedFile[]) => PickedFile[]): void;

  /** Before you begin → Tell: checks the agreement; nothing is sent yet. */
  begin(): boolean;
  /** Speak: claims the live microphone line (starting the case first if needed). Null when it is ours. */
  claimMic(takeover?: boolean): Promise<ErrorCode | null>;
  /** Speak: one window's reply (only the emergency panel is used from it here) */
  audioReply(r: PortalAudioReceipt): void;
  /** Speak: confirmed spoken words, added to the end of the account box (never replacing anything) */
  appendSpoken(words: string): void;
  /** Tell → Organise: sends the account if it changed, then organises it. */
  organise(): Promise<void>;
  goTo(stage: Exclude<StepKey, "registered">): void;
  submit(): Promise<void>;
  reset(): void;
}

const Ctx = createContext<PortalState | null>(null);

export function usePortal(): PortalState {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePortal must be used inside <PortalProvider>");
  return c;
}

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const locale = useLocale();
  const tf = useTranslations("portal.fields");
  const tn = useTranslations("portal.nature");
  const [district, setDistrict] = useState(DEFAULT_DISTRICT);
  const [consent, setConsent] = useState<PortalConsent>(DEFAULT_CONSENT);
  const [agreed, setAgreed] = useState(false);
  const [stage, setStage] = useState<StepKey>("begin");
  const [language, setLanguage] = useState<VictimLang | null>(null);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [emergency, setEmergency] = useState<EmergencyPanel | null>(null);
  const [docketNumber, setDocket] = useState<string | null>(null);
  const [submittedAt, setSubmittedAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [micClaimed, setMicClaimed] = useState(false);
  const [account, setAccount] = useState("");
  const [sentAccount, setSentAccount] = useState<string | null>(null);
  const [messageIds, setMessageIds] = useState<string[]>([]);
  const [organising, setOrganising] = useState(false);
  const [draft, setDraft] = useState<ComplaintDraft | null>(null);
  const [form, setFormState] = useState<ComplaintForm>(emptyForm);
  const [clarify, setClarify] = useState<ClarifyField[]>([]);
  const [files, setFilesState] = useState<PickedFile[]>([]);
  const idRef = useRef<string | null>(null);
  const starting = useRef<Promise<string | null> | null>(null);
  const submitting = useRef(false);
  /** The added-details message reached the module (a retried submit does not send it twice) */
  const addedSent = useRef<string | null>(null);

  // The site language changed after the case started → the case follows it (task P.11).
  const switchingTo = useRef<VictimLang | null>(null);
  useEffect(() => {
    const lang = toVictimLang(locale);
    if (!interactionId || !language || lang === language || stage === "registered" || switchingTo.current === lang) return;
    switchingTo.current = lang;
    void postJson<PortalLanguageResult>(`/api/portal/interactions/${interactionId}/language`, { language: lang }).then((r) => {
      switchingTo.current = null;
      if (r.ok) setLanguage(lang);
    });
  }, [locale, interactionId, language, stage]);

  const raise = useCallback((r: { showEmergencyPanel: boolean; emergency: EmergencyPanel | null } | null | undefined) => {
    if (r?.showEmergencyPanel && r.emergency) setEmergency(r.emergency);
  }, []);

  /** Starts the case once; later calls wait for the same start. */
  const ensureStarted = useCallback(async (): Promise<string | null> => {
    if (idRef.current) return idRef.current;
    if (starting.current) return starting.current;
    const lang = toVictimLang(locale); // the case's language is the site language (P-D7)
    starting.current = (async () => {
      const r = await postJson<PortalStarted>("/api/portal/interactions", {
        mode: "LIVE_TEXT",
        language: lang,
        districtCode: district,
        consent: consentRequest(consent, lang),
      });
      starting.current = null;
      if (!r.data?.interactionId) {
        setError(errorKey(r.code));
        return null;
      }
      idRef.current = r.data.interactionId;
      setInteractionId(r.data.interactionId);
      setLanguage(lang);
      return r.data.interactionId;
    })();
    return starting.current;
  }, [locale, district, consent]);

  const begin = useCallback<PortalState["begin"]>(() => {
    setError(null);
    if (!agreed || !district) return false;
    setStage("tell");
    return true;
  }, [agreed, district]);

  const claimMic = useCallback<PortalState["claimMic"]>(
    async (takeover) => {
      if (micClaimed && !takeover) return null;
      setError(null);
      const id = await ensureStarted();
      if (!id) return "ANALYSIS_DEGRADED";
      const r = await postJson<PortalMicResult>(`/api/portal/interactions/${id}/mic`, takeover ? { takeover: true } : {});
      if (!r.ok) {
        const code = errorKey(r.code);
        if (code !== "LINE_BUSY") setError(code); // a busy line is shown beside the microphone
        return code;
      }
      setMicClaimed(true);
      return null;
    },
    [micClaimed, ensureStarted],
  );

  const audioReply = useCallback<PortalState["audioReply"]>((r) => raise(r), [raise]);

  const appendSpoken = useCallback<PortalState["appendSpoken"]>((words) => {
    setAccount((a) => joinSpoken(a, words).slice(0, MAX_ACCOUNT));
  }, []);

  const organise = useCallback<PortalState["organise"]>(async () => {
    const text = account.trim();
    if (!text || busy) return;
    setError(null);
    setBusy(true);
    const id = await ensureStarted();
    if (!id) {
      setBusy(false);
      return;
    }
    let ids = messageIds;
    if (text !== sentAccount) {
      const r = await postJson<PortalNarrativeReceipt>(`/api/portal/interactions/${id}/narrative`, { text });
      if (!r.ok || !r.data) {
        setBusy(false);
        return setError(errorKey(r.code));
      }
      raise(r.data);
      ids = r.data.messageIds;
      setMessageIds(ids);
      setSentAccount(text);
    } else if (draft) {
      setBusy(false);
      setStage("organise"); // unchanged account: keep the draft and everything changed since
      return;
    }
    setStage("organise");
    setOrganising(true);
    const d = await postJson<ComplaintDraft>(`/api/portal/interactions/${id}/organise`, { messageIds: ids });
    setOrganising(false);
    setBusy(false);
    if (!d.ok || !d.data) {
      // The account has reached the helpline; the person can still fill the fields in themselves.
      setDraft({ organised: false, fields: emptyDraftFields() });
      setFormState((f) => formFromDraft(null, f));
      if (d.code === "INTERACTION_ENDED" || d.code === "NOT_FOUND") setError(errorKey(d.code));
      return;
    }
    // Every quote shown must be found in the box exactly as it stands (the box is the source of truth).
    const next = traceDraft(d.data, text);
    setDraft(next);
    setFormState((f) => formFromDraft(next, f));
  }, [account, busy, ensureStarted, messageIds, sentAccount, draft, raise]);

  const goTo = useCallback<PortalState["goTo"]>(
    (s) => {
      setError(null);
      if (s === "clarify" && stage === "organise") setClarify(clarifyFields(draft, form)); // fixed for this visit
      setStage(s);
    },
    [stage, draft, form],
  );

  const submit = useCallback<PortalState["submit"]>(async () => {
    const id = idRef.current;
    if (!id || submitting.current || !messageIds.length) return; // never twice
    if (formProblems(form, todayIso()).length) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    const labels = { when: tf("when"), where: tf("where"), who: tf("who"), nature: tf("nature"), evidence: tf("evidence"), context: tf("context") };
    const added = addedText(form, labels, (c: NatureCategory) => tn(c));
    const r = await postJson<PortalComplaintReceipt>(`/api/portal/interactions/${id}/complaint`, {
      complainant: { fullName: form.fullName.trim(), phone: form.phone.trim(), email: form.email.trim() },
      narrativeMessageIds: messageIds,
      incident: incidentFrom(form),
      organised: draft?.organised === true,
      attachmentsNotSubmitted: files.length,
      ...(added && addedSent.current !== added ? { added } : {}),
    });
    if (!r.ok) {
      submitting.current = false;
      setBusy(false);
      return setError(errorKey(r.code));
    }
    addedSent.current = added || null;
    raise(r.data);
    const end = await postJson<{ docketNumber: string }>(`/api/portal/interactions/${id}/end`);
    setBusy(false);
    if (!end.ok || !end.data?.docketNumber) {
      submitting.current = false;
      return setError(errorKey(end.code));
    }
    setDocket(end.data.docketNumber);
    setSubmittedAt(new Date());
    setStage("registered");
  }, [form, messageIds, draft, files.length, tf, tn, raise]);

  const reset = useCallback(() => {
    idRef.current = null;
    starting.current = null;
    submitting.current = false;
    addedSent.current = null;
    setConsent(DEFAULT_CONSENT);
    setAgreed(false);
    setStage("begin");
    setLanguage(null);
    setInteractionId(null);
    setEmergency(null);
    setDocket(null);
    setSubmittedAt(null);
    setError(null);
    setMicClaimed(false);
    setAccount("");
    setSentAccount(null);
    setMessageIds([]);
    setOrganising(false);
    setDraft(null);
    setFormState(emptyForm());
    setClarify([]);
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

  const setForm = useCallback<PortalState["setForm"]>((update) => setFormState(update), []);
  const currentId = useCallback(() => idRef.current, []);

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
      currentId,
      emergency,
      docketNumber,
      submittedAt,
      busy,
      error,
      setError,
      micClaimed,
      account,
      setAccount,
      sentAccount,
      organising,
      draft,
      form,
      setForm,
      clarify,
      files,
      setFiles,
      begin,
      claimMic,
      audioReply,
      appendSpoken,
      organise,
      goTo,
      submit,
      reset,
    }),
    [district, consent, agreed, stage, language, interactionId, currentId, emergency, docketNumber, submittedAt, busy, error, micClaimed, account, sentAccount, organising, draft, form, setForm, clarify, files, setFiles, begin, claimMic, audioReply, appendSpoken, organise, goTo, submit, reset],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function emptyDraftFields(): ComplaintDraft["fields"] {
  const e = () => ({ status: "MISSING" as const, quotes: [], confidence: 0 });
  return { when: e(), where: e(), who: e(), nature: { ...e(), categories: [] }, evidence: e(), context: e() };
}

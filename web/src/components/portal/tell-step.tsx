"use client";

/**
 * Step 2, "Tell us what happened." (4 Dec 2026, plan §6.3). The narrative comes first: one large box for
 * the person's own words, with three ways in: Write, Speak and Attach (preview only, never sent). Speak
 * (live captions since 4 Dec 2026) writes into this same box as the person talks: unconfirmed words show
 * grey at the end, confirmed words become part of the text. The box is read-only only while listening;
 * paused or stopped, everything in it can be edited. The box is the single source of truth. Nothing is sent while the
 * person types: Continue sends the account and organises it. What is in the box is kept only in this
 * browser tab until then (no draft is saved anywhere, and the page says so).
 */
import { ArrowLeft, ArrowRight, Keyboard, Mic, Paperclip } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AttachmentInput, AttachmentTray } from "./attachment-tray";
import { MAX_FILES, type Rejection } from "./attachments";
import { EmergencyPanel } from "./emergency-panel";
import { MAX_ACCOUNT } from "./journey-model";
import { usePortal } from "./portal-provider";
import { ErrorLine, StepHeader } from "./portal-shell";
import { VoiceInput, type Listening } from "./voice-input";

export function TellStep({ canTakeOver }: { canTakeOver: boolean }) {
  const p = usePortal();
  const t = useTranslations("portal");
  const [mode, setMode] = useState<"write" | "speak">("write");
  const [listening, setListening] = useState<Listening>("off");
  const [interim, setInterim] = useState("");
  const recording = listening !== "off";
  const [rejected, setRejected] = useState<Rejection[]>([]);
  const [addedHeard, setAddedHeard] = useState(false);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const onListeningChange = useCallback((s: Listening) => setListening(s), []);
  const onInterim = useCallback((w: string) => setInterim(w), []);
  const syncOverlay = () => {
    if (overlayRef.current && boxRef.current) overlayRef.current.scrollTop = boxRef.current.scrollTop;
  };
  // While words arrive, keep the end of the box in view (the grey words are there).
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || listening !== "listening") return;
    box.scrollTop = box.scrollHeight;
    syncOverlay();
  }, [p.account, interim, listening]);
  const left = MAX_ACCOUNT - p.account.length;
  const changedSinceSent = p.sentAccount !== null && p.account.trim() !== p.sentAccount;

  useEffect(() => {
    if (mode === "write") boxRef.current?.focus({ preventScroll: true });
  }, [mode]);

  const tool = "inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45";
  const idle = "text-ink-2 hover:bg-surface-2 hover:text-ink";
  const on = "bg-brand-soft text-brand ring-1 ring-brand/25";

  return (
    <div className="flex flex-col gap-6" data-testid="tell">
      <StepHeader title={t("tell.title")} lead={t("tell.lead")} />

      {p.emergency && <EmergencyPanel panel={p.emergency} />}

      <section className="flex flex-col rounded-3xl border border-line bg-surface shadow-[0_1px_2px_rgb(12_26_31/0.04),0_16px_40px_-24px_rgb(12_26_31/0.22)]" aria-label={t("tell.boxLabel")}>
        <div role="toolbar" aria-label={t("tell.waysLabel")} className="flex flex-wrap items-center gap-1 border-b border-line px-3 py-2 md:px-4">
          <button type="button" aria-pressed={mode === "write"} disabled={recording} onClick={() => setMode("write")} className={`${tool} ${mode === "write" ? on : idle}`} data-testid="mode-write">
            <Keyboard className="size-4" aria-hidden /> {t("tell.write")}
          </button>
          <button type="button" aria-pressed={mode === "speak"} disabled={recording} onClick={() => setMode("speak")} className={`${tool} ${mode === "speak" ? on : idle}`} data-testid="mode-speak">
            <Mic className="size-4" aria-hidden /> {t("tell.speak")}
          </button>
          <button
            type="button"
            disabled={recording || p.files.length >= MAX_FILES}
            onClick={() => fileRef.current?.click()}
            className={`${tool} ${p.files.length ? on : idle}`}
            aria-label={p.files.length ? t("attach.buttonWithCount", { n: p.files.length }) : t("attach.button")}
            data-testid="attach"
          >
            <Paperclip className="size-4" aria-hidden /> {t("tell.attach")}
            {p.files.length > 0 && <span className="grid size-5 place-items-center rounded-full bg-brand text-[0.6875rem] font-semibold text-white">{p.files.length}</span>}
          </button>
          <AttachmentInput inputRef={fileRef} onRejected={setRejected} />
        </div>

        {mode === "speak" && (
          <div className="border-b border-line bg-paper/60 px-4 py-4 md:px-6">
            <VoiceInput
              canTakeOver={canTakeOver}
              onListeningChange={onListeningChange}
              onInterim={onInterim}
              onDone={() => {
                setAddedHeard(true);
                setMode("write");
              }}
            />
          </div>
        )}

        <div className="px-4 pb-3 pt-4 md:px-6">
          <label htmlFor="account" className="sr-only">
            {t("tell.boxLabel")}
          </label>
          <div className="relative">
            <textarea
              id="account"
              ref={boxRef}
              value={p.account}
              onChange={(e) => {
                setAddedHeard(false);
                p.setAccount(e.target.value);
              }}
              onScroll={syncOverlay}
              readOnly={listening === "listening"}
              aria-readonly={listening === "listening" || undefined}
              maxLength={MAX_ACCOUNT}
              rows={12}
              placeholder={recording ? "" : t("tell.placeholder")}
              aria-describedby="account-hint"
              className={`block min-h-[18rem] w-full resize-y rounded-2xl border bg-paper/50 px-4 py-3.5 text-base leading-relaxed text-ink [scrollbar-gutter:stable] placeholder:text-ink-3 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/20 ${listening === "listening" ? "border-brand/50" : "border-line focus:border-brand/50"}`}
              data-testid="account"
              data-listening={listening}
            />
            {interim && (
              // The words not yet confirmed, drawn exactly where the text ends (never part of the box's value).
              <div
                ref={overlayRef}
                aria-hidden
                className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words rounded-2xl border border-transparent px-4 py-3.5 text-base leading-relaxed [scrollbar-gutter:stable]"
                data-testid="interim"
              >
                <span className="invisible">{p.account}</span>
                <span className="text-ink-3">
                  {p.account && !/\s$/.test(p.account) ? " " : ""}
                  {interim}
                </span>
              </div>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-2 text-xs text-ink-3">
            <p id="account-hint" className="max-w-xl leading-relaxed">
              {addedHeard ? <span className="font-medium text-ink-2" data-testid="heard-added">{t("tell.heardAdded")} </span> : null}
              {t("tell.keptHere")}
            </p>
            <span className={`tabular-nums ${left < 200 ? "text-danger" : ""}`} aria-live="polite">
              {left < 500 ? t("tell.left", { n: left }) : null}
            </span>
          </div>
        </div>

        {(p.files.length > 0 || rejected.length > 0) && (
          <div className="border-t border-line px-4 py-3 md:px-6">
            <AttachmentTray rejected={rejected} onDismiss={() => setRejected([])} />
          </div>
        )}
      </section>

      <details className="rounded-2xl bg-sand-soft/70 px-5 py-1 text-sm text-ink-2">
        <summary className="flex min-h-11 cursor-pointer list-none items-center font-medium text-ink [&::-webkit-details-marker]:hidden">{t("tell.helpTitle")}</summary>
        <ul className="mb-4 flex list-disc flex-col gap-1.5 pl-5 leading-relaxed">
          <li>{t("tell.help1")}</li>
          <li>{t("tell.help2")}</li>
          <li>{t("tell.help3")}</li>
        </ul>
      </details>

      {changedSinceSent && <p className="rounded-xl bg-sage-soft px-4 py-3 text-sm text-ink-2" data-testid="account-changed">{t("tell.changed")}</p>}
      {p.error && <ErrorLine text={t(`errors.${p.error}`)} />}

      <div className="flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" onClick={() => p.goTo("begin")} disabled={p.busy || recording} className="btn btn-quiet" data-testid="back">
          <ArrowLeft className="size-4" aria-hidden /> {t("nav.back")}
        </button>
        <button type="button" onClick={() => void p.organise()} disabled={p.busy || recording || !p.account.trim()} className="btn btn-primary btn-lg rounded-xl" data-testid="continue">
          {p.busy ? t("tell.sending") : t("tell.continue")} <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

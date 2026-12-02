"use client";

/**
 * ResponseComposer (plan §6.3, rebuilt 2 Dec 2026): one composer at the foot of the conversation
 * workspace, three ways to contribute to the same conversation. A toolbar holds Write, Speak and
 * Attach with the same size and states; Send sits on the right while writing.
 * - Write: a box that grows with the text; Enter sends, Shift+Enter makes a new line; 2,000
 *   characters per message.
 * - Speak: VoiceInput (microphone, waveform, Done, Cancel, what we heard so far).
 * - Attach: picks photos or PDFs and previews them in the tray above the box. PREVIEW ONLY: there is
 *   no upload route or file storage yet, so files are never sent and the tray says so (`attachments.ts`).
 * The draft and the picked files live in the PortalProvider, so switching ways or going to Review
 * and back never loses them. Switching is paused only while the microphone listens.
 */
import { FileText, Keyboard, Mic, Paperclip, Send, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import { ACCEPT, checkFiles, classify, formatSize, MAX_FILE_BYTES, MAX_FILES, type PickedFile, type Rejection } from "./attachments";
import { usePortal } from "./portal-provider";
import { VoiceInput } from "./voice-input";

const MAX = 2000;
let fileSeq = 0;

export function ResponseComposer({ canTakeOver }: { canTakeOver: boolean }) {
  const p = usePortal();
  const t = useTranslations("portal");
  const [mode, setMode] = useState<"write" | "speak">("write");
  const [recording, setRecording] = useState(false);
  const [rejected, setRejected] = useState<Rejection[]>([]);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const draft = p.draft;

  useEffect(() => {
    if (mode === "write") inputRef.current?.focus({ preventScroll: true });
  }, [mode]);

  // The box grows with what is written (up to about eight lines, then it scrolls).
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [draft, mode]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim() || p.busy) return;
    const text = draft;
    setRejected([]);
    p.setDraft("");
    void p.sendText(text);
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit(e);
    }
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const list = Array.from(e.target.files ?? []);
    e.target.value = ""; // the same file can be picked again after removing it
    const { accepted, rejected: no } = checkFiles(list, p.files.length);
    setRejected(no);
    const picked: PickedFile[] = accepted.map((i) => {
      const f = list[i]!;
      const c = classify(f.name, f.type)!;
      return { id: `f${Date.now().toString(36)}${fileSeq++}`, name: f.name, size: f.size, kind: c.kind, format: c.format, url: c.kind === "image" ? URL.createObjectURL(f) : null };
    });
    if (picked.length) p.setFiles((fs) => [...fs, ...picked]);
  }

  const left = MAX - draft.length;
  const tool = "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45";
  const idle = "text-ink-2 hover:bg-surface-2 hover:text-ink";
  const on = "bg-brand-soft text-brand ring-1 ring-brand/25";

  return (
    <div className="flex flex-col gap-2" data-testid="composer">
      {(p.files.length > 0 || rejected.length > 0) && <AttachmentTray rejected={rejected} onDismiss={() => setRejected([])} />}

      {mode === "write" ? (
        <form id="composer-form" onSubmit={submit}>
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(e) => p.setDraft(e.target.value)}
            onKeyDown={onKey}
            rows={2}
            maxLength={MAX}
            placeholder={t("conv.placeholder")}
            className="block min-h-[3.25rem] w-full resize-none rounded-2xl border border-line bg-paper/60 px-4 py-3 text-[0.9375rem] leading-relaxed text-ink placeholder:text-ink-3 focus:border-brand/50 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/20"
            aria-label={t("conv.inputLabel")}
            aria-describedby="composer-hint"
            data-testid="draft"
          />
        </form>
      ) : (
        <div className="rounded-2xl border border-line bg-paper/60 px-3 py-3">
          <VoiceInput canTakeOver={canTakeOver} onRecordingChange={setRecording} />
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div role="toolbar" aria-label={t("conv.toolbarLabel")} className="flex items-center gap-1">
          <button type="button" aria-pressed={mode === "write"} disabled={recording} onClick={() => {
              setRejected([]);
              setMode("write");
            }} className={`${tool} ${mode === "write" ? on : idle}`} data-testid="mode-write">
            <Keyboard className="size-4" aria-hidden /> {t("conv.write")}
          </button>
          <button type="button" aria-pressed={mode === "speak"} disabled={recording} onClick={() => {
              setRejected([]);
              setMode("speak");
            }} className={`${tool} ${mode === "speak" ? on : idle}`} data-testid="mode-speak">
            <Mic className="size-4" aria-hidden /> {t("conv.speak")}
          </button>
          <button
            type="button"
            disabled={recording || p.files.length >= MAX_FILES}
            onClick={() => fileRef.current?.click()}
            className={`${tool} ${p.files.length ? on : idle}`}
            aria-label={p.files.length ? t("attach.buttonWithCount", { n: p.files.length }) : t("attach.button")}
            data-testid="attach"
          >
            <Paperclip className="size-4" aria-hidden /> {t("attach.short")}
            {p.files.length > 0 && <span className="grid size-5 place-items-center rounded-full bg-brand text-[0.6875rem] font-semibold text-white">{p.files.length}</span>}
          </button>
          <input ref={fileRef} type="file" accept={ACCEPT} multiple onChange={onPick} className="sr-only" tabIndex={-1} aria-hidden data-testid="attach-input" />
        </div>
        {mode === "write" && (
          <div className="flex items-center gap-3">
            {left < 200 ? (
              <span className={`text-xs tabular-nums ${left < 50 ? "text-danger" : "text-ink-3"}`} aria-live="polite">
                {left}
              </span>
            ) : (
              <span id="composer-hint" className="hidden text-xs text-ink-3 lg:inline">
                {t("conv.enterHint")}
              </span>
            )}
            <button type="submit" form="composer-form" disabled={!draft.trim() || p.busy} className="btn btn-primary h-9 min-h-9 rounded-full px-4" data-testid="send">
              <Send className="size-4" aria-hidden /> <span className="hidden sm:inline">{t("conv.send")}</span>
              <span className="sr-only sm:hidden">{t("conv.send")}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Picked files, before sending: a thumbnail for photos, the format for documents, name and size, and
 * a remove button for each. Says plainly that files cannot be sent yet; files that did not fit are
 * listed with the reason.
 */
function AttachmentTray({ rejected, onDismiss }: { rejected: Rejection[]; onDismiss: () => void }) {
  const p = usePortal();
  const t = useTranslations("portal.attach");
  return (
    <div className="flex flex-col gap-2" data-testid="attach-tray">
      {p.files.length > 0 && (
        <>
          <ul className="flex gap-2 overflow-x-auto pb-1" aria-label={t("listLabel")}>
            {p.files.map((f) => (
              <li key={f.id} className="flex w-60 max-w-[80vw] shrink-0 items-center gap-2.5 rounded-xl border border-line bg-surface p-2" data-testid="attach-item">
                {f.url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a local object URL preview; next/image cannot optimise it
                  <img src={f.url} alt="" className="size-11 shrink-0 rounded-lg object-cover ring-1 ring-line" />
                ) : (
                  <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-sand-soft text-ink-2" aria-hidden>
                    <FileText className="size-5" />
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium text-ink" title={f.name}>
                    {f.name}
                  </span>
                  <span className="truncate text-xs text-ink-3">
                    {f.format} · {formatSize(f.size)}
                  </span>
                  <span className="text-[0.6875rem] font-medium text-ink-3">{t("notSent")}</span>
                </span>
                <button type="button" onClick={() => p.setFiles((fs) => fs.filter((x) => x.id !== f.id))} className="grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label={t("remove", { name: f.name })} data-testid="attach-remove">
                  <X className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <p className="rounded-lg bg-sand-soft px-3 py-2 text-xs leading-relaxed text-ink-2" role="status" data-testid="attach-note">
            {t("notice")}
          </p>
        </>
      )}
      {rejected.length > 0 && (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger" data-testid="attach-rejected">
          <ul className="flex flex-col gap-0.5">
            {rejected.map((r, i) => (
              <li key={`${r.name}-${i}`}>{t(`reject.${r.reason}`, { name: r.name, max: MAX_FILES, size: formatSize(MAX_FILE_BYTES) })}</li>
            ))}
          </ul>
          <button type="button" onClick={onDismiss} className="shrink-0 font-medium underline underline-offset-2">
            {t("dismiss")}
          </button>
        </div>
      )}
    </div>
  );
}

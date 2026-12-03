"use client";

/**
 * Attachments on "Tell us what happened" (4 Dec 2026; moved out of the old conversation composer).
 * PREVIEW ONLY: Nivara has no upload route, file storage or scanning yet, so picked files stay in this
 * browser tab and are never sent. Every place they appear says so; nothing pretends a file was uploaded
 * (`attachments.ts`). A thumbnail for photos, the format for documents, name and size, and Remove.
 */
import { FileText, X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ChangeEvent, RefObject } from "react";
import { ACCEPT, checkFiles, classify, formatSize, MAX_FILE_BYTES, MAX_FILES, type PickedFile, type Rejection } from "./attachments";
import { usePortal } from "./portal-provider";

let fileSeq = 0;

/** The hidden file input; `onRejected` gets the files that did not fit, with the reason. */
export function AttachmentInput({ inputRef, onRejected }: { inputRef: RefObject<HTMLInputElement | null>; onRejected: (r: Rejection[]) => void }) {
  const p = usePortal();
  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const list = Array.from(e.target.files ?? []);
    e.target.value = ""; // the same file can be picked again after removing it
    const { accepted, rejected } = checkFiles(list, p.files.length);
    onRejected(rejected);
    const picked: PickedFile[] = accepted.map((i) => {
      const f = list[i]!;
      const c = classify(f.name, f.type)!;
      return { id: `f${Date.now().toString(36)}${fileSeq++}`, name: f.name, size: f.size, kind: c.kind, format: c.format, url: c.kind === "image" ? URL.createObjectURL(f) : null };
    });
    if (picked.length) p.setFiles((fs) => [...fs, ...picked]);
  }
  return <input ref={inputRef} type="file" accept={ACCEPT} multiple onChange={onPick} className="sr-only" tabIndex={-1} aria-hidden data-testid="attach-input" />;
}

/** The picked files and the honest note that they are not sent. `compact` is the Review version. */
export function AttachmentTray({ rejected = [], onDismiss, compact }: { rejected?: Rejection[]; onDismiss?: () => void; compact?: boolean }) {
  const p = usePortal();
  const t = useTranslations("portal.attach");
  if (!p.files.length && !rejected.length) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="attach-tray">
      {p.files.length > 0 && (
        <>
          <ul className={compact ? "grid gap-2 sm:grid-cols-2" : "flex gap-2 overflow-x-auto pb-1"} aria-label={t("listLabel")}>
            {p.files.map((f) => (
              <li key={f.id} className={`flex items-center gap-2.5 rounded-xl border border-line bg-surface p-2 ${compact ? "" : "w-64 max-w-[80vw] shrink-0"}`} data-testid="attach-item">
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
                  <span className="mt-0.5 w-fit rounded bg-sand-soft px-1.5 text-[0.6875rem] font-semibold text-ink-2" data-testid="attach-not-sent">
                    {t("notSent")}
                  </span>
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
          {onDismiss && (
            <button type="button" onClick={onDismiss} className="shrink-0 font-medium underline underline-offset-2">
              {t("dismiss")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

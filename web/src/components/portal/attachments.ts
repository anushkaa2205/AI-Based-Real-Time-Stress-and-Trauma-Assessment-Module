/**
 * Attach in the conversation composer (2 Dec 2026). PREVIEW ONLY: Nivara has no upload route, no
 * file storage and no file scanning yet, so picked files stay in this browser tab and are never sent.
 * The composer says so plainly; nothing pretends a file was uploaded. Agreed limits for the working
 * version (plan B): photos (JPG, PNG, WebP) and PDF, at most 3 files of 2 MB each. Pure: tested in
 * `tests/unit/portal-attachments.test.ts`.
 */

export const MAX_FILES = 3;
export const MAX_FILE_BYTES = 2 * 1024 * 1024;

const TYPES: Record<string, { mime: readonly string[]; kind: "image" | "document" }> = {
  jpg: { mime: ["image/jpeg"], kind: "image" },
  jpeg: { mime: ["image/jpeg"], kind: "image" },
  png: { mime: ["image/png"], kind: "image" },
  webp: { mime: ["image/webp"], kind: "image" },
  pdf: { mime: ["application/pdf"], kind: "document" },
};

/** For the file picker's `accept` attribute. */
export const ACCEPT = [...Object.keys(TYPES).map((e) => `.${e}`), ...new Set(Object.values(TYPES).flatMap((t) => t.mime))].join(",");

export interface PickedFile {
  id: string;
  name: string;
  size: number;
  kind: "image" | "document";
  /** Short format label, e.g. "PDF" */
  format: string;
  /** Object URL for an image preview (revoked when the file is removed) */
  url: string | null;
}

export type Rejection = { name: string; reason: "type" | "size" | "count" };

/** The extension and the browser's reported type must both be allowed and agree. */
export function classify(name: string, mime: string): { kind: "image" | "document"; format: string } | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const t = TYPES[ext];
  if (!t || !name.includes(".") || !t.mime.includes(mime.toLowerCase())) return null;
  return { kind: t.kind, format: ext === "jpeg" ? "JPG" : ext.toUpperCase() };
}

/** Which new files fit next to the ones already picked, and why the rest do not. */
export function checkFiles(incoming: readonly { name: string; size: number; type: string }[], already: number): { accepted: number[]; rejected: Rejection[] } {
  const accepted: number[] = [];
  const rejected: Rejection[] = [];
  incoming.forEach((f, i) => {
    if (!classify(f.name, f.type)) rejected.push({ name: f.name, reason: "type" });
    else if (f.size > MAX_FILE_BYTES) rejected.push({ name: f.name, reason: "size" });
    else if (already + accepted.length >= MAX_FILES) rejected.push({ name: f.name, reason: "count" });
    else accepted.push(i);
  });
  return { accepted, rejected };
}

/** "1.4 MB", "820 KB" */
export function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

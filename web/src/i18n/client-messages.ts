/**
 * Which translated text goes to the browser (speed fix, 4 Dec 2026).
 *
 * Server components read every message on the server, so they need nothing here. Client components
 * ("use client", or hooks they import) only see what a NextIntlClientProvider hands them. Before this
 * fix the root layout sent the whole messages file (every staff, portal and public string) inside
 * every page. Now each part of the site sends only the namespaces its client components use:
 *
 *   - root layout      → ROOT_CLIENT_MESSAGES   (home, track, login, password pages)
 *   - (staff) layout   → STAFF_CLIENT_MESSAGES  (all staff portals)
 *   - /start layout    → PORTAL_CLIENT_MESSAGES (the portal journey)
 *
 * A nested provider replaces the one above it, so each list must be complete for its part of the site.
 *
 * WHEN YOU ADD useTranslations("x") TO A CLIENT COMPONENT: add "x" (or its parent) to the list for
 * the part of the site where that component appears. If you forget, the page shows the raw key
 * (for example "staff.case.title") and the console logs MISSING_MESSAGE.
 */
import type { AbstractIntlMessages } from "next-intl";

export const ROOT_CLIENT_MESSAGES = ["languageNames", "login", "account", "public.header", "public.nav", "public.trackForm"] as const;

export const STAFF_CLIENT_MESSAGES = ["languageNames", "public.nav", "staff"] as const;

export const PORTAL_CLIENT_MESSAGES = ["languageNames", "public.header", "public.nav", "portal"] as const;

/** Copies only the given namespaces (dotted paths allowed, e.g. "public.nav") out of a messages object. */
export function pickMessages(messages: AbstractIntlMessages, paths: readonly string[]): AbstractIntlMessages {
  const out: Record<string, unknown> = {};
  for (const path of paths) {
    const parts = path.split(".");
    let value: unknown = messages;
    for (const part of parts) value = value && typeof value === "object" ? (value as Record<string, unknown>)[part] : undefined;
    if (value === undefined) continue;
    let target = out;
    for (const part of parts.slice(0, -1)) target = (target[part] ??= {}) as Record<string, unknown>;
    target[parts[parts.length - 1]!] = value;
  }
  return out as AbstractIntlMessages;
}

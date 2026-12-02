"use client";

/**
 * Supervisors only (AL-D9, hasini_allocation.md §3.6, FR-CASE-02): a live notice when a case is left waiting with
 * no counsellor (a staffing gap), from `allocation.unassigned` on the supervisors' channel. Shows the latest few,
 * newest first, until dismissed. Docket, band and the reason only.
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { useRealtime, type Envelope } from "@/components/realtime/realtime-provider";
import { SUPERVISORS } from "@/lib/realtime/channels";

export interface WaitingItem {
  caseId: string;
  docketNumber: string;
  band: string | null;
  reason: string;
  at: string;
}

/** How many waiting cases the notice lists. */
export const WAITING_SHOWN = 5;

/** Pure: adds a new event, newest first, one row per case (its latest reason), at most `max` rows. */
export function addWaiting(list: readonly WaitingItem[], item: WaitingItem, max = WAITING_SHOWN): WaitingItem[] {
  return [item, ...list.filter((w) => w.caseId !== item.caseId)].slice(0, max);
}

const KNOWN_REASONS = ["NO_ONE_ON_DUTY", "ALL_WINDING_DOWN", "ALL_AT_LIMIT", "NO_LANGUAGE_MATCH", "OFF_DUTY", "NOT_OPENED"];

export function WaitingNotice({ caseHref }: { caseHref: string | null }) {
  const t = useTranslations("staff");
  const [items, setItems] = useState<WaitingItem[]>([]);
  const onEvent = useCallback((env: Envelope) => {
    if (env.event !== "allocation.unassigned") return;
    setItems((list) => addWaiting(list, env.data as WaitingItem));
  }, []);
  useRealtime([SUPERVISORS], onEvent);

  if (!items.length) return null;
  return (
    <section role="status" aria-live="polite" data-testid="waiting-notice" className="border-b border-line bg-surface px-4 py-3 md:px-8">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{t("waitingNotice.title", { count: items.length })}</p>
          <ul className="mt-1 space-y-1 text-sm">
            {items.map((w) => (
              <li key={w.caseId} data-testid="waiting-row" className="flex flex-wrap items-center gap-x-2">
                <span className="font-mono">{w.docketNumber}</span>
                <span>· {t(`bands.${w.band ?? "none"}`)}</span>
                <span className="text-ink-2">· {KNOWN_REASONS.includes(w.reason) ? t(`assign.reasons.${w.reason}`) : w.reason}</span>
                {caseHref && (
                  <Link href={`${caseHref}/${w.caseId}`} className="underline">
                    {t("waitingNotice.open")}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
        <button type="button" className="text-sm underline" onClick={() => setItems([])}>
          {t("waitingNotice.dismiss")}
        </button>
      </div>
    </section>
  );
}

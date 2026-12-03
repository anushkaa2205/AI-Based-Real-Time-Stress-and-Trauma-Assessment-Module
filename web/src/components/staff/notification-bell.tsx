"use client";

/**
 * Notification bell in the staff top bar (supervisor portal part 4). It replaces the alert banner and the waiting
 * notice (tasks 5.6, H.6, H.7, AL-D9). No sound anywhere.
 * - Open alerts (Critical first) with Acknowledge and Open case. Polls every 10 s (fallback when real time is down);
 *   each poll also lets the server run due jobs (escalations).
 * - Supervisors: live updates (a case waiting with no counsellor, a shift ended with open cases, someone went off
 *   duty with open cases).
 * - The badge counts open alerts plus unread updates; a new or escalated Critical alert opens the pop-up by itself,
 *   and the tab title shows the open Critical count.
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRealtime, type Envelope } from "@/components/realtime/realtime-provider";
import { decideAttention, readHeard, titleWithCount, writeHeard, type HeardMap } from "./alert-attention";
import { addNotice, noticeFromEvent, noticeKey, type Notice } from "./notices";

interface AlertItem {
  id: string;
  caseId: string;
  docketNumber: string;
  level: "CRITICAL" | "HIGH";
  reason: string;
  escalationLevel: number;
  createdAt: string;
}

const POLL_MS = 10_000;
const KNOWN_REASONS = ["NO_ONE_ON_DUTY", "ALL_WINDING_DOWN", "ALL_AT_LIMIT", "NO_LANGUAGE_MATCH", "OFF_DUTY", "NOT_OPENED"];

/** Critical first, then the newest. */
function byUrgency(a: AlertItem, b: AlertItem): number {
  if (a.level !== b.level) return a.level === "CRITICAL" ? -1 : 1;
  return b.createdAt.localeCompare(a.createdAt);
}

/** sessionStorage, or null where it is blocked. */
function tabStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function NotificationBell({
  alertChannels,
  noticeChannels,
  showAlerts,
  caseHref,
}: {
  alertChannels: string[];
  /** the supervisors' channel for supervisors; empty for everyone else */
  noticeChannels: string[];
  showAlerts: boolean;
  caseHref: string | null;
}) {
  const t = useTranslations("staff.bell");
  const ta = useTranslations("staff.alerts");
  const st = useTranslations("staff");
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [unread, setUnread] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const heard = useRef<HeardMap | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/staff/alerts?status=OPEN", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { items: AlertItem[] };
      setAlerts([...data.items].sort(byUrgency));
      const storage = tabStorage();
      const decision = decideAttention(data.items, heard.current ?? readHeard(storage));
      heard.current = decision.heard;
      writeHeard(storage, decision.heard);
      if (decision.attention) {
        setOpen(true);
        setUnread(new Set());
      }
    } catch {
      /* offline: try again on the next tick */
    }
  }, []);

  useEffect(() => {
    if (!showAlerts) return;
    const first = setTimeout(load, 0);
    const timer = setInterval(load, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load, showAlerts]);

  useRealtime(showAlerts ? alertChannels : [], (env) => {
    if (env.event.startsWith("alert.")) void load();
  });

  const onNotice = useCallback((env: Envelope) => {
    const n = noticeFromEvent(env.event, env.data);
    if (!n) return;
    setNotices((list) => addNotice(list, n));
    setUnread((s) => new Set(s).add(noticeKey(n)));
  }, []);
  useRealtime(noticeChannels, onNotice);

  // Open Critical count in the tab title (H.7). A watch on <title> puts it back after page navigation.
  const criticalCount = alerts.filter((a) => a.level === "CRITICAL").length;
  useEffect(() => {
    const apply = () => {
      const want = titleWithCount(document.title, criticalCount);
      if (document.title !== want) document.title = want;
    };
    apply();
    const watch = new MutationObserver(apply);
    watch.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      watch.disconnect();
      document.title = titleWithCount(document.title, 0);
    };
  }, [criticalCount]);

  // Close with Escape or a click outside.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  async function ack(id: string) {
    setBusy(id);
    await fetch(`/api/v1/staff/alerts/${id}/ack`, { method: "POST" }).catch(() => undefined);
    setBusy(null);
    void load();
  }

  const count = alerts.length + unread.size;
  const reason = (r: string) => (KNOWN_REASONS.includes(r) ? st(`assign.reasons.${r}`) : r);

  return (
    <div ref={box} className="relative" data-testid="notification-bell">
      <button
        ref={button}
        type="button"
        onClick={() => {
          // Opening marks the updates as read.
          if (!open) setUnread(new Set());
          setOpen(!open);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t("label", { count })}
        className={`btn btn-sm relative ${criticalCount ? "border-danger text-danger" : ""}`}
        data-testid="bell-button"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {count > 0 && (
          <span aria-hidden className={`num absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full px-1 text-[11px] font-semibold text-white ${criticalCount ? "bg-danger" : "bg-ink"}`} data-testid="bell-count">
            {count}
          </span>
        )}
      </button>
      {/* Screen readers hear about open Critical alerts even with the pop-up closed. */}
      <p className="sr-only" aria-live="assertive">
        {criticalCount ? t("liveCritical", { count: criticalCount }) : ""}
      </p>

      {open && (
        <div role="dialog" aria-label={t("title")} className="absolute right-0 top-full z-50 mt-2 flex max-h-[70vh] w-[min(30rem,92vw)] flex-col gap-3 overflow-y-auto rounded-xl border border-line bg-white p-3 shadow-lg" data-testid="bell-panel">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{t("title")}</h2>
            <button type="button" onClick={() => setOpen(false)} className="link text-sm">
              {t("close")}
            </button>
          </div>

          {showAlerts && alerts.length > 0 && (
            <section className="flex flex-col gap-2" aria-label={t("alerts")}>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-3">{t("alerts")}</h3>
              {alerts.map((a) => (
                <div
                  key={a.id}
                  role="alert"
                  data-testid={`alert-${a.level}`}
                  className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line border-l-[6px] bg-white px-3 py-2 ${a.level === "CRITICAL" ? "border-l-danger" : "border-l-[#c4511a]"}`}
                >
                  <strong className={`text-xs uppercase tracking-wide ${a.level === "CRITICAL" ? "text-danger" : "text-[#7a2e0b]"}`}>{a.level === "CRITICAL" ? ta("critical") : ta("high")}</strong>
                  <span className="num text-sm font-semibold">{a.docketNumber}</span>
                  <span className="min-w-40 flex-1 text-sm text-ink-2">{a.reason}</span>
                  {a.escalationLevel > 0 && <span className="tag border-line">{ta("escalated", { level: a.escalationLevel })}</span>}
                  {caseHref && (
                    <Link href={`${caseHref}/${a.caseId}`} onClick={() => setOpen(false)} className="link text-sm font-semibold">
                      {ta("open")}
                    </Link>
                  )}
                  <button type="button" onClick={() => ack(a.id)} disabled={busy === a.id} className={`btn btn-sm ${a.level === "CRITICAL" ? "btn-danger" : "btn-primary"}`}>
                    {ta("ack")}
                  </button>
                </div>
              ))}
            </section>
          )}

          {notices.length > 0 && (
            <section className="flex flex-col gap-2" aria-label={t("notices")}>
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-3">{t("notices")}</h3>
                <button type="button" onClick={() => setNotices([])} className="link text-xs">
                  {t("clear")}
                </button>
              </div>
              <ul className="flex flex-col gap-1 text-sm">
                {notices.map((n) =>
                  n.kind === "WAITING" ? (
                    <li key={noticeKey(n)} data-testid="waiting-row" className="flex flex-wrap items-center gap-x-2 rounded-lg bg-surface px-3 py-2">
                      <span>{t("waiting")}</span>
                      <span className="font-mono">{n.docketNumber}</span>
                      <span>· {st(`bands.${n.band ?? "none"}`)}</span>
                      <span className="text-ink-2">· {reason(n.reason)}</span>
                      {caseHref && (
                        <Link href={`${caseHref}/${n.caseId}`} onClick={() => setOpen(false)} className="link">
                          {ta("open")}
                        </Link>
                      )}
                    </li>
                  ) : (
                    <li key={noticeKey(n)} data-testid="staff-notice" className="rounded-lg bg-surface px-3 py-2">
                      {t(n.kind === "SHIFT_ENDED" ? "shiftEnded" : "offDuty", { name: n.name, count: n.openCases })}
                    </li>
                  ),
                )}
              </ul>
            </section>
          )}

          {(!showAlerts || alerts.length === 0) && notices.length === 0 && <p className="text-sm text-ink-3">{t("empty")}</p>}
        </div>
      )}
    </div>
  );
}

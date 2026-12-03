"use client";

/**
 * Risk-sorted case queue (task 5.2, FR-CASE-01, FR-RISK-05). Live: re-fetches
 * when a case or assessment changes on the queue channel; also every 10 s.
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRealtime } from "@/components/realtime/realtime-provider";
import { BandBadge, useWaitingFor } from "./band-badge";
import { EmptyState, PageHeader, TableSkeleton } from "./page-header";

import { CASE_STATUSES, CHANNELS, RISK_BANDS, type RiskBand } from "@/models/enums";

/** Band filter buttons, most urgent first; "" is All (H.7). */
export const BAND_FILTERS: readonly ("" | RiskBand)[] = ["", ...[...RISK_BANDS].reverse()];

/** Supervisor portal part 6: the "waiting longer than" choices, in hours. */
export const AGE_FILTERS = [4, 24, 72] as const;

/** Query string for one queue page (H.7 adds the band filter; supervisor portal part 6 adds counsellor, age and flagged). */
export function queueQuery(o: { mine: boolean; docket: string; band: "" | RiskBand; cursor: string | null; counsellor?: string; waitingOver?: number; flagged?: boolean }): string {
  const qs = new URLSearchParams({ limit: "100" });
  if (o.mine) qs.set("assignedTo", "me");
  else if (o.counsellor) qs.set("assignedTo", o.counsellor);
  if (o.waitingOver) qs.set("waitingOver", String(o.waitingOver));
  if (o.flagged) qs.set("flagged", "true");
  if (o.docket.trim()) qs.set("docket", o.docket.trim());
  if (o.band) qs.set("band", o.band);
  if (o.cursor) qs.set("cursor", o.cursor);
  return qs.toString();
}

interface Item {
  id: string;
  docketNumber: string;
  isPortal?: boolean;
  band: string | null;
  svi: number | null;
  status: string;
  channel?: string;
  language?: string;
  district: { id: string; name: string } | null;
  assignedTo: { id: string; name: string } | null;
  waitingSince: string;
  topReason?: string;
  limitedConfidence: boolean;
  openAlert: { id: string; level: string; escalationLevel: number } | null;
  flagged?: boolean;
}

/** `showMine`: the "Only my cases" filter, for supervisors only; a counsellor's queue is already only theirs (A.6b). */
export function CaseQueue({ channels, caseHref, showMine = true }: { channels: string[]; caseHref: string | null; showMine?: boolean }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [mine, setMine] = useState(false);
  const [docket, setDocket] = useState("");
  const [band, setBand] = useState<"" | RiskBand>("");
  // Supervisor portal part 6: supervisor filters (counsellor, waiting time, flagged).
  const [counsellor, setCounsellor] = useState("");
  const [waitingOver, setWaitingOver] = useState(0);
  const [flagged, setFlagged] = useState(false);
  const [counsellors, setCounsellors] = useState<{ id: string; name: string }[]>([]);
  const [pages, setPages] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState(false);
  const t = useTranslations("staff");
  const waitingFor = useWaitingFor();
  const channelLabel = (c: string) => ((CHANNELS as readonly string[]).includes(c) ? t(`channels.${c}`) : c);
  const statusLabel = (s: string) => ((CASE_STATUSES as readonly string[]).includes(s) ? t(`status.${s}`) : s);

  const latest = useRef(0);

  const load = useCallback(async () => {
    const run = ++latest.current;
    try {
      // Every page loaded so far is refreshed, so a case further down never drops out of view.
      const all: Item[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < pages; page++) {
        const qs = queueQuery({ mine, docket, band, cursor, counsellor, waitingOver, flagged });
        const res = await fetch(`/api/v1/staff/cases?${qs}`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { items: Item[]; nextCursor: string | null };
        all.push(...body.items);
        cursor = body.nextCursor;
        if (!cursor) break;
      }
      if (run !== latest.current) return; // a newer search has started; drop this older answer
      setItems(all);
      setHasMore(!!cursor);
      setNow(Date.now());
      setError(false);
    } catch {
      if (run === latest.current) setError(true);
    }
  }, [mine, docket, band, pages, counsellor, waitingOver, flagged]);

  // The counsellor list for the filter: supervisors only (the endpoint refuses everyone else).
  useEffect(() => {
    if (!showMine) return;
    let live = true;
    void fetch("/api/v1/staff/supervisor/users", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ items: { id: string; name: string; role: string; isActive: boolean }[] }>) : null))
      .then((b) => {
        if (live && b) setCounsellors(b.items.filter((u) => u.role === "COUNSELLOR" && u.isActive).map((u) => ({ id: u.id, name: u.name })));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [showMine]);

  // While a docket is being typed, wait for a pause before asking the server.
  const delay = docket.trim() ? 300 : 0;
  useEffect(() => {
    const first = setTimeout(load, delay);
    const timer = setInterval(load, 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load, delay]);

  useRealtime(channels, (env) => {
    if (env.event === "case.updated" || env.event === "case.created" || env.event === "assessment.updated") void load();
  });

  return (
    <section className="flex flex-col gap-5">
      <PageHeader title={t("queue.title")} lead={t("queue.lead")}>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-ink-2">
            <span className="sr-only">{t("queue.search")}</span>
            <input
              type="search"
              value={docket}
              onChange={(e) => {
                setDocket(e.target.value);
                setPages(1);
              }}
              placeholder={t("queue.searchPlaceholder")}
              className="field min-h-9 w-56"
              data-testid="queue-search"
            />
          </label>
          {showMine && (
            <label className="flex items-center gap-2 text-sm text-ink-2">
              <input
                type="checkbox"
                className="size-4 accent-brand"
                checked={mine}
                onChange={(e) => {
                  setMine(e.target.checked);
                  setPages(1);
                }}
              />
              {t("queue.mine")}
            </label>
          )}
          {showMine && counsellors.length > 0 && (
            <label className="flex items-center gap-2 text-sm text-ink-2">
              <span>{t("queueFilters.counsellor")}</span>
              <select
                value={counsellor}
                disabled={mine}
                onChange={(e) => {
                  setCounsellor(e.target.value);
                  setPages(1);
                }}
                className="field min-h-9 w-auto"
                data-testid="queue-counsellor"
              >
                <option value="">{t("queueFilters.anyCounsellor")}</option>
                {counsellors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {showMine && (
            <>
              <label className="flex items-center gap-2 text-sm text-ink-2">
                <span>{t("queueFilters.age")}</span>
                <select
                  value={waitingOver}
                  onChange={(e) => {
                    setWaitingOver(Number(e.target.value));
                    setPages(1);
                  }}
                  className="field min-h-9 w-auto"
                  data-testid="queue-age"
                >
                  <option value={0}>{t("queueFilters.anyAge")}</option>
                  {AGE_FILTERS.map((h) => (
                    <option key={h} value={h}>
                      {t("queueFilters.over", { h })}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-ink-2">
                <input
                  type="checkbox"
                  className="size-4 accent-brand"
                  checked={flagged}
                  onChange={(e) => {
                    setFlagged(e.target.checked);
                    setPages(1);
                  }}
                  data-testid="queue-flagged"
                />
                {t("queueFilters.flaggedOnly")}
              </label>
            </>
          )}
        </div>
      </PageHeader>
      <div role="group" aria-label={t("queue.band")} className="flex flex-wrap gap-2" data-testid="band-filter">
        {BAND_FILTERS.map((b) => (
          <button
            key={b || "all"}
            type="button"
            aria-pressed={band === b}
            onClick={() => {
              setBand(b);
              setPages(1);
            }}
            className={`btn btn-sm ${band === b ? "btn-primary" : "btn-secondary"}`}
            data-band-filter={b || "ALL"}
          >
            {b ? t(`bands.${b}`) : t("analytics.all")}
          </button>
        ))}
      </div>
      {error && (
        <p role="status" className="text-sm text-warn">
          {t("queue.refreshFailed")}
        </p>
      )}
      {items === null ? (
        <TableSkeleton cols={6} />
      ) : items.length === 0 ? (
        <EmptyState>
          <p className="font-medium text-ink-2">{docket.trim() ? t("queue.noMatch") : t("queue.empty")}</p>
          <p className="text-sm">{t("queue.emptyHint")}</p>
        </EmptyState>
      ) : (
        <div className="card overflow-x-auto">
          <table className="data-table" data-testid="queue">
            <thead>
              <tr>
                <th>{t("queue.band")}</th>
                <th className="text-right">{t("queue.svi")}</th>
                <th>{t("queue.docket")}</th>
                <th>{t("queue.waiting")}</th>
                <th>{t("queue.reason")}</th>
                <th>{t("queue.channel")}</th>
                <th>{t("queue.assigned")}</th>
                <th>{t("queue.district")}</th>
                <th>{t("queue.status")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id} data-testid="queue-row" data-band={c.band ?? ""} data-svi={c.svi ?? ""}>
                  <td>
                    <div className="flex flex-col items-start gap-1">
                      <BandBadge band={c.band} />
                      {c.flagged && (
                        <span className="tag tag-warn" data-testid="queue-flag">
                          {t("queueFilters.flagged")}
                        </span>
                      )}
                      {c.openAlert && <span className="text-xs font-semibold text-danger">{t("queue.openAlert", { level: t(`bands.${c.openAlert.level}`).toLowerCase() })}</span>}
                    </div>
                  </td>
                  <td className="num text-right">
                    {c.svi ?? "–"}
                    {c.limitedConfidence && (
                      <span className="ml-1 text-xs text-ink-3" title={t("queue.limitedTitle")}>
                        {t("queue.limited")}
                      </span>
                    )}
                  </td>
                  <td className="num whitespace-nowrap">
                    {caseHref ? (
                      <Link href={`${caseHref}/${c.id}`} className="link font-medium">
                        {c.docketNumber}
                      </Link>
                    ) : (
                      c.docketNumber
                    )}{" "}
                  </td>
                  <td className="whitespace-nowrap text-ink-2">{waitingFor(c.waitingSince, now)}</td>
                  <td className="max-w-[18rem] text-ink-2">{c.topReason ?? ""}</td>
                  <td className="text-ink-2">{c.channel ? channelLabel(c.channel) : "–"}</td>
                  <td className={c.assignedTo ? "" : "text-ink-3"}>{c.assignedTo?.name ?? t("queue.unassigned")}</td>
                  <td className="text-ink-2">{c.district?.name ?? "–"}</td>
                  <td>
                    <span className="tag">{statusLabel(c.status)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {hasMore && (
            <div className="flex justify-center border-t border-line p-3">
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => setPages((n) => n + 1)} data-testid="queue-more">
                {t("queue.loadMore")}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

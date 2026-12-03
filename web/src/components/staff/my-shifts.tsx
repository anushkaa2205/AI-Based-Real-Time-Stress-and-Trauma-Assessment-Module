"use client";

/** My shifts (supervisor portal 3.3): read-only list of my next two weeks, grouped by day, India time. */
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { MyShiftsDto } from "@/contracts/shifts";
import { indiaMidnight } from "@/core/shifts/times";
import { EmptyState, TableSkeleton } from "./page-header";
import { shiftLabel, useShiftTypes } from "./shift-label";

export function MyShifts() {
  const t = useTranslations("staff.myShifts");
  const sh = useTranslations("staff.shift");
  const locale = useLocale();
  const [data, setData] = useState<MyShiftsDto | null>(null);
  const [failed, setFailed] = useState(false);
  const types = useShiftTypes();

  useEffect(() => {
    let live = true;
    fetch("/api/v1/staff/me/shifts", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const d = (await r.json()) as MyShiftsDto;
        if (live) setData(d);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  if (failed) return <p role="status">{t("failed")}</p>;
  if (!data) return <TableSkeleton rows={4} cols={3} />;

  const label = (k: string) => shiftLabel(k, types, (key) => sh(`names.${key}`));
  const day = (date: string) => indiaMidnight(date).toLocaleDateString(`${locale}-IN`, { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
  const time = (iso: string) => new Date(iso).toLocaleTimeString(`${locale}-IN`, { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const rows = [
    ...data.items.map((w) => ({ date: w.date, key: w.start, text: label(w.shift), when: `${time(w.start)} – ${time(w.end)}`, extra: w.extendedBy ? t("extended", { minutes: w.extendedBy }) : null })),
    ...data.leave.map((l) => ({ date: l.date, key: `leave-${l.date}-${l.shift ?? ""}`, text: l.shift ? t("leaveShift", { shift: label(l.shift) }) : t("leaveDay"), when: "", extra: null })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));

  return (
    <section className="flex flex-col gap-3" data-testid="my-shifts">
      {!data.hasPattern && <p className="text-sm text-ink-3">{t("noPattern")}</p>}
      {rows.length === 0 ? (
        <EmptyState>{t("empty")}</EmptyState>
      ) : (
        <div className="card overflow-x-auto">
          <table className="data-table text-sm">
            <thead>
              <tr>
                <th scope="col">{t("day")}</th>
                <th scope="col">{t("shift")}</th>
                <th scope="col">{t("time")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} data-testid="my-shift-row">
                  <td>{day(r.date)}</td>
                  <td>{r.text}</td>
                  <td>
                    {r.when}
                    {r.extra && <span className="ml-2 text-xs text-ink-3">({r.extra})</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

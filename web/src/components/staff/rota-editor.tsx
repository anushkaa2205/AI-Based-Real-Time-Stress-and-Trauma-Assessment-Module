"use client";

/**
 * Rota editor (task A.4, FR-CASE-02; hasini_allocation.md §2.2, §6). The supervisor sets each person's weekly
 * pattern (one shift per weekday) and adds leave, a different shift, or an extra shift for a date. People
 * with no pattern are not limited by shifts (AL-D21); the table says so.
 */
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { ShiftStaffItem } from "@/contracts/shifts";
import { addDays, indiaDate, indiaMidnight } from "@/core/shifts/times";
import { SHIFTS, type Shift } from "@/models/enums";
import { ROTA_CHANGED } from "./coverage-strip";
import { forgetShiftTypes, shiftLabel, useShiftTypes } from "./shift-label";
import { SHIFT_TYPES_CHANGED } from "./shift-types-editor";
import { EmptyState, TableSkeleton } from "./page-header";

/** Monday first, as staff read a week; values are JS weekdays (0 = Sunday). */
export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;
export type WeekGrid = Record<number, Shift | "">;

interface PatternRow {
  userId: string;
  shift: Shift;
  weekdays: number[];
  validFrom: string;
  validTo: string | null;
}

/** Pure: the weekly grid now in force for one person (patterns that have ended are ignored; later ones win). */
export function gridFromPatterns(
  patterns: readonly PatternRow[],
  today: string,
): WeekGrid {
  const grid: WeekGrid = { 0: "", 1: "", 2: "", 3: "", 4: "", 5: "", 6: "" };
  const live = patterns
    .filter((p) => !p.validTo || p.validTo >= today)
    .sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  for (const p of live) for (const d of p.weekdays) grid[d] = p.shift;
  return grid;
}

/** Pure: the grid as patterns, one per shift used, starting `validFrom`. An empty grid = no schedule. */
export function patternsFromGrid(
  grid: WeekGrid,
  validFrom: string,
): { shift: Shift; weekdays: number[]; validFrom: string }[] {
  // Built-in types first (in their usual order), then added ones by key (supervisor portal 3.3).
  const used = [
    ...new Set(WEEK.map((d) => grid[d]).filter((s): s is Shift => !!s)),
  ];
  const order = (s: Shift) => {
    const i = (SHIFTS as readonly string[]).indexOf(s);
    return i < 0 ? SHIFTS.length : i;
  };
  used.sort((a, b) => order(a) - order(b) || (a < b ? -1 : 1));
  return used.map((shift) => ({
    shift,
    weekdays: WEEK.filter((d) => grid[d] === shift).sort(),
    validFrom,
  }));
}

/** Pure: an extra shift given as India date + "HH:MM" times; an end at or before the start is the next day. */
/** Pure (supervisor portal 3.3, bulk assign): set one shift (or Off) on the chosen weekdays, keeping the other days. */
export function applyBulk(
  grid: WeekGrid,
  shift: Shift | "",
  days: readonly number[],
): WeekGrid {
  const next = { ...grid };
  for (const d of days) next[d] = shift;
  return next;
}

export function extraWindow(
  date: string,
  start: string,
  end: string,
): { start: string; end: string } {
  const toMin = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const base = indiaMidnight(date).getTime();
  const s = toMin(start);
  let e = toMin(end);
  if (e <= s) e += 24 * 60;
  return {
    start: new Date(base + s * 60_000).toISOString(),
    end: new Date(base + e * 60_000).toISOString(),
  };
}

interface ExceptionRow {
  id: string;
  userId: string;
  date: string;
  kind: "LEAVE" | "CHANGE" | "EXTRA" | "EXTENSION";
  shift: Shift | null;
  start: string | null;
  end: string | null;
  minutes: number | null;
  reason: string | null;
}

export function RotaEditor() {
  const t = useTranslations("staff.rota");
  const sh = useTranslations("staff.shift");
  const roles = useTranslations("staff.roles");
  const locale = useLocale();
  const [people, setPeople] = useState<ShiftStaffItem[] | null>(null);
  const [grids, setGrids] = useState<Record<string, WeekGrid>>({});
  const [exceptions, setExceptions] = useState<ExceptionRow[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [kind, setKind] = useState<"LEAVE" | "CHANGE" | "EXTRA" | "SWAP">(
    "LEAVE",
  );
  // Supervisor portal 3.5: a one-off "let this person go on duty now" (logged).
  const [overrideFor, setOverrideFor] = useState<string | null>(null);
  // Supervisor portal 3.3: filter by role; select several people and set a shift for them at once.
  const [roleFilter, setRoleFilter] = useState<string>("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkDays, setBulkDays] = useState<Set<number>>(new Set());
  const [bulkShift, setBulkShift] = useState<string>("");
  const [bulkBusy, setBulkBusy] = useState(false);
  // Supervisor portal 3.3: shift types come from the server (built-in names while loading).
  const [typesVersion, setTypesVersion] = useState(0);
  const types = useShiftTypes(true, typesVersion);
  const label = (k: string) =>
    shiftLabel(k, types, (key) => sh(`names.${key}`));
  const usable: Shift[] = types
    ? types.filter((x) => !x.isArchived).map((x) => x.key)
    : [...SHIFTS];
  useEffect(() => {
    const reload = () => {
      forgetShiftTypes();
      setTypesVersion((v) => v + 1);
    };
    window.addEventListener(SHIFT_TYPES_CHANGED, reload);
    return () => window.removeEventListener(SHIFT_TYPES_CHANGED, reload);
  }, []);
  const today = indiaDate(new Date());

  const load = useCallback(async () => {
    const [s, p, e] = await Promise.all([
      fetch("/api/v1/staff/shifts/staff", { cache: "no-store" }).catch(
        () => null,
      ),
      fetch("/api/v1/staff/shifts/patterns", { cache: "no-store" }).catch(
        () => null,
      ),
      fetch(
        `/api/v1/staff/shifts/exceptions?from=${today}&to=${addDays(today, 14)}`,
        { cache: "no-store" },
      ).catch(() => null),
    ]);
    if (!s?.ok || !p?.ok || !e?.ok) return setMsg(t("failed"));
    const staff = ((await s.json()) as { items: ShiftStaffItem[] }).items;
    const patterns = ((await p.json()) as { items: PatternRow[] }).items;
    setPeople(staff);
    setGrids(
      Object.fromEntries(
        staff.map((x) => [
          x.id,
          gridFromPatterns(
            patterns.filter((q) => q.userId === x.id),
            today,
          ),
        ]),
      ),
    );
    setExceptions(((await e.json()) as { items: ExceptionRow[] }).items);
  }, [t, today]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  const changed = (text: string) => {
    setMsg(text);
    window.dispatchEvent(new Event(ROTA_CHANGED));
    void load();
  };

  async function grantOverride(
    e: FormEvent<HTMLFormElement>,
    person: ShiftStaffItem,
  ) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const res = await fetch("/api/v1/staff/shifts/duty-override", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: person.id,
        minutes: Number(f.get("minutes") ?? 240),
        reason: String(f.get("reason") ?? "").trim(),
      }),
    }).catch(() => null);
    if (res?.ok) {
      setOverrideFor(null);
      setMsg(t("overrideDone", { name: person.name }));
      void load();
    } else setMsg(res?.status === 400 ? t("overrideReason") : t("failed"));
  }

  async function putGrid(personId: string, grid: WeekGrid): Promise<boolean> {
    const res = await fetch(`/api/v1/staff/shifts/patterns/${personId}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ patterns: patternsFromGrid(grid, today) }),
    }).catch(() => null);
    return res?.ok === true;
  }

  async function save(person: ShiftStaffItem) {
    if (await putGrid(person.id, grids[person.id]!))
      changed(t("saved", { name: person.name }));
    else setMsg(t("failed"));
  }

  async function applyToPicked() {
    const ids = (people ?? [])
      .filter((p) => picked.has(p.id) && (!roleFilter || p.role === roleFilter))
      .map((p) => p.id);
    if (!ids.length || !bulkDays.size) return setMsg(t("bulkNone"));
    setBulkBusy(true);
    let ok = 0;
    for (const id of ids)
      if (
        await putGrid(
          id,
          applyBulk(grids[id]!, bulkShift as Shift | "", [...bulkDays]),
        )
      )
        ok++;
    setBulkBusy(false);
    setPicked(new Set());
    if (ok === ids.length) changed(t("bulkDone", { count: ok }));
    else {
      setMsg(t("bulkPartial", { ok, count: ids.length }));
      window.dispatchEvent(new Event(ROTA_CHANGED));
      void load();
    }
  }

  async function addException(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const userId = String(f.get("userId") ?? "");
    const date = String(f.get("date") ?? "");
    const shift = String(f.get("shift") ?? "");
    if (kind === "SWAP") {
      const form = e.currentTarget;
      const swap = {
        userA: userId,
        userB: String(f.get("otherId") ?? ""),
        date,
        reason: String(f.get("reason") ?? ""),
      };
      const r = await fetch("/api/v1/staff/shifts/swap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(swap),
      }).catch(() => null);
      if (r?.ok) {
        form.reset();
        changed(t("swapped", { date }));
      } else setMsg(r && r.status < 500 ? t("swapFailed") : t("failed"));
      return;
    }
    const body =
      kind === "EXTRA"
        ? {
            kind,
            userId,
            date,
            ...extraWindow(
              date,
              String(f.get("start") ?? ""),
              String(f.get("end") ?? ""),
            ),
            reason: String(f.get("reason") ?? ""),
          }
        : kind === "CHANGE"
          ? { kind, userId, date, shift }
          : { kind, userId, date, ...(shift ? { shift } : {}) };
    const res = await fetch("/api/v1/staff/shifts/exceptions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    if (res?.ok) {
      e.currentTarget.reset();
      changed(t("added"));
    } else setMsg(res?.status === 409 ? t("clash") : t("failed"));
  }

  async function remove(id: string) {
    const res = await fetch(`/api/v1/staff/shifts/exceptions/${id}`, {
      method: "DELETE",
    }).catch(() => null);
    if (res?.ok) changed(t("removed"));
    else setMsg(t("failed"));
  }

  const name = (id: string) => people?.find((p) => p.id === id)?.name ?? "–";
  const dayLabel = (date: string) =>
    indiaMidnight(date).toLocaleDateString(`${locale}-IN`, {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "Asia/Kolkata",
    });
  const time = (iso: string) =>
    new Date(iso).toLocaleTimeString(`${locale}-IN`, {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    });
  const describe = (x: ExceptionRow) =>
    x.kind === "EXTRA" && x.start && x.end
      ? `${time(x.start)}–${time(x.end)}`
      : x.kind === "EXTENSION"
        ? `${x.shift ? label(x.shift) : ""} ${t("extendedBy", { minutes: x.minutes ?? 0 })}`
        : x.shift
          ? label(x.shift)
          : t("wholeDay");

  return (
    <section className="flex flex-col gap-8">
      {msg && (
        <p
          role="status"
          className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink-2"
          data-testid="rota-message"
        >
          {msg}
        </p>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="section-title">{t("weeklyTitle")}</h2>
        <p className="text-xs text-ink-3">{t("weeklyHint")}</p>
        {people === null ? (
          <TableSkeleton rows={4} cols={9} />
        ) : people.length === 0 ? (
          <EmptyState>{t("emptyPeople")}</EmptyState>
        ) : (
          <>
            <div
              className="card card-pad flex flex-wrap items-end gap-3 text-sm"
              data-testid="rota-bulk"
            >
              <label className="flex flex-col gap-1">
                {t("filterRole")}
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="field min-h-9 w-auto"
                  data-testid="rota-role-filter"
                >
                  <option value="">{t("allRoles")}</option>
                  {[...new Set(people.map((p) => p.role))].map((r) => (
                    <option key={r} value={r}>
                      {roles(r)}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset className="flex flex-col gap-1">
                <legend className="mb-1">{t("bulkDays")}</legend>
                <span className="flex flex-wrap gap-2">
                  {WEEK.map((d) => (
                    <label key={d} className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={bulkDays.has(d)}
                        onChange={(e) =>
                          setBulkDays((s) => {
                            const n = new Set(s);
                            if (e.target.checked) n.add(d);
                            else n.delete(d);
                            return n;
                          })
                        }
                      />
                      {t(`days.${d}`)}
                    </label>
                  ))}
                </span>
              </fieldset>
              <label className="flex flex-col gap-1">
                {t("shift")}
                <select
                  value={bulkShift}
                  onChange={(e) => setBulkShift(e.target.value)}
                  className="field min-h-9 w-auto"
                >
                  <option value="">{t("off")}</option>
                  {usable.map((s) => (
                    <option key={s} value={s}>
                      {label(s)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void applyToPicked()}
                className="btn btn-sm btn-primary"
                data-testid="rota-bulk-apply"
              >
                {t("bulkApply", {
                  count: (people ?? []).filter(
                    (p) =>
                      picked.has(p.id) &&
                      (!roleFilter || p.role === roleFilter),
                  ).length,
                })}
              </button>
            </div>
            <div className="card overflow-x-auto">
              <table className="data-table text-sm" data-testid="rota-table">
                <thead>
                  <tr>
                    <th scope="col">{t("person")}</th>
                    {WEEK.map((d) => (
                      <th key={d} scope="col">
                        {t(`days.${d}`)}
                      </th>
                    ))}
                    <th scope="col">
                      <span className="sr-only">{t("save")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {people
                    .filter((p) => !roleFilter || p.role === roleFilter)
                    .map((p) => (
                      <tr key={p.id} data-testid="rota-row">
                        <th
                          scope="row"
                          className="min-w-44 text-left font-normal"
                        >
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              aria-label={t("bulkSelect", { name: p.name })}
                              checked={picked.has(p.id)}
                              onChange={(e) =>
                                setPicked((s) => {
                                  const n = new Set(s);
                                  if (e.target.checked) n.add(p.id);
                                  else n.delete(p.id);
                                  return n;
                                })
                              }
                            />
                            <span className="block font-medium text-ink">
                              {p.name}
                            </span>
                          </label>
                          <span className="block text-xs text-ink-3">
                            {roles(p.role)} ·{" "}
                            {p.languages.join(", ").toUpperCase() || "–"}
                          </span>
                          <span className="block text-xs text-ink-3">
                            {p.hasPattern
                              ? p.current
                                ? t("onShift")
                                : t("offShift")
                              : t("noPattern")}
                          </span>
                          {p.warnings.map((w) => (
                            <span
                              key={w.kind + w.date}
                              className="mt-1 block text-xs font-medium text-danger"
                              data-testid="rota-warning"
                            >
                              {t(
                                w.kind === "OVERLAP"
                                  ? "warnOverlap"
                                  : "warnShortRest",
                                { date: dayLabel(w.date) },
                              )}
                            </span>
                          ))}
                          {p.hasPattern &&
                            !p.current &&
                            overrideFor !== p.id && (
                              <button
                                type="button"
                                className="mt-1 text-xs underline"
                                onClick={() => setOverrideFor(p.id)}
                                data-testid="override-open"
                              >
                                {t("overrideOpen")}
                              </button>
                            )}
                          {overrideFor === p.id && (
                            <form
                              onSubmit={(e) => void grantOverride(e, p)}
                              className="mt-2 flex flex-col gap-1.5"
                              data-testid="override-form"
                            >
                              <label className="flex flex-col text-xs">
                                <span>{t("overrideFor")}</span>
                                <select
                                  name="minutes"
                                  defaultValue="240"
                                  className="field min-h-8 w-auto text-xs"
                                >
                                  {[60, 120, 240, 480].map((m) => (
                                    <option key={m} value={m}>
                                      {t("overrideHours", { h: m / 60 })}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="flex flex-col text-xs">
                                <span>{t("overrideReasonLabel")}</span>
                                <input
                                  name="reason"
                                  required
                                  minLength={5}
                                  maxLength={200}
                                  className="field min-h-8 text-xs"
                                />
                              </label>
                              <div className="flex gap-2">
                                <button
                                  type="submit"
                                  className="btn btn-sm btn-primary"
                                >
                                  {t("overrideGrant")}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() => setOverrideFor(null)}
                                >
                                  {t("cancel")}
                                </button>
                              </div>
                            </form>
                          )}
                        </th>
                        {WEEK.map((d) => (
                          <td key={d}>
                            <select
                              aria-label={t("cellLabel", {
                                name: p.name,
                                day: t(`days.${d}`),
                              })}
                              value={grids[p.id]?.[d] ?? ""}
                              onChange={(e) =>
                                setGrids((g) => ({
                                  ...g,
                                  [p.id]: {
                                    ...g[p.id]!,
                                    [d]: e.target.value as Shift | "",
                                  },
                                }))
                              }
                              className="field min-h-9 w-auto text-xs"
                            >
                              <option value="">{t("off")}</option>
                              {/* an archived type stays listed where it is already used */}
                              {[
                                ...usable,
                                ...(grids[p.id]?.[d] &&
                                !usable.includes(grids[p.id]![d] as Shift)
                                  ? [grids[p.id]![d] as Shift]
                                  : []),
                              ].map((s) => (
                                <option key={s} value={s}>
                                  {label(s)}
                                </option>
                              ))}
                            </select>
                          </td>
                        ))}
                        <td>
                          <button
                            type="button"
                            onClick={() => save(p)}
                            className="btn btn-sm btn-primary"
                            data-testid="rota-save"
                          >
                            {t("save")}
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="section-title">{t("exceptionsTitle")}</h2>
        {people && people.length > 0 && (
          <form
            onSubmit={addException}
            className="card card-pad flex flex-wrap items-end gap-3 text-sm"
            aria-label={t("addTitle")}
            data-testid="exception-form"
          >
            <label className="flex flex-col gap-1">
              {t("person")}
              <select name="userId" required className="field min-h-9 w-auto">
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              {t("kind")}
              <select
                name="kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as typeof kind)}
                className="field min-h-9 w-auto"
              >
                {(["LEAVE", "CHANGE", "EXTRA", "SWAP"] as const).map((k) => (
                  <option key={k} value={k}>
                    {t(`kinds.${k}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              {t("date")}
              <input
                type="date"
                name="date"
                required
                min={today}
                defaultValue={today}
                className="field min-h-9 w-auto"
              />
            </label>
            {kind === "SWAP" ? (
              <>
                <label className="flex flex-col gap-1">
                  {t("swapWith")}
                  <select
                    name="otherId"
                    required
                    className="field min-h-9 w-auto"
                    data-testid="swap-with"
                  >
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({roles(p.role)})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-48 flex-1 flex-col gap-1">
                  {t("reason")}
                  <input
                    name="reason"
                    required
                    minLength={5}
                    maxLength={200}
                    className="field min-h-9"
                  />
                </label>
              </>
            ) : kind !== "EXTRA" ? (
              <label className="flex flex-col gap-1">
                {t("shift")}
                <select
                  name="shift"
                  required={kind === "CHANGE"}
                  className="field min-h-9 w-auto"
                >
                  {kind === "LEAVE" && (
                    <option value="">{t("wholeDay")}</option>
                  )}
                  {usable.map((s) => (
                    <option key={s} value={s}>
                      {label(s)}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <>
                <label className="flex flex-col gap-1">
                  {t("start")}
                  <input
                    type="time"
                    name="start"
                    required
                    className="field min-h-9 w-auto"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  {t("end")}
                  <input
                    type="time"
                    name="end"
                    required
                    className="field min-h-9 w-auto"
                  />
                </label>
                <label className="flex min-w-48 flex-1 flex-col gap-1">
                  {t("reason")}
                  <input
                    name="reason"
                    required
                    minLength={5}
                    maxLength={200}
                    className="field min-h-9"
                  />
                </label>
              </>
            )}
            <button
              type="submit"
              className="btn btn-primary"
              data-testid="exception-add"
            >
              {t("add")}
            </button>
          </form>
        )}
        {exceptions === null ? (
          <TableSkeleton rows={2} cols={5} />
        ) : exceptions.length === 0 ? (
          <EmptyState>{t("emptyExceptions")}</EmptyState>
        ) : (
          <div className="card overflow-x-auto">
            <table className="data-table text-sm" data-testid="exception-table">
              <thead>
                <tr>
                  <th scope="col">{t("date")}</th>
                  <th scope="col">{t("person")}</th>
                  <th scope="col">{t("kind")}</th>
                  <th scope="col">{t("details")}</th>
                  <th scope="col">
                    <span className="sr-only">{t("remove")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {exceptions.map((x) => (
                  <tr key={x.id}>
                    <td className="num whitespace-nowrap">{x.date}</td>
                    <td>{name(x.userId)}</td>
                    <td>{t(`kinds.${x.kind}`)}</td>
                    <td className="text-ink-2">
                      {describe(x)}
                      {x.reason ? (
                        <span className="block text-xs text-ink-3">
                          {x.reason}
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => remove(x.id)}
                        className="btn btn-sm btn-secondary"
                      >
                        {t("remove")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}

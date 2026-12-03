"use client";

/**
 * On-duty switch (FR-ALR-01, matrix §4). Task A.3 (FR-CASE-02; hasini_allocation.md §2.3): it follows the
 * person's shift. Outside the shift it is disabled with the next start (the server refuses too); inside it
 * you still switch on by hand; in the last 30 minutes you can extend once; after the end it says so.
 */
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { MyShiftDto } from "@/contracts/shifts";
import { shiftLabel, useShiftTypes } from "@/components/staff/shift-label";

const REFRESH_MS = 60_000;

/** India-time clock label, e.g. "14:30" (shifts are India time whatever the device's zone). */
function clock(iso: string, locale: string): string {
  return new Date(iso).toLocaleTimeString(`${locale}-IN`, { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}
/** "14:00" today, otherwise "Mon 06:00" (India time). */
function when(iso: string, locale: string, now = new Date()): string {
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (day(new Date(iso)) === day(now)) return clock(iso, locale);
  return new Date(iso).toLocaleString(`${locale}-IN`, { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

export function DutyToggle({ initial }: { initial: boolean }) {
  const router = useRouter();
  const locale = useLocale();
  const [onDuty, setOnDuty] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [shift, setShift] = useState<MyShiftDto | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [extending, setExtending] = useState(false);
  const t = useTranslations("staff.shell");
  const s = useTranslations("staff.shift");
  // Supervisor portal 3.3: a renamed or added shift shows the name the supervisor gave it.
  const types = useShiftTypes(!!shift?.current && shift.current.shift !== "EXTRA");

  const loadShift = useCallback(async () => {
    const res = await fetch("/api/v1/staff/me/shift", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setShift((await res.json()) as MyShiftDto);
  }, []);

  useEffect(() => {
    const first = setTimeout(loadShift, 0);
    const timer = setInterval(loadShift, REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [loadShift]);

  // Off shift (once a rota is in use): switching on is not possible. Switching off always is.
  const lockedOff = !onDuty && !!shift && shift.enforced && !shift.current;

  async function toggle() {
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/v1/staff/me/duty", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ isOnDuty: !onDuty }),
    }).catch(() => null);
    if (res?.ok) {
      setOnDuty(!onDuty);
      router.refresh();
    } else {
      setMsg(res?.status === 409 ? s("offShift") : s("failed"));
    }
    setBusy(false);
    void loadShift();
  }

  async function extend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    const res = await fetch("/api/v1/staff/me/shift/extend", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ minutes: Number(f.get("minutes")), reason: String(f.get("reason") ?? "") }),
    }).catch(() => null);
    if (res?.ok) {
      const next = (await res.json()) as MyShiftDto;
      setShift(next);
      setExtending(false);
      setMsg(next.coverEnd ? s("extended", { time: clock(next.coverEnd, locale) }) : null);
    } else {
      setMsg(s("failed"));
    }
    setBusy(false);
  }

  let line: string | null = null;
  if (shift?.current && shift.coverEnd) line = shift.windDown ? s("windDown", { time: clock(shift.coverEnd, locale) }) : s("current", { shift: shiftLabel(shift.current.shift, types, (k) => s(`names.${k}`)), time: clock(shift.coverEnd, locale) });
  else if (shift?.enforced && !onDuty) line = shift.next ? s("next", { when: when(shift.next, locale) }) : s("noShift");

  return (
    <div className="flex flex-col gap-2 rounded-lg bg-white/6 px-3 py-2 text-sm" data-testid="duty-toggle">
      <div className="flex items-center justify-between gap-2">
        <span className={`flex items-center gap-2 ${onDuty ? "font-semibold text-white" : "text-white/70"}`} role="status" data-testid="duty-status">
          <span aria-hidden className={`inline-block size-2.5 rounded-full ${onDuty ? "bg-emerald-400" : "border border-white/50"}`} />
          {onDuty ? t("onDuty") : t("offDuty")}
        </span>
        <button type="button" onClick={toggle} disabled={busy || lockedOff} className="btn btn-sm btn-ghost-light" data-testid="duty-switch">
          {onDuty ? t("goOff") : t("goOn")}
        </button>
      </div>
      {line && (
        <p className="text-xs text-white/70" data-testid="shift-line">
          {line}
        </p>
      )}
      {shift?.ended && (
        <p className="rounded bg-white/10 px-2 py-1.5 text-xs text-white" role="status" data-testid="shift-ended">
          <strong className="block">{s("ended")}</strong>
          {s("endedHint")}
        </p>
      )}
      {shift?.canExtend && !extending && (
        <button type="button" className="btn btn-sm btn-ghost-light self-start" onClick={() => setExtending(true)} data-testid="shift-extend">
          {s("extend")}
        </button>
      )}
      {extending && (
        <form onSubmit={extend} className="flex flex-col gap-2 text-xs" aria-label={s("extendTitle")} data-testid="shift-extend-form">
          <fieldset className="flex gap-3">
            <legend className="sr-only">{s("extendBy")}</legend>
            <label className="flex items-center gap-1">
              <input type="radio" name="minutes" value="30" defaultChecked /> {s("minutes30")}
            </label>
            <label className="flex items-center gap-1">
              <input type="radio" name="minutes" value="60" /> {s("minutes60")}
            </label>
          </fieldset>
          <label className="flex flex-col gap-1">
            <span>{s("reason")}</span>
            <input name="reason" required minLength={5} maxLength={200} placeholder={s("reasonHint")} className="field text-ink" />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="btn btn-sm btn-primary">
              {s("save")}
            </button>
            <button type="button" onClick={() => setExtending(false)} className="btn btn-sm btn-ghost-light">
              {s("cancel")}
            </button>
          </div>
        </form>
      )}
      {msg && (
        <p className="text-xs text-white" role="status" data-testid="duty-message">
          {msg}
        </p>
      )}
    </div>
  );
}

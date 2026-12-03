"use client";

/**
 * Shift types (supervisor portal 3.3): the supervisor adds, renames, retimes and archives the shifts people are
 * rostered on. Overnight shifts are entered as an end time earlier than the start. Archive, never delete: rotas that
 * already use a type keep working. Every change is audited on the server.
 */
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import type { ShiftTypeView } from "@/core/shifts/shift-types";
import { forgetShiftTypes, shiftLabel, useShiftTypes } from "./shift-label";
import { ROTA_CHANGED } from "./coverage-strip";

/** Sent when a shift type changes, so the rota editor reloads its shift lists. */
export const SHIFT_TYPES_CHANGED = "nivara:shift-types-changed";

export function ShiftTypesEditor() {
  const t = useTranslations("staff.rota.types");
  const sh = useTranslations("staff.shift");
  const [version, setVersion] = useState(0);
  const types = useShiftTypes(true, version);
  const [editing, setEditing] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const label = (key: string) => shiftLabel(key, types, (k) => sh(`names.${k}`));

  function changed(text: string) {
    forgetShiftTypes();
    setVersion((v) => v + 1);
    setEditing(null);
    setMsg(text);
    window.dispatchEvent(new Event(SHIFT_TYPES_CHANGED));
    window.dispatchEvent(new Event(ROTA_CHANGED));
  }

  async function send(url: string, method: "POST" | "PATCH", body: object, done: string) {
    setBusy(true);
    const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (res?.ok) changed(done);
    else setMsg(res && res.status < 500 ? t("invalid") : t("failed"));
  }

  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const form = e.currentTarget;
    void send("/api/v1/staff/shifts/types", "POST", { name: f.get("name"), start: f.get("start"), end: f.get("end") }, t("added")).then(() => form.reset());
  }

  function save(e: FormEvent<HTMLFormElement>, type: ShiftTypeView) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("name") ?? "").trim();
    const body: Record<string, string> = { start: String(f.get("start")), end: String(f.get("end")) };
    if (name && name !== label(type.key)) body.name = name;
    void send(`/api/v1/staff/shifts/types/${type.key}`, "PATCH", body, t("saved"));
  }

  return (
    <section className="flex flex-col gap-3" data-testid="shift-types">
      <h2 className="section-title">{t("title")}</h2>
      <p className="text-xs text-ink-3">{t("hint")}</p>
      {msg && (
        <p role="status" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink-2">
          {msg}
        </p>
      )}
      {types === null ? null : types.length === 0 ? (
        <p className="text-sm text-ink-3">{t("empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="data-table w-full text-sm">
            <thead>
              <tr>
                <th scope="col">{t("name")}</th>
                <th scope="col">{t("start")}</th>
                <th scope="col">{t("end")}</th>
                <th scope="col">{t("status")}</th>
                <th scope="col">
                  <span className="sr-only">{t("edit")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {types.map((x) =>
                editing === x.key ? (
                  <tr key={x.key}>
                    <td colSpan={5}>
                      <form onSubmit={(e) => save(e, x)} className="flex flex-wrap items-end gap-3 py-1">
                        <label className="flex flex-col gap-1 text-xs">
                          {t("name")}
                          <input name="name" defaultValue={label(x.key)} minLength={2} maxLength={40} required className="field min-h-9 w-48" />
                        </label>
                        <label className="flex flex-col gap-1 text-xs">
                          {t("start")}
                          <input name="start" type="time" defaultValue={x.start} required className="field min-h-9 w-auto" />
                        </label>
                        <label className="flex flex-col gap-1 text-xs">
                          {t("end")}
                          <input name="end" type="time" defaultValue={x.end} required className="field min-h-9 w-auto" />
                        </label>
                        <button type="submit" disabled={busy} className="btn btn-sm btn-primary">
                          {t("save")}
                        </button>
                        <button type="button" onClick={() => setEditing(null)} className="btn btn-sm">
                          {t("cancel")}
                        </button>
                      </form>
                    </td>
                  </tr>
                ) : (
                  <tr key={x.key} className={x.isArchived ? "text-ink-3" : undefined}>
                    <td>
                      {label(x.key)}
                      {x.builtIn && <span className="ml-2 text-xs text-ink-3">({t("builtIn")})</span>}
                    </td>
                    <td>{x.start}</td>
                    <td>
                      {x.end}
                      {x.crossesMidnight && <span className="ml-2 text-xs text-ink-3">({t("overnight")})</span>}
                    </td>
                    <td>{x.isArchived ? t("archived") : t("active")}</td>
                    <td className="whitespace-nowrap text-right">
                      <button type="button" onClick={() => setEditing(x.key)} className="btn btn-sm">
                        {t("edit")}
                      </button>{" "}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void send(`/api/v1/staff/shifts/types/${x.key}`, "PATCH", { isArchived: !x.isArchived }, x.isArchived ? t("restored") : t("archivedDone"))}
                        className="btn btn-sm"
                      >
                        {x.isArchived ? t("restore") : t("archive")}
                      </button>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
      <form onSubmit={add} className="flex flex-wrap items-end gap-3 rounded-lg border border-line p-3" data-testid="shift-type-add">
        <h3 className="w-full text-sm font-medium">{t("addTitle")}</h3>
        <label className="flex flex-col gap-1 text-xs">
          {t("name")}
          <input name="name" minLength={2} maxLength={40} required className="field min-h-9 w-48" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          {t("start")}
          <input name="start" type="time" required className="field min-h-9 w-auto" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          {t("end")}
          <input name="end" type="time" required className="field min-h-9 w-auto" />
        </label>
        <button type="submit" disabled={busy} className="btn btn-sm btn-primary">
          {t("add")}
        </button>
      </form>
    </section>
  );
}

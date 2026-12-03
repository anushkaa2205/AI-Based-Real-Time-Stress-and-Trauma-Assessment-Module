"use client";

/**
 * "Staff accounts" for supervisors (staff accounts, 2 Dec 2026): list, add, deactivate / reactivate and reset the
 * password of staff accounts. Staff sign in with their real e-mail address and the password the supervisor gives
 * them, and must choose their own at first sign-in. The seeded backup logins are listed but cannot be changed here.
 * Supervisor portal part 5 (3 Dec 2026): supervisors and police too; work phone, team and (police) district; edit;
 * sign out everywhere; search and filters. A supervisor cannot change their own account here. No sound.
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { z } from "zod";
import type { ManagedStaffDto } from "@/contracts/staff";
import { passwordFormErrors } from "@/lib/password-form";

export { passwordFormErrors };

type Staff = z.infer<typeof ManagedStaffDto>;
const LANGS = ["en", "hi", "mr", "ta", "bn"] as const;
const ROLES = ["COUNSELLOR", "OPERATOR", "NHAA_SUPERVISOR", "POLICE_LIAISON"] as const;

export interface StaffFilter {
  q: string;
  role: string;
  status: "" | "active" | "inactive";
  team: string;
}

/** Pure: the accounts matching a search (name, e-mail, phone or team) and the filters. */
export function filterStaff(items: readonly Staff[], f: StaffFilter): Staff[] {
  const q = f.q.trim().toLowerCase();
  return items.filter(
    (s) =>
      (!q || [s.name, s.email, s.phone ?? "", s.team ?? ""].some((v) => v.toLowerCase().includes(q))) &&
      (!f.role || s.role === f.role) &&
      (!f.status || (f.status === "active") === s.isActive) &&
      (!f.team || (s.team ?? "") === f.team),
  );
}

async function send(method: string, url: string, body?: unknown): Promise<{ ok: boolean; status: number; detail: string | null }> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
  if (!res) return { ok: false, status: 0, detail: null };
  const data = (await res.json().catch(() => ({}))) as { detail?: string };
  return { ok: res.ok, status: res.status, detail: data.detail ?? null };
}

export function StaffAccounts({ meId, districts }: { meId: string; districts: { id: string; name: string }[] }) {
  const t = useTranslations("staff.accounts");
  const tr = useTranslations("staff.roles");
  const [items, setItems] = useState<Staff[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [addRole, setAddRole] = useState<string>("COUNSELLOR");
  const [resetFor, setResetFor] = useState<Staff | null>(null);
  const [resetErrors, setResetErrors] = useState<string[]>([]);
  const [editFor, setEditFor] = useState<Staff | null>(null);
  const [editRole, setEditRole] = useState<string>("COUNSELLOR");
  const [editError, setEditError] = useState<string | null>(null);
  const [filter, setFilter] = useState<StaffFilter>({ q: "", role: "", status: "", team: "" });
  const dialog = useRef<HTMLDialogElement>(null);
  const editDialog = useRef<HTMLDialogElement>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/staff/supervisor/users", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setItems(((await res.json()) as { items: Staff[] }).items);
    else setMsg({ ok: false, text: t("loadFailed") });
  }, [t]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    return () => clearTimeout(first);
  }, [load]);

  const teams = [...new Set((items ?? []).map((s) => s.team).filter((x): x is string => !!x))].sort();
  const districtName = (id: string | null) => districts.find((d) => d.id === id)?.name ?? "–";

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const email = String(f.get("email") ?? "").trim();
    const password = String(f.get("password") ?? "");
    const errs = passwordFormErrors(password, String(f.get("confirm") ?? ""), email);
    setErrors(errs);
    setMsg(null);
    if (errs.length) return;
    setBusy(true);
    const role = String(f.get("role") ?? "COUNSELLOR");
    const r = await send("POST", "/api/v1/staff/supervisor/users", {
      name: String(f.get("name") ?? "").trim(),
      email,
      role,
      languages: f.getAll("languages").map(String),
      phone: String(f.get("phone") ?? "").trim() || undefined,
      team: String(f.get("team") ?? "").trim() || undefined,
      districtId: role === "POLICE_LIAISON" ? String(f.get("districtId") ?? "") || null : undefined,
      password,
    });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.detail ?? t("failed") });
    form.reset();
    setAddRole("COUNSELLOR");
    setMsg({ ok: true, text: t("added", { email }) });
    void load();
  }

  async function setActive(s: Staff, isActive: boolean) {
    setMsg(null);
    const r = await send("PATCH", `/api/v1/staff/supervisor/users/${s.id}`, { isActive });
    setMsg(r.ok ? { ok: true, text: t(isActive ? "reactivated" : "deactivated", { name: s.name }) } : { ok: false, text: r.detail ?? t("failed") });
    void load();
  }

  async function signOutEverywhere(s: Staff) {
    if (!window.confirm(t("forceLogoutConfirm", { name: s.name }))) return;
    setMsg(null);
    const r = await send("PATCH", `/api/v1/staff/supervisor/users/${s.id}`, { forceLogout: true });
    setMsg(r.ok ? { ok: true, text: t("loggedOut", { name: s.name }) } : { ok: false, text: r.detail ?? t("failed") });
    void load();
  }

  function openReset(s: Staff) {
    setResetFor(s);
    setResetErrors([]);
    dialog.current?.showModal();
  }

  function openEdit(s: Staff) {
    setEditFor(s);
    setEditRole(s.role);
    setEditError(null);
    editDialog.current?.showModal();
  }

  async function submitReset(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!resetFor) return;
    const form = e.currentTarget;
    const f = new FormData(form);
    const password = String(f.get("newPassword") ?? "");
    const errs = passwordFormErrors(password, String(f.get("confirm") ?? ""), resetFor.email);
    setResetErrors(errs);
    if (errs.length) return;
    const r = await send("PATCH", `/api/v1/staff/supervisor/users/${resetFor.id}`, { newPassword: password });
    if (!r.ok) return setResetErrors([r.detail ?? t("failed")]);
    form.reset();
    dialog.current?.close();
    setMsg({ ok: true, text: t("passwordReset", { name: resetFor.name }) });
    void load();
  }

  async function submitEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editFor) return;
    const f = new FormData(e.currentTarget);
    const role = String(f.get("role") ?? editFor.role);
    const r = await send("PATCH", `/api/v1/staff/supervisor/users/${editFor.id}`, {
      name: String(f.get("name") ?? "").trim(),
      role,
      languages: f.getAll("languages").map(String),
      phone: String(f.get("phone") ?? "").trim(),
      team: String(f.get("team") ?? "").trim(),
      ...(role === "POLICE_LIAISON" ? { districtId: String(f.get("districtId") ?? "") || null } : role !== editFor.role ? { districtId: null } : {}),
    });
    if (!r.ok) return setEditError(r.detail ?? t("failed"));
    editDialog.current?.close();
    setMsg({ ok: true, text: t("saved", { name: editFor.name }) });
    void load();
  }

  const errText = (k: string) => (["tooShort", "tooLong", "needLetter", "needNumber", "notEmail", "mismatch"].includes(k) ? t(`rules.${k}`) : k);
  const shown = items ? filterStaff(items, filter) : [];

  const districtSelect = (defaultValue: string | null) => (
    <label className="flex flex-col">
      <span className="label">{t("district")}</span>
      <select name="districtId" required className="field min-h-11" defaultValue={defaultValue ?? ""}>
        <option value="">–</option>
        {districts.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
      <span className="mt-1 text-xs text-ink-3">{t("districtHint")}</span>
    </label>
  );

  return (
    <div className="flex flex-col gap-8">
      {msg && (
        <p role="status" data-testid="accounts-message" className={`rounded-lg border px-3 py-2 text-sm ${msg.ok ? "border-line bg-surface text-ink-2" : "border-danger/30 bg-danger-soft text-danger"}`}>
          {msg.text}
        </p>
      )}

      <datalist id="staff-teams">
        {teams.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>

      <section aria-labelledby="add-title" className="card flex flex-col gap-4 p-4">
        <h2 id="add-title" className="section-title">
          {t("addTitle")}
        </h2>
        <p className="text-sm text-ink-2">{t("addLead")}</p>
        <form onSubmit={add} className="grid gap-4 md:grid-cols-2" data-testid="add-staff-form" noValidate>
          <label className="flex flex-col">
            <span className="label">{t("name")}</span>
            <input name="name" required maxLength={120} className="field min-h-11" autoComplete="off" />
          </label>
          <label className="flex flex-col">
            <span className="label">{t("email")}</span>
            <input name="email" type="email" required maxLength={200} className="field min-h-11" autoComplete="off" />
          </label>
          <label className="flex flex-col">
            <span className="label">{t("role")}</span>
            <select name="role" className="field min-h-11" value={addRole} onChange={(e) => setAddRole(e.target.value)}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {tr(r)}
                </option>
              ))}
            </select>
          </label>
          {addRole === "POLICE_LIAISON" ? districtSelect(null) : <span className="hidden md:block" />}
          <label className="flex flex-col">
            <span className="label">{t("phone")}</span>
            <input name="phone" type="tel" maxLength={20} className="field min-h-11" autoComplete="off" />
            <span className="mt-1 text-xs text-ink-3">{t("phoneHint")}</span>
          </label>
          <label className="flex flex-col">
            <span className="label">{t("team")}</span>
            <input name="team" maxLength={40} list="staff-teams" className="field min-h-11" autoComplete="off" />
            <span className="mt-1 text-xs text-ink-3">{t("teamHint")}</span>
          </label>
          <fieldset className="flex flex-col md:col-span-2">
            <legend className="label">{t("languages")}</legend>
            <div className="flex flex-wrap gap-3 pt-2">
              {LANGS.map((l) => (
                <label key={l} className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" name="languages" value={l} defaultChecked={l === "en" || l === "hi"} /> {l.toUpperCase()}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col">
            <span className="label">{t("password")}</span>
            <input name="password" type="password" required autoComplete="new-password" className="field min-h-11" aria-describedby="pw-rules" />
          </label>
          <label className="flex flex-col">
            <span className="label">{t("confirm")}</span>
            <input name="confirm" type="password" required autoComplete="new-password" className="field min-h-11" />
          </label>
          <p id="pw-rules" className="text-xs text-ink-3 md:col-span-2">
            {t("rulesHint")}
          </p>
          {errors.length > 0 && (
            <ul role="alert" className="text-sm text-danger md:col-span-2" data-testid="add-staff-errors">
              {errors.map((k) => (
                <li key={k}>{errText(k)}</li>
              ))}
            </ul>
          )}
          <div className="md:col-span-2">
            <button type="submit" className="btn btn-primary min-h-11" disabled={busy} data-testid="add-staff-submit">
              {t("add")}
            </button>
          </div>
        </form>
      </section>

      <section aria-labelledby="list-title" className="flex flex-col gap-3">
        <h2 id="list-title" className="section-title">
          {t("listTitle")}
        </h2>
        <div className="flex flex-wrap items-end gap-3 text-sm" data-testid="staff-filters">
          <label className="flex min-w-56 flex-1 flex-col gap-1">
            {t("search")}
            <input type="search" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} placeholder={t("searchPlaceholder")} className="field min-h-9" data-testid="staff-search" />
          </label>
          <label className="flex flex-col gap-1">
            {t("role")}
            <select value={filter.role} onChange={(e) => setFilter({ ...filter, role: e.target.value })} className="field min-h-9 w-auto" data-testid="staff-role-filter">
              <option value="">{t("allRoles")}</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {tr(r)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            {t("status")}
            <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as StaffFilter["status"] })} className="field min-h-9 w-auto">
              <option value="">{t("allStatuses")}</option>
              <option value="active">{t("active")}</option>
              <option value="inactive">{t("inactive")}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            {t("team")}
            <select value={filter.team} onChange={(e) => setFilter({ ...filter, team: e.target.value })} className="field min-h-9 w-auto">
              <option value="">{t("allTeams")}</option>
              {teams.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </label>
        </div>
        {items === null ? (
          <p className="text-sm text-ink-2">{t("loading")}</p>
        ) : (
          <>
            <p className="text-xs text-ink-3" aria-live="polite">
              {t("shown", { shown: shown.length, total: items.length })}
            </p>
            {shown.length === 0 ? (
              <p className="text-sm text-ink-2">{t("noMatch")}</p>
            ) : (
              <div className="card overflow-x-auto">
                <table className="data-table" data-testid="staff-table">
                  <thead>
                    <tr>
                      <th scope="col">{t("name")}</th>
                      <th scope="col">{t("email")}</th>
                      <th scope="col">{t("role")}</th>
                      <th scope="col">{t("phone")}</th>
                      <th scope="col">{t("team")}</th>
                      <th scope="col">{t("status")}</th>
                      <th scope="col">{t("onDuty")}</th>
                      <th scope="col">{t("lastLogin")}</th>
                      <th scope="col">{t("actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((s) => (
                      <tr key={s.id} data-testid="staff-row" data-email={s.email}>
                        <td>
                          {s.name}
                          {s.id === meId && <span className="ml-2 tag">{t("you")}</span>}
                          {s.backup && <span className="ml-2 tag">{t("backup")}</span>}
                        </td>
                        <td className="whitespace-nowrap">{s.email}</td>
                        <td>
                          {tr(s.role)}
                          {s.role === "POLICE_LIAISON" && <span className="block text-xs text-ink-3">{districtName(s.districtId)}</span>}
                        </td>
                        <td className="num whitespace-nowrap">{s.phone ?? "–"}</td>
                        <td>{s.team ?? "–"}</td>
                        <td>
                          {s.isActive ? t("active") : t("inactive")}
                          {s.mustChangePassword && <span className="ml-2 text-xs text-ink-3">{t("mustChange")}</span>}
                        </td>
                        <td>{s.isOnDuty ? t("yes") : t("no")}</td>
                        <td className="num whitespace-nowrap">{s.lastLoginAt ? new Date(s.lastLoginAt).toLocaleString() : t("never")}</td>
                        <td>
                          {s.backup ? (
                            <span className="text-xs text-ink-3">{t("backupLocked")}</span>
                          ) : s.id === meId ? (
                            <span className="text-xs text-ink-3">{t("selfLocked")}</span>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              <button type="button" className="btn btn-sm" onClick={() => openEdit(s)} data-testid="staff-edit">
                                {t("edit")}
                              </button>
                              <button type="button" className="btn btn-sm" onClick={() => void setActive(s, !s.isActive)} data-testid="staff-toggle">
                                {s.isActive ? t("deactivate") : t("reactivate")}
                              </button>
                              <button type="button" className="btn btn-sm" onClick={() => openReset(s)} data-testid="staff-reset">
                                {t("resetPassword")}
                              </button>
                              {s.isActive && (
                                <button type="button" className="btn btn-sm" onClick={() => void signOutEverywhere(s)} data-testid="staff-force-logout">
                                  {t("forceLogout")}
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      <dialog ref={editDialog} aria-labelledby="edit-title" className="card w-full max-w-lg p-5 backdrop:bg-black/40" data-testid="edit-dialog">
        {editFor && (
          <form key={editFor.id} onSubmit={submitEdit} className="flex flex-col gap-4">
            <h2 id="edit-title" className="section-title">
              {t("editTitle", { name: editFor.name })}
            </h2>
            <label className="flex flex-col">
              <span className="label">{t("name")}</span>
              <input name="name" required maxLength={120} defaultValue={editFor.name} className="field min-h-11" />
            </label>
            <label className="flex flex-col">
              <span className="label">{t("role")}</span>
              <select name="role" className="field min-h-11" value={editRole} onChange={(e) => setEditRole(e.target.value)}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {tr(r)}
                  </option>
                ))}
              </select>
              {editRole !== editFor.role && <span className="mt-1 text-xs text-ink-3">{t("roleChangeHint")}</span>}
            </label>
            {editRole === "POLICE_LIAISON" && districtSelect(editFor.districtId)}
            <label className="flex flex-col">
              <span className="label">{t("phone")}</span>
              <input name="phone" type="tel" maxLength={20} defaultValue={editFor.phone ?? ""} className="field min-h-11" />
            </label>
            <label className="flex flex-col">
              <span className="label">{t("team")}</span>
              <input name="team" maxLength={40} list="staff-teams" defaultValue={editFor.team ?? ""} className="field min-h-11" />
            </label>
            <fieldset className="flex flex-col">
              <legend className="label">{t("languages")}</legend>
              <div className="flex flex-wrap gap-3 pt-2">
                {LANGS.map((l) => (
                  <label key={l} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" name="languages" value={l} defaultChecked={editFor.languages.includes(l)} /> {l.toUpperCase()}
                  </label>
                ))}
              </div>
            </fieldset>
            {editError && (
              <p role="alert" className="text-sm text-danger">
                {editError}
              </p>
            )}
            <div className="flex gap-2">
              <button type="submit" className="btn btn-primary" data-testid="edit-save">
                {t("save")}
              </button>
              <button type="button" className="btn" onClick={() => editDialog.current?.close()}>
                {t("cancel")}
              </button>
            </div>
          </form>
        )}
      </dialog>

      <dialog ref={dialog} aria-labelledby="reset-title" className="card max-w-md p-5 backdrop:bg-black/40" data-testid="reset-dialog">
        <form onSubmit={submitReset} className="flex flex-col gap-4" noValidate>
          <h2 id="reset-title" className="section-title">
            {t("resetTitle", { name: resetFor?.name ?? "" })}
          </h2>
          <p className="text-sm text-ink-2">{t("resetLead")}</p>
          <label className="flex flex-col">
            <span className="label">{t("newPassword")}</span>
            <input name="newPassword" type="password" required autoComplete="new-password" className="field min-h-11" />
          </label>
          <label className="flex flex-col">
            <span className="label">{t("confirm")}</span>
            <input name="confirm" type="password" required autoComplete="new-password" className="field min-h-11" />
          </label>
          <p className="text-xs text-ink-3">{t("rulesHint")}</p>
          {resetErrors.length > 0 && (
            <ul role="alert" className="text-sm text-danger">
              {resetErrors.map((k) => (
                <li key={k}>{errText(k)}</li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <button type="submit" className="btn btn-primary">
              {t("setPassword")}
            </button>
            <button type="button" className="btn" onClick={() => dialog.current?.close()}>
              {t("cancel")}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}

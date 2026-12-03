/**
 * Staff accounts (Hasini, 2 Dec 2026): password policy, who a supervisor may manage, supervisor-created accounts,
 * first-sign-in change, forgot / reset by e-mail. The user and reset collections are an in-memory stand-in;
 * bcrypt hashing is real. Synthetic addresses only.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown> & { _id: string };
const store = vi.hoisted(() => ({ users: [] as Row[], resets: [] as Row[], audits: [] as Record<string, unknown>[], mails: [] as Record<string, unknown>[], seq: 0 }));

function matches(row: Row, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([k, v]) => {
    const val = row[k === "_id" ? "_id" : k];
    if (v && typeof v === "object" && !(v instanceof Date)) {
      const op = v as Record<string, unknown>;
      if ("$gt" in op) return val instanceof Date && val.getTime() > (op.$gt as Date).getTime();
      if ("$in" in op) return (op.$in as unknown[]).map(String).includes(String(val));
      if ("$ne" in op) return String(val) !== String(op.$ne);
    }
    if (v === null) return val === null || val === undefined;
    return String(val) === String(v);
  });
}
function q<T>(value: T) {
  // lean() returns a copy, as MongoDB does (later updates do not change what was read).
  const chain = { select: () => chain, lean: async () => (value && typeof value === "object" && !Array.isArray(value) ? { ...value } : value), sort: () => chain };
  return chain;
}
function collection(rows: () => Row[]) {
  return {
    exists: async (f: Record<string, unknown>) => (rows().some((r) => matches(r, f)) ? { _id: "x" } : null),
    findOne: (f: Record<string, unknown>) => q(rows().find((r) => matches(r, f)) ?? null),
    findById: (id: string) => q(rows().find((r) => String(r._id) === String(id)) ?? null),
    create: async (doc: Record<string, unknown>) => {
      const row = { _id: (++store.seq).toString(16).padStart(24, "0"), ...doc } as Row;
      rows().push(row);
      return row;
    },
    countDocuments: async (f: Record<string, unknown>) => rows().filter((r) => matches(r, f)).length,
    updateOne: async (f: Record<string, unknown>, u: { $set?: Record<string, unknown>; $unset?: Record<string, unknown> }) => {
      const r = rows().find((x) => matches(x, f));
      if (r) Object.assign(r, u.$set ?? {});
      if (r) for (const k of Object.keys(u.$unset ?? {})) delete r[k];
      return { modifiedCount: r ? 1 : 0 };
    },
    updateMany: async (f: Record<string, unknown>, u: { $set: Record<string, unknown> }) => {
      const rs = rows().filter((x) => matches(x, f));
      for (const r of rs) Object.assign(r, u.$set);
      return { modifiedCount: rs.length };
    },
  };
}

const DISTRICT = "d".repeat(24);
vi.mock("@/models", () => ({
  User: collection(() => store.users),
  PasswordReset: collection(() => store.resets),
  District: { findById: (id: string) => q(id === "d".repeat(24) ? { _id: id, stateId: "e".repeat(24) } : null) },
}));
vi.mock("@/lib/db", () => ({ db: async () => undefined }));
vi.mock("@/lib/env", () => ({ env: () => ({ APP_URL: "http://localhost:3000", NODE_ENV: "test" }) }));
vi.mock("@/core/audit/record", () => ({ record: async (e: Record<string, unknown>) => void store.audits.push(e) }));
vi.mock("@/lib/mailer", () => ({ sendMail: async (m: Record<string, unknown>) => (store.mails.push(m), "saved") }));

const { passwordProblems } = await import("@/core/auth/policy");
const { hashResetToken, resetUsable, resetLink, RESET_TTL_MIN } = await import("@/core/auth/reset-token");
const { verifyPassword, hashPassword } = await import("@/core/auth/password");
const { MANAGEABLE_ROLES, createStaff, forceLogout, isBackupAccount, manageRefusal, resetStaffPassword, setStaffActive, updateStaff } = await import("@/core/staff/manage");
const { sessionEnded } = await import("@/lib/session-cutoff");
const { filterStaff } = await import("@/components/staff/staff-accounts");
const { FORGOT_REPLY, changeOwnPassword, requestPasswordReset, resetPassword } = await import("@/core/auth/recovery");
const { passwordFormErrors } = await import("@/lib/password-form");
const { can } = await import("@/core/policies/rbac");
const { navFor } = await import("@/lib/staff-nav");
const { ROLES } = await import("@/models/enums");

const SUPERVISOR = "aaaaaaaaaaaaaaaaaaaaaaaa";
const GOOD = "calm-river-42";

beforeEach(() => {
  store.users.length = 0;
  store.resets.length = 0;
  store.audits.length = 0;
  store.mails.length = 0;
});

async function addUser(over: Partial<Row> = {}) {
  const row = { _id: (++store.seq).toString(16).padStart(24, "0"), name: "Asha Test", email: "asha.test@example.test", role: "COUNSELLOR", isActive: true, passwordHash: await hashPassword("old-password-1"), ...over } as Row;
  store.users.push(row);
  return row;
}

describe("password policy", () => {
  it("needs 10–128 characters, a letter and a number, and not the e-mail", () => {
    expect(passwordProblems(GOOD, "a@example.test")).toEqual([]);
    expect(passwordProblems("short1", "a@example.test").join()).toContain("at least 10");
    expect(passwordProblems("onlyletterspassword", "a@example.test").join()).toContain("number");
    expect(passwordProblems("1234567890123", "a@example.test").join()).toContain("letter");
    expect(passwordProblems("x".repeat(128) + "1", "a@example.test").join()).toContain("at most 128");
    expect(passwordProblems("me1@example.test", "Me1@Example.test").join()).toContain("e-mail");
  });
  it("the forms check the same rules before sending", () => {
    expect(passwordFormErrors(GOOD, GOOD, "a@example.test")).toEqual([]);
    expect(passwordFormErrors("short1", "short1", "")).toContain("tooShort");
    expect(passwordFormErrors(GOOD, "other-river-42", "")).toEqual(["mismatch"]);
  });
});

describe("who a supervisor may manage", () => {
  it("only counsellors and operators, never themselves, never the seeded backup logins", () => {
    // Supervisor portal part 5: supervisors and police liaison accounts are managed here too.
    expect([...MANAGEABLE_ROLES]).toEqual(["NHAA_SUPERVISOR", "COUNSELLOR", "OPERATOR", "POLICE_LIAISON"]);
    expect(manageRefusal(SUPERVISOR, { id: "b".repeat(24), role: "COUNSELLOR", email: "x@example.test" })).toBeNull();
    expect(manageRefusal(SUPERVISOR, { id: "b".repeat(24), role: "OPERATOR", email: "x@example.test" })).toBeNull();
    expect(manageRefusal(SUPERVISOR, { id: "b".repeat(24), role: "NHAA_SUPERVISOR", email: "x@example.test" })).toBeNull();
    expect(manageRefusal(SUPERVISOR, { id: "b".repeat(24), role: "POLICE_LIAISON", email: "x@example.test" })).toBeNull();
    expect(manageRefusal(SUPERVISOR, { id: "b".repeat(24), role: "SYS_ADMIN", email: "x@example.test" })).toMatch(/police accounts/);
    expect(manageRefusal(SUPERVISOR, { id: "b".repeat(24), role: "WELFARE_OFFICER", email: "x@example.test" })).toMatch(/police accounts/);
    expect(manageRefusal(SUPERVISOR, { id: SUPERVISOR, role: "COUNSELLOR", email: "x@example.test" })).toMatch(/own account/);
    expect(manageRefusal(SUPERVISOR, { id: "b".repeat(24), role: "COUNSELLOR", email: "counsellor@staff.nivara.test" })).toMatch(/backup/);
    expect(isBackupAccount("Counsellor-2@STAFF.nivara.test ")).toBe(true);
  });
  it("only supervisors and the system admin hold staff.manage; the page is in their menu only", () => {
    for (const role of ROLES) {
      const u = { id: "u", role, districtId: null, stateId: null };
      expect(can(u, "staff.manage")).toBe(role === "NHAA_SUPERVISOR" || role === "SYS_ADMIN");
      expect(navFor(role).some((p) => p.href === "/staff-accounts")).toBe(role === "NHAA_SUPERVISOR" || role === "SYS_ADMIN");
    }
  });
});

describe("supervisor creates and manages accounts", () => {
  it("creates a counsellor: e-mail lower-cased, password hashed, must change it, audited without the password", { timeout: 30_000 }, async () => {
    const { id } = await createStaff(SUPERVISOR, { name: " Ravi Test ", email: " Ravi.Test@Example.TEST ", role: "COUNSELLOR", password: GOOD });
    const u = store.users.find((x) => x._id === id)!;
    expect(u.email).toBe("ravi.test@example.test");
    expect(u.passwordHash).not.toBe(GOOD);
    expect(await verifyPassword(GOOD, u.passwordHash as string)).toBe(true);
    expect(u.mustChangePassword).toBe(true);
    expect(String(u.createdBy)).toBe(SUPERVISOR);
    expect(store.audits).toEqual([expect.objectContaining({ action: "staff.create", metadata: { role: "COUNSELLOR" } })]);
    expect(JSON.stringify(store.audits)).not.toContain(GOOD);
    expect(JSON.stringify(store.mails)).not.toContain(GOOD); // the "account created" e-mail never has the password
  });
  it("refuses a duplicate e-mail, other roles, a weak password and the backup domain", async () => {
    await addUser({ email: "dup@example.test" });
    await expect(createStaff(SUPERVISOR, { name: "D", email: "DUP@example.test", role: "COUNSELLOR", password: GOOD })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(createStaff(SUPERVISOR, { name: "S", email: "s@example.test", role: "WELFARE_OFFICER", password: GOOD })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createStaff(SUPERVISOR, { name: "A", email: "a@example.test", role: "SYS_ADMIN", password: GOOD })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createStaff(SUPERVISOR, { name: "W", email: "w@example.test", role: "OPERATOR", password: "weak" })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(createStaff(SUPERVISOR, { name: "B", email: "new@staff.nivara.test", role: "OPERATOR", password: GOOD })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(store.users).toHaveLength(1);
  });
  it("deactivating also takes them off duty; reset sets a new temporary password they must change", { timeout: 30_000 }, async () => {
    const u = await addUser({ isOnDuty: true });
    await setStaffActive(SUPERVISOR, u._id, false);
    expect(u).toMatchObject({ isActive: false, isOnDuty: false });
    await resetStaffPassword(SUPERVISOR, u._id, GOOD);
    expect(await verifyPassword(GOOD, u.passwordHash as string)).toBe(true);
    expect(u.mustChangePassword).toBe(true);
    expect(store.audits.map((a) => a.action)).toEqual(["staff.deactivate", "staff.passwordReset"]);
  });
  it("cannot touch an admin, a welfare officer, the seeded backup logins or themselves", { timeout: 30_000 }, async () => {
    const sup = await addUser({ role: "WELFARE_OFFICER", email: "welfare@example.test" });
    const adm = await addUser({ role: "SYS_ADMIN", email: "adm@example.test" });
    const backup = await addUser({ email: "counsellor@staff.nivara.test" });
    const self = await addUser({ _id: SUPERVISOR, email: "me@example.test" });
    for (const t of [sup, adm, backup, self]) {
      await expect(setStaffActive(SUPERVISOR, t._id, false)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(resetStaffPassword(SUPERVISOR, t._id, GOOD)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(updateStaff(SUPERVISOR, t._id, { team: "Team A" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(forceLogout(SUPERVISOR, t._id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });
});

describe("first sign-in: change password", () => {
  it("rejects a wrong current password and reuse; clears the flag on success", { timeout: 30_000 }, async () => {
    const u = await addUser({ mustChangePassword: true });
    await expect(changeOwnPassword(u._id, "wrong-password-1", GOOD)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(changeOwnPassword(u._id, "old-password-1", "old-password-1")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await changeOwnPassword(u._id, "old-password-1", GOOD);
    expect(u.mustChangePassword).toBe(false);
    expect(await verifyPassword(GOOD, u.passwordHash as string)).toBe(true);
    expect(await verifyPassword("old-password-1", u.passwordHash as string)).toBe(false);
  });
});

describe("forgot and reset password", () => {
  it("one reply for every address; only an existing active account gets a link; the token is stored only as a hash", async () => {
    expect(FORGOT_REPLY.message).toBe("If an account exists for that email, a reset link has been sent.");
    const u = await addUser();
    await requestPasswordReset("nobody@example.test", "10.0.0.1");
    expect(store.resets).toHaveLength(0);
    expect(store.mails).toHaveLength(0);
    await requestPasswordReset("ASHA.test@example.test", "10.0.0.1");
    expect(store.resets).toHaveLength(1);
    const link = String(store.mails[0]!.text).match(/http\S+reset-password\?token=(\S+)/)!;
    const token = decodeURIComponent(link[1]!);
    expect(store.resets[0]!.tokenHash).toBe(hashResetToken(token));
    expect(JSON.stringify(store.resets)).not.toContain(token);
    expect(JSON.stringify(store.audits)).not.toContain(token);
    expect(String(store.resets[0]!.userId)).toBe(u._id);
  });
  it("a link works once; expired, reused and wrong links fail; the old password stops working", { timeout: 30_000 }, async () => {
    const u = await addUser();
    await requestPasswordReset(u.email as string, "10.0.0.1");
    const token = decodeURIComponent(String(store.mails[0]!.text).match(/token=(\S+)/)![1]!);
    await expect(resetPassword("x".repeat(43), GOOD)).rejects.toMatchObject({ code: "RESET_LINK_INVALID" });
    await resetPassword(token, GOOD);
    expect(await verifyPassword(GOOD, u.passwordHash as string)).toBe(true);
    expect(await verifyPassword("old-password-1", u.passwordHash as string)).toBe(false);
    await expect(resetPassword(token, "another-river-7")).rejects.toMatchObject({ code: "RESET_LINK_INVALID" });
    // A new request makes earlier links stop working, and a link expires after 30 minutes.
    await requestPasswordReset(u.email as string, "10.0.0.1");
    const t2 = decodeURIComponent(String(store.mails[1]!.text).match(/token=(\S+)/)![1]!);
    await requestPasswordReset(u.email as string, "10.0.0.1");
    await expect(resetPassword(t2, "another-river-7")).rejects.toMatchObject({ code: "RESET_LINK_INVALID" });
    const t3 = decodeURIComponent(String(store.mails[2]!.text).match(/token=(\S+)/)![1]!);
    await expect(resetPassword(t3, "another-river-7", new Date(Date.now() + (RESET_TTL_MIN + 1) * 60_000))).rejects.toMatchObject({ code: "RESET_LINK_INVALID" });
  });
  it("no link for a deactivated account; helpers", async () => {
    await addUser({ isActive: false, email: "off@example.test" });
    await requestPasswordReset("off@example.test", "10.0.0.1");
    expect(store.mails).toHaveLength(0);
    const now = new Date();
    expect(resetUsable({ expiresAt: new Date(now.getTime() + 1000), usedAt: null }, now)).toBe(true);
    expect(resetUsable({ expiresAt: new Date(now.getTime() - 1000), usedAt: null }, now)).toBe(false);
    expect(resetUsable({ expiresAt: new Date(now.getTime() + 1000), usedAt: now }, now)).toBe(false);
    expect(resetLink("http://localhost:3000/", "a b")).toBe("http://localhost:3000/reset-password?token=a%20b");
  });
});

describe("staff management for all four roles (supervisor portal part 5)", () => {
  it("adds a supervisor; police need a known district and get its state", { timeout: 30_000 }, async () => {
    const { id } = await createStaff(SUPERVISOR, { name: "New Sup", email: "newsup@example.test", role: "NHAA_SUPERVISOR", phone: "+91 98765 43210", team: "Delhi centre", password: GOOD });
    expect(store.users.find((x) => x._id === id)).toMatchObject({ role: "NHAA_SUPERVISOR", phone: "+91 98765 43210", team: "Delhi centre" });
    await expect(createStaff(SUPERVISOR, { name: "P", email: "p1@example.test", role: "POLICE_LIAISON", password: GOOD })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    const p = await createStaff(SUPERVISOR, { name: "P", email: "p2@example.test", role: "POLICE_LIAISON", districtId: DISTRICT, password: GOOD });
    const police = store.users.find((x) => x._id === p.id)!;
    expect(String(police.districtId)).toBe(DISTRICT);
    expect(String(police.stateId)).toBe("e".repeat(24));
  });
  it("edits details; clearing the phone removes it; the audit has field names only", async () => {
    const u = await addUser({ phone: "011 2345 6789" });
    await updateStaff(SUPERVISOR, u._id, { name: "Asha T", phone: "", team: "Team A", languages: ["en", "ta"] });
    expect(u).toMatchObject({ name: "Asha T", team: "Team A", languages: ["en", "ta"] });
    expect(u.phone).toBeUndefined();
    expect(store.audits.at(-1)).toMatchObject({ action: "staff.update", metadata: { fields: ["name", "phone", "team", "languages"] } });
    expect(JSON.stringify(store.audits)).not.toContain("Team A");
  });
  it("never leaves the system without an active supervisor", async () => {
    const only = await addUser({ role: "NHAA_SUPERVISOR", email: "only@example.test" });
    await expect(setStaffActive(SUPERVISOR, only._id, false)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(updateStaff(SUPERVISOR, only._id, { role: "COUNSELLOR" })).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await addUser({ role: "NHAA_SUPERVISOR", email: "second@example.test" });
    await setStaffActive(SUPERVISOR, only._id, false);
    expect(only.isActive).toBe(false);
  });
  it("a role change ends their sessions and takes them off duty", async () => {
    const u = await addUser({ isOnDuty: true });
    const r = await updateStaff(SUPERVISOR, u._id, { role: "OPERATOR" });
    expect(u).toMatchObject({ role: "OPERATOR", isOnDuty: false });
    expect(u.sessionsValidAfter).toBeInstanceOf(Date);
    expect(r).toEqual({ wentOffDuty: true, role: "COUNSELLOR" });
  });
  it("force logout ends every earlier session and takes them off duty; audited", async () => {
    const u = await addUser({ isOnDuty: true });
    const before = Date.now() - 1000;
    const r = await forceLogout(SUPERVISOR, u._id);
    expect(r).toEqual({ wentOffDuty: true, role: "COUNSELLOR" });
    expect(u.isOnDuty).toBe(false);
    const after = u.sessionsValidAfter as Date;
    expect(sessionEnded(after, before)).toBe(true);
    expect(sessionEnded(after, after.getTime() + 1000)).toBe(false);
    expect(sessionEnded(null, 0)).toBe(false);
    expect(store.audits.at(-1)).toMatchObject({ action: "staff.forceLogout", entityId: u._id });
  });
  it("a password reset and a deactivation also end their sessions", { timeout: 30_000 }, async () => {
    const a = await addUser({ email: "a1@example.test" });
    await resetStaffPassword(SUPERVISOR, a._id, GOOD);
    expect(a.sessionsValidAfter).toBeInstanceOf(Date);
    const b = await addUser({ email: "b1@example.test" });
    await setStaffActive(SUPERVISOR, b._id, false);
    expect(b.sessionsValidAfter).toBeInstanceOf(Date);
  });
  it("search matches name, e-mail, phone or team; filters by role, status and team", () => {
    const row = (over: Record<string, unknown>) => ({ id: "x", name: "N", email: "n@example.test", role: "COUNSELLOR", languages: [], phone: null, team: null, districtId: null, isActive: true, isOnDuty: false, mustChangePassword: false, lastLoginAt: null, createdAt: null, backup: false, ...over }) as Parameters<typeof filterStaff>[0][number];
    const items = [row({ id: "1", name: "Asha", team: "Team A" }), row({ id: "2", name: "Ravi", phone: "98765 43210", role: "OPERATOR" }), row({ id: "3", name: "Meena", isActive: false, role: "NHAA_SUPERVISOR", team: "Team B" })];
    const f = { q: "", role: "", status: "" as const, team: "" };
    expect(filterStaff(items, { ...f, q: "asha" }).map((x) => x.id)).toEqual(["1"]);
    expect(filterStaff(items, { ...f, q: "98765" }).map((x) => x.id)).toEqual(["2"]);
    expect(filterStaff(items, { ...f, q: "team" }).map((x) => x.id)).toEqual(["1", "3"]);
    expect(filterStaff(items, { ...f, role: "OPERATOR" }).map((x) => x.id)).toEqual(["2"]);
    expect(filterStaff(items, { ...f, status: "inactive" }).map((x) => x.id)).toEqual(["3"]);
    expect(filterStaff(items, { ...f, team: "Team A" }).map((x) => x.id)).toEqual(["1"]);
  });
});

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
    }
    if (v === null) return val === null || val === undefined;
    return String(val) === String(v);
  });
}
function q<T>(value: T) {
  const chain = { select: () => chain, lean: async () => value, sort: () => chain };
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
    updateOne: async (f: Record<string, unknown>, u: { $set: Record<string, unknown> }) => {
      const r = rows().find((x) => matches(x, f));
      if (r) Object.assign(r, u.$set);
      return { modifiedCount: r ? 1 : 0 };
    },
    updateMany: async (f: Record<string, unknown>, u: { $set: Record<string, unknown> }) => {
      const rs = rows().filter((x) => matches(x, f));
      for (const r of rs) Object.assign(r, u.$set);
      return { modifiedCount: rs.length };
    },
  };
}

vi.mock("@/models", () => ({ User: collection(() => store.users), PasswordReset: collection(() => store.resets) }));
vi.mock("@/lib/db", () => ({ db: async () => undefined }));
vi.mock("@/lib/env", () => ({ env: () => ({ APP_URL: "http://localhost:3000", NODE_ENV: "test" }) }));
vi.mock("@/core/audit/record", () => ({ record: async (e: Record<string, unknown>) => void store.audits.push(e) }));
vi.mock("@/lib/mailer", () => ({ sendMail: async (m: Record<string, unknown>) => (store.mails.push(m), "saved") }));

const { passwordProblems } = await import("@/core/auth/policy");
const { hashResetToken, resetUsable, resetLink, RESET_TTL_MIN } = await import("@/core/auth/reset-token");
const { verifyPassword, hashPassword } = await import("@/core/auth/password");
const { MANAGEABLE_ROLES, createStaff, isBackupAccount, manageRefusal, resetStaffPassword, setStaffActive } = await import("@/core/staff/manage");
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
    expect([...MANAGEABLE_ROLES]).toEqual(["COUNSELLOR", "OPERATOR"]);
    expect(manageRefusal(SUPERVISOR, { id: "b".repeat(24), role: "COUNSELLOR", email: "x@example.test" })).toBeNull();
    expect(manageRefusal(SUPERVISOR, { id: "b".repeat(24), role: "OPERATOR", email: "x@example.test" })).toBeNull();
    expect(manageRefusal(SUPERVISOR, { id: "b".repeat(24), role: "NHAA_SUPERVISOR", email: "x@example.test" })).toMatch(/counsellor and operator/);
    expect(manageRefusal(SUPERVISOR, { id: "b".repeat(24), role: "SYS_ADMIN", email: "x@example.test" })).toMatch(/counsellor and operator/);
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
    await expect(createStaff(SUPERVISOR, { name: "S", email: "s@example.test", role: "NHAA_SUPERVISOR", password: GOOD })).rejects.toMatchObject({ code: "FORBIDDEN" });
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
  it("cannot touch a supervisor, an admin, the seeded backup logins or themselves", { timeout: 30_000 }, async () => {
    const sup = await addUser({ role: "NHAA_SUPERVISOR", email: "sup@example.test" });
    const adm = await addUser({ role: "SYS_ADMIN", email: "adm@example.test" });
    const backup = await addUser({ email: "counsellor@staff.nivara.test" });
    const self = await addUser({ _id: SUPERVISOR, email: "me@example.test" });
    for (const t of [sup, adm, backup, self]) {
      await expect(setStaffActive(SUPERVISOR, t._id, false)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(resetStaffPassword(SUPERVISOR, t._id, GOOD)).rejects.toMatchObject({ code: "FORBIDDEN" });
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

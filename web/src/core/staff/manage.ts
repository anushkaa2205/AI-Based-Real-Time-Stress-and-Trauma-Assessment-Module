/**
 * Supervisor-managed staff accounts (staff accounts, 2 Dec 2026). A supervisor (or the system admin) adds,
 * deactivates, reactivates and resets the password of COUNSELLOR and OPERATOR accounts, never anyone else and never
 * themselves. Staff sign in with their real e-mail address and a Nivara-only password; a new or reset account must
 * choose its own password at first sign-in (`mustChangePassword`).
 *
 * The seeded `@staff.nivara.test` accounts are kept as backup logins (Hasini's decision): they are listed but the
 * portal cannot deactivate them or change their passwords.
 *
 * Passwords are hashed (bcrypt) and never stored, logged or audited in plain text.
 */
import { Types } from "mongoose";
import { record } from "@/core/audit/record";
import { hashPassword } from "@/core/auth/password";
import { passwordProblems } from "@/core/auth/policy";
import { accountCreatedEmail } from "@/core/email/templates";
import { env } from "@/lib/env";
import { sendMail } from "@/lib/mailer";
import { ApiError } from "@/lib/problem";
import { ROLE_LABEL } from "@/lib/staff-nav";
import { User, type Role } from "@/models";

export const MANAGEABLE_ROLES = ["COUNSELLOR", "OPERATOR"] as const satisfies readonly Role[];
export type ManageableRole = (typeof MANAGEABLE_ROLES)[number];

/** The seeded backup logins (scripts/seed.ts, core/shifts/seed.ts). */
export const BACKUP_EMAIL_DOMAIN = "staff.nivara.test";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isBackupAccount(email: string): boolean {
  return normalizeEmail(email).endsWith(`@${BACKUP_EMAIL_DOMAIN}`);
}

export function isManageableRole(role: string): role is ManageableRole {
  return (MANAGEABLE_ROLES as readonly string[]).includes(role);
}

/** Pure: why `actorId` may not manage this account, or null when they may. */
export function manageRefusal(actorId: string, target: { id: string; role: string; email: string }): string | null {
  if (target.id === actorId) return "You cannot change your own account here";
  if (!isManageableRole(target.role)) return "Only counsellor and operator accounts can be managed here";
  if (isBackupAccount(target.email)) return "Seeded backup accounts cannot be changed from the portal";
  return null;
}

function assertPassword(password: string, email: string) {
  const problems = passwordProblems(password, email);
  if (problems.length) throw new ApiError("VALIDATION_FAILED", `Password ${problems.join("; ")}`, { errors: problems.map((message) => ({ path: "password", message })) });
}

export interface ManagedStaff {
  id: string;
  name: string;
  email: string;
  role: ManageableRole;
  languages: string[];
  isActive: boolean;
  isOnDuty: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string | null;
  backup: boolean;
}

/** Counsellor and operator accounts (no hashes): real ones first by name, then the backup logins. */
export async function listManagedStaff(): Promise<ManagedStaff[]> {
  const rows = await User.find({ role: { $in: MANAGEABLE_ROLES } })
    .select("name email role languages isActive isOnDuty mustChangePassword lastLoginAt createdAt")
    .sort({ name: 1 })
    .lean();
  return rows
    .map((u) => ({
      id: String(u._id),
      name: u.name,
      email: u.email,
      role: u.role as ManageableRole,
      languages: u.languages ?? [],
      isActive: u.isActive !== false,
      isOnDuty: u.isOnDuty === true,
      mustChangePassword: u.mustChangePassword === true,
      lastLoginAt: u.lastLoginAt ? new Date(u.lastLoginAt).toISOString() : null,
      createdAt: (u as { createdAt?: Date }).createdAt ? new Date((u as { createdAt?: Date }).createdAt!).toISOString() : null,
      backup: isBackupAccount(u.email),
    }))
    .sort((a, b) => Number(a.backup) - Number(b.backup));
}

export async function createStaff(actorId: string, input: { name: string; email: string; role: string; languages?: string[]; password: string }): Promise<{ id: string }> {
  const email = normalizeEmail(input.email);
  if (!isManageableRole(input.role)) throw new ApiError("FORBIDDEN", "Only counsellor and operator accounts can be added here");
  if (isBackupAccount(email)) throw new ApiError("VALIDATION_FAILED", `Addresses ending in @${BACKUP_EMAIL_DOMAIN} are reserved for the backup logins`);
  assertPassword(input.password, email);
  if (await User.exists({ email })) throw new ApiError("VALIDATION_FAILED", "A staff account with this e-mail already exists");
  const now = new Date();
  let id: string;
  try {
    const u = await User.create({
      email,
      name: input.name.trim(),
      role: input.role,
      languages: input.languages ?? [],
      passwordHash: await hashPassword(input.password),
      isActive: true,
      mustChangePassword: true,
      passwordChangedAt: now,
      createdBy: new Types.ObjectId(actorId),
    });
    id = String(u._id);
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new ApiError("VALIDATION_FAILED", "A staff account with this e-mail already exists");
    throw err;
  }
  await record({ actorType: "USER", actorId, action: "staff.create", entityType: "user", entityId: id, metadata: { role: input.role } });
  // Tells them where to sign in; never the password. Not awaited by the caller's response time.
  const mail = accountCreatedEmail(input.name.trim(), ROLE_LABEL[input.role], `${env().APP_URL.replace(/\/+$/, "")}/login`);
  void sendMail({ to: email, ...mail });
  return { id };
}

async function loadTarget(actorId: string, id: string) {
  if (!/^[a-f0-9]{24}$/.test(id)) throw new ApiError("NOT_FOUND");
  const u = await User.findById(id).select("role email isActive").lean();
  if (!u) throw new ApiError("NOT_FOUND");
  const refusal = manageRefusal(actorId, { id, role: u.role, email: u.email });
  if (refusal) throw new ApiError("FORBIDDEN", refusal);
  return u;
}

export async function setStaffActive(actorId: string, id: string, isActive: boolean): Promise<void> {
  await loadTarget(actorId, id);
  // Deactivating also takes them off duty, so no case or alert is routed to them.
  await User.updateOne({ _id: id }, { $set: isActive ? { isActive: true } : { isActive: false, isOnDuty: false } });
  await record({ actorType: "USER", actorId, action: isActive ? "staff.activate" : "staff.deactivate", entityType: "user", entityId: id });
}

export async function resetStaffPassword(actorId: string, id: string, newPassword: string): Promise<void> {
  const u = await loadTarget(actorId, id);
  assertPassword(newPassword, u.email);
  await User.updateOne({ _id: id }, { $set: { passwordHash: await hashPassword(newPassword), mustChangePassword: true, passwordChangedAt: new Date() } });
  await record({ actorType: "USER", actorId, action: "staff.passwordReset", entityType: "user", entityId: id });
}

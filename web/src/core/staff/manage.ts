/**
 * Supervisor-managed staff accounts (staff accounts, 2 Dec 2026). A supervisor (or the system admin) adds,
 * deactivates, reactivates and resets the password of staff accounts, never anyone else and never themselves.
 * Supervisor portal part 5 (3 Dec 2026): supervisors and police liaison accounts too; edit name, role, languages,
 * work phone, team and (police) district; force logout. There is always at least one active supervisor. Staff sign in with their real e-mail address and a Nivara-only password; a new or reset account must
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
import { placeOf, wouldLeaveNoSupervisor } from "@/core/admin/users";
import { User, type Role } from "@/models";

export const MANAGEABLE_ROLES = ["NHAA_SUPERVISOR", "COUNSELLOR", "OPERATOR", "POLICE_LIAISON"] as const satisfies readonly Role[];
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
  if (!isManageableRole(target.role)) return "Only supervisor, counsellor, operator and police accounts can be managed here";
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
  phone: string | null;
  team: string | null;
  districtId: string | null;
  isActive: boolean;
  isOnDuty: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string | null;
  backup: boolean;
}

/** Managed staff accounts (no hashes): real ones first by name, then the backup logins. */
export async function listManagedStaff(): Promise<ManagedStaff[]> {
  const rows = await User.find({ role: { $in: MANAGEABLE_ROLES } })
    .select("name email role languages phone team districtId isActive isOnDuty mustChangePassword lastLoginAt createdAt")
    .sort({ name: 1 })
    .lean();
  return rows
    .map((u) => ({
      id: String(u._id),
      name: u.name,
      email: u.email,
      role: u.role as ManageableRole,
      languages: u.languages ?? [],
      phone: u.phone ?? null,
      team: u.team ?? null,
      districtId: u.districtId ? String(u.districtId) : null,
      isActive: u.isActive !== false,
      isOnDuty: u.isOnDuty === true,
      mustChangePassword: u.mustChangePassword === true,
      lastLoginAt: u.lastLoginAt ? new Date(u.lastLoginAt).toISOString() : null,
      createdAt: (u as { createdAt?: Date }).createdAt ? new Date((u as { createdAt?: Date }).createdAt!).toISOString() : null,
      backup: isBackupAccount(u.email),
    }))
    .sort((a, b) => Number(a.backup) - Number(b.backup));
}

export async function createStaff(
  actorId: string,
  input: { name: string; email: string; role: string; languages?: string[]; phone?: string; team?: string; districtId?: string | null; password: string },
): Promise<{ id: string }> {
  const email = normalizeEmail(input.email);
  if (!isManageableRole(input.role)) throw new ApiError("FORBIDDEN", "Only supervisor, counsellor, operator and police accounts can be added here");
  if (isBackupAccount(email)) throw new ApiError("VALIDATION_FAILED", `Addresses ending in @${BACKUP_EMAIL_DOMAIN} are reserved for the backup logins`);
  assertPassword(input.password, email);
  if (await User.exists({ email })) throw new ApiError("VALIDATION_FAILED", "A staff account with this e-mail already exists");
  // Police liaison accounts belong to one district (they see only its referrals, CLAUDE.md rule 8).
  const place = await placeOf(input.role, input.districtId ?? null);
  const now = new Date();
  let id: string;
  try {
    const u = await User.create({
      email,
      name: input.name.trim(),
      role: input.role,
      languages: input.languages ?? [],
      ...(input.phone ? { phone: input.phone.trim() } : {}),
      ...(input.team ? { team: input.team.trim() } : {}),
      ...(place.districtId ? { districtId: new Types.ObjectId(place.districtId) } : {}),
      ...(place.stateId ? { stateId: new Types.ObjectId(place.stateId) } : {}),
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
  const u = await User.findById(id).select("role email isActive isOnDuty districtId").lean();
  if (!u) throw new ApiError("NOT_FOUND");
  const refusal = manageRefusal(actorId, { id, role: u.role, email: u.email });
  if (refusal) throw new ApiError("FORBIDDEN", refusal);
  return u;
}

/** Refuses a change that would leave no active supervisor (supervisor portal part 5). */
async function assertKeepsASupervisor(id: string) {
  const others = await User.countDocuments({ role: "NHAA_SUPERVISOR", isActive: { $ne: false }, _id: { $ne: id } });
  if (wouldLeaveNoSupervisor(others)) throw new ApiError("VALIDATION_FAILED", "There must always be at least one active supervisor");
}

/** What the caller may need to do afterwards (the route hands an on-duty counsellor's unopened cases on). */
export interface StaffChange {
  wentOffDuty: boolean;
  role: string;
}

export async function setStaffActive(actorId: string, id: string, isActive: boolean): Promise<StaffChange> {
  const u = await loadTarget(actorId, id);
  if (!isActive && u.role === "NHAA_SUPERVISOR" && u.isActive !== false) await assertKeepsASupervisor(id);
  // Deactivating also takes them off duty and ends their sessions, so no case or alert is routed to them.
  await User.updateOne({ _id: id }, { $set: isActive ? { isActive: true } : { isActive: false, isOnDuty: false, sessionsValidAfter: new Date() } });
  await record({ actorType: "USER", actorId, action: isActive ? "staff.activate" : "staff.deactivate", entityType: "user", entityId: id });
  return { wentOffDuty: !isActive && u.isOnDuty === true, role: u.role };
}

export async function resetStaffPassword(actorId: string, id: string, newPassword: string): Promise<void> {
  const u = await loadTarget(actorId, id);
  assertPassword(newPassword, u.email);
  const now = new Date();
  // A reset also ends their current sessions (supervisor portal part 5).
  await User.updateOne({ _id: id }, { $set: { passwordHash: await hashPassword(newPassword), mustChangePassword: true, passwordChangedAt: now, sessionsValidAfter: now } });
  await record({ actorType: "USER", actorId, action: "staff.passwordReset", entityType: "user", entityId: id });
}

/** Force logout (supervisor portal part 5): every session they have ends now; they are taken off duty. Audited. */
export async function forceLogout(actorId: string, id: string): Promise<StaffChange> {
  const u = await loadTarget(actorId, id);
  await User.updateOne({ _id: id }, { $set: { sessionsValidAfter: new Date(), isOnDuty: false } });
  await record({ actorType: "USER", actorId, action: "staff.forceLogout", entityType: "user", entityId: id });
  return { wentOffDuty: u.isOnDuty === true, role: u.role };
}

export interface StaffEdit {
  name?: string;
  role?: string;
  languages?: string[];
  phone?: string;
  team?: string;
  districtId?: string | null;
}

/** Edit details (supervisor portal part 5). A role change keeps at least one supervisor; police need a district. Audited (field names only). */
export async function updateStaff(actorId: string, id: string, edit: StaffEdit): Promise<StaffChange> {
  const u = await loadTarget(actorId, id);
  const $set: Record<string, unknown> = {};
  const $unset: Record<string, ""> = {};
  if (edit.name !== undefined) $set.name = edit.name.trim();
  if (edit.languages !== undefined) $set.languages = edit.languages;
  for (const k of ["phone", "team"] as const) {
    const v = edit[k];
    if (v === undefined) continue;
    if (v.trim()) $set[k] = v.trim();
    else $unset[k] = "";
  }
  const role = edit.role ?? u.role;
  if (edit.role !== undefined && !isManageableRole(edit.role)) throw new ApiError("FORBIDDEN", "Only supervisor, counsellor, operator and police roles can be given here");
  if (u.role === "NHAA_SUPERVISOR" && role !== "NHAA_SUPERVISOR" && u.isActive !== false) await assertKeepsASupervisor(id);
  if (edit.role !== undefined || edit.districtId !== undefined) {
    const place = await placeOf(role as Role, edit.districtId !== undefined ? edit.districtId : u.districtId ? String(u.districtId) : null);
    $set.role = role;
    if (place.districtId) $set.districtId = new Types.ObjectId(place.districtId);
    else $unset.districtId = "";
    if (place.stateId) $set.stateId = new Types.ObjectId(place.stateId);
    else $unset.stateId = "";
  }
  // A new role takes effect at the next sign-in; their current sessions end and they go off duty.
  const roleChanged = role !== u.role;
  if (roleChanged) Object.assign($set, { sessionsValidAfter: new Date(), isOnDuty: false });
  await User.updateOne({ _id: id }, { ...(Object.keys($set).length ? { $set } : {}), ...(Object.keys($unset).length ? { $unset } : {}) });
  await record({
    actorType: "USER",
    actorId,
    action: "staff.update",
    entityType: "user",
    entityId: id,
    metadata: { fields: Object.keys(edit).filter((k) => edit[k as keyof StaffEdit] !== undefined), ...(roleChanged ? { fromRole: u.role, toRole: role } : {}) },
  });
  return { wentOffDuty: roleChanged && u.isOnDuty === true, role: u.role };
}

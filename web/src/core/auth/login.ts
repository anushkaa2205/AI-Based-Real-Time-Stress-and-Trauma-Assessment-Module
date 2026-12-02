/**
 * Staff sign-in checks (task 1.6). E-mail + password only: a correct password for an active account creates the
 * staff session at once, for every role. The authenticator (TOTP) step was removed on 1 Dec 2026 (Hasini's
 * decision; REQUIREMENTS NFR-SEC-02 and the architecture docs still describe it and need Anushka's update).
 */
import { record } from "@/core/audit/record";
import { db } from "@/lib/db";
import { User } from "@/models/user";
import type { Role } from "@/models/enums";
import { verifyPassword } from "./password";

export interface StaffIdentity {
  id: string;
  name: string;
  email: string;
  role: Role;
  districtId: string | null;
  stateId: string | null;
  /** Staff accounts: must choose a new password before anything else */
  mustChangePassword: boolean;
}

function identityOf(u: {
  _id: unknown;
  name: string;
  email: string;
  role: Role;
  districtId?: unknown;
  stateId?: unknown;
  mustChangePassword?: boolean;
}): StaffIdentity {
  return {
    id: String(u._id),
    name: u.name,
    email: u.email,
    role: u.role,
    districtId: u.districtId ? String(u.districtId) : null,
    stateId: u.stateId ? String(u.stateId) : null,
    mustChangePassword: u.mustChangePassword === true,
  };
}

/** Returns the user for a correct e-mail and password of an active account, or null. */
export async function checkPassword(email: string, password: string): Promise<StaffIdentity | null> {
  await db();
  const u = await User.findOne({ email: email.toLowerCase().trim() }).select("+passwordHash").lean();
  const ok = await verifyPassword(password, u?.passwordHash);
  if (!u || !ok || !u.isActive) return null;
  return identityOf(u);
}

async function markLogin(user: StaffIdentity) {
  await User.updateOne({ _id: user.id }, { $set: { lastLoginAt: new Date() } });
  await record({ actorType: "USER", actorId: user.id, action: "staff.login", entityType: "user", entityId: user.id });
}

/** Auth.js `authorize`: e-mail + password, for every role. */
export async function authorizeStaff(creds: Partial<Record<string, unknown>>): Promise<StaffIdentity | null> {
  const str = (k: string) => (typeof creds[k] === "string" ? (creds[k] as string) : "");
  const user = await checkPassword(str("email"), str("password"));
  if (!user) return null;
  await markLogin(user);
  return user;
}

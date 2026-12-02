/**
 * Changing and recovering staff passwords (staff accounts, 2 Dec 2026).
 *  - changeOwnPassword: signed in; verifies the current password, applies the policy, refuses reuse of the current
 *    password, clears `mustChangePassword`.
 *  - requestPasswordReset: "forgot password". Only for an existing, active account: earlier unused links stop
 *    working, a new 30-minute single-use link is stored as a hash and e-mailed. The caller answers the same way
 *    whether or not the account exists, and does this work after responding.
 *  - resetPassword: uses a link once; one generic error for missing, expired, used or wrong links.
 * The token, the e-mail address and passwords are never logged or audited.
 */
import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { record } from "@/core/audit/record";
import { hashPassword, verifyPassword } from "@/core/auth/password";
import { passwordProblems } from "@/core/auth/policy";
import { hashResetToken, newResetToken, resetExpiry, resetLink, resetUsable } from "@/core/auth/reset-token";
import { passwordResetEmail } from "@/core/email/templates";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { sendMail } from "@/lib/mailer";
import { ApiError } from "@/lib/problem";
import { PasswordReset, User } from "@/models";

/** The one reply to "forgot password", whatever happened. */
export const FORGOT_REPLY = { message: "If an account exists for that email, a reset link has been sent." } as const;

function assertPolicy(password: string, email: string) {
  const problems = passwordProblems(password, email);
  if (problems.length) throw new ApiError("VALIDATION_FAILED", `Password ${problems.join("; ")}`, { errors: problems.map((message) => ({ path: "newPassword", message })) });
}

export async function changeOwnPassword(userId: string, currentPassword: string, newPassword: string, now = new Date()): Promise<void> {
  await db();
  const u = await User.findById(userId).select("+passwordHash email isActive").lean();
  if (!u || u.isActive === false) throw new ApiError("UNAUTHENTICATED");
  if (!(await verifyPassword(currentPassword, u.passwordHash))) throw new ApiError("VALIDATION_FAILED", "The current password is not correct", { errors: [{ path: "currentPassword", message: "not correct" }] });
  assertPolicy(newPassword, u.email);
  if (await verifyPassword(newPassword, u.passwordHash)) throw new ApiError("VALIDATION_FAILED", "Choose a password different from the current one", { errors: [{ path: "newPassword", message: "same as the current password" }] });
  await User.updateOne({ _id: u._id }, { $set: { passwordHash: await hashPassword(newPassword), mustChangePassword: false, passwordChangedAt: now } });
  await record({ actorType: "USER", actorId: userId, action: "staff.passwordChange", entityType: "user", entityId: userId });
}

function ipHash(ip: string): string {
  return createHash("sha256").update(`reset-ip:${ip}`).digest("hex").slice(0, 32);
}

/** Never throws (it runs after the reply). Does nothing for an unknown or inactive address. */
export async function requestPasswordReset(email: string, ip: string, now = new Date()): Promise<void> {
  try {
    await db();
    const u = await User.findOne({ email: email.trim().toLowerCase() }).select("name email isActive").lean();
    if (!u || u.isActive === false) return;
    // Earlier links stop working when a new one is asked for.
    await PasswordReset.updateMany({ userId: u._id, usedAt: null }, { $set: { usedAt: now } });
    const token = newResetToken();
    await PasswordReset.create({ userId: u._id, tokenHash: hashResetToken(token), expiresAt: resetExpiry(now), requestedIpHash: ipHash(ip) });
    const link = resetLink(env().APP_URL, token);
    await sendMail({ to: u.email, ...passwordResetEmail(u.name, link), devNote: `reset link: ${link}` });
    await record({ actorType: "USER", actorId: String(u._id), action: "staff.passwordResetRequested", entityType: "user", entityId: String(u._id) });
  } catch (err) {
    console.error("[auth] password reset request failed:", (err as { code?: unknown; name?: string })?.code ?? (err as Error)?.name ?? "unknown");
  }
}

export async function resetPassword(token: string, newPassword: string, now = new Date()): Promise<void> {
  await db();
  const row = await PasswordReset.findOne({ tokenHash: hashResetToken(token) }).lean();
  if (!row || !resetUsable(row, now)) throw new ApiError("RESET_LINK_INVALID");
  const u = await User.findById(row.userId).select("email isActive").lean();
  if (!u || u.isActive === false) throw new ApiError("RESET_LINK_INVALID");
  assertPolicy(newPassword, u.email);
  // Claim the link first, so two tabs cannot both use it.
  const claimed = await PasswordReset.updateOne({ _id: row._id, usedAt: null, expiresAt: { $gt: now } }, { $set: { usedAt: now } });
  if (claimed.modifiedCount !== 1) throw new ApiError("RESET_LINK_INVALID");
  await User.updateOne({ _id: new Types.ObjectId(String(row.userId)) }, { $set: { passwordHash: await hashPassword(newPassword), mustChangePassword: false, passwordChangedAt: now } });
  await record({ actorType: "USER", actorId: String(row.userId), action: "staff.passwordReset.self", entityType: "user", entityId: String(row.userId) });
}

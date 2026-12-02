/**
 * Password-reset tokens (staff accounts, "forgot password"). Pure: the token is 32 random bytes (base64url), only
 * its SHA-256 is stored, and it lasts 30 minutes. The token is never logged, audited or stored in plain text.
 */
import { createHash, randomBytes } from "node:crypto";

export const RESET_TTL_MIN = 30;

export function newResetToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashResetToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function resetExpiry(now: Date): Date {
  return new Date(now.getTime() + RESET_TTL_MIN * 60_000);
}

/** Whether a stored reset row can still be used at `now`. */
export function resetUsable(row: { expiresAt: Date; usedAt?: Date | null } | null | undefined, now: Date): boolean {
  return !!row && !row.usedAt && row.expiresAt.getTime() > now.getTime();
}

/** The link e-mailed to the person (APP_URL without a trailing slash). */
export function resetLink(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/+$/, "")}/reset-password?token=${encodeURIComponent(token)}`;
}

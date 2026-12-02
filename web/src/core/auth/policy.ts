/**
 * The one staff password policy (staff accounts, 2 Dec 2026): used everywhere a password is set (a supervisor's
 * initial or reset password, the first-sign-in change, the e-mailed reset). 10–128 characters, at least one letter
 * and one number, and not the person's e-mail address.
 */
import { z } from "zod";

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

export const PasswordSchema = z
  .string()
  .min(PASSWORD_MIN, `must be at least ${PASSWORD_MIN} characters`)
  .max(PASSWORD_MAX, `must be at most ${PASSWORD_MAX} characters`)
  .regex(/\p{L}/u, "must contain a letter")
  .regex(/\p{N}/u, "must contain a number");

/** Problems with a password for this e-mail, as short messages; empty when it is acceptable. */
export function passwordProblems(password: string, email: string): string[] {
  const r = PasswordSchema.safeParse(password);
  const out = r.success ? [] : r.error.issues.map((i) => i.message);
  if (email && password.trim().toLowerCase() === email.trim().toLowerCase()) out.push("must not be your e-mail address");
  return out;
}

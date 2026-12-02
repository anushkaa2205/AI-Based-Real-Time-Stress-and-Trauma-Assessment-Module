/**
 * Pure, browser-safe check of a new password before it is sent (staff accounts, 2 Dec 2026). The same rules as
 * the server's policy (core/auth/policy.ts): 10–128 characters, a letter and a number, not the e-mail; plus both
 * entries equal. Returns message keys (`staff.accounts.rules.*`).
 */
export function passwordFormErrors(password: string, confirm: string, email: string): string[] {
  const out: string[] = [];
  if (password.length < 10) out.push("tooShort");
  if (password.length > 128) out.push("tooLong");
  if (!/\p{L}/u.test(password)) out.push("needLetter");
  if (!/\p{N}/u.test(password)) out.push("needNumber");
  if (email && password.trim().toLowerCase() === email.trim().toLowerCase()) out.push("notEmail");
  if (password !== confirm) out.push("mismatch");
  return out;
}

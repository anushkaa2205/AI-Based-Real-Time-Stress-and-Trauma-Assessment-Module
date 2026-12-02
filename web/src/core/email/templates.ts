/**
 * Staff e-mail texts (staff accounts, 2 Dec 2026). Plain text plus simple HTML. English only for now: they go to
 * staff, whose interface language the server does not know when the e-mail is sent. Never a password, never case
 * or victim content.
 */
import { RESET_TTL_MIN } from "@/core/auth/reset-token";

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function passwordResetEmail(name: string, link: string) {
  const subject = "Reset your Nivara password";
  const text = [
    `Hello ${name},`,
    "",
    "Someone asked to reset the password of your Nivara staff account. To choose a new password, open this link:",
    link,
    "",
    `The link works once and expires in ${RESET_TTL_MIN} minutes.`,
    "If you did not ask for this, you can ignore this e-mail: your password stays the same.",
    "",
    "Nivara",
  ].join("\n");
  const html = `<p>Hello ${esc(name)},</p>
<p>Someone asked to reset the password of your Nivara staff account. To choose a new password, open this link:</p>
<p><a href="${esc(link)}">Reset my password</a></p>
<p>The link works once and expires in ${RESET_TTL_MIN} minutes.<br>If you did not ask for this, you can ignore this e-mail: your password stays the same.</p>
<p>Nivara</p>`;
  return { subject, text, html };
}

export function accountCreatedEmail(name: string, role: string, loginUrl: string) {
  const subject = "Your Nivara staff account";
  const text = [
    `Hello ${name},`,
    "",
    `A Nivara staff account (${role}) has been created for you. Sign in at:`,
    loginUrl,
    "",
    "Your supervisor will give you your first password. You will be asked to choose your own password when you first sign in.",
    "",
    "Nivara",
  ].join("\n");
  const html = `<p>Hello ${esc(name)},</p>
<p>A Nivara staff account (${esc(role)}) has been created for you. Sign in at <a href="${esc(loginUrl)}">${esc(loginUrl)}</a>.</p>
<p>Your supervisor will give you your first password. You will be asked to choose your own password when you first sign in.</p>
<p>Nivara</p>`;
  return { subject, text, html };
}

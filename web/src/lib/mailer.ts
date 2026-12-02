/**
 * Staff e-mail (password reset, account created) through Gmail SMTP with nodemailer (staff accounts, 2 Dec 2026).
 * `SMTP_USER` is the project Gmail address and `SMTP_PASS` its 16-character App Password (never anyone's Gmail
 * password). Nothing here is ever victim content.
 *
 * Without SMTP settings:
 *  - in development and tests the message is written to the git-ignored `web/.mail-output/` folder (the e2e test
 *    reads reset links from there) and the server console prints a one-line notice with the link;
 *  - in production nothing is sent and an error is logged without the link or the address.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import nodemailer from "nodemailer";
import { env } from "@/lib/env";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Development only: printed to the console when SMTP is not set up (the reset link) */
  devNote?: string;
}

export const MAIL_OUTPUT_DIR = resolve(process.cwd(), ".mail-output");

let transport: nodemailer.Transporter | null = null;

function smtp(): nodemailer.Transporter | null {
  const e = env();
  if (!e.SMTP_USER || !e.SMTP_PASS) return null;
  transport ??= nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: e.SMTP_USER, pass: e.SMTP_PASS } });
  return transport;
}

/** Sends one e-mail. Never throws: a failed send is logged (without the address or the content). */
export async function sendMail(mail: Mail): Promise<"sent" | "saved" | "skipped" | "failed"> {
  const e = env();
  const t = smtp();
  if (!t) {
    if (e.NODE_ENV === "production") {
      console.error("[mail] not sent: SMTP_USER and SMTP_PASS are not set");
      return "skipped";
    }
    try {
      mkdirSync(MAIL_OUTPUT_DIR, { recursive: true });
      const file = resolve(MAIL_OUTPUT_DIR, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`);
      writeFileSync(file, JSON.stringify({ to: mail.to, subject: mail.subject, text: mail.text, at: new Date().toISOString() }, null, 2), { mode: 0o600 });
    } catch {
      /* the console line below is enough */
    }
    console.info(`[mail] email skipped (no SMTP settings, development): "${mail.subject}"${mail.devNote ? ` ${mail.devNote}` : ""}`);
    return "saved";
  }
  try {
    await t.sendMail({ from: `"Nivara" <${e.SMTP_USER}>`, to: mail.to, subject: mail.subject, text: mail.text, html: mail.html });
    return "sent";
  } catch (err) {
    console.error("[mail] send failed:", (err as { code?: string })?.code ?? (err as Error)?.name ?? "unknown");
    return "failed";
  }
}

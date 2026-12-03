/**
 * npm run seed:supervisor (supervisor portal 2, 3 Dec 2026): creates the first supervisor, since there is no
 * separate Admin. Reads from web/.env.local:
 *   SEED_SUPERVISOR_EMAIL     required
 *   SEED_SUPERVISOR_NAME      optional (default "NHAA Supervisor")
 *   SEED_SUPERVISOR_PASSWORD  optional; must meet the password policy. If left out, a temporary password is
 *                             generated and added to the git-ignored .seed-output/real-staff-credentials.txt.
 * Either way the person must choose their own password at first sign-in.
 *
 * Idempotent: if the account exists it is only reactivated and renamed; its password is never changed unless
 * `--reset-password` is given. Creates no other account. Prints no password.
 *   Test database: node scripts/with-test-db.mjs tsx scripts/seed-supervisor.ts
 */
import "./load-env";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import mongoose from "mongoose";
import { hashPassword } from "@/core/auth/password";
import { passwordProblems } from "@/core/auth/policy";
import { db } from "@/lib/db";
import { User } from "@/models";

async function main() {
  const email = process.env.SEED_SUPERVISOR_EMAIL?.trim().toLowerCase();
  const name = process.env.SEED_SUPERVISOR_NAME?.trim() || "NHAA Supervisor";
  const given = process.env.SEED_SUPERVISOR_PASSWORD;
  const reset = process.argv.includes("--reset-password");
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("SEED_SUPERVISOR_EMAIL is missing or not an e-mail address (web/.env.local)");
  if (given !== undefined && given !== "") {
    const problems = passwordProblems(given, email);
    if (problems.length) throw new Error(`SEED_SUPERVISOR_PASSWORD ${problems.join("; ")}`);
  }
  await db();
  const existing = await User.findOne({ email }).select("_id role").lean();
  if (existing && existing.role !== "NHAA_SUPERVISOR") throw new Error(`${email} already exists with another role (${existing.role}); nothing changed`);
  if (existing && !reset) {
    await User.updateOne({ _id: existing._id }, { $set: { name, isActive: true } });
    console.log("supervisor: already exists; kept (password unchanged)");
    return;
  }
  const password = given || `${randomBytes(12).toString("base64url")}7a`;
  await User.updateOne(
    { email },
    { $set: { name, role: "NHAA_SUPERVISOR", passwordHash: await hashPassword(password), isActive: true, mustChangePassword: true, passwordChangedAt: new Date(), languages: ["en", "hi"] } },
    { upsert: true },
  );
  if (!given) {
    const dir = resolve(process.cwd(), ".seed-output");
    mkdirSync(dir, { recursive: true });
    const file = resolve(dir, "real-staff-credentials.txt");
    appendFileSync(file, `${existsSync(file) ? "\n" : ""}# First supervisor (temporary password, must be changed at first sign-in) ${new Date().toISOString()}\n\nNHAA_SUPERVISOR\n  email:    ${email}\n  password: ${password}\n`, { mode: 0o600 });
  }
  console.log(`supervisor: ${existing ? "password reset" : "created"}${given ? " with the password from SEED_SUPERVISOR_PASSWORD" : " (temporary password in .seed-output/real-staff-credentials.txt)"}; must change it at first sign-in`);
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err: unknown) => {
    console.error(`seed:supervisor failed: ${(err as Error).message}`);
    await mongoose.disconnect().catch(() => undefined);
    process.exit(1);
  });

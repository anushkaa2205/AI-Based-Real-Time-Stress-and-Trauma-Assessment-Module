/**
 * `npm run seed` (task 1.10, DATABASE.md §10.4). Safe to run again.
 *  - a few states and districts
 *  - the first real supervisor from SEED_SUPERVISOR_EMAIL / SEED_SUPERVISOR_NAME (required), and a system admin from
 *    SEED_ADMIN_EMAIL when set: created once with a temporary password they must change at first sign-in
 *  - the seeded backup logins, one per role at @staff.nivara.test (Hasini, 2 Dec 2026): only missing ones are
 *    created; existing accounts KEEP their passwords. `--reset-backup-passwords` gives them new ones,
 *    `--reset-supervisor-password` gives the .env supervisor (and admin) a new temporary one.
 *  - scoring config v1 from core/scoring/defaultConfig.ts (Appendices A–C), active
 *  - one API client for the integration example (key shown once, when created)
 *
 * New passwords and the API key are added to files in web/.seed-output/ (git-ignored; existing lines are kept),
 * never to the console. All data is synthetic (CLAUDE.md rule 11).
 * Synthetic cases arrive with the evaluation scenarios (Phase E).
 */
import "./load-env";
import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import mongoose, { type Types } from "mongoose";
import { seedShifts } from "@/core/shifts/seed"; // task A.9
import { hashPassword } from "@/core/auth/password";
import { db } from "@/lib/db";
import { ApiClient, District, ROLES, ScoringConfig, State, User, type Role } from "@/models";
import { validateConfig } from "@/core/scoring/config";
import { DEFAULT_CONFIG } from "@/core/scoring/defaultConfig";

const OUT_DIR = resolve(process.cwd(), ".seed-output");
const EMAIL_DOMAIN = "staff.nivara.test";

const STATES = [
  { code: "MH", name: "Maharashtra", districts: [["MH-PUN", "Pune"], ["MH-NAG", "Nagpur"]] },
  { code: "TN", name: "Tamil Nadu", districts: [["TN-CHN", "Chennai"], ["TN-MDU", "Madurai"]] },
  { code: "WB", name: "West Bengal", districts: [["WB-KOL", "Kolkata"]] },
  { code: "UP", name: "Uttar Pradesh", districts: [["UP-LKO", "Lucknow"]] },
] as const;

const STAFF_NAMES: Record<Role, string> = {
  OPERATOR: "Nivara Operator",
  NHAA_SUPERVISOR: "Nivara Supervisor",
  COUNSELLOR: "Nivara Counsellor",
  POLICE_LIAISON: "Nivara Police Liaison",
};

/** Four roles (4 Dec 2026): only the police liaison belongs to a district. */
const DISTRICT_ROLES: readonly Role[] = ["POLICE_LIAISON"];
const RESET_BACKUP = process.argv.includes("--reset-backup-passwords");
const RESET_SUPERVISOR = process.argv.includes("--reset-supervisor-password");

/** Adds lines to a git-ignored credentials file without removing what is already there. */
function appendCredentials(file: string, header: string, lines: string[]) {
  if (!lines.length) return;
  const path = resolve(OUT_DIR, file);
  const stamp = `# ${header} (${new Date().toISOString()})`;
  appendFileSync(path, `${existsSync(path) ? "\n" : ""}${stamp}\n\n${lines.join("\n")}\n`, { mode: 0o600 });
}

async function seedGeography() {
  const districts = new Map<string, { id: Types.ObjectId; stateId: Types.ObjectId }>();
  for (const s of STATES) {
    const state = await State.findOneAndUpdate({ code: s.code }, { $set: { name: s.name } }, { upsert: true, returnDocument: "after" });
    for (const [code, name] of s.districts) {
      const d = await District.findOneAndUpdate(
        { code },
        { $set: { name, stateId: state._id } },
        { upsert: true, returnDocument: "after" },
      );
      districts.set(code, { id: d._id, stateId: state._id });
    }
  }
  console.log(`states: ${STATES.length}, districts: ${districts.size}`);
  return districts;
}

/** The backup logins: one per role. Existing accounts keep their password unless --reset-backup-passwords. */
async function seedUsers(home: { id: Types.ObjectId; stateId: Types.ObjectId }) {
  const lines: string[] = [];
  let created = 0;
  let kept = 0;
  for (const role of ROLES) {
    const email = `${role.toLowerCase().replace(/_/g, "-")}@${EMAIL_DOMAIN}`;
    const place = {
      districtId: DISTRICT_ROLES.includes(role) ? home.id : null,
      stateId: DISTRICT_ROLES.includes(role) ? home.stateId : null,
    };
    const exists = await User.exists({ email });
    if (exists && !RESET_BACKUP) {
      kept++;
      continue;
    }
    const password = randomBytes(12).toString("base64url");
    const set: Record<string, unknown> = { name: STAFF_NAMES[role], role, passwordHash: await hashPassword(password), isActive: true, languages: ["en", "hi"], ...place };
    await User.updateOne({ email }, { $set: set }, { upsert: true });
    created++;
    lines.push(`${role}`, `  email:    ${email}`, `  password: ${password}`, "");
  }
  appendCredentials("staff-credentials.txt", "Seeded backup staff accounts (synthetic)", lines);
  console.log(`backup users: ${kept} kept with their passwords, ${created} ${RESET_BACKUP ? "created or reset" : "created"}${created ? " (added to .seed-output/staff-credentials.txt)" : ""}`);
}

/** One real account from .env: created once with a temporary password that must be changed at first sign-in. */
async function seedRealAccount(role: Role, email: string, name: string, place: { districtId: Types.ObjectId | null; stateId: Types.ObjectId | null }) {
  const address = email.trim().toLowerCase();
  const existing = await User.findOne({ email: address }).select("_id role").lean();
  if (existing && existing.role !== role) throw new Error(`${address} already exists with another role (${existing.role})`);
  if (existing && !RESET_SUPERVISOR) {
    await User.updateOne({ _id: existing._id }, { $set: { name, isActive: true } });
    console.log(`${role}: kept (password unchanged)`);
    return;
  }
  const password = randomBytes(12).toString("base64url") + "7a"; // meets the policy: letters and a number
  await User.updateOne(
    { email: address },
    { $set: { name, role, passwordHash: await hashPassword(password), isActive: true, mustChangePassword: true, passwordChangedAt: new Date(), languages: ["en", "hi"], ...place } },
    { upsert: true },
  );
  appendCredentials("real-staff-credentials.txt", `${role} from .env: temporary password, must be changed at first sign-in`, [`${role}`, `  email:    ${address}`, `  password: ${password}`, ""]);
  console.log(`${role}: ${existing ? "temporary password reset" : "created"} (added to .seed-output/real-staff-credentials.txt)`);
}

async function seedRealStaff() {
  const email = process.env.SEED_SUPERVISOR_EMAIL?.trim();
  const name = process.env.SEED_SUPERVISOR_NAME?.trim();
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("SEED_SUPERVISOR_EMAIL is missing or not an e-mail address: set it in web/.env.local (the first real supervisor)");
  await seedRealAccount("NHAA_SUPERVISOR", email, name || "NHAA Supervisor", { districtId: null, stateId: null });
  // The system admin role was removed on 4 Dec 2026: the admin account from .env is a supervisor (supervisors hold
  // every admin feature). Run `npm run db:retire-roles` first so an older SYS_ADMIN account is converted, not refused.
  const admin = process.env.SEED_ADMIN_EMAIL?.trim();
  if (admin) await seedRealAccount("NHAA_SUPERVISOR", admin, process.env.SEED_ADMIN_NAME?.trim() || "NHAA Supervisor", { districtId: null, stateId: null });
}

async function seedScoringConfig() {
  const admin = await User.findOne({ role: "NHAA_SUPERVISOR" }).sort({ createdAt: 1 }).lean();
  if (!admin) throw new Error("NHAA_SUPERVISOR user missing");
  const checked = validateConfig(DEFAULT_CONFIG);
  if (!checked.ok) throw new Error(`default scoring config is invalid: ${checked.errors.join("; ")}`);
  const c = checked.config;
  const exists = await ScoringConfig.exists({ version: c.version });
  if (!exists) {
    await ScoringConfig.updateMany({ isActive: true }, { $set: { isActive: false } });
    await ScoringConfig.create({
      version: c.version,
      dimensionWeights: c.dimensionWeights,
      sourceWeights: c.sourceWeights,
      voiceOnlyCap: c.voiceOnlyCap,
      bandThresholds: c.bandThresholds,
      safetyOverrides: c.safetyOverrides,
      recommendationRules: c.recommendationRules,
      alertPolicy: { ...c.alertPolicy, escalationChain: [...c.alertPolicy.escalationChain] },
      isActive: true,
      notes: "Defaults from REQUIREMENTS.md Appendices A–C",
      createdById: admin._id,
    });
    console.log(`scoring config: v${c.version} created and active`);
  } else {
    console.log(`scoring config: v${c.version} already present (append-only, left unchanged)`);
  }
}

async function seedApiClient() {
  const name = "Nivara integration example";
  if (await ApiClient.exists({ name })) {
    console.log("api client: already present (key was shown when it was created)");
    return;
  }
  const prefix = randomBytes(4).toString("hex");
  const secret = randomBytes(24).toString("base64url");
  await ApiClient.create({
    name,
    keyPrefix: prefix,
    keyHash: createHash("sha256").update(secret).digest("hex"),
    scopes: ["interactions:write", "assessments:read", "stream:read"],
    rateLimitPerMin: 120,
  });
  writeFileSync(
    resolve(OUT_DIR, "integration-api-key.txt"),
    `# Integration example API key (synthetic). Shown once.\nAuthorization: ApiKey ${prefix}.${secret}\n`,
    { mode: 0o600 },
  );
  console.log("api client: created (key written to .seed-output/integration-api-key.txt)");
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  await db();
  const districts = await seedGeography();
  const home = districts.get("MH-PUN");
  if (!home) throw new Error("home district missing");
  await seedUsers(home);
  await seedRealStaff();
  // Task A.9 (AL-D12): extra demo staff and a weekly pattern for everyone in the demo rota (24-hour cover).
  const shifts = await seedShifts({ demoStaff: true, outDir: OUT_DIR });
  console.log(`shifts: ${shifts.patternsAdded} weekly patterns, ${shifts.accountsCreated} extra demo accounts`);
  await seedScoringConfig();
  await seedApiClient();
  await mongoose.disconnect();
}

main().catch(async (err: unknown) => {
  console.error(`seed failed: ${(err as Error).message}`);
  await mongoose.disconnect();
  process.exit(1);
});

/**
 * Seeding staff shifts (task A.9, AL-D12, FR-CASE-02; docs/hasini_allocation.md §10 A.9).
 *
 * - `demoStaff: true` (called by `npm run seed`, for an empty or demo-only database): makes sure the extra demo
 *   accounts of the demo rota exist (counsellors 2–6, operators 2–3, supervisors 2–3), sets the rota languages, and
 *   gives everyone in the rota their weekly pattern. New accounts get a password (and an authenticator secret for
 *   roles that need one), written only to the git-ignored seed output. Existing accounts keep their password.
 * - `demoStaff: false` (`npm run seed:shifts`, safe for a shared database): creates no account and changes no
 *   password; it only gives a weekly pattern to active counsellors, operators and supervisors who have none.
 *
 * The demo e-mail domain and names are read from the main seed's own accounts, so this follows whatever the main
 * seed uses. Prints counts only.
 */
import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import type { Types } from "mongoose";
import { hashPassword } from "@/core/auth/password";
import { newTotpSecret, roleRequiresTotp, totpUri } from "@/core/auth/totp";
import { encrypt } from "@/core/privacy/crypto";
import { SHIFT_ROLES, ShiftPattern, User, type Role, type Shift } from "@/models";
import { ALL_WEEK, DEMO_ROTA, demoEmail, rotaForExisting } from "./demo-rota";
import { indiaDate } from "./times";

export interface SeedShiftsResult {
  accountsCreated: number;
  patternsAdded: number;
}

async function addPatternIfNone(userId: Types.ObjectId, shift: Shift, validFrom: string): Promise<boolean> {
  if (await ShiftPattern.exists({ userId })) return false;
  await ShiftPattern.create({ userId, shift, weekdays: [...ALL_WEEK], validFrom });
  return true;
}

export async function seedShifts(opts: { demoStaff: boolean; outDir?: string; now?: Date }): Promise<SeedShiftsResult> {
  const today = indiaDate(opts.now ?? new Date());
  let accountsCreated = 0;
  let patternsAdded = 0;

  if (!opts.demoStaff) {
    const people = await User.find({ role: { $in: SHIFT_ROLES }, isActive: true }).select("role").sort({ role: 1, createdAt: 1 }).lean();
    const withPattern = new Set((await ShiftPattern.distinct("userId", { userId: { $in: people.map((p) => p._id) } })).map(String));
    const plan = rotaForExisting(people.filter((p) => !withPattern.has(String(p._id))).map((p) => ({ id: String(p._id), role: p.role as Role })));
    for (const p of plan) if (await addPatternIfNone(people.find((x) => String(x._id) === p.id)!._id, p.shift, today)) patternsAdded++;
    return { accountsCreated, patternsAdded };
  }

  const credentials: string[] = [];
  for (const slot of DEMO_ROTA) {
    // The main seed's own account for this role gives the domain and the display name.
    const base = await User.findOne({ role: slot.role }).sort({ createdAt: 1 }).select("email name").lean();
    if (!base) throw new Error(`no ${slot.role} account: run the main seed first`);
    const domain = base.email.split("@")[1]!;
    const email = demoEmail(slot.role, slot.n, domain);
    const existing = await User.findOne({ email }).select("_id").lean();
    let userId: Types.ObjectId;
    if (!existing) {
      const password = randomBytes(12).toString("base64url");
      const doc: Record<string, unknown> = { email, name: `${base.name} ${slot.n}`, role: slot.role, passwordHash: await hashPassword(password), isActive: true, languages: slot.languages };
      let totp = "";
      if (roleRequiresTotp(slot.role)) {
        const secret = newTotpSecret();
        doc.totpSecretEnc = encrypt(secret);
        totp = totpUri(secret, email);
      }
      const created = await User.create(doc);
      userId = created._id;
      accountsCreated++;
      credentials.push(`${slot.role}`, `  email:    ${email}`, `  password: ${password}`, ...(totp ? [`  totp:     ${totp}`] : []), "");
    } else {
      userId = existing._id;
      await User.updateOne({ _id: userId }, { $set: { languages: slot.languages } });
    }
    if (await addPatternIfNone(userId, slot.shift, today)) patternsAdded++;
  }
  if (credentials.length && opts.outDir) {
    appendFileSync(join(opts.outDir, "shift-staff-credentials.txt"), ["# Extra demo staff for the shift rota (synthetic). Shown once.", "", ...credentials].join("\n"));
  }
  return { accountsCreated, patternsAdded };
}

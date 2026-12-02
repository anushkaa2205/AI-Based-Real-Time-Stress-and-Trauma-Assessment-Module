/**
 * npm run db:deactivate-seed-users (staff accounts, 2 Dec 2026): sets isActive false (and isOnDuty false) on every
 * seeded backup account (e-mail ending in @staff.nivara.test). Run it only when real accounts are in place and
 * the backup logins should stop working, for example before a public deployment. Undo by setting isActive back
 * (or `npm run seed -- --reset-backup-passwords`). Prints counts only.
 */
import "./load-env";
import mongoose from "mongoose";
import { BACKUP_EMAIL_DOMAIN } from "@/core/staff/manage";
import { db } from "@/lib/db";
import { User } from "@/models";

async function main() {
  await db();
  const domain = BACKUP_EMAIL_DOMAIN.replace(/\./g, "\.");
  const r = await User.updateMany({ email: { $regex: `@${domain}$` }, isActive: { $ne: false } }, { $set: { isActive: false, isOnDuty: false } });
  console.log(`seeded backup accounts deactivated: ${r.modifiedCount}`);
  await mongoose.disconnect();
}

main().catch(async (err: unknown) => {
  console.error(`db:deactivate-seed-users failed: ${(err as Error).message}`);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});

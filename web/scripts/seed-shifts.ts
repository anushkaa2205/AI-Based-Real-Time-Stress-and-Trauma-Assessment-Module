/**
 * npm run seed:shifts (task A.9, AL-D12): gives a weekly shift pattern to active counsellors, operators and
 * supervisors who have none. Creates no account and changes no password, so it is safe for a shared database.
 * Add `--demo-staff` to also create the extra demo accounts of the demo rota (only for a demo database; their
 * passwords are written to the git-ignored .seed-output). Prints counts only.
 */
import "./load-env";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import mongoose from "mongoose";
import { seedShifts } from "@/core/shifts/seed";
import { db } from "@/lib/db";

async function main() {
  const demoStaff = process.argv.includes("--demo-staff");
  const outDir = resolve(process.cwd(), ".seed-output");
  if (demoStaff) mkdirSync(outDir, { recursive: true });
  await db();
  const r = await seedShifts({ demoStaff, outDir });
  console.log(`shifts: ${r.patternsAdded} weekly patterns added, ${r.accountsCreated} demo accounts created`);
  await mongoose.disconnect();
}

main().catch(async (err: unknown) => {
  console.error(`seed:shifts failed: ${(err as Error).message}`);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});

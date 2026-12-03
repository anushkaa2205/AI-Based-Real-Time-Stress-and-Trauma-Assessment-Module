/**
 * npm run db:close-test-cases (Hasini, 3 Dec 2026): closes leftover test cases so only real cases show.
 *
 *   npm run db:close-test-cases                        dry run: counts only, changes nothing (the default)
 *   npm run db:close-test-cases -- --before 2026-12-03 only cases first contacted before this date (default: now)
 *   npm run db:close-test-cases -- --apply             back up to web/.backup/, then close in one transaction
 *   npm run db:close-test-cases -- --undo <file>       put every changed field back from that backup
 *
 * Closing: cases → Closed (closedAsTestData), their open alerts → Resolved, proposed recommendations → Superseded,
 * pending/accepted referrals → Declined ("test data"), active conversations → Ended, running assignments → ended,
 * scheduled follow-ups → Cancelled, their pending jobs removed. Nothing is deleted. One audit entry per case
 * (SYSTEM, ids only). Prints counts only, never case content.
 */
import "./load-env";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import mongoose, { Types } from "mongoose";
import { CASE_FIELDS, RELATED_STEPS, TEST_DATA_REASON, caseFilter, caseSet, jobFilter, parseBefore, restoreUpdate } from "@/core/maintenance/close-test-cases";
import { record } from "@/core/audit/record";
import { db } from "@/lib/db";

const EJSON = mongoose.mongo.BSON.EJSON;
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const value = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

interface Backup {
  createdAt: string;
  before: string;
  cases: Record<string, unknown>[];
  related: Record<string, Record<string, unknown>[]>;
  jobs: Record<string, unknown>[];
}

async function collect(conn: mongoose.mongo.Db, before: Date) {
  const cases = await conn.collection("cases").find(caseFilter(before)).toArray();
  const caseIds = cases.map((c) => c._id as Types.ObjectId);
  const related: Record<string, Record<string, unknown>[]> = {};
  for (const step of RELATED_STEPS) {
    related[step.collection] = await conn.collection(step.collection).find({ [step.caseField]: { $in: caseIds }, ...step.openFilter }).toArray();
  }
  const ids = {
    caseIds: caseIds.map(String),
    alertIds: (related.alerts ?? []).map((a) => String(a._id)),
    followUpIds: (related.follow_ups ?? []).map((f) => String(f._id)),
  };
  const jobs = await conn.collection("jobs").find(jobFilter(ids)).toArray();
  return { cases, caseIds, related, jobs };
}

function report(found: Awaited<ReturnType<typeof collect>>) {
  const byStage = new Map<string, number>();
  for (const c of found.cases) byStage.set(String(c.status), (byStage.get(String(c.status)) ?? 0) + 1);
  console.log(`open cases to close: ${found.cases.length} (${[...byStage].map(([s, n]) => `${s}=${n}`).join(", ") || "none"}); held by a counsellor: ${found.cases.filter((c) => c.assignedCounsellorId).length}`);
  for (const step of RELATED_STEPS) console.log(`  ${step.collection}: ${found.related[step.collection]?.length ?? 0} still open`);
  console.log(`  pending jobs for them: ${found.jobs.length}`);
}

async function apply(conn: mongoose.mongo.Db, before: Date) {
  const found = await collect(conn, before);
  report(found);
  if (!found.cases.length) return console.log("nothing to close");
  // 1. Backup first; stop if it cannot be written.
  const dir = resolve(process.cwd(), ".backup");
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = resolve(dir, `test-cases-${stamp}.json`);
  const backup: Backup = { createdAt: new Date().toISOString(), before: before.toISOString(), cases: found.cases, related: found.related, jobs: found.jobs };
  writeFileSync(file, EJSON.stringify(backup, undefined, 0, { relaxed: false }), { mode: 0o600 });
  console.log(`backup written: .backup/test-cases-${stamp}.json`);
  // 2. One transaction: all or nothing.
  const now = new Date();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const caseIds = found.cases.map((c) => c._id);
      await conn.collection("cases").updateMany({ _id: { $in: caseIds }, status: { $ne: "CLOSED" } }, { $set: caseSet(now) }, { session });
      for (const step of RELATED_STEPS) {
        const ids = (found.related[step.collection] ?? []).map((r) => r._id);
        if (ids.length) await conn.collection(step.collection).updateMany({ _id: { $in: ids as Types.ObjectId[] } }, { $set: step.set(now) }, { session });
      }
      if (found.jobs.length) await conn.collection("jobs").deleteMany({ _id: { $in: found.jobs.map((j) => j._id) } }, { session });
      for (const c of found.cases) {
        await record({ actorType: "SYSTEM", actorId: "maintenance", action: "case.close", entityType: "case", entityId: String(c._id), metadata: { reason: TEST_DATA_REASON } }, session);
      }
    });
  } finally {
    await session.endSession();
  }
  console.log(`closed ${found.cases.length} cases (undo: npm run db:close-test-cases -- --undo .backup/test-cases-${stamp}.json)`);
}

async function undo(conn: mongoose.mongo.Db, file: string) {
  const backup = EJSON.parse(readFileSync(resolve(process.cwd(), file), "utf8"), { relaxed: false }) as Backup;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const c of backup.cases) await conn.collection("cases").updateOne({ _id: c._id as Types.ObjectId }, restoreUpdate(c, CASE_FIELDS), { session });
      for (const step of RELATED_STEPS) {
        for (const r of backup.related[step.collection] ?? []) await conn.collection(step.collection).updateOne({ _id: r._id as Types.ObjectId }, restoreUpdate(r, step.fields), { session });
      }
      for (const j of backup.jobs) await conn.collection("jobs").updateOne({ _id: j._id as Types.ObjectId }, { $setOnInsert: j }, { upsert: true, session });
      for (const c of backup.cases) {
        await record({ actorType: "SYSTEM", actorId: "maintenance", action: "case.reopen", entityType: "case", entityId: String(c._id), metadata: { reason: "undo test-data close" } }, session);
      }
    });
  } finally {
    await session.endSession();
  }
  console.log(`restored ${backup.cases.length} cases and their related records from ${file}`);
}

async function main() {
  await db();
  const conn = mongoose.connection.db!;
  const undoFile = value("--undo");
  if (undoFile) await undo(conn, undoFile);
  else {
    const before = parseBefore(value("--before"), new Date());
    console.log(`cut-off: cases first contacted before ${before.toISOString()}`);
    if (flag("--apply")) await apply(conn, before);
    else {
      report(await collect(conn, before));
      console.log("dry run: nothing changed (add --apply to back up and close)");
    }
  }
  await mongoose.disconnect();
}

main().catch(async (err: unknown) => {
  console.error(`db:close-test-cases failed: ${(err as Error).message}`);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});

/**
 * npm run db:close-test-cases (Hasini, 3 Dec 2026): closes leftover test cases so only real cases show.
 *
 *   npm run db:close-test-cases                        dry run: counts only, changes nothing (the default)
 *   npm run db:close-test-cases -- --before 2026-12-03 only cases first contacted before this date (default: now)
 *   npm run db:close-test-cases -- --apply             back up to web/.backup/, then close in one transaction
 *   npm run db:close-test-cases -- --undo <file>       put every changed field back from that backup
 *   npm run db:close-test-cases -- --tidy-closed [--apply]
 *                                                      cases that are ALREADY closed but still have open alerts,
 *                                                      proposals, referrals or conversations: tidy those (the
 *                                                      cases themselves are not changed); same backup and undo
 *
 * Closing: cases → Closed (closedAsTestData), their open alerts → Resolved, proposed recommendations → Superseded,
 * pending/accepted referrals → Declined ("test data"), active conversations → Ended, running assignments → ended,
 * scheduled follow-ups → Cancelled, their pending jobs removed, all in one short transaction. Nothing is deleted.
 * Then one audit entry per case (SYSTEM, ids only). Prints counts only, never case content.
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

async function collect(conn: mongoose.mongo.Db, before: Date, tidyClosed = false) {
  // --tidy-closed: closed cases that still have something open; their case documents are only read.
  const cases = tidyClosed ? await closedWithOpenItems(conn) : await conn.collection("cases").find(caseFilter(before)).toArray();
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

async function closedWithOpenItems(conn: mongoose.mongo.Db) {
  const ids = new Set<string>();
  for (const step of RELATED_STEPS) {
    for (const id of await conn.collection(step.collection).distinct(step.caseField, step.openFilter)) if (id) ids.add(String(id));
  }
  const all = [...ids].map((id) => new Types.ObjectId(id));
  return conn.collection("cases").find({ _id: { $in: all }, status: "CLOSED" }).toArray();
}

function report(found: Awaited<ReturnType<typeof collect>>) {
  const byStage = new Map<string, number>();
  for (const c of found.cases) byStage.set(String(c.status), (byStage.get(String(c.status)) ?? 0) + 1);
  console.log(`open cases to close: ${found.cases.length} (${[...byStage].map(([s, n]) => `${s}=${n}`).join(", ") || "none"}); held by a counsellor: ${found.cases.filter((c) => c.assignedCounsellorId).length}`);
  for (const step of RELATED_STEPS) console.log(`  ${step.collection}: ${found.related[step.collection]?.length ?? 0} still open`);
  console.log(`  pending jobs for them: ${found.jobs.length}`);
}

async function apply(conn: mongoose.mongo.Db, before: Date, tidyClosed = false) {
  const found = await collect(conn, before, tidyClosed);
  report(found);
  if (!found.cases.length) return console.log("nothing to close");
  // 1. Backup first; stop if it cannot be written.
  const dir = resolve(process.cwd(), ".backup");
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const name = `${tidyClosed ? "tidy-closed" : "test-cases"}-${stamp}.json`;
  const file = resolve(dir, name);
  const backup: Backup = { createdAt: new Date().toISOString(), before: before.toISOString(), cases: found.cases, related: found.related, jobs: found.jobs };
  writeFileSync(file, EJSON.stringify(backup, undefined, 0, { relaxed: false }), { mode: 0o600 });
  console.log(`backup written: .backup/${name}`);
  // 2. One short transaction for the data changes (all or nothing); the audit entries follow after commit, because
  // they are written one at a time (hash chain) and would make the transaction outlive Atlas's time limit.
  const now = new Date();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const caseIds = found.cases.map((c) => c._id);
      if (!tidyClosed) await conn.collection("cases").updateMany({ _id: { $in: caseIds }, status: { $ne: "CLOSED" } }, { $set: caseSet(now) }, { session });
      for (const step of RELATED_STEPS) {
        const ids = (found.related[step.collection] ?? []).map((r) => r._id);
        if (ids.length) await conn.collection(step.collection).updateMany({ _id: { $in: ids as Types.ObjectId[] } }, { $set: step.set(now) }, { session });
      }
      if (found.jobs.length) await conn.collection("jobs").deleteMany({ _id: { $in: found.jobs.map((j) => j._id) } }, { session });
    });
  } finally {
    await session.endSession();
  }
  console.log(`${tidyClosed ? "tidied" : "closed"} ${found.cases.length} cases (undo: npm run db:close-test-cases -- --undo .backup/${name})`);
  await auditEach(found.cases, tidyClosed ? "case.tidy" : "case.close", TEST_DATA_REASON);
}

/** One audit entry per case after the commit (SYSTEM, ids only). Reports, never hides, entries that could not be written. */
async function auditEach(cases: Record<string, unknown>[], action: string, reason: string) {
  let failed = 0;
  for (const c of cases) {
    try {
      await record({ actorType: "SYSTEM", actorId: "maintenance", action, entityType: "case", entityId: String(c._id), metadata: { reason } });
    } catch {
      failed++;
    }
  }
  console.log(`audit entries: ${cases.length - failed} written${failed ? `, ${failed} FAILED (the data change is done; re-run is safe)` : ""}`);
}

async function undo(conn: mongoose.mongo.Db, file: string) {
  const backup = EJSON.parse(readFileSync(resolve(process.cwd(), file), "utf8"), { relaxed: false }) as Backup;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      // One bulk write per collection, so the transaction stays short.
      if (backup.cases.length) {
        await conn.collection("cases").bulkWrite(backup.cases.map((c) => ({ updateOne: { filter: { _id: c._id as Types.ObjectId }, update: restoreUpdate(c, CASE_FIELDS) } })), { session });
      }
      for (const step of RELATED_STEPS) {
        const rows = backup.related[step.collection] ?? [];
        if (rows.length) await conn.collection(step.collection).bulkWrite(rows.map((r) => ({ updateOne: { filter: { _id: r._id as Types.ObjectId }, update: restoreUpdate(r, step.fields) } })), { session });
      }
      if (backup.jobs.length) {
        await conn.collection("jobs").bulkWrite(backup.jobs.map((j) => ({ updateOne: { filter: { _id: j._id as Types.ObjectId }, update: { $setOnInsert: j }, upsert: true } })), { session });
      }
    });
  } finally {
    await session.endSession();
  }
  console.log(`restored ${backup.cases.length} cases and their related records from ${file}`);
  await auditEach(backup.cases, file.includes("tidy-closed") ? "case.untidy" : "case.reopen", "undo test-data close");
}

async function main() {
  await db();
  const conn = mongoose.connection.db!;
  const undoFile = value("--undo");
  if (undoFile) await undo(conn, undoFile);
  else {
    const before = parseBefore(value("--before"), new Date());
    const tidyClosed = flag("--tidy-closed");
    console.log(tidyClosed ? "tidy: closed cases that still have open items (cases not changed)" : `cut-off: cases first contacted before ${before.toISOString()}`);
    if (flag("--apply")) await apply(conn, before, tidyClosed);
    else {
      report(await collect(conn, before, tidyClosed));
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

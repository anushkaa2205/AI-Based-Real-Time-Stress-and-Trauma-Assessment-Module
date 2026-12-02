/**
 * Race safety of one assignment (task A.6, FR-CASE-02; docs/hasini_allocation.md §3.4). An in-memory stand-in
 * for the database runs `commitAssignment` exactly as MongoDB does: writes apply at once, and a transaction that
 * aborts undoes its own writes. Two assignments are interleaved on purpose to show nobody is overloaded.
 */
import { describe, expect, it } from "vitest";
import { commitAssignment, type AssignTx, type AssignmentFields, type CommitArgs } from "@/core/allocation/service";

interface Db {
  cases: Map<string, { holder: string | null; open: boolean }>;
  seq: Map<string, number>;
  rows: { caseId: string; counsellorId: string; rule: string }[];
  ended: { caseId: string; reason: string }[];
}
const newDb = (): Db => ({ cases: new Map(), seq: new Map(), rows: [], ended: [] });
const openCount = (db: Db, id: string) => [...db.cases.values()].filter((c) => c.open && c.holder === id).length;

/** A transaction runner over the in-memory db. `pause` lets a test stop a transaction after a named step. */
function runner(db: Db, pause?: { after: keyof AssignTx; until: Promise<void> }) {
  return async (fn: (tx: AssignTx) => Promise<void>) => {
    const undo: (() => void)[] = [];
    const stop = async (step: keyof AssignTx) => {
      if (pause?.after === step) await pause.until;
    };
    const tx: AssignTx = {
      async readSeq(id) {
        const s = db.seq.get(id) ?? null;
        await stop("readSeq");
        return s;
      },
      async countOpen(id) {
        const n = openCount(db, id);
        await stop("countOpen");
        return n;
      },
      async claimCase(caseId, expected, id) {
        const c = db.cases.get(caseId);
        if (!c || c.holder !== expected) return false;
        const before = c.holder;
        c.holder = id;
        undo.push(() => (c.holder = before));
        await stop("claimCase");
        return true;
      },
      async bumpSeq(id, expected) {
        if ((db.seq.get(id) ?? null) !== expected) return false;
        const before = db.seq.get(id);
        db.seq.set(id, (before ?? 0) + 1);
        undo.push(() => (before === undefined ? db.seq.delete(id) : db.seq.set(id, before)));
        return true;
      },
      async endPrevious(caseId, reason) {
        db.ended.push({ caseId, reason });
        undo.push(() => db.ended.pop());
      },
      async record(caseId, counsellorId, f) {
        db.rows.push({ caseId, counsellorId, rule: f.rule });
        undo.push(() => db.rows.pop());
      },
    };
    try {
      await fn(tx);
    } catch (err) {
      for (const u of undo.reverse()) u();
      throw err;
    }
  };
}

const fields = (rule: AssignmentFields["rule"] = "FEWEST_OPEN"): AssignmentFields => ({ at: new Date("2026-11-30T05:00:00Z"), rule, tiedBefore: 2, languageMatch: "EXACT", trigger: "NEW_CASE", manual: false });
const args = (caseId: string, counsellorId: string, over: Partial<CommitArgs> = {}): CommitArgs => ({ caseId, counsellorId, expectedHolder: null, maxOpenCases: 5, fields: fields(), ...over });
/** A counsellor who already holds `n` open cases. */
function withOpen(db: Db, id: string, n: number) {
  for (let i = 0; i < n; i++) db.cases.set(`${id}-held-${i}`, { holder: id, open: true });
}
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
};

describe("one assignment", () => {
  it("claims the case, bumps the counsellor's sequence and records the history", async () => {
    const db = newDb();
    db.cases.set("case1", { holder: null, open: true });
    expect(await commitAssignment(runner(db), args("case1", "c1"))).toBe("ASSIGNED");
    expect(db.cases.get("case1")!.holder).toBe("c1");
    expect(db.seq.get("c1")).toBe(1);
    expect(db.rows).toEqual([{ caseId: "case1", counsellorId: "c1", rule: "FEWEST_OPEN" }]);
  });
  it("a counsellor at the limit is refused and nothing is written", async () => {
    const db = newDb();
    withOpen(db, "c1", 5);
    db.cases.set("case1", { holder: null, open: true });
    expect(await commitAssignment(runner(db), args("case1", "c1"))).toBe("COUNSELLOR_FULL");
    expect(db.cases.get("case1")!.holder).toBeNull();
    expect(db.seq.has("c1")).toBe(false);
    expect(db.rows).toEqual([]);
  });
  it("a case someone else already holds is not taken over", async () => {
    const db = newDb();
    db.cases.set("case1", { holder: "c9", open: true });
    expect(await commitAssignment(runner(db), args("case1", "c1"))).toBe("CASE_TAKEN");
    expect(db.cases.get("case1")!.holder).toBe("c9");
    expect(db.seq.has("c1")).toBe(false);
  });
  it("reassignment needs the expected holder, and closes their assignment", async () => {
    const db = newDb();
    db.cases.set("case1", { holder: "c9", open: true });
    expect(await commitAssignment(runner(db), args("case1", "c1", { expectedHolder: "c2", endReason: "NOT_OPENED" }))).toBe("CASE_TAKEN");
    expect(await commitAssignment(runner(db), args("case1", "c1", { expectedHolder: "c9", endReason: "NOT_OPENED" }))).toBe("ASSIGNED");
    expect(db.cases.get("case1")!.holder).toBe("c1");
    expect(db.ended).toEqual([{ caseId: "case1", reason: "NOT_OPENED" }]);
  });
  it("a manual assignment (no limit) can go over the limit (AL-D13)", async () => {
    const db = newDb();
    withOpen(db, "c1", 6);
    db.cases.set("case1", { holder: null, open: true });
    expect(await commitAssignment(runner(db), args("case1", "c1", { maxOpenCases: Number.POSITIVE_INFINITY, fields: fields("MANUAL") }))).toBe("ASSIGNED");
  });
});

describe("races", () => {
  it("two cases for the same counsellor's last free slot: one wins, the other rolls back, never 6 open", async () => {
    const db = newDb();
    withOpen(db, "c1", 4);
    db.cases.set("caseA", { holder: null, open: true });
    db.cases.set("caseB", { holder: null, open: true });
    // A reads the sequence and the count (4 open), then waits; B runs fully; then A continues.
    const gate = deferred();
    const a = commitAssignment(runner(db, { after: "countOpen", until: gate.promise }), args("caseA", "c1"));
    const b = await commitAssignment(runner(db), args("caseB", "c1"));
    gate.resolve();
    expect(b).toBe("ASSIGNED");
    expect(await a).toBe("CONFLICT");
    expect(openCount(db, "c1")).toBe(5);
    expect(db.cases.get("caseA")!.holder).toBeNull(); // rolled back, to be chosen again
    expect(db.rows.map((r) => r.caseId)).toEqual(["caseB"]);
  });
  it("the same case for two counsellors at once: only one claim succeeds", async () => {
    const db = newDb();
    db.cases.set("case1", { holder: null, open: true });
    const gate = deferred();
    const first = commitAssignment(runner(db, { after: "readSeq", until: gate.promise }), args("case1", "c1"));
    const second = await commitAssignment(runner(db), args("case1", "c2"));
    gate.resolve();
    expect(second).toBe("ASSIGNED");
    expect(await first).toBe("CASE_TAKEN");
    expect(db.cases.get("case1")!.holder).toBe("c2");
    expect(db.seq.has("c1")).toBe(false);
  });
  it("a claim interrupted after taking the case is undone when the counsellor's sequence moved", async () => {
    const db = newDb();
    db.cases.set("caseA", { holder: null, open: true });
    db.cases.set("caseB", { holder: null, open: true });
    const gate = deferred();
    const a = commitAssignment(runner(db, { after: "claimCase", until: gate.promise }), args("caseA", "c1"));
    expect(await commitAssignment(runner(db), args("caseB", "c1"))).toBe("ASSIGNED");
    gate.resolve();
    expect(await a).toBe("CONFLICT");
    expect(db.cases.get("caseA")!.holder).toBeNull();
    expect(db.seq.get("c1")).toBe(1);
  });
  it("other errors are not swallowed", async () => {
    const boom = async () => {
      throw new Error("database down");
    };
    await expect(commitAssignment(boom, args("case1", "c1"))).rejects.toThrow("database down");
  });
});

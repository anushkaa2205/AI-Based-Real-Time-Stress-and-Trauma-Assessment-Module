/** When the notification bell opens by itself (task H.6 memory; supervisor portal part 4: no sound, the pop-up opens instead). */
import { describe, expect, it } from "vitest";
import { HEARD_KEY, HEARD_MAX, decideAttention, readHeard, writeHeard, type HeardMap, type AttentionAlert } from "@/components/staff/alert-attention";

const critical = (id: string, escalationLevel = 0): AttentionAlert => ({ id, level: "CRITICAL", escalationLevel });
const high = (id: string, escalationLevel = 0): AttentionAlert => ({ id, level: "HIGH", escalationLevel });

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

describe("decideAttention", () => {
  it("a new Critical alert opens the pop-up once and is remembered", () => {
    const first = decideAttention([critical("a")], {});
    expect(first).toEqual({ attention: true, heard: { a: 0 } });
    expect(decideAttention([critical("a")], first.heard).attention).toBe(false);
  });
  it("a reload with the same open alerts does not open the pop-up (memory survives through storage)", () => {
    const storage = memoryStorage();
    writeHeard(storage, decideAttention([critical("a"), critical("b")], readHeard(storage)).heard);
    expect(decideAttention([critical("a"), critical("b")], readHeard(storage)).attention).toBe(false);
  });
  it("five new Critical alerts in one check open the pop-up once", () => {
    const r = decideAttention(["a", "b", "c", "d", "e"].map((id) => critical(id)), {});
    expect(r.attention).toBe(true);
    expect(Object.keys(r.heard)).toHaveLength(5);
  });
  it("an escalation opens the pop-up again, once", () => {
    const after = decideAttention([critical("a", 1)], { a: 0 });
    expect(after).toEqual({ attention: true, heard: { a: 1 } });
    expect(decideAttention([critical("a", 1)], after.heard).attention).toBe(false);
    expect(decideAttention([critical("a", 2)], after.heard).attention).toBe(true);
  });
  it("an alert first seen already escalated opens the pop-up once, not again at that level", () => {
    const r = decideAttention([critical("a", 2)], {});
    expect(r).toEqual({ attention: true, heard: { a: 2 } });
  });
  it("High alerts never open the pop-up and are not remembered", () => {
    expect(decideAttention([high("h"), high("i", 1)], {})).toEqual({ attention: false, heard: {} });
  });
  it("a known Critical with a new High alongside does not open the pop-up", () => {
    expect(decideAttention([critical("a"), high("h")], { a: 0 }).attention).toBe(false);
  });
  it("still remembers an alert that dropped off the list (the list holds only the newest 50)", () => {
    expect(decideAttention([critical("b")], { a: 0, b: 0 }).heard).toEqual({ a: 0, b: 0 });
  });
  it("an alert that drops off the list and comes back does not open the pop-up again", () => {
    const off = decideAttention([critical("b")], { a: 0, b: 0 });
    expect(decideAttention([critical("a"), critical("b")], off.heard).attention).toBe(false);
  });
  it("no alerts: no pop-up, memory kept", () => {
    expect(decideAttention([], { a: 1 })).toEqual({ attention: false, heard: { a: 1 } });
  });
});

describe("decideAttention: memory limit", () => {
  const many = (n: number, prefix = "old"): HeardMap => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefix}${i}`, 0]));

  it("never keeps more than HEARD_MAX alerts", () => {
    const r = decideAttention([critical("new")], many(HEARD_MAX));
    expect(Object.keys(r.heard)).toHaveLength(HEARD_MAX);
  });
  it("drops the alerts not seen for longest first", () => {
    const r = decideAttention([critical("new")], many(HEARD_MAX));
    expect(r.heard).not.toHaveProperty("old0");
    expect(r.heard).toHaveProperty("old1");
    expect(r.heard).toHaveProperty("new", 0);
  });
  it("alerts in this check are always kept, even the oldest remembered one", () => {
    const r = decideAttention([critical("old0"), critical("new")], many(HEARD_MAX));
    expect(r.attention).toBe(true);
    expect(r.heard).toHaveProperty("old0", 0);
    expect(r.heard).toHaveProperty("new", 0);
    expect(r.heard).not.toHaveProperty("old1");
    expect(Object.keys(r.heard)).toHaveLength(HEARD_MAX);
  });
  it("seeing a remembered alert again moves it to the newest end", () => {
    const r = decideAttention([critical("a")], { a: 0, b: 0 });
    expect(Object.keys(r.heard)).toEqual(["b", "a"]);
  });
});

describe("readHeard / writeHeard", () => {
  it("round-trips through storage under one key", () => {
    const storage = memoryStorage();
    writeHeard(storage, { a: 0, b: 2 });
    expect([...storage.data.keys()]).toEqual([HEARD_KEY]);
    expect(readHeard(storage)).toEqual({ a: 0, b: 2 });
  });
  it("missing, malformed or wrong-shaped data reads as empty", () => {
    expect(readHeard(memoryStorage())).toEqual({});
    expect(readHeard(memoryStorage({ [HEARD_KEY]: "not json" }))).toEqual({});
    expect(readHeard(memoryStorage({ [HEARD_KEY]: "[1,2]" }))).toEqual({});
    expect(readHeard(memoryStorage({ [HEARD_KEY]: "null" }))).toEqual({});
    expect(readHeard(memoryStorage({ [HEARD_KEY]: JSON.stringify({ a: "x", b: 1, c: null }) }))).toEqual({ b: 1 });
  });
  it("blocked storage (throws) or no storage never throws", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readHeard(blocked)).toEqual({});
    expect(() => writeHeard(blocked, { a: 0 })).not.toThrow();
    expect(readHeard(null)).toEqual({});
    expect(() => writeHeard(null, { a: 0 })).not.toThrow();
  });
});

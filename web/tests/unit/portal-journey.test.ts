/**
 * The redesigned portal journey (2 Dec 2026, plan §6.3): four steps, one conversation with Write and
 * Speak, optional consent off by default, and the live microphone line claimed on first use.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_CONSENT, OPTIONAL_CONSENTS } from "@/components/portal/consent-fields";
import { answerCount, canSkip, markLastSkipped, reviewAction, reviewRows, sharedVia, skippedCount, STEPS, type Turn } from "@/components/portal/journey-model";
import { micClaim } from "@/core/portal/guard";

const q = (key: string, text: string, extra: Partial<Turn> = {}): Turn => ({ key, who: "assistant", text, state: "sent", ...extra });
const a = (key: string, text: string, via: "write" | "speak" = "write", state: Turn["state"] = "sent"): Turn => ({ key, who: "person", text, state, via });

describe("portal journey steps", () => {
  it("has exactly four steps, without the old How to share", () => {
    expect(STEPS).toEqual(["begin", "conversation", "review", "registered"]);
  });

  it("never switches an optional permission on for the person", () => {
    for (const k of OPTIONAL_CONSENTS) expect(DEFAULT_CONSENT[k], k).toBe(false);
  });
});

describe("conversation helpers", () => {
  it("offers Skip only while a question waits, and marks only that question", () => {
    const turns = [q("q1", "Opening"), a("a1", "words"), q("q2", "Are you safe?")];
    expect(canSkip(turns, false)).toBe(true);
    expect(canSkip(turns, true)).toBe(false);
    expect(canSkip([...turns, a("a2", "yes")], false)).toBe(false);
    const skipped = markLastSkipped(turns);
    expect(skipped[2]?.skipped).toBe(true);
    expect(skipped[0]?.skipped).toBeUndefined();
    expect(canSkip(skipped, false)).toBe(false); // the same question cannot be skipped twice
    expect(markLastSkipped([...turns, a("a2", "yes")]).some((t) => t.skipped)).toBe(false);
  });

  it("shows no way to Review before anything is shared; it becomes the main action once the questions end", () => {
    expect(reviewAction([q("q1", "Opening")], false)).toBe("none");
    expect(reviewAction([q("q1", "Opening"), a("a1", "x", "write", "failed")], false)).toBe("none");
    expect(reviewAction([q("q1", "Opening"), a("a1", "x")], false)).toBe("secondary");
    expect(reviewAction([q("q1", "Opening"), a("a1", "x")], true)).toBe("primary");
  });

  it("counts answers and skipped questions, and says how the person shared", () => {
    const turns = [q("q1", "Opening"), a("a1", "typed"), q("q2", "Safe?", { skipped: true }), q("q3", "Who?"), a("a2", "heard", "speak"), a("a3", "lost", "write", "failed")];
    expect(answerCount(turns)).toBe(2);
    expect(skippedCount(turns)).toBe(1);
    expect(sharedVia(turns)).toBe("both");
    expect(sharedVia([a("a", "x", "speak")])).toBe("speak");
    expect(sharedVia([q("q", "x")])).toBeNull();
  });

  it("builds Review rows in order: answers under their question, skipped ones marked, failed and closing lines left out", () => {
    const turns = [
      q("q1", "Opening"),
      a("a1", "first"),
      a("a1b", "more", "speak"),
      q("q2", "Safe?", { skipped: true }),
      q("q3", "Who?"),
      a("a2", "sister"),
      a("a3", "not sent", "write", "failed"),
      q("q4", "Unanswered"),
      q("c", "", { closing: true }),
    ];
    const rows = reviewRows(turns);
    expect(rows.map((r) => r.question)).toEqual(["Opening", "Safe?", "Who?"]);
    expect(rows[0]?.answers.map((x) => [x.text, x.via])).toEqual([
      ["first", "write"],
      ["more", "speak"],
    ]);
    expect(rows[1]).toMatchObject({ skipped: true, answers: [] });
    expect(rows[2]?.answers.map((x) => x.text)).toEqual(["sister"]);
  });

  it("keeps words shared before any question", () => {
    expect(reviewRows([a("a1", "hello")])).toEqual([{ key: "a1-row", question: null, skipped: false, answers: [{ key: "a1", text: "hello", via: "write" }] }]);
  });
});

describe("micClaim: the one live microphone line, claimed on first Speak", () => {
  const now = Date.UTC(2026, 11, 2, 12, 0, 0);
  const recent = new Date(now - 10_000);
  const idle = new Date(now - 10 * 60_000);

  it("is free when nobody holds it, or when this conversation already does", () => {
    expect(micClaim([], "me", now, false)).toEqual({ ok: true, release: [] });
    expect(micClaim([{ id: "me", updatedAt: recent }], "me", now, false)).toEqual({ ok: true, release: [] });
  });

  it("is busy while someone else was active recently, unless a supervisor takes it over", () => {
    expect(micClaim([{ id: "other", updatedAt: recent }], "me", now, false)).toEqual({ ok: false, release: [] });
    expect(micClaim([{ id: "other", updatedAt: recent }], "me", now, true)).toEqual({ ok: true, release: ["other"] });
  });

  it("releases idle holders (their conversation carries on; they can still write)", () => {
    expect(micClaim([{ id: "old", updatedAt: idle }, { id: "me", updatedAt: recent }], "me", now, false)).toEqual({ ok: true, release: ["old"] });
  });
});

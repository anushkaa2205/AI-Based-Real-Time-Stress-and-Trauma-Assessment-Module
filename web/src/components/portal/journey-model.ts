/**
 * The portal journey's pure helpers (2 Dec 2026 redesign, plan §6.3). Four steps, one conversation
 * with Write and Speak. No React, no network: tested in `tests/unit/portal-journey.test.ts`.
 */

export const STEPS = ["begin", "conversation", "review", "registered"] as const;
export type StepKey = (typeof STEPS)[number];

/** How a person's turn reached us: typed, or spoken and transcribed ("We heard"). */
export type Via = "write" | "speak";

export interface Turn {
  key: string;
  who: "assistant" | "person";
  /** Assistant: the scripted question as shown. Person: their own words (typed, or heard for Speak). */
  text: string;
  state: "sending" | "sent" | "failed";
  /** The scripted closing line (shown only, never recorded) */
  closing?: boolean;
  /** Assistant: the person pressed Skip on this question */
  skipped?: boolean;
  /** Person: written or spoken */
  via?: Via;
}

export interface ReviewRow {
  key: string;
  /** The question these answers follow; null for words shared before any question */
  question: string | null;
  skipped: boolean;
  answers: { key: string; text: string; via: Via }[];
}

/** Chronological rows for Review: each question with the answers that followed it, skipped ones marked. */
export function reviewRows(turns: readonly Turn[]): ReviewRow[] {
  const rows: ReviewRow[] = [];
  for (const t of turns) {
    if (t.who === "assistant") {
      if (t.closing) continue;
      rows.push({ key: t.key, question: t.text, skipped: !!t.skipped, answers: [] });
    } else if (t.state !== "failed") {
      let row = rows[rows.length - 1];
      if (!row) {
        row = { key: `${t.key}-row`, question: null, skipped: false, answers: [] };
        rows.push(row);
      }
      row.answers.push({ key: t.key, text: t.text, via: t.via ?? "write" });
    }
  }
  // A question that was neither answered nor skipped (the last one, usually) adds nothing to Review.
  return rows.filter((r) => r.answers.length > 0 || r.skipped);
}

export function answerCount(turns: readonly Turn[]): number {
  return turns.filter((t) => t.who === "person" && t.state !== "failed").length;
}

export function skippedCount(turns: readonly Turn[]): number {
  return turns.filter((t) => t.who === "assistant" && t.skipped).length;
}

/** How the person shared, for the Review summary. */
export function sharedVia(turns: readonly Turn[]): "write" | "speak" | "both" | null {
  const ways = new Set(turns.filter((t) => t.who === "person" && t.state !== "failed").map((t) => t.via ?? "write"));
  if (ways.size === 0) return null;
  if (ways.size === 2) return "both";
  return ways.has("speak") ? "speak" : "write";
}

/** Skip is offered only while a question is waiting for an answer. */
export function canSkip(turns: readonly Turn[], closed: boolean): boolean {
  const last = turns[turns.length - 1];
  return !closed && !!last && last.who === "assistant" && !last.closing && !last.skipped;
}

/**
 * Which way to Review is shown (spec: no "Finish" at the start). Hidden until the person has shared
 * something; the main action once the assistant has no more questions.
 */
export function reviewAction(turns: readonly Turn[], closed: boolean): "none" | "secondary" | "primary" {
  if (answerCount(turns) === 0) return "none";
  return closed ? "primary" : "secondary";
}

/** Marks the question currently waiting (the last assistant line) as skipped. */
export function markLastSkipped(turns: readonly Turn[]): Turn[] {
  const i = turns.length - 1;
  const last = turns[i];
  if (!last || last.who !== "assistant" || last.closing) return [...turns];
  return [...turns.slice(0, i), { ...last, skipped: true }];
}

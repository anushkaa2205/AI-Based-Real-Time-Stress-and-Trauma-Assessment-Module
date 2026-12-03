/**
 * Complaint drafts (4 Dec 2026, NIVARA_FLOW_AND_UI_PLAN.md §6.3). Pure: no database, no network.
 *
 * The analysis service saw the REDACTED account. Every quote it returns must still be found word for
 * word in the ORIGINAL account here (CLAUDE.md rule 12), or it is dropped; a field left without the
 * person's words is MISSING. Nothing the model writes itself ever reaches the person (rule 2).
 */
import {
  COMPLAINT_FIELDS,
  FIELD_STATUSES,
  NATURE_CATEGORIES,
  type ComplaintDraft,
  type ComplaintIncident,
  type ComplaintSubmission,
  type DraftField,
  type FieldStatus,
  type NatureCategory,
  type StoredComplaint,
} from "@/contracts/complaint";
import type { ExtractComplaintResponse } from "@/core/analysis-client/schema";

const PLACEHOLDER = /\[(PHONE|EMAIL|ID|PIN|NAME|ADDRESS)\]/;
const MAX_QUOTES = 3;
const MAX_QUOTE = 300;

const empty = (): DraftField => ({ status: "MISSING", quotes: [], confidence: 0 });

/** Nothing organised: every field is for the person to fill in (no consent, or the model was unavailable). */
export function fallbackDraft(): ComplaintDraft {
  return {
    organised: false,
    fields: { when: empty(), where: empty(), who: empty(), nature: { ...empty(), categories: [] }, evidence: empty(), context: empty() },
  };
}

/** The quote exactly as it stands in the account, or null (not there, too long, or a privacy placeholder). */
export function quoteIn(original: string, quote: unknown): string | null {
  if (typeof quote !== "string") return null;
  const q = quote.trim();
  if (!q || q.length > MAX_QUOTE || PLACEHOLDER.test(q)) return null;
  return original.includes(q) ? q : null;
}

const clamp01 = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
const statusOf = (s: unknown): FieldStatus => ((FIELD_STATUSES as readonly string[]).includes(s as string) ? (s as FieldStatus) : "MISSING");

function checkField(raw: { status: string; quotes: string[]; confidence: number }, original: string): DraftField {
  const quotes: string[] = [];
  for (const q of raw.quotes) {
    const ok = quoteIn(original, q);
    if (ok && !quotes.includes(ok)) quotes.push(ok);
  }
  if (!quotes.length) return empty();
  const status = statusOf(raw.status);
  return { status: status === "MISSING" ? "PARTIAL" : status, quotes: quotes.slice(0, MAX_QUOTES), confidence: clamp01(raw.confidence) };
}

/** Checks the service's answer against the original account and returns the draft the person sees. */
export function checkExtraction(res: ExtractComplaintResponse, original: string): ComplaintDraft {
  const f = res.fields;
  const categories: { category: NatureCategory; quote: string }[] = [];
  for (const c of f.nature.categories) {
    const quote = quoteIn(original, c.quote);
    if (!quote || !(NATURE_CATEGORIES as readonly string[]).includes(c.category)) continue;
    if (categories.some((x) => x.category === c.category)) continue;
    categories.push({ category: c.category as NatureCategory, quote });
  }
  const natureStatus = statusOf(f.nature.status);
  return {
    organised: true,
    fields: {
      when: checkField(f.when, original),
      where: checkField(f.where, original),
      who: checkField(f.who, original),
      nature: categories.length
        ? { status: natureStatus === "MISSING" ? "PARTIAL" : natureStatus, quotes: categories.map((c) => c.quote), confidence: clamp01(f.nature.confidence), categories: categories.slice(0, 5) }
        : { ...empty(), categories: [] },
      evidence: checkField(f.evidence, original),
      context: checkField(f.context, original),
    },
  };
}

/**
 * Splits an account into messages the module accepts (at most `max` characters each), at a paragraph,
 * line, sentence or word break where possible. Joined with single spaces, the parts give the account back
 * apart from the whitespace at the breaks.
 */
export function splitAccount(text: string, max = 2000): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const window = rest.slice(0, max);
    let cut = Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf("\n"));
    if (cut < max * 0.5) cut = Math.max(window.lastIndexOf(". "), window.lastIndexOf("। "), window.lastIndexOf("? "), window.lastIndexOf("! ")) + 1;
    if (cut < max * 0.5) cut = window.lastIndexOf(" ");
    if (cut <= 0) cut = max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** The draft's quotes per field, kept with the complaint so staff can see what came from the account. */
export function draftQuotes(draft: ComplaintDraft | null): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!draft) return out;
  for (const k of COMPLAINT_FIELDS) if (draft.fields[k].quotes.length) out[k] = [...draft.fields[k].quotes];
  return out;
}

/** The complaint as stored (encrypted) on the case. Contact details are never part of it (rule 9). */
export function storedComplaint(input: {
  submission: ComplaintSubmission;
  description: string;
  draft: ComplaintDraft | null;
  submittedAt: Date;
}): StoredComplaint {
  const s = input.submission;
  return {
    version: 1,
    submittedAt: input.submittedAt.toISOString(),
    description: input.description,
    incident: s.incident,
    draftQuotes: draftQuotes(input.draft),
    organised: s.organised,
    attachmentsNotSubmitted: s.attachmentsNotSubmitted,
    hasEmail: !!s.complainant.email,
  };
}

/** An exact date must be a real calendar date and not in the future (a day of slack for time zones). */
export function validExactDate(iso: string, now: Date): boolean {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) return false;
  return d.getTime() <= now.getTime() + 24 * 60 * 60_000 && d.getUTCFullYear() >= 1950;
}

export function incidentProblems(incident: ComplaintIncident, now: Date): string[] {
  const problems: string[] = [];
  if (incident.when.choice === "EXACT" && (!incident.when.date || !validExactDate(incident.when.date, now))) problems.push("when.date");
  return problems;
}

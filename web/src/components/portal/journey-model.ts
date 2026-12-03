/**
 * The complaint registration journey's pure helpers (4 Dec 2026, NIVARA_FLOW_AND_UI_PLAN.md §6.3).
 * Six steps: Before you begin → Tell us what happened → Organise → Clarify → Review → Registered.
 * No React, no network: tested in `tests/unit/portal-journey.test.ts`.
 *
 * The organised draft holds only the person's own words (quotes) and a status per field. The form
 * starts from those words; whatever the person changes is marked as theirs (EDITED or ADDED), and
 * the person's original account is never changed.
 */
import {
  normalisePhone,
  type ComplaintDraft,
  type ComplaintIncident,
  type FieldSource,
  type FieldStatus,
  type NatureCategory,
  type WhenChoice,
} from "@/contracts/complaint";

export const STEPS = ["begin", "tell", "organise", "clarify", "review", "registered"] as const;
export type StepKey = (typeof STEPS)[number];

/** The longest account the portal takes (the relay splits it for the module). */
export const MAX_ACCOUNT = 6000;

/** Fields the person may be asked about on Clarify; evidence and context are offered on Organise and Review only. */
export const CLARIFY_FIELDS = ["when", "where", "who", "nature"] as const;
export type ClarifyField = (typeof CLARIFY_FIELDS)[number];

/** Text fields, in the order they are shown */
export const TEXT_FIELDS = ["where", "who", "evidence", "context"] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

export interface ComplaintForm {
  when: { choice: WhenChoice | null; date: string; text: string; source: FieldSource };
  where: { text: string; declined: boolean; source: FieldSource };
  who: { text: string; source: FieldSource };
  nature: { categories: NatureCategory[]; source: FieldSource };
  evidence: { text: string; source: FieldSource };
  context: { text: string; source: FieldSource };
  fullName: string;
  phone: string;
  email: string;
}

export function emptyForm(): ComplaintForm {
  return {
    when: { choice: null, date: "", text: "", source: "NOT_GIVEN" },
    where: { text: "", declined: false, source: "NOT_GIVEN" },
    who: { text: "", source: "NOT_GIVEN" },
    nature: { categories: [], source: "NOT_GIVEN" },
    evidence: { text: "", source: "NOT_GIVEN" },
    context: { text: "", source: "NOT_GIVEN" },
    fullName: "",
    phone: "",
    email: "",
  };
}

const joined = (quotes: readonly string[]) => quotes.join("; ");

/** What a field holds when it comes straight from the draft (the person's own words, unchanged). */
export function fromDraft(draft: ComplaintDraft | null): ComplaintForm {
  const f = emptyForm();
  if (!draft) return f;
  const d = draft.fields;
  if (d.when.quotes.length) f.when = { choice: "APPROXIMATE", date: "", text: joined(d.when.quotes), source: "ACCOUNT" };
  if (d.where.quotes.length) f.where = { text: joined(d.where.quotes), declined: false, source: "ACCOUNT" };
  if (d.who.quotes.length) f.who = { text: joined(d.who.quotes), source: "ACCOUNT" };
  if (d.nature.categories.length) f.nature = { categories: d.nature.categories.map((c) => c.category), source: "ACCOUNT" };
  if (d.evidence.quotes.length) f.evidence = { text: joined(d.evidence.quotes), source: "ACCOUNT" };
  if (d.context.quotes.length) f.context = { text: joined(d.context.quotes), source: "ACCOUNT" };
  return f;
}

const personal = (s: FieldSource) => s === "EDITED" || s === "ADDED";

/**
 * The form after (re)organising: fields the person already changed stay as they left them; the rest
 * follow the new draft. Contact details are always kept.
 */
export function formFromDraft(draft: ComplaintDraft | null, prev?: ComplaintForm): ComplaintForm {
  const next = fromDraft(draft);
  if (!prev) return next;
  return {
    when: personal(prev.when.source) ? prev.when : next.when,
    where: personal(prev.where.source) ? prev.where : next.where,
    who: personal(prev.who.source) ? prev.who : next.who,
    nature: personal(prev.nature.source) ? prev.nature : next.nature,
    evidence: personal(prev.evidence.source) ? prev.evidence : next.evidence,
    context: personal(prev.context.source) ? prev.context : next.context,
    fullName: prev.fullName,
    phone: prev.phone,
    email: prev.email,
  };
}

/** Where a changed value came from: unchanged from the account, edited, added, or left empty. */
function sourceFor(value: string, draftValue: string, hadDraft: boolean): FieldSource {
  if (!value.trim()) return "NOT_GIVEN";
  if (value.trim() === draftValue.trim()) return "ACCOUNT";
  return hadDraft ? "EDITED" : "ADDED";
}

/** Sets a text field and records whose words it now holds. */
export function setText(form: ComplaintForm, key: TextField, text: string, draft: ComplaintDraft | null): ComplaintForm {
  const base = fromDraft(draft)[key];
  const source = sourceFor(text, base.text, base.source === "ACCOUNT");
  if (key === "where") return { ...form, where: { ...form.where, text, source: form.where.declined ? "NOT_GIVEN" : source } };
  return { ...form, [key]: { text, source } };
}

export function setWhereDeclined(form: ComplaintForm, declined: boolean, draft: ComplaintDraft | null): ComplaintForm {
  if (declined) return { ...form, where: { text: "", declined: true, source: "NOT_GIVEN" } };
  return setText({ ...form, where: { ...form.where, declined: false } }, "where", form.where.text, draft);
}

export function setWhen(form: ComplaintForm, patch: Partial<Omit<ComplaintForm["when"], "source">>, draft: ComplaintDraft | null): ComplaintForm {
  const when = { ...form.when, ...patch };
  const base = fromDraft(draft).when;
  let source: FieldSource;
  if (when.choice === null) source = "NOT_GIVEN";
  else if (when.choice === "UNKNOWN" || when.choice === "DECLINED") source = "ADDED";
  else if (when.choice === "EXACT") source = when.date ? (base.source === "ACCOUNT" ? "EDITED" : "ADDED") : "NOT_GIVEN";
  else source = sourceFor(when.text, base.text, base.source === "ACCOUNT");
  return { ...form, when: { ...when, source } };
}

export function toggleNature(form: ComplaintForm, category: NatureCategory, draft: ComplaintDraft | null): ComplaintForm {
  const has = form.nature.categories.includes(category);
  const categories = has ? form.nature.categories.filter((c) => c !== category) : [...form.nature.categories, category];
  const base = fromDraft(draft).nature.categories;
  const same = categories.length === base.length && categories.every((c) => base.includes(c));
  const source: FieldSource = !categories.length ? "NOT_GIVEN" : same && base.length ? "ACCOUNT" : base.length ? "EDITED" : "ADDED";
  return { ...form, nature: { categories, source } };
}

/** What the person sees per field on Organise: the draft's status, or "yours" once they changed it. */
export function displayStatus(draft: ComplaintDraft | null, form: ComplaintForm, key: keyof ComplaintDraft["fields"]): FieldStatus | "YOURS" {
  if (personal(form[key].source)) return "YOURS";
  // The draft found words here, but the person removed them: it is their choice now, not the draft's.
  if (draft && draft.fields[key].quotes.length && form[key].source === "NOT_GIVEN") return "YOURS";
  return draft ? draft.fields[key].status : "MISSING";
}

/**
 * The questions Clarify asks: only fields the account did not clearly answer (PARTIAL, UNCLEAR or
 * MISSING) and that the person has not answered since. Never a question about something already given.
 */
export function clarifyFields(draft: ComplaintDraft | null, form?: ComplaintForm): ClarifyField[] {
  return CLARIFY_FIELDS.filter((k) => {
    // "When" is the one required detail: asked whenever it has no answer yet ("I don't remember" is one).
    if (k === "when" && form && !answered(form, "when")) return true;
    const status = draft ? draft.fields[k].status : "MISSING";
    if (status === "PROVIDED") return false;
    if (form && personal(form[k].source)) return false; // already answered on Organise
    return true;
  });
}

/** Whether a Clarify question counts as answered (for the progress line). */
export function answered(form: ComplaintForm, key: ClarifyField): boolean {
  switch (key) {
    case "when":
      return form.when.choice === "UNKNOWN" || form.when.choice === "DECLINED" || (form.when.choice === "EXACT" && !!form.when.date) || (form.when.choice === "APPROXIMATE" && !!form.when.text.trim());
    case "where":
      return form.where.declined || !!form.where.text.trim();
    case "nature":
      return form.nature.categories.length > 0;
    default:
      return !!form[key].text.trim();
  }
}

export type FormProblem = "whenRequired" | "whenDate" | "nameRequired" | "phoneRequired" | "phoneInvalid" | "emailInvalid";

/** Today in the person's own calendar, as YYYY-MM-DD (for the date picker's max and the check). */
export function todayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What still stops the complaint being registered. "When" needs an answer, though "I don't remember" is one. */
export function formProblems(form: ComplaintForm, today: string): FormProblem[] {
  const out: FormProblem[] = [];
  if (!answered(form, "when")) out.push(form.when.choice === "EXACT" ? "whenDate" : "whenRequired");
  else if (form.when.choice === "EXACT" && form.when.date > today) out.push("whenDate");
  if (form.fullName.trim().length < 2) out.push("nameRequired");
  if (!form.phone.trim()) out.push("phoneRequired");
  else if (!normalisePhone(form.phone)) out.push("phoneInvalid");
  if (form.email.trim() && !EMAIL.test(form.email.trim())) out.push("emailInvalid");
  return out;
}

/** The incident part of the complaint as the module stores it. */
export function incidentFrom(form: ComplaintForm): ComplaintIncident {
  const w = form.when;
  return {
    when: {
      choice: w.choice ?? "UNKNOWN",
      ...(w.choice === "EXACT" && w.date ? { date: w.date } : {}),
      ...(w.choice === "APPROXIMATE" && w.text.trim() ? { text: w.text.trim() } : {}),
      source: w.choice ? w.source : "NOT_GIVEN",
    },
    where: { text: form.where.declined ? "" : form.where.text.trim(), declined: form.where.declined, source: form.where.source },
    who: { text: form.who.text.trim(), source: form.who.source },
    nature: { categories: form.nature.categories, source: form.nature.source },
    evidence: { text: form.evidence.text.trim(), source: form.evidence.source },
    context: { text: form.context.text.trim(), source: form.context.source },
  };
}

/**
 * What the person wrote beyond their account (answers and corrections), as plain lines with the field
 * names in their language. Sent once as their own message, so the safety check reads it too.
 */
export function addedText(form: ComplaintForm, labels: Record<"when" | TextField | "nature", string>, natureLabel: (c: NatureCategory) => string): string {
  const lines: string[] = [];
  if (personal(form.when.source)) {
    if (form.when.choice === "EXACT" && form.when.date) lines.push(`${labels.when}: ${form.when.date}`);
    else if (form.when.choice === "APPROXIMATE" && form.when.text.trim()) lines.push(`${labels.when}: ${form.when.text.trim()}`);
  }
  for (const k of TEXT_FIELDS) if (personal(form[k].source) && form[k].text.trim()) lines.push(`${labels[k]}: ${form[k].text.trim()}`);
  if (personal(form.nature.source) && form.nature.categories.length) lines.push(`${labels.nature}: ${form.nature.categories.map(natureLabel).join(", ")}`);
  return lines.join("\n").slice(0, 2000);
}

/**
 * The quote exactly as it stands in the account box, or null. The module reads the account from the
 * messages it was split into, so whitespace at a split can differ (a line break may come back as a
 * space): such a quote is matched with flexible whitespace and replaced by the box's own text.
 */
export function traceQuote(account: string, quote: string): string | null {
  const q = quote.trim();
  if (!q) return null;
  if (account.includes(q)) return q;
  const pattern = q.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  const m = new RegExp(pattern, "u").exec(account);
  return m ? m[0] : null;
}

/** The draft with every quote traced to the account box (rule 12 on the page too); a field left without quotes is MISSING. */
export function traceDraft(draft: ComplaintDraft, account: string): ComplaintDraft {
  const field = (f: ComplaintDraft["fields"]["when"]) => {
    const quotes = f.quotes.map((q) => traceQuote(account, q)).filter((q): q is string => !!q);
    return quotes.length ? { ...f, quotes } : { status: "MISSING" as const, quotes: [], confidence: 0 };
  };
  const categories = draft.fields.nature.categories
    .map((c) => ({ category: c.category, quote: traceQuote(account, c.quote) }))
    .filter((c): c is { category: NatureCategory; quote: string } => !!c.quote);
  const nature = categories.length ? { ...draft.fields.nature, categories, quotes: categories.map((c) => c.quote) } : { status: "MISSING" as const, quotes: [], confidence: 0, categories: [] };
  const f = draft.fields;
  return { organised: draft.organised, fields: { when: field(f.when), where: field(f.where), who: field(f.who), nature, evidence: field(f.evidence), context: field(f.context) } };
}

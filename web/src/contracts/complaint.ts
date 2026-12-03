/**
 * Complaint registration contracts (4 Dec 2026, NIVARA_FLOW_AND_UI_PLAN.md §6.3, API_CONTRACTS §6.6).
 *
 * The person tells what happened in their own words. The module may organise that account into
 * fields, but only as the person's exact words (quotes) with a status per field: it never writes an
 * answer of its own (CLAUDE.md rules 2 and 12). The person then corrects, completes and confirms the
 * complaint, and every field records where its value came from.
 *
 * Shared by the module (integration API), the portal relay and the portal pages, so this file has
 * no server imports.
 */
import { z } from "zod";

/** Fields organised from the account. The description of what happened is the account itself. */
export const COMPLAINT_FIELDS = ["when", "where", "who", "nature", "evidence", "context"] as const;
export type ComplaintField = (typeof COMPLAINT_FIELDS)[number];

/** Provided · partly provided · needs clarification · not provided */
export const FIELD_STATUSES = ["PROVIDED", "PARTIAL", "UNCLEAR", "MISSING"] as const;
export type FieldStatus = (typeof FIELD_STATUSES)[number];

/** What kind of incident, as the person describes it (never a legal finding). No caste or community category (rule 10). */
export const NATURE_CATEGORIES = [
  "INSULT_OR_HUMILIATION",
  "THREAT",
  "PHYSICAL_HARM",
  "SEXUAL_HARASSMENT_OR_ASSAULT",
  "DAMAGE_TO_PROPERTY",
  "LAND_OR_PROPERTY_TAKEN",
  "DENIED_ACCESS",
  "SOCIAL_BOYCOTT",
  "WORK_OR_WAGES",
  "POLICE_DID_NOT_HELP",
  "OTHER",
] as const;
export type NatureCategory = (typeof NATURE_CATEGORIES)[number];

const ObjectIdString = z.string().regex(/^[a-f0-9]{24}$/);

export const DraftField = z
  .object({
    status: z.enum(FIELD_STATUSES),
    /** The person's own words, each found word for word in the account */
    quotes: z.array(z.string()).max(5),
    confidence: z.number().min(0).max(1),
  })
  .strict();
export type DraftField = z.infer<typeof DraftField>;

export const DraftNature = DraftField.extend({
  categories: z.array(z.object({ category: z.enum(NATURE_CATEGORIES), quote: z.string() }).strict()).max(5),
}).strict();
export type DraftNature = z.infer<typeof DraftNature>;

/**
 * The organised draft. `organised: false` means nothing was organised (no consent to analyse text,
 * or the model was unavailable): every field is MISSING and the person fills them in themselves.
 */
export const ComplaintDraft = z
  .object({
    organised: z.boolean(),
    fields: z
      .object({ when: DraftField, where: DraftField, who: DraftField, nature: DraftNature, evidence: DraftField, context: DraftField })
      .strict(),
  })
  .strict();
export type ComplaintDraft = z.infer<typeof ComplaintDraft>;

/** POST /api/v1/integration/interactions/{id}/complaint/draft: which of the person's messages hold the account. */
export const ComplaintDraftRequest = z.object({ messageIds: z.array(ObjectIdString).min(1).max(10) }).strict();

/** Where a field's final value came from: the organised account, edited by the person, added by the person, or not given. */
export const FIELD_SOURCES = ["ACCOUNT", "EDITED", "ADDED", "NOT_GIVEN"] as const;
export type FieldSource = (typeof FIELD_SOURCES)[number];

/** When: an exact date, the person's own approximate words, "I don't remember" or "I'd rather not say". */
export const WHEN_CHOICES = ["EXACT", "APPROXIMATE", "UNKNOWN", "DECLINED"] as const;
export type WhenChoice = (typeof WHEN_CHOICES)[number];

/** Indian phone numbers: 10 digits starting 6–9, with an optional +91, 91 or 0 in front; spaces and dashes ignored. */
export function normalisePhone(raw: string): string | null {
  const digits = raw.replace(/[\s\-().]/g, "");
  const m = /^(?:\+91|91|0)?([6-9]\d{9})$/.exec(digits);
  return m ? m[1]! : null;
}

export const Phone = z
  .string()
  .trim()
  .max(20)
  .transform((v, ctx) => {
    const n = normalisePhone(v);
    if (!n) ctx.addIssue({ code: "custom", message: "A 10-digit Indian phone number is required" });
    return n ?? v;
  });

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const source = z.enum(FIELD_SOURCES);

export const ComplaintIncident = z
  .object({
    when: z
      .object({ choice: z.enum(WHEN_CHOICES), date: IsoDate.optional(), text: z.string().trim().max(300).optional(), source })
      .strict()
      .refine((w) => (w.choice === "EXACT" ? !!w.date : true), { message: "An exact date needs a date" })
      .refine((w) => (w.choice === "APPROXIMATE" ? !!w.text?.trim() : true), { message: "An approximate date needs words" }),
    where: z.object({ text: z.string().trim().max(300), declined: z.boolean(), source }).strict(),
    who: z.object({ text: z.string().trim().max(1000), source }).strict(),
    nature: z.object({ categories: z.array(z.enum(NATURE_CATEGORIES)).max(NATURE_CATEGORIES.length), source }).strict(),
    evidence: z.object({ text: z.string().trim().max(1000), source }).strict(),
    context: z.object({ text: z.string().trim().max(2000), source }).strict(),
  })
  .strict();
export type ComplaintIncident = z.infer<typeof ComplaintIncident>;

/**
 * PUT /api/v1/integration/interactions/{id}/complaint: the complaint the person confirmed on Review.
 * The description is read by the module from the messages named here (what was screened and
 * analysed), never taken from this body. Name, phone and e-mail go to the PII vault only (rule 9).
 */
export const ComplaintSubmission = z
  .object({
    complainant: z
      .object({
        fullName: z.string().trim().min(2).max(100),
        phone: Phone,
        email: z.union([z.literal(""), z.string().trim().max(200).email()]).optional(),
      })
      .strict(),
    narrativeMessageIds: z.array(ObjectIdString).min(1).max(10),
    incident: ComplaintIncident,
    /** Whether the fields were organised from the account (false: the person filled them in) */
    organised: z.boolean(),
    /** Files the person picked but could not send (preview only): a count, so staff know to ask */
    attachmentsNotSubmitted: z.number().int().min(0).max(10),
  })
  .strict();
export type ComplaintSubmission = z.infer<typeof ComplaintSubmission>;

/** The stored complaint as staff read it (GET /api/v1/staff/cases/{id}/complaint). Never the contact details. */
export const StoredComplaint = z.object({
  version: z.literal(1),
  submittedAt: z.string(),
  description: z.string(),
  incident: ComplaintIncident,
  /** The quotes the organised draft found, per field, kept so staff can see what came from the account */
  draftQuotes: z.record(z.string(), z.array(z.string())),
  organised: z.boolean(),
  attachmentsNotSubmitted: z.number().int(),
  hasEmail: z.boolean(),
});
export type StoredComplaint = z.infer<typeof StoredComplaint>;

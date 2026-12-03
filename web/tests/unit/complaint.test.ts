/**
 * Complaint registration (4 Dec 2026, NIVARA_FLOW_AND_UI_PLAN.md §6.3, API_CONTRACTS §6.6): the organised
 * draft only ever holds the person's own words (rules 2 and 12), the stored complaint never holds contact
 * details (rule 9), and the routes keep the portal's and the staff side's guard rails. Synthetic text only.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ComplaintDraft, ComplaintSubmission, NATURE_CATEGORIES, StoredComplaint, normalisePhone } from "@/contracts/complaint";
import { PortalComplaint, PortalNarrative } from "@/contracts/portal";
import { checkExtraction, fallbackDraft, incidentProblems, quoteIn, splitAccount, storedComplaint, validExactDate } from "@/core/complaint/draft";
import type { ExtractComplaintResponse } from "@/core/analysis-client/schema";

const ACCOUNT =
  "Last Tuesday evening, near the village well, two men from the next lane shouted insults at my father and said they would burn our crops. My neighbour saw it. I have a photo of the broken gate.";
const src = (p: string) => readFileSync(resolve(__dirname, "../../src", p), "utf8");
const field = (status: string, quotes: string[], confidence = 0.8) => ({ status, quotes, confidence });

const RES: ExtractComplaintResponse = {
  fields: {
    when: field("PARTIAL", ["Last Tuesday evening"]),
    where: field("PROVIDED", ["near the village well"]),
    who: field("PROVIDED", ["two men from the next lane", "someone who is not in the account"]),
    nature: {
      ...field("PROVIDED", []),
      categories: [
        { category: "INSULT_OR_HUMILIATION", quote: "shouted insults" },
        { category: "THREAT", quote: "said they would burn our crops" },
        { category: "MADE_UP", quote: "shouted insults" },
        { category: "PHYSICAL_HARM", quote: "hit him" },
      ],
    },
    evidence: field("MISSING", ["I have a photo of the broken gate"]),
    context: field("PROVIDED", ["[PHONE]"]),
  },
  modelVersion: "test@extract-v1",
};

describe("organised draft (rules 2 and 12)", () => {
  const draft = checkExtraction(RES, ACCOUNT);

  it("keeps only quotes found word for word in the original account", () => {
    expect(draft.fields.who.quotes).toEqual(["two men from the next lane"]);
    for (const f of Object.values(draft.fields)) for (const q of f.quotes) expect(ACCOUNT).toContain(q);
  });

  it("never quotes a privacy placeholder, and a field without the person's words is MISSING", () => {
    expect(quoteIn(ACCOUNT, "[PHONE]")).toBeNull();
    expect(draft.fields.context).toEqual({ status: "MISSING", quotes: [], confidence: 0 });
  });

  it("words found under a MISSING status become PARTIAL; dates stay as the person wrote them", () => {
    expect(draft.fields.evidence.status).toBe("PARTIAL");
    expect(draft.fields.when).toEqual({ status: "PARTIAL", quotes: ["Last Tuesday evening"], confidence: 0.8 });
  });

  it("keeps only known incident kinds that have a real quote", () => {
    expect(draft.fields.nature.categories).toEqual([
      { category: "INSULT_OR_HUMILIATION", quote: "shouted insults" },
      { category: "THREAT", quote: "said they would burn our crops" },
    ]);
    expect(ComplaintDraft.parse(draft)).toEqual(draft);
  });

  it("an empty draft is valid and organises nothing", () => {
    const d = fallbackDraft();
    expect(d.organised).toBe(false);
    expect(Object.values(d.fields).every((f) => f.status === "MISSING" && f.quotes.length === 0)).toBe(true);
    expect(ComplaintDraft.parse(d)).toEqual(d);
  });

  it("has no caste or community category (rule 10)", () => {
    expect(NATURE_CATEGORIES.some((c) => /CASTE|COMMUNITY|RELIGION/.test(c))).toBe(false);
  });
});

describe("splitting a long account for the module", () => {
  it("leaves a short account alone", () => {
    expect(splitAccount("  a short account  ")).toEqual(["a short account"]);
  });

  it("splits at sentence or word breaks into parts of at most 2,000 characters", () => {
    const long = Array.from({ length: 120 }, (_, i) => `Sentence number ${i} about what happened.`).join(" ");
    const parts = splitAccount(long);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 2000 && p.length > 0)).toBe(true);
    expect(parts.join(" ")).toBe(long);
    expect(parts[0]!.endsWith(".")).toBe(true);
  });

  it("cuts a single unbroken word if it must", () => {
    expect(splitAccount("x".repeat(4500)).map((p) => p.length)).toEqual([2000, 2000, 500]);
  });
});

describe("complaint contracts", () => {
  const ok = {
    complainant: { fullName: "Asha Devi", phone: "+91 98765-43210", email: "" },
    narrativeMessageIds: ["a".repeat(24)],
    incident: {
      when: { choice: "UNKNOWN", source: "ADDED" },
      where: { text: "", declined: true, source: "NOT_GIVEN" },
      who: { text: "two men", source: "ACCOUNT" },
      nature: { categories: ["THREAT"], source: "ACCOUNT" },
      evidence: { text: "", source: "NOT_GIVEN" },
      context: { text: "", source: "NOT_GIVEN" },
    },
    organised: true,
    attachmentsNotSubmitted: 2,
  };

  it("normalises Indian phone numbers and rejects others", () => {
    expect(normalisePhone("+91 98765 43210")).toBe("9876543210");
    expect(normalisePhone("09876543210")).toBe("9876543210");
    expect(normalisePhone("12345 67890")).toBeNull();
    expect(ComplaintSubmission.parse(ok).complainant.phone).toBe("9876543210");
    expect(ComplaintSubmission.safeParse({ ...ok, complainant: { ...ok.complainant, phone: "555" } }).success).toBe(false);
  });

  it("requires a name; the e-mail is optional but must be valid when given", () => {
    expect(ComplaintSubmission.safeParse({ ...ok, complainant: { ...ok.complainant, fullName: "" } }).success).toBe(false);
    expect(ComplaintSubmission.safeParse({ ...ok, complainant: { ...ok.complainant, email: "nope" } }).success).toBe(false);
    expect(ComplaintSubmission.safeParse({ ...ok, complainant: { ...ok.complainant, email: "asha@example.org" } }).success).toBe(true);
  });

  it("an exact date needs a date and approximate words need words; nothing extra is accepted", () => {
    const when = (w: object) => ComplaintSubmission.safeParse({ ...ok, incident: { ...ok.incident, when: { source: "ADDED", ...w } } }).success;
    expect(when({ choice: "EXACT" })).toBe(false);
    expect(when({ choice: "EXACT", date: "2026-11-24" })).toBe(true);
    expect(when({ choice: "APPROXIMATE", text: " " })).toBe(false);
    expect(ComplaintSubmission.safeParse({ ...ok, svi: 80 }).success).toBe(false);
    expect(PortalComplaint.safeParse({ ...ok, added: "Who: two men" }).success).toBe(true);
    expect(PortalNarrative.safeParse({ text: "x".repeat(6001) }).success).toBe(false);
  });

  it("dates must be real and not in the future", () => {
    const now = new Date("2026-12-04T10:00:00Z");
    expect(validExactDate("2026-11-31", now)).toBe(false);
    expect(validExactDate("2027-01-01", now)).toBe(false);
    expect(validExactDate("2026-11-24", now)).toBe(true);
    expect(incidentProblems({ ...ComplaintSubmission.parse(ok).incident, when: { choice: "EXACT", date: "2030-01-01", source: "ADDED" } }, now)).toEqual(["when.date"]);
  });

  it("the stored complaint holds the account and the incident, never the contact details (rule 9)", () => {
    const s = storedComplaint({ submission: ComplaintSubmission.parse({ ...ok, complainant: { ...ok.complainant, email: "asha@example.org" } }), description: ACCOUNT, draft: checkExtraction(RES, ACCOUNT), submittedAt: new Date("2026-12-04T10:00:00Z") });
    const json = JSON.stringify(s);
    expect(json).not.toContain("Asha");
    expect(json).not.toContain("9876543210");
    expect(json).not.toContain("asha@example.org");
    expect(s.hasEmail).toBe(true);
    expect(s.draftQuotes.who).toEqual(["two men from the next lane"]);
    expect(StoredComplaint.parse(s)).toEqual(s);
  });
});

describe("routes", () => {
  it("are contract 1.5 and in the OpenAPI document", async () => {
    const { INTEGRATION_CONTRACT_VERSION } = await import("@/contracts/integration");
    expect(INTEGRATION_CONTRACT_VERSION).toBe("1.5");
    const { openApiDocument } = await import("@/contracts/openapi");
    const paths = (openApiDocument() as { paths: Record<string, Record<string, unknown>> }).paths;
    expect(paths["/api/v1/integration/interactions/{id}/complaint/draft"]?.post).toBeTruthy();
    expect(paths["/api/v1/integration/interactions/{id}/complaint"]?.put).toBeTruthy();
    expect(paths["/api/v1/staff/cases/{id}/complaint"]?.get).toBeTruthy();
  });

  it("module endpoints: interactions:write, own interactions only, active only", () => {
    for (const p of ["app/api/v1/integration/interactions/[id]/complaint/route.ts", "app/api/v1/integration/interactions/[id]/complaint/draft/route.ts"]) {
      const r = src(p);
      expect(r, p).toMatch(/scope: "interactions:write"/);
      expect(r, p).toMatch(/loadOwned\(String\(params\.id\), client\.id\)/);
      expect(r, p).toMatch(/INTERACTION_ENDED/);
    }
  });

  it("portal relay: only this browser's own cases, through the module, never a sender of their own choosing", () => {
    for (const p of ["narrative", "organise", "complaint"]) {
      const r = src(`app/api/portal/interactions/[id]/${p}/route.ts`);
      expect(r, p).toMatch(/owned: true/);
      expect(r, p).toMatch(/callModule/);
      expect(r, p).not.toMatch(/from "@\/models\/subject-identity"|SubjectIdentity/);
    }
  });

  it("the account is sent only when the person continues, and organising needs text-analysis consent (rule 6)", () => {
    expect(src("app/api/portal/interactions/[id]/narrative/route.ts")).toMatch(/openCase/);
    const service = src("core/complaint/service.ts");
    expect(service).toMatch(/allowsTextAnalysis\(interaction\.mode\)/);
    expect(service).toMatch(/redact\(account\)\.text/); // rule 9: redacted before the AI
    expect(service).not.toMatch(/console\.(log|info|warn|error)/); // no complaint text in logs
  });

  it("staff read the complaint under the transcript rule, and contact details only through identity", () => {
    const r = src("app/api/v1/staff/cases/[id]/complaint/route.ts");
    expect(r).toMatch(/action: "case\.transcript\.read"/);
    expect(r).toMatch(/authorize\("case\.transcript\.read", loaded\.resource\)/);
    expect(r).toMatch(/complaint\.view/);
    expect(r).not.toMatch(/SubjectIdentity/);
  });

  it("the audit trail records sources and statuses only, never the person's words", () => {
    const service = src("core/complaint/service.ts");
    const audits = service
      .split("metadata:")
      .slice(1)
      .map((b) => b.slice(0, b.indexOf("});")));
    expect(audits.length).toBe(2);
    for (const a of audits) expect(a).not.toMatch(/\baccount\b|description|fullName|phone|email|quotes|\.text\b/);
  });
});

/**
 * The complaint registration journey's pure helpers (4 Dec 2026, NIVARA_FLOW_AND_UI_PLAN.md §6.3):
 * the form starts from the person's own words, records whose words each field holds, asks only what
 * the account did not answer, and never registers without the required details.
 */
import { describe, expect, it } from "vitest";
import type { ComplaintDraft } from "@/contracts/complaint";
import {
  STEPS,
  addedText,
  answered,
  clarifyFields,
  displayStatus,
  emptyForm,
  formFromDraft,
  formProblems,
  incidentFrom,
  setText,
  setWhen,
  setWhereDeclined,
  toggleNature,
  traceDraft,
  traceQuote,
} from "@/components/portal/journey-model";

const f = (status: "PROVIDED" | "PARTIAL" | "UNCLEAR" | "MISSING", quotes: string[] = []) => ({ status, quotes, confidence: quotes.length ? 0.8 : 0 });

const DRAFT: ComplaintDraft = {
  organised: true,
  fields: {
    when: f("PARTIAL", ["last Tuesday evening"]),
    where: f("PROVIDED", ["near the village well"]),
    who: f("MISSING"),
    nature: { ...f("PROVIDED", ["shouted insults"]), categories: [{ category: "INSULT_OR_HUMILIATION", quote: "shouted insults" }] },
    evidence: f("PARTIAL", ["a photo of the broken gate"]),
    context: f("MISSING"),
  },
};

const LABELS = { when: "When", where: "Where", who: "Who", nature: "Kind", evidence: "Evidence", context: "Other" };
const TODAY = "2026-12-04";

describe("steps", () => {
  it("are the six stages, in order", () => {
    expect(STEPS).toEqual(["begin", "tell", "organise", "clarify", "review", "registered"]);
  });
});

describe("the form starts from the person's own words", () => {
  it("fills each field from the draft's quotes and marks it as from the account", () => {
    const form = formFromDraft(DRAFT);
    expect(form.when).toEqual({ choice: "APPROXIMATE", date: "", text: "last Tuesday evening", source: "ACCOUNT" });
    expect(form.where).toEqual({ text: "near the village well", declined: false, source: "ACCOUNT" });
    expect(form.who).toEqual({ text: "", source: "NOT_GIVEN" });
    expect(form.nature).toEqual({ categories: ["INSULT_OR_HUMILIATION"], source: "ACCOUNT" });
  });

  it("an empty draft (nothing organised) leaves every field for the person", () => {
    const form = formFromDraft({ ...DRAFT, organised: false, fields: { ...DRAFT.fields, when: f("MISSING"), where: f("MISSING"), nature: { ...f("MISSING"), categories: [] }, evidence: f("MISSING") } });
    expect(form).toEqual(emptyForm());
  });

  it("re-organising keeps what the person changed and their contact details", () => {
    let form = setText(formFromDraft(DRAFT), "where", "behind the school", DRAFT);
    form = { ...form, fullName: "Asha", phone: "9876543210" };
    const again = formFromDraft({ ...DRAFT, fields: { ...DRAFT.fields, where: f("PROVIDED", ["at the market"]), who: f("PROVIDED", ["two men"]) } }, form);
    expect(again.where).toEqual({ text: "behind the school", declined: false, source: "EDITED" });
    expect(again.who).toEqual({ text: "two men", source: "ACCOUNT" });
    expect(again.fullName).toBe("Asha");
  });
});

describe("whose words a field holds", () => {
  it("unchanged is ACCOUNT, changed is EDITED, new is ADDED, empty is NOT_GIVEN", () => {
    const form = formFromDraft(DRAFT);
    expect(setText(form, "where", "near the village well", DRAFT).where.source).toBe("ACCOUNT");
    expect(setText(form, "where", "near the old well", DRAFT).where.source).toBe("EDITED");
    expect(setText(form, "who", "a neighbour", DRAFT).who.source).toBe("ADDED");
    expect(setText(form, "evidence", "  ", DRAFT).evidence.source).toBe("NOT_GIVEN");
  });

  it("declining the place clears it; undeclining restores the source", () => {
    const declined = setWhereDeclined(formFromDraft(DRAFT), true, DRAFT);
    expect(declined.where).toEqual({ text: "", declined: true, source: "NOT_GIVEN" });
    expect(setWhereDeclined(setText(declined, "where", "the market", DRAFT), false, DRAFT).where.source).toBe("EDITED");
  });

  it("when: an exact date or 'I don't remember' is the person's answer", () => {
    const form = formFromDraft(DRAFT);
    expect(setWhen(form, { choice: "EXACT" }, DRAFT).when.source).toBe("NOT_GIVEN"); // no date yet
    expect(setWhen(form, { choice: "EXACT", date: "2026-11-24" }, DRAFT).when.source).toBe("EDITED");
    expect(setWhen(emptyForm(), { choice: "UNKNOWN" }, null).when.source).toBe("ADDED");
    expect(setWhen(form, { text: "last Tuesday evening" }, DRAFT).when.source).toBe("ACCOUNT");
  });

  it("nature: same as the draft is ACCOUNT; any change is EDITED", () => {
    const form = formFromDraft(DRAFT);
    const added = toggleNature(form, "THREAT", DRAFT);
    expect(added.nature).toEqual({ categories: ["INSULT_OR_HUMILIATION", "THREAT"], source: "EDITED" });
    expect(toggleNature(added, "THREAT", DRAFT).nature.source).toBe("ACCOUNT");
    expect(toggleNature(toggleNature(form, "INSULT_OR_HUMILIATION", DRAFT), "THREAT", null).nature.source).toBe("ADDED");
  });

  it("Organise shows 'your answer' once the person changed or removed a field", () => {
    const form = formFromDraft(DRAFT);
    expect(displayStatus(DRAFT, form, "where")).toBe("PROVIDED");
    expect(displayStatus(DRAFT, setText(form, "where", "", DRAFT), "where")).toBe("YOURS");
    expect(displayStatus(DRAFT, setText(form, "who", "a neighbour", DRAFT), "who")).toBe("YOURS");
    expect(displayStatus(DRAFT, form, "context")).toBe("MISSING");
  });
});

describe("Clarify asks only what the account did not answer", () => {
  it("never asks about a field the account clearly answered", () => {
    expect(clarifyFields(DRAFT, formFromDraft(DRAFT))).toEqual(["when", "who"]);
  });

  it("skips what the person already answered on Organise, except an unanswered 'when'", () => {
    const form = setText(formFromDraft(DRAFT), "who", "two men from the next lane", DRAFT);
    expect(clarifyFields(DRAFT, form)).toEqual(["when"]);
    const cleared = setWhen(formFromDraft({ ...DRAFT, fields: { ...DRAFT.fields, when: f("PROVIDED", ["on 12 March"]) } }), { choice: "EXACT" }, DRAFT);
    expect(clarifyFields({ ...DRAFT, fields: { ...DRAFT.fields, when: f("PROVIDED", ["on 12 March"]) } }, cleared)).toContain("when");
  });

  it("asks everything when nothing was organised", () => {
    expect(clarifyFields(null, emptyForm())).toEqual(["when", "where", "who", "nature"]);
  });

  it("counts real answers, including 'I'd rather not say'", () => {
    const form = emptyForm();
    expect(answered(form, "when")).toBe(false);
    expect(answered(setWhen(form, { choice: "DECLINED" }, null), "when")).toBe(true);
    expect(answered(setWhereDeclined(form, true, null), "where")).toBe(true);
    expect(answered(setText(form, "who", "a neighbour", null), "who")).toBe(true);
  });
});

describe("required details", () => {
  const complete = { ...setWhen(emptyForm(), { choice: "UNKNOWN" }, null), fullName: "Asha Devi", phone: "+91 98765 43210" };

  it("a complete form has no problems; e-mail is optional", () => {
    expect(formProblems(complete, TODAY)).toEqual([]);
  });

  it("needs a 'when' answer, a name and a valid phone; checks an e-mail only if given", () => {
    expect(formProblems(emptyForm(), TODAY)).toEqual(["whenRequired", "nameRequired", "phoneRequired"]);
    expect(formProblems({ ...complete, phone: "12345" }, TODAY)).toEqual(["phoneInvalid"]);
    expect(formProblems({ ...complete, email: "not-an-email" }, TODAY)).toEqual(["emailInvalid"]);
    expect(formProblems({ ...complete, email: "asha@example.org" }, TODAY)).toEqual([]);
  });

  it("an exact date needs a date that is not in the future", () => {
    expect(formProblems(setWhen(complete, { choice: "EXACT" }, null), TODAY)).toEqual(["whenDate"]);
    expect(formProblems(setWhen(complete, { choice: "EXACT", date: "2027-01-01" }, null), TODAY)).toEqual(["whenDate"]);
    expect(formProblems(setWhen(complete, { choice: "EXACT", date: "2026-11-30" }, null), TODAY)).toEqual([]);
  });
});

describe("what is sent", () => {
  it("the incident carries each value with its source, and nothing for a declined place", () => {
    const form = setWhereDeclined(setWhen(formFromDraft(DRAFT), { choice: "EXACT", date: "2026-11-24" }, DRAFT), true, DRAFT);
    const inc = incidentFrom(form);
    expect(inc.when).toEqual({ choice: "EXACT", date: "2026-11-24", source: "EDITED" });
    expect(inc.where).toEqual({ text: "", declined: true, source: "NOT_GIVEN" });
    expect(inc.nature).toEqual({ categories: ["INSULT_OR_HUMILIATION"], source: "ACCOUNT" });
  });

  it("added text holds only what the person wrote beyond their account", () => {
    let form = formFromDraft(DRAFT);
    expect(addedText(form, LABELS, (c) => c)).toBe("");
    form = setText(form, "who", "two men from the next lane", DRAFT);
    form = setWhen(form, { choice: "EXACT", date: "2026-11-24" }, DRAFT);
    expect(addedText(form, LABELS, (c) => c)).toBe("When: 2026-11-24\nWho: two men from the next lane");
  });

  it("every organised quote is traced to the account box exactly as it stands", () => {
    const box = "It started in March.\nThey came at night and shouted at us.";
    expect(traceQuote(box, "They came at night")).toBe("They came at night");
    // The module saw a space where the box has a line break: the box's own text is used.
    expect(traceQuote(box, "March. They came")).toBe("March.\nThey came");
    expect(traceQuote(box, "someone else's words")).toBeNull();
    expect(traceQuote(box, "(shouted")).toBeNull(); // special characters are matched literally
    const traced = traceDraft({ ...DRAFT, fields: { ...DRAFT.fields, when: f("PARTIAL", ["in March", "not in the box"]), who: f("PROVIDED", ["nobody here"]) } }, box);
    expect(traced.fields.when.quotes).toEqual(["in March"]);
    expect(traced.fields.who).toEqual({ status: "MISSING", quotes: [], confidence: 0 });
    expect(traced.fields.nature).toEqual({ status: "MISSING", quotes: [], confidence: 0, categories: [] });
  });
});

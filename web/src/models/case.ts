/** `cases` collection (split from docs/models.ts, task 1.2). */
import { Schema, type InferSchemaType, type Types } from "mongoose";
import { getModel, ObjectId, base } from "./_shared";
import { ALLOCATION_RULES, ASSIGNMENT_TRIGGERS, RISK_BANDS, CASE_STATUSES } from "./enums";

const BandOverrideSchema = new Schema(
  {
    fromBand: { type: String, enum: RISK_BANDS, required: true },
    toBand: { type: String, enum: RISK_BANDS, required: true },
    reason: { type: String, required: true, minlength: 5 }, // FR-CASE-04
    byUserId: { type: ObjectId, ref: "User", required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: true },
);

const CaseSchema = new Schema(
  {
    docketNumber: { type: String, required: true, unique: true },
    subjectId: { type: ObjectId, ref: "Subject", required: true, index: true },
    stateId: { type: ObjectId, ref: "State" },
    districtId: { type: ObjectId, ref: "District" },
    status: { type: String, enum: CASE_STATUSES, default: "NEW" },
    statusChangedAt: { type: Date }, // H.2, D3: when the stage last changed (by hand or automatically); "last updated" on tracking
    assignedCounsellorId: { type: ObjectId, ref: "User" },
    // Task A.6 (FR-CASE-02, hasini_allocation.md §4.4): the person's chosen language (AL-D14), and how the
    // current assignment was made. Assigning never changes `status` (H.2).
    language: { type: String },
    // Task A.6 follow-up (hasini_allocation.md §8, H.5): false = never assigned automatically (new case, returning,
    // on duty, sweep); only a supervisor assigns it. Stored only when false; missing means automatic.
    autoAssign: { type: Boolean },
    assignment: {
      at: Date,
      rule: { type: String, enum: ALLOCATION_RULES },
      tiedBefore: Number,
      languageMatch: { type: String, enum: ["EXACT", "FALLBACK"] },
      trigger: { type: String, enum: ASSIGNMENT_TRIGGERS },
      manual: Boolean,
      /** First time the assigned counsellor opened the case page (A.7: "not opened in time") */
      openedAt: Date,
      /** Why it is waiting unassigned, when nobody was eligible */
      waitingReason: String,
    },

    // Denormalised from the latest assessment, for queue sorting (FR-CASE-01)
    currentBand: { type: String, enum: RISK_BANDS },
    bandRank: { type: Number, default: 0 }, // CRITICAL=4 … LOW=1, 0 = not assessed
    currentSvi: { type: Number, min: 0, max: 100 },
    latestAssessmentId: { type: ObjectId, ref: "Assessment" },
    overrideLockedBand: { type: String, enum: RISK_BANDS }, // FR-RISK-03: AI cannot go below this
    waitingSince: { type: Date, default: Date.now }, // reset when a responder acts
    // Supervisor portal part 6: flagged as high-risk for attention (never changes the SVI or band). Absent = not flagged.
    flaggedAt: Date,
    flaggedById: { type: ObjectId, ref: "User" },
    limitedConfidence: { type: Boolean, default: false },
    isPortal: { type: Boolean, default: false }, // M.7: created by the portal's key (server-side only)

    summaryEnc: String, // neutral case summary (FR-NLP-09)
    summaryTranslatedEnc: String,

    // Complaint registration (4 Dec 2026, plan §6.3): the complaint the person confirmed (JSON, `StoredComplaint`)
    // and the organised draft it started from (JSON, `ComplaintDraft`). Contact details are never here (rule 9).
    complaintEnc: String,
    complaintDraftEnc: String,
    complaintAt: Date,

    // Bounded history, so embedded (a handful per case)
    bandOverrides: { type: [BandOverrideSchema], default: [] },

    firstContactAt: { type: Date, default: Date.now },
    lastActivityAt: { type: Date, default: Date.now },
    closedAt: Date,
    closedAsTestData: Boolean, // set only by npm run db:close-test-cases (leftover test cases, 3 Dec 2026)
  },
  base,
);
// Risk-sorted queue: band desc, SVI desc, longest waiting first
CaseSchema.index({ status: 1, bandRank: -1, currentSvi: -1, waitingSince: 1 });
CaseSchema.index({ districtId: 1, status: 1, bandRank: -1 });
CaseSchema.index({ assignedCounsellorId: 1, status: 1 });

export const Case = getModel("Case", CaseSchema, "cases");
export type CaseDoc = InferSchemaType<typeof CaseSchema> & { _id: Types.ObjectId };

/**
 * `case_assignments` collection (task A.6, FR-CASE-02; docs/hasini_allocation.md §4.3): append-only history of
 * who held a case, why, and which rule decided. Feeds "assigned today", "last assignment" and continuity.
 * Ids, rule names and numbers only, never case text.
 */
import { Schema } from "mongoose";
import { getModel, ObjectId, base } from "./_shared";
import { ALLOCATION_RULES, ASSIGNMENT_END_REASONS, ASSIGNMENT_TRIGGERS } from "./enums";

const CaseAssignmentSchema = new Schema(
  {
    caseId: { type: ObjectId, ref: "Case", required: true },
    counsellorId: { type: ObjectId, ref: "User", required: true },
    at: { type: Date, required: true },
    trigger: { type: String, enum: ASSIGNMENT_TRIGGERS, required: true },
    rule: { type: String, enum: ALLOCATION_RULES, required: true },
    tiedBefore: { type: Number, default: 1 },
    languageMatch: { type: String, enum: ["EXACT", "FALLBACK"] },
    /** The supervisor, for a manual assignment; empty when the system assigned */
    byUserId: { type: ObjectId, ref: "User" },
    endedAt: Date,
    endReason: { type: String, enum: ASSIGNMENT_END_REASONS },
  },
  base,
);
CaseAssignmentSchema.index({ counsellorId: 1, at: -1 });
CaseAssignmentSchema.index({ caseId: 1, at: -1 });

export const CaseAssignment = getModel("CaseAssignment", CaseAssignmentSchema, "case_assignments");

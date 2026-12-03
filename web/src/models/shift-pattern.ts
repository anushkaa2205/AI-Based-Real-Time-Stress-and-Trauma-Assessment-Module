/** `shift_patterns` collection (task A.2, FR-CASE-02; docs/hasini_allocation.md §4.1): a person's weekly shifts, kept by the supervisor. */
import { Schema } from "mongoose";
import { getModel, ObjectId, base } from "./_shared";
import { SHIFT_KEY_PATTERN } from "./enums";

const ShiftPatternSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true },
    shift: { type: String, required: true, match: SHIFT_KEY_PATTERN }, // a shift type key (supervisor portal 3.3)
    /** 0 = Sunday … 6 = Saturday, of the India date the shift starts */
    weekdays: { type: [Number], required: true },
    /** India dates "YYYY-MM-DD" */
    validFrom: { type: String, required: true },
    validTo: { type: String },
    createdById: { type: ObjectId, ref: "User" },
  },
  base,
);
ShiftPatternSchema.index({ userId: 1, validFrom: 1 });

export const ShiftPattern = getModel("ShiftPattern", ShiftPatternSchema, "shift_patterns");

/**
 * `shift_exceptions` collection (task A.2, FR-CASE-02; docs/hasini_allocation.md §4.2): one-off rota changes
 * for a date: LEAVE, CHANGE (another shift), EXTRA (supervisor-added window) and EXTENSION (+30/+60 min,
 * by the staff member, once per shift). `reason` is staff wording, never case or victim text (rule 9).
 */
import { Schema } from "mongoose";
import { getModel, ObjectId, base } from "./_shared";
import { SHIFT_EXCEPTION_KINDS, SHIFT_KEY_PATTERN } from "./enums";

const ShiftExceptionSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true },
    /** India date "YYYY-MM-DD" (for a night shift: the date it starts) */
    date: { type: String, required: true },
    kind: { type: String, enum: SHIFT_EXCEPTION_KINDS, required: true },
    shift: { type: String, match: SHIFT_KEY_PATTERN }, // a shift type key (supervisor portal 3.3)
    start: Date,
    end: Date,
    minutes: Number,
    reason: { type: String, maxlength: 200 },
    createdById: { type: ObjectId, ref: "User" },
  },
  base,
);
ShiftExceptionSchema.index({ userId: 1, date: 1 });
// Once per shift: a second extension of the same shift fails at the database, not only in the code.
ShiftExceptionSchema.index({ userId: 1, date: 1, shift: 1 }, { unique: true, partialFilterExpression: { kind: "EXTENSION" } });

export const ShiftException = getModel("ShiftException", ShiftExceptionSchema, "shift_exceptions");

/**
 * `duty_overrides` collection (supervisor portal 3.5, 3 Dec 2026): a supervisor's one-off "let this person go on
 * duty now", for someone whose rota would refuse it. It counts as an extra shift window from `startsAt` to
 * `validUntil` everywhere the rota is used (the on-duty check, allocation, coverage). Append-only; audited.
 * `reason` is staff wording, never case or victim text (rule 9).
 */
import { Schema } from "mongoose";
import { getModel, ObjectId, appendOnly } from "./_shared";

const DutyOverrideSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true },
    grantedById: { type: ObjectId, ref: "User", required: true },
    startsAt: { type: Date, required: true },
    validUntil: { type: Date, required: true },
    reason: { type: String, required: true, maxlength: 200 },
  },
  appendOnly,
);
DutyOverrideSchema.index({ userId: 1, validUntil: -1 });

export const DutyOverride = getModel("DutyOverride", DutyOverrideSchema, "duty_overrides");

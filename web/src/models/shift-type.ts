/**
 * `shift_types` collection (supervisor portal 3.3, 3 Dec 2026): a supervisor's edits to the shift types. The three
 * built-in types (MORNING, EVENING, NIGHT) need no document; a document with the same key overrides their label and
 * times. Times are minutes after India midnight of the start date; `endMin` > 1440 means the next day (overnight).
 * Archived types cannot be given to anyone new, but existing rotas that use them keep working.
 */
import { Schema } from "mongoose";
import { getModel, ObjectId, base } from "./_shared";
import { SHIFT_KEY_PATTERN } from "./enums";

const ShiftTypeSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, match: SHIFT_KEY_PATTERN },
    label: { type: String, required: true, maxlength: 40 }, // the shift name shown on screens (not a person)
    startMin: { type: Number, required: true, min: 0, max: 1439 },
    endMin: { type: Number, required: true, min: 1, max: 2879 },
    isArchived: { type: Boolean, default: false },
    updatedById: { type: ObjectId, ref: "User" },
  },
  base,
);

export const ShiftType = getModel("ShiftType", ShiftTypeSchema, "shift_types");

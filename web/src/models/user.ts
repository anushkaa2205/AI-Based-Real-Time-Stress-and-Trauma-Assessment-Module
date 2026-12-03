/** `users` collection (split from docs/models.ts, task 1.2). */
import { Schema } from "mongoose";
import { getModel, ObjectId, base } from "./_shared";
import { ROLES } from "./enums";

const UserSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true },
    stateId: { type: ObjectId, ref: "State" },
    districtId: { type: ObjectId, ref: "District" },
    languages: { type: [String], default: [] }, // for assignment (FR-CASE-02)
    isActive: { type: Boolean, default: true },
    isOnDuty: { type: Boolean, default: false }, // alert routing (FR-ALR-01)
    openCaseCount: { type: Number, default: 0 }, // unused: open cases are counted by query (AL-D5)
    allocationSeq: { type: Number, default: 0 }, // A.6: bumped by every assignment, so two parallel ones to the same counsellor conflict
    lastLoginAt: Date,
    // Staff accounts (Hasini, 2 Dec 2026): a new or reset account must choose its own password at first sign-in.
    mustChangePassword: { type: Boolean, default: false },
    passwordChangedAt: Date,
    createdBy: { type: ObjectId, ref: "User" },
    // Supervisor portal 3.5: the end of the last shift the supervisor was told about (so the notice is sent once)
    shiftEndNoticeFor: Date,
    // Supervisor portal part 5: staff work contact and team (staff, never victims: victim PII stays in subject_identities).
    phone: { type: String, maxlength: 20 },
    team: { type: String, maxlength: 40 },
    /** Force logout: sessions that signed in before this are no longer accepted. */
    sessionsValidAfter: Date,
  },
  base,
);
UserSchema.index({ role: 1, districtId: 1, isOnDuty: 1 });

export const User = getModel("User", UserSchema, "users");

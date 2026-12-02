/**
 * `password_resets` collection (staff accounts, "forgot password"): one row per reset link. Only the SHA-256 of
 * the token is stored, never the token itself. A row is usable once (`usedAt`) and only until `expiresAt`; the TTL
 * index removes it afterwards.
 */
import { Schema } from "mongoose";
import { getModel, ObjectId, appendOnly } from "./_shared";

const PasswordResetSchema = new Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: Date,
    /** Hash of the requesting IP, never the raw IP (privacy, like rate_limits) */
    requestedIpHash: String,
  },
  appendOnly,
);
PasswordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PasswordReset = getModel("PasswordReset", PasswordResetSchema, "password_resets");

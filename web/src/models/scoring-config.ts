/** `scoring_configs` collection (split from docs/models.ts, task 1.2). */
import { Schema } from "mongoose";
import { getModel, ObjectId, appendOnly } from "./_shared";

/** Versioned weights, thresholds and rules (FR-SVI-06, FR-SVI-07) */
const ScoringConfigSchema = new Schema(
  {
    version: { type: Number, required: true, unique: true },
    dimensionWeights: { type: Map, of: Number, required: true }, // must sum to 1
    sourceWeights: { type: Map, of: Number, required: true },
    voiceOnlyCap: { type: Number, default: 0.6 }, // FR-VOI-08
    bandThresholds: {
      moderate: { type: Number, required: true },
      high: { type: Number, required: true },
      critical: { type: Number, required: true },
    },
    safetyOverrides: { type: Schema.Types.Mixed, required: true }, // REQUIREMENTS Appendix B
    recommendationRules: { type: Schema.Types.Mixed, required: true }, // Appendix C
    alertPolicy: {
      criticalAckTimeoutSec: { type: Number, default: 120 },
      escalationChain: { type: [String], default: ["COUNSELLOR", "NHAA_SUPERVISOR", "DISTRICT_OFFICER"] },
    },
    // Automatic allocation limits (AL-D4, FR-CASE-02). Missing on configs saved before it: validation fills the defaults.
    allocationPolicy: {
      maxOpenCases: { type: Number, default: 5 },
      windDownMin: { type: Number, default: 30 },
      minCounsellorsPerHour: { type: Number, default: 2 },
      earlyGraceMin: { type: Number, default: 15 },
      fallbackLanguages: { type: [String], default: ["hi", "en"] },
      openWithinSec: {
        CRITICAL: { type: Number, default: 120 },
        HIGH: { type: Number, default: 600 },
        MODERATE: { type: Number, default: 1800 },
        LOW: { type: Number, default: 3600 },
        NONE: { type: Number, default: 3600 },
      },
    },
    isActive: { type: Boolean, default: false },
    notes: String,
    createdById: { type: ObjectId, ref: "User", required: true },
  },
  appendOnly,
);
// At most one active config
ScoringConfigSchema.index({ isActive: 1 }, { unique: true, partialFilterExpression: { isActive: true } });

export const ScoringConfig = getModel("ScoringConfig", ScoringConfigSchema, "scoring_configs");

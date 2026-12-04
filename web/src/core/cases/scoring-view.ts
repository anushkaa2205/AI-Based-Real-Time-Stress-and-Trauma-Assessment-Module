/**
 * The scoring settings an assessment was computed with (voice analysis section, Hasini, 4 Dec 2026):
 * each dimension's weight and the band thresholds, so the case page shows the real numbers instead of
 * hard-coded ones. Reads the config version the latest assessment names (FR-SVI-06); if that version is
 * missing or invalid, the active config (which itself falls back to the built-in v1).
 */
import { ScoringConfig as ScoringConfigModel } from "@/models/scoring-config";
import { activeConfig } from "@/core/scoring/activeConfig";
import { validateConfig } from "@/core/scoring/config";
import { DEFAULT_CONFIG } from "@/core/scoring/defaultConfig";
import type { BandThresholds, ScoringConfig } from "@/core/scoring/types";

export interface ScoringView {
  version: number;
  dimensionWeights: Partial<Record<keyof ScoringConfig["dimensionWeights"], number>>;
  bandThresholds: BandThresholds;
}

const view = (c: ScoringConfig): ScoringView => ({
  version: c.version,
  dimensionWeights: { ...c.dimensionWeights },
  bandThresholds: { moderate: c.bandThresholds.moderate, high: c.bandThresholds.high, critical: c.bandThresholds.critical },
});

export async function scoringView(version: number | null | undefined): Promise<ScoringView> {
  if (version != null) {
    const doc = await ScoringConfigModel.findOne({ version }).lean();
    if (doc) {
      const checked = validateConfig(JSON.parse(JSON.stringify(doc)) as Record<string, unknown>);
      if (checked.ok) return view(checked.config);
    } else if (version === DEFAULT_CONFIG.version) return view(DEFAULT_CONFIG); // the built-in config is not stored
  }
  return view(await activeConfig());
}

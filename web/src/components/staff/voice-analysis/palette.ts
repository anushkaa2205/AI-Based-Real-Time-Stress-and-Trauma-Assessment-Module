/**
 * Colours for the voice and emotion analysis section, from the site's theme tokens (globals.css).
 * Band colours match the band badges and the case page's score bar.
 */
import type { DimensionKey } from "./charts";

/** Highlight tint and solid colour per dimension (background for words, stroke for charts). */
export const DIM_TINT: Record<DimensionKey, { bg: string; solid: string }> = {
  SUICIDAL_IDEATION: { bg: "var(--danger-soft)", solid: "var(--danger)" },
  INTIMIDATION: { bg: "#fce9dd", solid: "#c4511a" },
  SEVERE_TRAUMA: { bg: "var(--warn-soft)", solid: "var(--warn)" },
  FEAR_ANXIETY: { bg: "#e9e3f3", solid: "#5b4a8a" },
  DEPRESSION: { bg: "#e1e8f1", solid: "#36577f" },
  ACUTE_STRESS: { bg: "var(--sand-soft)", solid: "var(--marigold-deep)" },
  SOCIAL_ISOLATION: { bg: "var(--sage-soft)", solid: "var(--ok)" },
  EXTREME_VULNERABILITY: { bg: "var(--brand-soft)", solid: "var(--brand)" },
};

export const dimTint = (d: string) => DIM_TINT[d as DimensionKey] ?? { bg: "var(--surface-2)", solid: "var(--ink-3)" };

export const BAND_STROKE: Record<string, string> = {
  LOW: "#b8c0ca",
  MODERATE: "#b7860b",
  HIGH: "#c4511a",
  CRITICAL: "var(--danger)",
};

/** Speech strip and emotion timeline bars. */
export const TONE_FILL = { danger: "var(--danger)", pause: "var(--ink-3)", normal: "var(--brand)" } as const;

/** Emotion mix bars (same families as the operator console's emotion chips). */
export const EMO_FILL: Record<string, string> = {
  fear: "#5b4a8a",
  sadness: "#36577f",
  anger: "var(--danger)",
  neutral: "var(--ink-3)",
  flat: "#3d4753",
  happy: "var(--ok)",
};

/**
 * GET /api/v1/staff/interactions/{id}/voice?fromWindow= (API_CONTRACTS §5.3, task 7.5): features only, never audio.
 * Voice analysis section (Hasini, 4 Dec 2026): also voice steadiness (jitter, shimmer) and the caller's own
 * baseline, so the case page can compare each window with how this caller spoke at the start.
 */
import { z } from "zod";
import { loadInteractionResource } from "@/core/cases/resource";
import { route } from "@/lib/route";
import { Interaction, VoiceWindow } from "@/models";

export const GET = route(
  { auth: "staff", action: "case.transcript.read", query: z.object({ fromWindow: z.coerce.number().int().min(0).default(0) }) },
  async ({ params, query, authorize }) => {
    const id = String(params.id);
    const { resource } = await loadInteractionResource(id);
    authorize("case.transcript.read", resource);
    const [rows, interaction] = await Promise.all([
      VoiceWindow.find({ interactionId: id, windowIndex: { $gte: query.fromWindow } })
        .sort({ windowIndex: 1 })
        .limit(500)
        .select("windowIndex startMs endMs pauses pitch speechRateWpm energy voiceQuality events emotion fusedEmotion baselineDeviation")
        .lean(),
      Interaction.findById(id).select("voiceBaseline").lean(),
    ]);
    // The baseline is only shown once it is in use (a window has deviations against it).
    const b = (interaction?.voiceBaseline ?? null) as Record<string, number | null> | null;
    const inUse = rows.some((w) => w.baselineDeviation);
    return {
      items: rows.map((w) => ({
        windowIndex: w.windowIndex,
        startMs: w.startMs,
        endMs: w.endMs,
        pauses: w.pauses,
        pitch: w.pitch ?? null,
        speechRateWpm: w.speechRateWpm ?? null,
        energy: w.energy ?? null,
        voiceQuality: w.voiceQuality?.jitter != null || w.voiceQuality?.shimmer != null ? { jitter: w.voiceQuality.jitter ?? null, shimmer: w.voiceQuality.shimmer ?? null } : null,
        events: w.events ?? [],
        emotion: w.emotion ?? null,
        fusedEmotion: w.fusedEmotion ?? null,
        baselineDeviation: w.baselineDeviation ?? null,
      })),
      baseline:
        b && inUse
          ? { speechRateWpm: b.speechRateWpm ?? null, pitchMeanHz: b.pitchMeanHz ?? null, pitchStdHz: b.pitchStdHz ?? null, silenceRatio: b.silenceRatio ?? null }
          : null,
    };
  },
);

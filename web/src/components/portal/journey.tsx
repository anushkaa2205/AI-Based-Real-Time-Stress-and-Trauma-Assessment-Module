"use client";

/**
 * The portal journey on `/start` (plan §6.3, redesigned 2 Dec 2026): Before we begin → Conversation →
 * Review → Registered, one page, state held in memory in the `/start` layout. The old separate "How to
 * share" step is gone: Write and Speak live together in the conversation. `/start/write` and
 * `/start/speak` redirect here.
 */
import { useEffect } from "react";
import type { DistrictOption } from "./consent-fields";
import { BeginStep } from "./begin-step";
import { ConversationStep } from "./conversation-step";
import { usePortal } from "./portal-provider";
import { PortalShell } from "./portal-shell";
import { Registered } from "./registered";
import { ReviewStep } from "./review-step";

export function Journey({ districts, canTakeOver }: { districts: DistrictOption[]; canTakeOver: boolean }) {
  const p = usePortal();
  // A conversation step without a conversation (cannot normally happen) falls back to the start.
  const stage = p.stage !== "begin" && !p.interactionId ? "begin" : p.stage;
  useEffect(() => {
    window.scrollTo({ top: 0 }); // each step starts at its top
  }, [stage]);

  if (stage === "registered" && p.docketNumber) {
    return (
      <PortalShell step="registered">
        <Registered docketNumber={p.docketNumber} followUp={p.consent.followUpContact} onHome={p.reset} />
      </PortalShell>
    );
  }
  if (stage === "review") {
    return (
      <PortalShell step="review">
        <ReviewStep districts={districts} />
      </PortalShell>
    );
  }
  if (stage === "conversation") {
    return (
      <PortalShell step="conversation">
        <ConversationStep canTakeOver={canTakeOver} />
      </PortalShell>
    );
  }
  return (
    <PortalShell step="begin" wide>
      <BeginStep districts={districts} />
    </PortalShell>
  );
}

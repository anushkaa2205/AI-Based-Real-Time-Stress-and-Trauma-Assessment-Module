"use client";

/**
 * The complaint registration journey on `/start` (4 Dec 2026, plan §6.3): Before you begin → Tell us
 * what happened → Organise → Details (clarify) → Review → Registered, one page, state held in memory in
 * the `/start` layout. `/start/write` and `/start/speak` redirect here. The optional wellbeing
 * assessment (Module B) is deferred; it will be offered after Registered, with its own consent.
 */
import { useEffect } from "react";
import type { DistrictOption } from "./consent-fields";
import { BeginStep } from "./begin-step";
import { ClarifyStep } from "./clarify-step";
import { OrganiseStep } from "./organise-step";
import { usePortal } from "./portal-provider";
import { PortalShell } from "./portal-shell";
import { Registered } from "./registered";
import { ReviewStep } from "./review-step";
import { TellStep } from "./tell-step";

export function Journey({ districts, canTakeOver }: { districts: DistrictOption[]; canTakeOver: boolean }) {
  const p = usePortal();
  // A later step without what it needs (cannot normally happen) falls back to the right earlier one.
  const stage = p.stage === "registered" && !p.docketNumber ? "review" : ["organise", "clarify", "review"].includes(p.stage) && !p.sentAccount ? "tell" : p.stage;
  useEffect(() => {
    window.scrollTo({ top: 0 }); // each step starts at its top
  }, [stage]);

  switch (stage) {
    case "registered":
      return (
        <PortalShell step="registered">
          <Registered docketNumber={p.docketNumber!} submittedAt={p.submittedAt} followUp={p.consent.followUpContact} onHome={p.reset} />
        </PortalShell>
      );
    case "review":
      return (
        <PortalShell step="review">
          <ReviewStep districts={districts} />
        </PortalShell>
      );
    case "clarify":
      return (
        <PortalShell step="clarify">
          <ClarifyStep districts={districts} />
        </PortalShell>
      );
    case "organise":
      return (
        <PortalShell step="organise">
          <OrganiseStep />
        </PortalShell>
      );
    case "tell":
      return (
        <PortalShell step="tell">
          <TellStep canTakeOver={canTakeOver} />
        </PortalShell>
      );
    default:
      return (
        <PortalShell step="begin" wide>
          <BeginStep districts={districts} />
        </PortalShell>
      );
  }
}

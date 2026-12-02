/**
 * The portal journey (plan §6.3). Public; off (404) unless PORTAL_ENABLED. Since 2 Dec 2026 it lives in
 * its own route group, `(assessment)`, so the public navbar and footer do not appear: one compact
 * AssessmentHeader (Nivara, language, Privacy, Exit) instead. The layout holds the conversation in
 * memory for the four steps on `/start`. Part of the Nivara portal, not of the module.
 */
import { notFound } from "next/navigation";
import { AssessmentHeader } from "@/components/portal/assessment-header";
import { PortalProvider } from "@/components/portal/portal-provider";
import { portalEnabled } from "@/core/portal/client";

export const dynamic = "force-dynamic";

export default function StartLayout({ children }: { children: React.ReactNode }) {
  if (!portalEnabled()) notFound();
  return (
    <PortalProvider>
      <div className="flex min-h-full flex-1 flex-col">
        <AssessmentHeader />
        <div className="flex flex-1 flex-col">{children}</div>
      </div>
    </PortalProvider>
  );
}

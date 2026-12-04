/** Public shell (NIVARA_FLOW_AND_UI_PLAN.md §6.1): navbar and page. The footer is on the home page only (2 Dec 2026). Part of the Nivara portal, not of the module. */
import { SiteNav } from "@/components/public/site-nav";
import { portalEnabled } from "@/core/portal/client";
import { currentStaff } from "@/lib/staff-session";
import { homeFor } from "@/lib/staff-nav";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const user = await currentStaff();
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <SiteNav signedIn={!!user} portalOn={portalEnabled()} portalHref={user ? homeFor(user.role) : undefined} />
      <div className="flex flex-1 flex-col">{children}</div>
    </div>
  );
}

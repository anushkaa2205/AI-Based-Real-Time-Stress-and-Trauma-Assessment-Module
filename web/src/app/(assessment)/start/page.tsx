/**
 * The portal journey (plan §6.3, redesigned 2 Dec 2026): Before we begin → Conversation → Review →
 * Registered, all on this page. A signed-in supervisor may take the live microphone line over (§7).
 */
import { getTranslations } from "next-intl/server";
import { Journey } from "@/components/portal/journey";
import { listDistricts } from "@/core/portal/districts";
import { access } from "@/core/policies/rbac";
import { currentStaff } from "@/lib/staff-session";

export async function generateMetadata() {
  return { title: (await getTranslations("portal.meta"))("start") };
}

export default async function Page() {
  const [user, districts] = await Promise.all([currentStaff(), listDistricts()]);
  return <Journey districts={districts} canTakeOver={!!user && !!access(user, "portal.takeover")} />;
}

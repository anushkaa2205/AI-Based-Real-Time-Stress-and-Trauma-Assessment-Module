/** Staff sign-in (plan §6.5, task N.9). A signed-in visitor goes straight to their portal. */
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { homeFor } from "@/lib/staff-nav";
import { currentStaff } from "@/lib/staff-session";
import { LoginForm } from "./login-form";

export async function generateMetadata() {
  return { title: (await getTranslations("public.meta"))("login") };
}
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  // Role addresses: straight to the role's own home, so the address bar never shows /staff.
  const signedIn = await currentStaff();
  if (signedIn) redirect(homeFor(signedIn.role));
  // Staff accounts: after changing or resetting a password, say so above the form.
  const { notice } = await searchParams;
  return <LoginForm notice={notice === "changed" || notice === "reset" ? notice : null} />;
}

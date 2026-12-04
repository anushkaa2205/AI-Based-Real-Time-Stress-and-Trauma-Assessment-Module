/**
 * Staff sign-in (plan §6.5, task N.9). Always shows the form: opening /login ends any staff session
 * (src/proxy.ts, 4 Dec 2026), so getting back into a portal always takes the password.
 */
import { getTranslations } from "next-intl/server";
import { LoginForm } from "./login-form";

export async function generateMetadata() {
  return { title: (await getTranslations("public.meta"))("login") };
}
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  // Staff accounts: after changing or resetting a password, say so above the form.
  const { notice } = await searchParams;
  return <LoginForm notice={notice === "changed" || notice === "reset" ? notice : null} />;
}

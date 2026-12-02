/** Change password (staff accounts, 2 Dec 2026): required at first sign-in and after a supervisor's reset. */
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChangePasswordForm } from "@/components/public/account-forms";
import { currentStaff } from "@/lib/staff-session";

export async function generateMetadata() {
  return { title: (await getTranslations("account"))("changeTitle") };
}
export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await currentStaff();
  if (!user) redirect("/login");
  return <ChangePasswordForm email={user.email} />;
}

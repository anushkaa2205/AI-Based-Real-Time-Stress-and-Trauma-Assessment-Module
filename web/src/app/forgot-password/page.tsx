/** Forgot password (staff accounts, 2 Dec 2026): a reset link is e-mailed to the registered address. */
import { getTranslations } from "next-intl/server";
import { ForgotPasswordForm } from "@/components/public/account-forms";

export async function generateMetadata() {
  return { title: (await getTranslations("account"))("forgotTitle") };
}

export default function Page() {
  return <ForgotPasswordForm />;
}

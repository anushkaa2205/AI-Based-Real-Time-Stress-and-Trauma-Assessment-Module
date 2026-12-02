/** Reset password with an e-mailed link (staff accounts, 2 Dec 2026). The token is read once and removed from the URL. */
import { getTranslations } from "next-intl/server";
import { ResetPasswordForm } from "@/components/public/account-forms";

export async function generateMetadata() {
  return { title: (await getTranslations("account"))("resetTitle") };
}
export const dynamic = "force-dynamic";

export default function Page() {
  return <ResetPasswordForm />;
}

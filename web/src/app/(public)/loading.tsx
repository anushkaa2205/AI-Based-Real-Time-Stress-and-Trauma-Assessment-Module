/** Shown at once below the navbar while a public page loads (speed fix, 4 Dec 2026). */
import { getTranslations } from "next-intl/server";

export default async function Loading() {
  const t = await getTranslations("public.trackForm");
  return (
    <div role="status" aria-live="polite" className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-5 py-16 md:px-8">
      <span className="sr-only">{t("loading")}</span>
      <div className="skeleton h-10 w-2/3 max-w-xl" />
      <div className="skeleton h-5 w-1/2 max-w-md" />
      <div className="skeleton mt-6 h-48 w-full" />
    </div>
  );
}

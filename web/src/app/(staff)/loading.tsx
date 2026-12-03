/** Shown at once while a staff page loads; the sidebar stays in place (speed fix, 4 Dec 2026). */
import { getTranslations } from "next-intl/server";

export default async function Loading() {
  const t = await getTranslations("staff.common");
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-6">
      <span className="sr-only">{t("loading")}</span>
      <div className="flex flex-col gap-2">
        <div className="skeleton h-3 w-24" />
        <div className="skeleton h-7 w-64 max-w-full" />
      </div>
      <div className="flex flex-col gap-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="skeleton h-14 w-full" />
        ))}
      </div>
    </div>
  );
}

"use client";

/**
 * The complaint a person registered on the Nivara portal (4 Dec 2026), on the staff case page. Shown
 * only for portal cases. Follows the transcript rule on the server (`GET …/complaint` needs
 * `case.transcript.read`): without the person's sharing consent a counsellor sees that a complaint
 * exists but cannot open it. Each field says where its value came from (their account, corrected by
 * them, added by them), so staff never mistake the AI-organised draft for something verified.
 * Contact details stay behind "Show contact details" (`GET …/identity`, audited, supervisors or the
 * assigned counsellor with sharing consent).
 */
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { ComplaintField, StoredComplaint } from "@/contracts/complaint";

type Load = { state: "loading" } | { state: "none" } | { state: "noAccess" } | { state: "ok"; complaint: StoredComplaint };

export function ComplaintPanel({ caseId, isPortal }: { caseId: string; isPortal: boolean }) {
  const t = useTranslations("staff.complaint");
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [contact, setContact] = useState<{ fullName: string | null; phone: string | null; email: string | null } | "denied" | null>(null);

  useEffect(() => {
    if (!isPortal) return;
    let live = true;
    void fetch(`/api/v1/staff/cases/${caseId}/complaint`, { cache: "no-store" })
      .then(async (r) => {
        if (!live) return;
        if (r.status === 403) return setLoad({ state: "noAccess" });
        const body = r.ok ? ((await r.json()) as { complaint: StoredComplaint | null }) : null;
        setLoad(body?.complaint ? { state: "ok", complaint: body.complaint } : { state: "none" });
      })
      .catch(() => live && setLoad({ state: "none" }));
    return () => {
      live = false;
    };
  }, [caseId, isPortal]);

  if (!isPortal) return null;

  async function showContact() {
    const r = await fetch(`/api/v1/staff/cases/${caseId}/identity`, { cache: "no-store" }).catch(() => null);
    setContact(r?.ok ? ((await r.json()) as { fullName: string | null; phone: string | null; email: string | null }) : "denied");
  }

  return (
    <div className="card card-pad flex flex-col gap-4" data-testid="complaint-panel">
      <div className="flex flex-col gap-1">
        <h2 className="section-title">{t("title")}</h2>
        <p className="text-sm text-ink-3">{t("lead")}</p>
      </div>
      {load.state === "loading" && <p className="text-sm text-ink-3">{t("loading")}</p>}
      {load.state === "none" && <p className="text-sm text-ink-3">{t("none")}</p>}
      {load.state === "noAccess" && <p className="text-sm text-ink-3" data-testid="complaint-no-access">{t("noAccess")}</p>}
      {load.state === "ok" && <ComplaintBody c={load.complaint} />}

      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <h3 className="text-sm font-semibold text-ink">{t("contact")}</h3>
        {contact === null ? (
          <button type="button" className="btn btn-secondary btn-sm w-fit" onClick={() => void showContact()} data-testid="show-contact">
            {t("showContact")}
          </button>
        ) : contact === "denied" ? (
          <p className="text-sm text-ink-3">{t("contactNoAccess")}</p>
        ) : (
          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[6rem_1fr]" data-testid="contact-details">
            <dt className="text-ink-3">{t("name")}</dt>
            <dd className="text-ink">{contact.fullName ?? "—"}</dd>
            <dt className="text-ink-3">{t("phone")}</dt>
            <dd className="num text-ink">{contact.phone ?? "—"}</dd>
            <dt className="text-ink-3">{t("email")}</dt>
            <dd className="text-ink">{contact.email ?? "—"}</dd>
          </dl>
        )}
      </div>
    </div>
  );
}

function ComplaintBody({ c }: { c: StoredComplaint }) {
  const t = useTranslations("staff.complaint");
  const i = c.incident;
  const value = (k: ComplaintField): string => {
    switch (k) {
      case "when":
        return i.when.choice === "EXACT" ? (i.when.date ?? "") : i.when.choice === "APPROXIMATE" ? (i.when.text ?? "") : t(`when.${i.when.choice}`);
      case "where":
        return i.where.declined ? t("declined") : i.where.text;
      case "nature":
        return i.nature.categories.map((n) => t(`nature.${n}`)).join(", ");
      default:
        return i[k].text;
    }
  };
  const rows: ComplaintField[] = ["when", "where", "who", "nature", "evidence", "context"];
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-ink-3">{t("submitted", { date: new Date(c.submittedAt).toLocaleString() })}</p>
      <div>
        <h3 className="text-sm font-semibold text-ink">{t("description")}</h3>
        <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-surface-2 px-3 py-2 text-sm leading-relaxed text-ink" data-testid="complaint-description">
          {c.description}
        </p>
      </div>
      <dl className="flex flex-col divide-y divide-line">
        {rows.map((k) => {
          const v = value(k);
          const source = i[k].source;
          return (
            <div key={k} className="grid gap-1 py-2 sm:grid-cols-[10rem_1fr_auto] sm:items-baseline sm:gap-3" data-testid={`complaint-${k}`}>
              <dt className="text-sm text-ink-3">{t(`fields.${k}`)}</dt>
              <dd className={`text-sm ${v ? "text-ink" : "text-ink-3"}`}>{v || t("notGiven")}</dd>
              <dd className="text-xs text-ink-3">{v ? t(`source.${source}`) : ""}</dd>
            </div>
          );
        })}
      </dl>
      <p className="text-xs leading-relaxed text-ink-3">{c.organised ? t("draftNote") : t("notOrganised")}</p>
      {c.attachmentsNotSubmitted > 0 && <p className="rounded-lg bg-warn-soft px-3 py-2 text-xs text-ink-2">{t("files", { n: c.attachmentsNotSubmitted })}</p>}
    </div>
  );
}

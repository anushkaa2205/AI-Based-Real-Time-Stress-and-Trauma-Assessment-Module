/** GET /api/v1/staff/supervisor/reports/export.csv?from&to (supervisor portal part 7): the same reports as CSV. */
import { ReportQuery } from "@/contracts/shifts";
import { reportRange, reportsCsv, supervisorReports } from "@/core/supervisor/reports";
import { route } from "@/lib/route";

export const GET = route({ auth: "staff", action: "supervisor.reports", query: ReportQuery }, async ({ query }) => {
  const r = await supervisorReports(reportRange(query.from, query.to, new Date()));
  return new Response(reportsCsv(r), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="nivara-reports-${r.from}-to-${r.to}.csv"`, "cache-control": "no-store" },
  });
});

/** GET /api/v1/staff/supervisor/reports?from&to (supervisor portal part 7): work per counsellor and shift coverage. */
import { ReportQuery } from "@/contracts/shifts";
import { reportRange, supervisorReports } from "@/core/supervisor/reports";
import { route } from "@/lib/route";

export const GET = route({ auth: "staff", action: "supervisor.reports", query: ReportQuery }, async ({ query }) => supervisorReports(reportRange(query.from, query.to, new Date())));

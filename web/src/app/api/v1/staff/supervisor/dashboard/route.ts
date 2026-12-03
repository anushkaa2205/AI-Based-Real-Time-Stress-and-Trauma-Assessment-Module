/** GET /api/v1/staff/supervisor/dashboard (supervisor portal part 4). Supervisors only. Dockets, bands and names; no case text. */
import { supervisorDashboard } from "@/core/supervisor/dashboard";
import { route } from "@/lib/route";

export const GET = route({ auth: "staff", action: "supervisor.dashboard" }, async () => supervisorDashboard());

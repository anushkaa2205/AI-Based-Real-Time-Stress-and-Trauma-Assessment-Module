/** GET /api/v1/staff/shifts/patterns (task A.2, §5.1): weekly patterns, for the supervisor's rota. */
import { PatternsQuery } from "@/contracts/shifts";
import { listPatterns } from "@/core/shifts/service";
import { route } from "@/lib/route";

export const GET = route({ auth: "staff", action: "shift.manage", query: PatternsQuery }, async ({ query }) => listPatterns(query.userId));

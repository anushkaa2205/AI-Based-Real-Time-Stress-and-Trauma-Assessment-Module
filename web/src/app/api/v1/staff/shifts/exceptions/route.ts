/** GET, POST /api/v1/staff/shifts/exceptions (task A.2, §5.1): leave, shift changes and extra shifts. Supervisor only. Audited. */
import { ExceptionCreate, ExceptionsQuery } from "@/contracts/shifts";
import { createException, listExceptions } from "@/core/shifts/service";
import { route } from "@/lib/route";

export const GET = route({ auth: "staff", action: "shift.manage", query: ExceptionsQuery }, async ({ query }) => listExceptions(query));

export const POST = route({ auth: "staff", action: "shift.manage", body: ExceptionCreate }, async ({ user, body }) => createException(user.id, body));

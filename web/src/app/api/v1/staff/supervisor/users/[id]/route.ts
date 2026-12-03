/**
 * PATCH /api/v1/staff/supervisor/users/{id} (staff accounts, 2 Dec 2026; supervisor portal part 5): edit a staff
 * account (name, role, languages, work phone, team, police district), deactivate / reactivate, give a new temporary
 * password, or force logout. `staff.manage`; never the supervisor's own account, other roles, or the seeded backup
 * logins (403); never the last active supervisor.
 */
import { StaffPatchRequest } from "@/contracts/staff";
import { releaseUnopened, tellSupervisorsAboutOpenCases } from "@/core/allocation/service";
import { forceLogout, resetStaffPassword, setStaffActive, updateStaff, type StaffChange } from "@/core/staff/manage";
import { route } from "@/lib/route";

/** Like going off duty (A.7, part 3.1): unopened cases move on; the supervisors hear about opened ones. Never fails the request. */
async function handOver(id: string, change: StaffChange) {
  if (!change.wentOffDuty || change.role !== "COUNSELLOR") return;
  await releaseUnopened(id).catch((err: unknown) => console.error("[allocation] releasing unopened cases failed:", (err as Error)?.name ?? "unknown"));
  await tellSupervisorsAboutOpenCases(id, "staff.offDutyWithCases").catch(() => undefined);
}

export const PATCH = route({ auth: "staff", action: "staff.manage", body: StaffPatchRequest }, async ({ user, params, body }) => {
  const id = String(params.id);
  const { isActive, newPassword, forceLogout: logout, ...edit } = body;
  if (Object.values(edit).some((v) => v !== undefined)) await handOver(id, await updateStaff(user.id, id, edit));
  if (newPassword !== undefined) await resetStaffPassword(user.id, id, newPassword);
  if (isActive !== undefined) await handOver(id, await setStaffActive(user.id, id, isActive));
  if (logout) await handOver(id, await forceLogout(user.id, id));
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});

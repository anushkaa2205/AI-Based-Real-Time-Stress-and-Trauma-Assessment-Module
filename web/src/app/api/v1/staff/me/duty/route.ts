/**
 * PATCH /api/v1/staff/me/duty: on-duty flag for alert routing (FR-ALR-01, task 1.11).
 * Task A.3 (FR-CASE-02): switching ON is refused outside the person's shift (409 OFF_SHIFT), on the
 * server, not only in the UI. Switching off is always allowed.
 */
import { DutyRequest } from "@/contracts/staff";
import { allocateWaiting, releaseUnopened, tellSupervisorsAboutOpenCases } from "@/core/allocation/service";
import { record } from "@/core/audit/record";
import { assertMayGoOnDuty } from "@/core/shifts/service";
import { route } from "@/lib/route";
import { User } from "@/models/user";

export const PATCH = route({ auth: "staff", action: "staff.self", body: DutyRequest }, async ({ user, body }) => {
  if (body.isOnDuty) await assertMayGoOnDuty(user);
  await User.updateOne({ _id: user.id }, { $set: { isOnDuty: body.isOnDuty } });
  await record({
    actorType: "USER",
    actorId: user.id,
    action: "staff.duty",
    entityType: "user",
    entityId: user.id,
    metadata: { isOnDuty: body.isOnDuty },
  });
  // Task A.6: a counsellor coming on duty picks up waiting cases, most urgent first. Never fails the switch.
  if (body.isOnDuty && user.role === "COUNSELLOR") {
    await allocateWaiting("ON_DUTY").catch((err: unknown) => console.error("[allocation] on-duty allocation failed:", (err as Error)?.name ?? "unknown"));
  }
  // A.7 (§2.3): going off duty hands unopened cases to someone else (or back to the pool). Never fails the switch.
  if (!body.isOnDuty && user.role === "COUNSELLOR") {
    await releaseUnopened(user.id).catch((err: unknown) => console.error("[allocation] releasing unopened cases failed:", (err as Error)?.name ?? "unknown"));
    // Supervisor portal 3.1: the supervisor hears about cases they still hold (opened ones stay with them).
    await tellSupervisorsAboutOpenCases(user.id, "staff.offDutyWithCases").catch(() => undefined);
  }
  return { isOnDuty: body.isOnDuty };
});

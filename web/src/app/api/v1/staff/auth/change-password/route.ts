/**
 * POST /api/v1/staff/auth/change-password (staff accounts, 2 Dec 2026): signed in, including while a password
 * change is required. Verifies the current password, applies the policy, then signs the person out so they sign
 * in again with the new password.
 */
import { signOut } from "@/auth";
import { ChangePasswordRequest } from "@/contracts/staff";
import { changeOwnPassword } from "@/core/auth/recovery";
import { LIMITS } from "@/lib/ratelimit";
import { route } from "@/lib/route";

export const POST = route(
  { auth: "staff", action: "staff.self", allowPasswordChangePending: true, body: ChangePasswordRequest, rateLimit: { limit: LIMITS.login, key: (_req, user) => `pwchange:${user?.id}` } },
  async ({ user, body }) => {
    await changeOwnPassword(user.id, body.currentPassword, body.newPassword);
    await signOut({ redirect: false });
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  },
);

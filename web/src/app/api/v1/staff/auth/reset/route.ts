/**
 * POST /api/v1/staff/auth/reset (staff accounts, 2 Dec 2026): sets a new password with an e-mailed link. The link
 * works once, within 30 minutes; any other case gets the same 400 RESET_LINK_INVALID. Limited per IP.
 */
import { ResetPasswordRequest } from "@/contracts/staff";
import { resetPassword } from "@/core/auth/recovery";
import { LIMITS, clientIp } from "@/lib/ratelimit";
import { route } from "@/lib/route";

export const POST = route(
  { auth: "public", body: ResetPasswordRequest, rateLimit: { limit: LIMITS.login, key: (req) => `reset-ip:${clientIp(req.headers)}` } },
  async ({ body }) => {
    await resetPassword(body.token, body.newPassword);
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  },
);

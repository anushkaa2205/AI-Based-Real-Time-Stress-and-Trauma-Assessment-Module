/**
 * POST /api/v1/staff/auth/forgot (staff accounts, 2 Dec 2026): "forgot password". Always the same 200 reply, sent
 * before any lookup, so the reply and its timing never show whether an account exists. Limited to 5 requests per
 * 15 minutes per IP and per e-mail address; the work (token, e-mail, audit) runs after the reply.
 */
import { after } from "next/server";
import { ForgotPasswordRequest } from "@/contracts/staff";
import { FORGOT_REPLY, requestPasswordReset } from "@/core/auth/recovery";
import { checkRateLimit, clientIp, mongoRateLimitStore, rateKey } from "@/lib/ratelimit";
import { route } from "@/lib/route";

const FORGOT_LIMIT = { limit: 5, windowMs: 15 * 60_000 };

export const POST = route(
  { auth: "public", body: ForgotPasswordRequest, rateLimit: { limit: FORGOT_LIMIT, key: (req) => `forgot-ip:${clientIp(req.headers)}` } },
  async ({ req, body }) => {
    const email = body.email.trim().toLowerCase();
    const ip = clientIp(req.headers);
    after(async () => {
      // Per-address limit: over it, quietly do nothing (the reply is the same either way).
      const r = await checkRateLimit(mongoRateLimitStore, rateKey("route", `forgot-email:${email}`), FORGOT_LIMIT, Date.now());
      if (r.allowed) await requestPasswordReset(email, ip);
    });
    return Response.json(FORGOT_REPLY, { headers: { "cache-control": "no-store" } });
  },
);

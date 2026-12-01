/** POST /api/v1/staff/auth/login (API_CONTRACTS §5.1, task 1.6): e-mail + password creates the staff session. */
import { signIn } from "@/auth";
import { LoginRequest } from "@/contracts/staff";
import { checkPassword } from "@/core/auth/login";
import { ApiError } from "@/lib/problem";
import { LIMITS, clientIp } from "@/lib/ratelimit";
import { route } from "@/lib/route";

export const POST = route(
  {
    auth: "public",
    body: LoginRequest,
    rateLimit: { limit: LIMITS.login, key: (req) => `login-ip:${clientIp(req.headers)}` },
  },
  async ({ body }) => {
    const user = await checkPassword(body.email, body.password);
    if (!user) throw new ApiError("UNAUTHENTICATED", "E-mail or password is not correct");
    await signIn("credentials", { email: body.email, password: body.password, redirect: false });
    return { user: { id: user.id, name: user.name, role: user.role, districtId: user.districtId, stateId: user.stateId } };
  },
);

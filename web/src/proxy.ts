/**
 * Proxy (Next.js 16's name for middleware).
 *
 * Staff pages and the staff API:
 *  - keeps the 15-minute sliding session alive on each request (NFR-SEC-03)
 *  - sends signed-out visitors to /login (an optimistic check only: real
 *    authorisation happens on the server in every page and route handler).
 *
 * Every other page (home, Track your case, the complaint portal at /start, /login, password reset):
 *  - leaving the staff area signs staff out (4 Dec 2026). A signed-in staff member who opens one of these
 *    pages loses the session cookie, so coming back always asks for the password again, whether through
 *    "Staff login", the back button, a bookmark or a typed address. The cookie is also removed from this
 *    request, so the page itself already renders as signed out.
 */
import NextAuth from "next-auth";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { authConfig } from "@/auth.config";

const { auth } = NextAuth(authConfig);

/** Staff pages, including the role addresses (4 Dec 2026) and the old addresses that forward to them. */
const STAFF_PREFIXES = [
  "/staff",
  "/supervisor",
  "/operator",
  "/counsellor",
  "/district",
  "/police",
  "/welfare",
  "/analytics",
  "/admin",
  "/staff-accounts",
  "/approvals",
  "/rota",
  "/my-shifts",
] as const;

/** Pages outside the staff area that still need the session: a new or reset account sets its password here. */
const KEEP_SESSION = new Set(["/change-password"]);

/** Auth.js session cookies: `authjs.session-token`, `__Secure-` on HTTPS, and `.0`, `.1`… when chunked. */
const SESSION_COOKIE = /^(__Secure-)?authjs\.session-token(\.\d+)?$/;

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

export function isStaffPath(path: string): boolean {
  if (path.startsWith("/api/")) return path.startsWith("/api/v1/staff/") && !path.startsWith("/api/v1/staff/auth/");
  return STAFF_PREFIXES.some((p) => under(path, p));
}

/** Pages where a staff session is ended: everything outside the staff area except KEEP_SESSION, and never the API. */
export function endsStaffSession(path: string): boolean {
  return !path.startsWith("/api/") && !isStaffPath(path) && !KEEP_SESSION.has(path);
}

function signOutStaff(req: NextRequest): NextResponse {
  const all = req.cookies.getAll();
  const session = all.filter((c) => SESSION_COOKIE.test(c.name));
  if (session.length === 0) return NextResponse.next();
  // This request: render the page without the session.
  const headers = new Headers(req.headers);
  const kept = all.filter((c) => !SESSION_COOKIE.test(c.name)).map((c) => `${c.name}=${c.value}`);
  if (kept.length) headers.set("cookie", kept.join("; "));
  else headers.delete("cookie");
  const res = NextResponse.next({ request: { headers } });
  // The browser: drop the session cookie.
  for (const c of session) {
    res.cookies.set(c.name, "", { path: "/", maxAge: 0, httpOnly: true, sameSite: "lax", secure: c.name.startsWith("__Secure-") });
  }
  return res;
}

const staffProxy = auth((req) => {
  // Staff accounts: a new or reset account goes to /change-password first (optimistic; pages and APIs also check).
  if (req.auth?.user?.mustChangePassword && !req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.redirect(new URL("/change-password", req.nextUrl.origin));
  }
  if (!req.auth && !req.nextUrl.pathname.startsWith("/api/")) {
    const url = new URL("/login", req.nextUrl.origin);
    url.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}) as unknown as (req: NextRequest, event: NextFetchEvent) => Promise<Response>;

export default function proxy(req: NextRequest, event: NextFetchEvent) {
  const path = req.nextUrl.pathname;
  if (isStaffPath(path)) return staffProxy(req, event);
  if (endsStaffSession(path)) return signOutStaff(req);
  return NextResponse.next();
}

export const config = {
  matcher: [
    // Every page (not Next.js internals, the API, or files such as /icon.svg). Link prefetches are skipped: a
    // prefetch is not a visit, so a staff page prefetching a public link must not sign anyone out. Next.js removes
    // these headers before the proxy runs, so they can only be checked here (docs: skipProxyUrlNormalize).
    {
      source: "/((?!api/|_next/|.*\\.[A-Za-z0-9]+$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    // The staff API (sliding session); its own sign-in routes are left alone.
    "/api/v1/staff/((?!auth/).*)",
  ],
};

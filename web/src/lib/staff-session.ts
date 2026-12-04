/**
 * Loads the signed-in staff member from the database (role, scope and duty
 * are always fresh, so a deactivated account stops working at once).
 * Used by the route helper and by staff pages.
 */
import { sessionEnded } from "./session-cutoff";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/auth";
import type { PolicyUser } from "@/core/policies/rbac";
import { db } from "@/lib/db";
import { canOpen, pageHref, type StaffPageKey } from "@/lib/staff-nav";
import type { Role } from "@/models/enums";
import { User } from "@/models/user";

export interface StaffUser extends PolicyUser {
  /** Profile only (GET /me); no permission uses it since the state roles were removed (4 Dec 2026). */
  stateId: string | null;
  name: string;
  email: string;
  languages: string[];
  isOnDuty: boolean;
  /** A new or reset account must choose its own password before anything else (staff accounts) */
  mustChangePassword: boolean;
}

/**
 * Null when signed out, the session expired, or the account is inactive.
 * Wrapped in React `cache()` so a layout and its page share one session check and one database
 * read per request instead of each doing their own (speed fix, 4 Dec 2026).
 */
export const currentStaff = cache(async function currentStaff(): Promise<StaffUser | null> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  await db();
  const u = await User.findById(id).lean();
  if (!u || !u.isActive) return null;
  // Supervisor portal part 5: a supervisor's force logout ends every session that signed in before it.
  if (sessionEnded(u.sessionsValidAfter ?? null, session.user.signedInAt ?? 0)) return null;
  return {
    id: String(u._id),
    role: u.role as Role,
    districtId: u.districtId ? String(u.districtId) : null,
    stateId: u.stateId ? String(u.stateId) : null,
    isOnDuty: u.isOnDuty ?? false,
    name: u.name,
    email: u.email,
    languages: u.languages ?? [],
    mustChangePassword: u.mustChangePassword === true,
  };
});

/**
 * Page guard: redirect to /login when signed out, 403 when the role may not open the page.
 * `here` (role addresses, 4 Dec 2026): the address being opened; if this role's address for the page is
 * different, they are sent there (a supervisor opening /counsellor lands on /supervisor/cases).
 */
export async function requirePage(page: StaffPageKey, here?: string): Promise<StaffUser> {
  const user = await currentStaff();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");
  if (!canOpen(user.role, page)) forbidden();
  if (here !== undefined && pageHref(page, user.role) !== here) redirect(pageHref(page, user.role));
  return user;
}

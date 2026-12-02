"use client";

/** Sidebar links with icons; marks the current page (aria-current) so staff always know where they are. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UnassignedBadge } from "@/components/staff/unassigned-badge";
import { BarChart3, CalendarClock, ClipboardCheck, FileSearch, Headset, Inbox, LayoutGrid, Map, Settings, Shield, UserCog, type LucideIcon } from "lucide-react";

const ICON: Record<string, LucideIcon> = {
  "/operator": Headset,
  "/counsellor": Inbox,
  "/approvals": ClipboardCheck,
  "/rota": CalendarClock,
  "/staff-accounts": UserCog,
  "/district": Map,
  "/police": Shield,
  "/welfare": LayoutGrid,
  "/analytics": BarChart3,
  "/admin": Settings,
  "/admin/audit": FileSearch,
};

/** `unassignedBadgeOn`: the menu item that shows the unassigned-case count (supervisors only, FR-CASE-02). */
export function StaffNavLinks({ items, unassignedBadgeOn }: { items: readonly { href: string; label: string }[]; unassignedBadgeOn?: string }) {
  const path = usePathname();
  return (
    <ul className="flex flex-row flex-wrap gap-1 md:flex-col">
      {items.map((p) => {
        const active = p.href === "/admin" ? path === "/admin" : path === p.href || path.startsWith(`${p.href}/`);
        const Icon = ICON[p.href] ?? LayoutGrid;
        return (
          <li key={p.href}>
            <Link
              href={p.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm no-underline transition-colors ${
                active ? "bg-white/12 font-semibold text-white" : "text-white/70 hover:bg-white/6 hover:text-white"
              }`}
            >
              <Icon className={`size-4 shrink-0 ${active ? "text-white" : ""}`} aria-hidden />
              {p.label}
              {unassignedBadgeOn === p.href && <UnassignedBadge />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

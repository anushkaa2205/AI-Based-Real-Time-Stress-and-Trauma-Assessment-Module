"use client";

/** Sidebar links with icons; marks the current page (aria-current) so staff always know where they are. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UnassignedBadge } from "@/components/staff/unassigned-badge";
import { BarChart3, CalendarClock, ClipboardCheck, FileSearch, Headset, Inbox, LayoutGrid, Map, Settings, Shield, UserCog, type LucideIcon } from "lucide-react";

/** Icons by page key (role addresses: the same page has a different address per role). */
const ICON: Record<string, LucideIcon> = {
  operator: Headset,
  counsellor: Inbox,
  approvals: ClipboardCheck,
  rota: CalendarClock,
  staffAccounts: UserCog,
  district: Map,
  police: Shield,
  welfare: LayoutGrid,
  analytics: BarChart3,
  admin: Settings,
  audit: FileSearch,
};

/** Pure: the menu item for the current address: the longest address that is the path or a parent of it. */
export function activeHref(items: readonly { href: string }[], path: string): string | null {
  const hits = items.filter((p) => path === p.href || path.startsWith(`${p.href}/`)).map((p) => p.href);
  return hits.sort((a, b) => b.length - a.length)[0] ?? null;
}

/** `unassignedBadgeOn`: the menu item that shows the unassigned-case count (supervisors only, FR-CASE-02). */
export function StaffNavLinks({ items, unassignedBadgeOn }: { items: readonly { key: string; href: string; label: string }[]; unassignedBadgeOn?: string }) {
  const path = usePathname();
  const current = activeHref(items, path);
  return (
    <ul className="flex flex-row flex-wrap gap-1 md:flex-col">
      {items.map((p) => {
        const active = p.href === current;
        const Icon = ICON[p.key] ?? LayoutGrid;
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

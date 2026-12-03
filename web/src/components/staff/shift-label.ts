"use client";

/**
 * Shift type names on staff screens (supervisor portal 3.3). Built-in types nobody renamed use their translated
 * name; renamed and added types use the name the supervisor gave. The list is fetched once per page load.
 */
import { useEffect, useState } from "react";
import type { ShiftTypeView } from "@/core/shifts/shift-types";
import { SHIFTS } from "@/models/enums";

let cached: Promise<ShiftTypeView[] | null> | null = null;

/** Clears the page's copy after a supervisor edits a shift type. */
export function forgetShiftTypes(): void {
  cached = null;
}

function fetchTypes(): Promise<ShiftTypeView[] | null> {
  cached ??= fetch("/api/v1/staff/shifts/types", { cache: "no-store" })
    .then(async (r) => (r.ok ? ((await r.json()) as { items: ShiftTypeView[] }).items : null))
    .catch(() => null);
  return cached;
}

/** The shift types, or null while loading (or if they could not be read: built-in names are used then). */
export function useShiftTypes(enabled = true, version = 0): ShiftTypeView[] | null {
  const [types, setTypes] = useState<ShiftTypeView[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void fetchTypes().then((t) => live && setTypes(t));
    return () => {
      live = false;
    };
  }, [enabled, version]);
  return types;
}

/** Pure: the name to show for a shift key. `builtInName` translates "MORNING" etc. */
export function shiftLabel(key: string, types: readonly ShiftTypeView[] | null, builtInName: (key: string) => string): string {
  const t = types?.find((x) => x.key === key);
  if (t?.name) return t.name;
  if (key === "EXTRA" || (SHIFTS as readonly string[]).includes(key)) return builtInName(key);
  return key;
}

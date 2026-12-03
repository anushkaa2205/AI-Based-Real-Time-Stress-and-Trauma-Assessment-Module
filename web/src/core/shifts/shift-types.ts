/**
 * Shift types (supervisor portal 3.3, 3 Dec 2026): create, edit and archive the shifts staff are rostered on.
 * Built-in defaults (06:00–14:30, 14:00–22:30, 22:00–06:30) apply until a supervisor edits them; a saved document
 * with the same key overrides them. Every rota calculation reads the times through `shiftTimes()` (cached for a
 * minute), so the on-duty check, allocation and coverage always agree. All times are India time (IST).
 */
import { record } from "@/core/audit/record";
import { ApiError } from "@/lib/problem";
import { SHIFTS, SHIFT_KEY_PATTERN, type Shift } from "@/models/enums";
import { ShiftType } from "@/models/shift-type";
import { SHIFT_TIMES, type ShiftTimes } from "./times";

export interface ShiftTypeView {
  key: Shift;
  /** null for a built-in type nobody renamed: the screen shows its translated name */
  name: string | null;
  start: string;
  end: string;
  crossesMidnight: boolean;
  isArchived: boolean;
  builtIn: boolean;
}

const MIN_LENGTH_MIN = 60;
const MAX_LENGTH_MIN = 16 * 60;

/** Pure: "HH:MM" → minutes after midnight, or null. */
export function parseHHMM(s: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function hhmm(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Pure: a start and end time → stored minutes. An end at or before the start is the next day (overnight). */
export function toTimes(start: string, end: string): { startMin: number; endMin: number } {
  const s = parseHHMM(start);
  const e = parseHHMM(end);
  if (s === null || e === null) throw new ApiError("VALIDATION_FAILED", "Times must be written HH:MM (24-hour, India time)");
  const endMin = e <= s ? e + 1440 : e;
  const length = endMin - s;
  if (length < MIN_LENGTH_MIN || length > MAX_LENGTH_MIN) throw new ApiError("VALIDATION_FAILED", "A shift must last between 1 and 16 hours");
  return { startMin: s, endMin };
}

/** Pure: a key from a name ("Late evening" → "LATE_EVENING"). */
export function keyFromName(name: string): Shift {
  const key = name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "S_$1").slice(0, 24);
  if (!SHIFT_KEY_PATTERN.test(key)) throw new ApiError("VALIDATION_FAILED", "Give the shift a name with letters");
  return key;
}

interface StoredType {
  key: string;
  label: string;
  startMin: number;
  endMin: number;
  isArchived?: boolean;
}

/** Pure: built-in defaults merged with saved edits. `times` includes archived types (existing rotas still use them). */
export function mergeTypes(stored: readonly StoredType[]): { times: ShiftTimes; list: ShiftTypeView[] } {
  const byKey = new Map(stored.map((s) => [s.key, s]));
  const times: ShiftTimes = {};
  const list: ShiftTypeView[] = [];
  for (const key of SHIFTS) {
    const s = byKey.get(key);
    const t = s ? { startMin: s.startMin, endMin: s.endMin } : SHIFT_TIMES[key]!;
    times[key] = t;
    list.push({ key, name: s?.label ?? null, start: hhmm(t.startMin), end: hhmm(t.endMin), crossesMidnight: t.endMin > 1440, isArchived: s?.isArchived === true, builtIn: true });
  }
  for (const s of stored) {
    if ((SHIFTS as readonly string[]).includes(s.key)) continue;
    times[s.key] = { startMin: s.startMin, endMin: s.endMin };
    list.push({ key: s.key, name: s.label, start: hhmm(s.startMin), end: hhmm(s.endMin), crossesMidnight: s.endMin > 1440, isArchived: s.isArchived === true, builtIn: false });
  }
  list.sort((a, b) => Number(a.isArchived) - Number(b.isArchived) || times[a.key]!.startMin - times[b.key]!.startMin);
  return { times, list };
}

const TTL_MS = 60_000;
const g = globalThis as unknown as { _shiftTypes?: { value: ReturnType<typeof mergeTypes>; at: number } };

async function loadTypes(): Promise<ReturnType<typeof mergeTypes>> {
  const hit = g._shiftTypes;
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const stored = await ShiftType.find().select("key label startMin endMin isArchived").lean();
  const value = mergeTypes(stored as StoredType[]);
  g._shiftTypes = { value, at: Date.now() };
  return value;
}

export function clearShiftTypeCache(): void {
  g._shiftTypes = undefined;
}

/** The current times of every shift type (archived ones too). */
export async function shiftTimes(): Promise<ShiftTimes> {
  return (await loadTypes()).times;
}

export async function listShiftTypes(): Promise<ShiftTypeView[]> {
  return (await loadTypes()).list;
}

/** For a new pattern or rota change: the shift must exist and not be archived. */
export async function assertUsableShift(key: Shift): Promise<void> {
  const t = (await loadTypes()).list.find((x) => x.key === key);
  if (!t) throw new ApiError("VALIDATION_FAILED", `Unknown shift ${key}`);
  if (t.isArchived) throw new ApiError("VALIDATION_FAILED", `The shift ${key} is archived`);
}

export async function createShiftType(actorId: string, body: { name: string; start: string; end: string }): Promise<ShiftTypeView> {
  const key = keyFromName(body.name);
  if ((SHIFTS as readonly string[]).includes(key) || (await ShiftType.exists({ key }))) throw new ApiError("VALIDATION_FAILED", "A shift with this name already exists");
  const t = toTimes(body.start, body.end);
  await ShiftType.create({ key, label: body.name.trim(), ...t, updatedById: actorId });
  clearShiftTypeCache();
  await record({ actorType: "USER", actorId, action: "shift.type.create", entityType: "shiftType", entityId: key, metadata: { start: body.start, end: body.end } });
  return (await listShiftTypes()).find((x) => x.key === key)!;
}

export async function updateShiftType(actorId: string, key: Shift, body: { name?: string; start?: string; end?: string; isArchived?: boolean }): Promise<ShiftTypeView> {
  const current = (await loadTypes()).list.find((x) => x.key === key);
  if (!current) throw new ApiError("NOT_FOUND");
  const times = await shiftTimes();
  const t = body.start !== undefined || body.end !== undefined ? toTimes(body.start ?? current.start, body.end ?? current.end) : times[key]!;
  if (body.isArchived === true) {
    const active = (await loadTypes()).list.filter((x) => !x.isArchived && x.key !== key);
    if (!active.length) throw new ApiError("VALIDATION_FAILED", "At least one shift type must stay active");
  }
  await ShiftType.updateOne(
    { key },
    { $set: { key, label: (body.name ?? current.name ?? key).trim(), startMin: t.startMin, endMin: t.endMin, isArchived: body.isArchived ?? current.isArchived, updatedById: actorId } },
    { upsert: true },
  );
  clearShiftTypeCache();
  await record({ actorType: "USER", actorId, action: "shift.type.update", entityType: "shiftType", entityId: key, metadata: { start: hhmm(t.startMin), end: hhmm(t.endMin), isArchived: body.isArchived ?? current.isArchived } });
  return (await listShiftTypes()).find((x) => x.key === key)!;
}

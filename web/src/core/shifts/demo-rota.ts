/**
 * The demo rota (task A.9, AL-D12, FR-CASE-02; docs/hasini_allocation.md §10 A.9). Pure data and helpers.
 * Two counsellors per shift, together covering all five languages in every shift; one operator and one
 * supervisor per shift; everyone works all week. Synthetic staff only (rule 11).
 */
import { SHIFTS, type Role, type Shift } from "@/models/enums";

export interface DemoRotaSlot {
  role: Role;
  /** 1 = the account the main seed already creates for that role; 2, 3 … are extra demo accounts */
  n: number;
  shift: Shift;
  languages: readonly string[];
}

export const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6] as const;

export const DEMO_ROTA: readonly DemoRotaSlot[] = [
  { role: "COUNSELLOR", n: 1, shift: "MORNING", languages: ["en", "hi", "mr"] },
  { role: "COUNSELLOR", n: 2, shift: "MORNING", languages: ["en", "ta", "bn"] },
  { role: "COUNSELLOR", n: 3, shift: "EVENING", languages: ["en", "hi", "ta"] },
  { role: "COUNSELLOR", n: 4, shift: "EVENING", languages: ["hi", "mr", "bn"] },
  { role: "COUNSELLOR", n: 5, shift: "NIGHT", languages: ["en", "hi", "bn"] },
  { role: "COUNSELLOR", n: 6, shift: "NIGHT", languages: ["hi", "mr", "ta"] },
  { role: "OPERATOR", n: 1, shift: "MORNING", languages: ["en", "hi"] },
  { role: "OPERATOR", n: 2, shift: "EVENING", languages: ["en", "hi"] },
  { role: "OPERATOR", n: 3, shift: "NIGHT", languages: ["en", "hi"] },
  { role: "NHAA_SUPERVISOR", n: 1, shift: "MORNING", languages: ["en", "hi"] },
  { role: "NHAA_SUPERVISOR", n: 2, shift: "EVENING", languages: ["en", "hi"] },
  { role: "NHAA_SUPERVISOR", n: 3, shift: "NIGHT", languages: ["en", "hi"] },
];

/** The demo e-mail for slot n of a role, on the same domain as the main seed's accounts. n = 1 is the main seed's own. */
export function demoEmail(role: Role, n: number, domain: string): string {
  const slug = role.toLowerCase().replace(/_/g, "-");
  return n === 1 ? `${slug}@${domain}` : `${slug}-${n}@${domain}`;
}

/**
 * For a shared database (shifts only, no new accounts): give existing people who have no pattern a shift,
 * spreading each role over Morning → Evening → Night in turn. Returns one pattern per person.
 */
export function rotaForExisting(people: readonly { id: string; role: Role }[]): { id: string; shift: Shift }[] {
  const next = new Map<Role, number>();
  return people.map((p) => {
    const i = next.get(p.role) ?? 0;
    next.set(p.role, i + 1);
    return { id: p.id, shift: SHIFTS[i % SHIFTS.length]! };
  });
}

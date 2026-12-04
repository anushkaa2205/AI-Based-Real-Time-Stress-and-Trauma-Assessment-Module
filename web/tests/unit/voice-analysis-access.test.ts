/**
 * Voice and emotion analysis section (Hasini, 4 Dec 2026): who may read the data behind it.
 * Police and welfare see referrals only (CLAUDE.md rule 8): the voice, emotion, indicator and case endpoints
 * answer 403 for them, checked on the server before anything is loaded. District and state officers get the
 * reduced case view, which carries no scoring settings and no dimensions. Sign-in and database are mocked.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import type { StaffUser } from "@/lib/staff-session";

const state = vi.hoisted(() => ({ user: null as StaffUser | null }));
vi.mock("@/lib/staff-session", () => ({ currentStaff: async () => state.user }));
vi.mock("@/lib/db", () => ({ db: async () => undefined }));
vi.mock("@/lib/ratelimit", async (orig) => ({ ...(await orig<typeof import("@/lib/ratelimit")>()), mongoRateLimitStore: { hit: async () => 1 } }));

const ID = "c".repeat(24);
const staff = (role: StaffUser["role"]): StaffUser => ({
  id: "0123456789abcdef01234567",
  role,
  districtId: "d".repeat(24),
  stateId: "e".repeat(24),
  isOnDuty: true,
  name: "Test User",
  email: "t@example.org",
  languages: ["en"],
  mustChangePassword: false,
});
const get = (path: string) => new NextRequest(`http://localhost:3000/api/v1/staff/${path}`, { headers: { host: "localhost:3000" } });
type Handler = (r: NextRequest, seg: { params: Promise<Record<string, string>> }) => Promise<Response>;

const ENDPOINTS: [string, () => Promise<{ GET: Handler }>][] = [
  ["interactions/{id}/voice", () => import("@/app/api/v1/staff/interactions/[id]/voice/route") as Promise<{ GET: Handler }>],
  ["interactions/{id}/emotions", () => import("@/app/api/v1/staff/interactions/[id]/emotions/route") as Promise<{ GET: Handler }>],
  ["interactions/{id}/indicators", () => import("@/app/api/v1/staff/interactions/[id]/indicators/route") as Promise<{ GET: Handler }>],
  ["cases/{id}", () => import("@/app/api/v1/staff/cases/[id]/route") as Promise<{ GET: Handler }>],
];

describe("police and welfare never get voice or emotion data", () => {
  for (const [path, load] of ENDPOINTS) {
    it(path, { timeout: 60_000 }, async () => {
      const { GET } = await load();
      for (const role of ["POLICE_LIAISON", "WELFARE_OFFICER"] as const) {
        state.user = staff(role);
        const res = await GET(get(path.replace("{id}", ID)), { params: Promise.resolve({ id: ID }) });
        expect(res.status, `${role} ${path}`).toBe(403);
        expect(await res.text(), `${role} ${path}`).not.toMatch(/pitch|jitter|dimension|svi/i);
      }
    });
  }

  it("the voice endpoint keeps the transcript permission", async () => {
    const src = readFileSync(resolve(__dirname, "../../src/app/api/v1/staff/interactions/[id]/voice/route.ts"), "utf8");
    expect(src).toMatch(/action: "case\.transcript\.read"/);
    expect(src).toMatch(/authorize\("case\.transcript\.read", resource\)/);
  });
});

describe("the reduced case view has no scoring settings", () => {
  it("district officers get band and SVI only", async () => {
    const { serializeCaseDetail } = await import("@/core/policies/serializers");
    const full = {
      id: ID,
      docketNumber: "NHAA-2026-000001",
      status: "UNDER_REVIEW",
      band: "HIGH",
      svi: 60,
      overrideLockedBand: null,
      consent: { textAnalysis: true, voiceAnalysis: true, shareWithCounsellor: true, followUpContact: false },
      interactions: [],
      latestAssessment: null,
      recommendations: [],
      openAlerts: [],
      bandOverrides: [],
      assignedTo: null,
      scoring: { version: 1, dimensionWeights: { FEAR_ANXIETY: 0.12 }, bandThresholds: { moderate: 30, high: 55, critical: 75 } },
    } as Parameters<typeof serializeCaseDetail>[1];
    const resource = { districtId: "d".repeat(24), stateId: "e".repeat(24) };
    const reduced = serializeCaseDetail({ id: "u1", role: "DISTRICT_OFFICER", districtId: "d".repeat(24) }, full, resource);
    expect(reduced.scoring).toBeUndefined();
    const sup = serializeCaseDetail({ id: "u1", role: "NHAA_SUPERVISOR" }, full, resource);
    expect(sup.scoring?.bandThresholds.high).toBe(55);
  });
});

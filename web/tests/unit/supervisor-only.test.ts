/**
 * Supervisor portal part 8 (Hasini, 4 Dec 2026), prompt section 5:
 * - "Non-supervisors get 403 on all supervisor APIs": every handler of every supervisor endpoint is called for real
 *   (sign-in and database mocked) as a counsellor, an operator and a police liaison, and must answer 403.
 * - "The audit log has no update or delete path": no API route can change or remove an audit entry, and no code
 *   calls anything on the audit collection but reads and inserts.
 * The other section 5 tests are in supervisor-portal.test.ts, shift-service.test.ts and allocation-choose.test.ts.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import type { StaffUser } from "@/lib/staff-session";

const state = vi.hoisted(() => ({ user: null as StaffUser | null }));
vi.mock("@/lib/staff-session", () => ({ currentStaff: async () => state.user }));
vi.mock("@/lib/db", () => ({ db: async () => undefined }));
vi.mock("@/lib/ratelimit", async (orig) => ({ ...(await orig<typeof import("@/lib/ratelimit")>()), mongoRateLimitStore: { hit: async () => 1 } }));

const SRC = resolve(__dirname, "../../src");
const API = join(SRC, "app/api");

function filesUnder(dir: string, match: (f: string) => boolean): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? filesUnder(p, match) : match(f) ? [p] : [];
  });
}
const rel = (p: string) => relative(API, p).replace(/\\/g, "/");

/** The supervisor portal's endpoints: supervisor home, rota, staff accounts, administration and case oversight. */
const SUPERVISOR_API = [
  /^v1\/staff\/supervisor\//,
  /^v1\/staff\/shifts\//,
  /^v1\/staff\/admin\//,
  /^v1\/staff\/cases\/unassigned\//,
  /^v1\/staff\/cases\/\[id\]\/(assign|oversight|escalate-police)\//,
];
const routes = filesUnder(API, (f) => f === "route.ts")
  .map((p) => ({ path: rel(p), file: p }))
  .filter((r) => SUPERVISOR_API.some((re) => re.test(r.path)));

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
const ID = "c".repeat(24);
const req = (method: string, path: string) =>
  new NextRequest(`http://localhost:3000/api/${path.replace(/\/route\.ts$/, "").replace(/\[\w+\]/g, ID)}`, {
    method,
    headers: { host: "localhost:3000", origin: "http://localhost:3000", "content-type": "application/json" },
    body: method === "GET" || method === "DELETE" ? undefined : "{}",
  });
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
/** Reads under a supervisor path that shift workers need too, and why. Police are still refused. */
const SHARED_READS: Record<string, string> = {
  "v1/staff/shifts/types/route.ts GET": "counsellors and operators read the shift names for My shifts; only supervisors change them",
};
type Handler = (r: NextRequest, seg: { params: Promise<Record<string, string>> }) => Promise<Response>;

describe("non-supervisors get 403 on all supervisor APIs (prompt section 5)", () => {
  it("found the supervisor endpoints", () => {
    expect(routes.length).toBeGreaterThanOrEqual(20);
    expect(routes.map((r) => r.path)).toEqual(expect.arrayContaining(["v1/staff/supervisor/dashboard/route.ts", "v1/staff/supervisor/reports/route.ts", "v1/staff/shifts/swap/route.ts", "v1/staff/cases/[id]/escalate-police/route.ts"]));
  });

  for (const r of routes) {
    it(r.path, { timeout: 60_000 }, async () => {
      const mod = (await import(/* @vite-ignore */ r.file)) as Partial<Record<(typeof METHODS)[number], Handler>>;
      const handlers = METHODS.filter((m) => typeof mod[m] === "function");
      expect(handlers.length).toBeGreaterThan(0);
      for (const role of ["COUNSELLOR", "OPERATOR", "POLICE_LIAISON"] as const) {
        state.user = staff(role);
        for (const m of handlers) {
          if (role !== "POLICE_LIAISON" && SHARED_READS[`${r.path} ${m}`]) continue;
          const res = await mod[m]!(req(m, r.path), { params: Promise.resolve({ id: ID }) });
          expect(res.status, `${role} ${m}`).toBe(403);
        }
      }
    });
  }
});

describe("the audit log has no update or delete path (prompt section 5)", () => {
  const code = filesUnder(SRC, (f) => /\.(ts|tsx)$/.test(f)).map((p) => ({ path: relative(SRC, p).replace(/\\/g, "/"), src: readFileSync(p, "utf8") }));

  it("the audit endpoints only read", () => {
    const audit = filesUnder(join(API, "v1/staff/admin/audit"), (f) => f === "route.ts");
    expect(audit.length).toBeGreaterThan(0);
    for (const f of audit) expect(readFileSync(f, "utf8"), rel(f)).not.toMatch(/export const (POST|PUT|PATCH|DELETE)\b/);
  });

  it("no code calls anything on the audit collection except reads and inserts", () => {
    const ALLOWED = new Set(["find", "findOne", "findById", "aggregate", "countDocuments", "exists", "create", "insertMany", "insertOne"]);
    const calls = code.flatMap((f) => [...f.src.matchAll(/AuditLog(?:\.collection)?\.(\w+)\(/g)].map((m) => ({ file: f.path, method: m[1]! })));
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) expect(ALLOWED.has(c.method), `${c.file}: AuditLog.${c.method}`).toBe(true);
    // Nor through the raw collection name.
    for (const f of code) if (f.path !== "models/audit-log.ts") expect(f.src, f.path).not.toMatch(/["']audit_logs["']/);
  });

  it("no audit entry is ever saved twice (entries are created, never loaded and saved)", () => {
    const record = code.find((f) => f.path === "core/audit/record.ts")!.src;
    expect(record).not.toMatch(/\.save\(/);
  });
});

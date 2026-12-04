/** Leaving the staff area signs staff out (src/proxy.ts, 4 Dec 2026). */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { NextRequest, type NextFetchEvent } from "next/server";
import { describe, expect, it } from "vitest";
import proxy, { endsStaffSession, isStaffPath } from "@/proxy";
import { STAFF_PAGES, type StaffPage } from "@/lib/staff-nav";

const ORIGIN = "http://localhost:3000";
const event = {} as NextFetchEvent;

function get(path: string, cookie?: string): NextRequest {
  return new NextRequest(`${ORIGIN}${path}`, { headers: cookie ? { cookie } : {} });
}

describe("which addresses are the staff area", () => {
  it("counts every staff page folder as staff, so opening one never signs anyone out", () => {
    const dir = join(__dirname, "../../src/app/(staff)");
    const folders = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith("_") && !d.name.startsWith("("));
    expect(folders.length).toBeGreaterThan(5);
    for (const f of folders) {
      expect(isStaffPath(`/${f.name}`), f.name).toBe(true);
      expect(endsStaffSession(`/${f.name}`), f.name).toBe(false);
    }
  });

  it("counts every menu address of every role as staff", () => {
    for (const page of Object.values(STAFF_PAGES) as StaffPage[]) {
      for (const href of [page.href, ...Object.values(page.byRole ?? {})]) expect(isStaffPath(href), href).toBe(true);
    }
  });

  it("ends the session on the public pages, the complaint portal and the sign-in pages", () => {
    for (const path of ["/", "/track", "/track/NHAA-2026-MH-004512", "/start", "/start/speak", "/login", "/forgot-password", "/reset-password"]) {
      expect(endsStaffSession(path), path).toBe(true);
    }
  });

  it("keeps the session where a new account sets its password, and never touches the API", () => {
    expect(endsStaffSession("/change-password")).toBe(false);
    for (const path of ["/api/portal/interactions", "/api/auth/session", "/api/v1/staff/auth/login", "/api/v1/staff/cases"]) {
      expect(endsStaffSession(path), path).toBe(false);
    }
  });

  it("does not mistake a public address that only starts like a staff one", () => {
    expect(isStaffPath("/staffing-info")).toBe(false);
    expect(isStaffPath("/administration")).toBe(false);
  });

  it("treats the staff API as staff, except its own sign-in routes", () => {
    expect(isStaffPath("/api/v1/staff/cases")).toBe(true);
    expect(isStaffPath("/api/v1/staff/auth/login")).toBe(false);
    expect(isStaffPath("/api/portal/track")).toBe(false);
  });
});

describe("opening a public page while signed in", () => {
  it("removes the session cookie from the browser and from this request", async () => {
    const res = await proxy(get("/", "NEXT_LOCALE=hi; authjs.session-token=abc"), event);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/authjs\.session-token=;/);
    expect(setCookie).toMatch(/Max-Age=0/i);
    // The page renders without the session but keeps other cookies (the language).
    expect(res.headers.get("x-middleware-request-cookie")).toBe("NEXT_LOCALE=hi");
  });

  it("removes the HTTPS cookie and its chunks too", async () => {
    const res = await proxy(get("/login", "__Secure-authjs.session-token.0=a; __Secure-authjs.session-token.1=b"), event);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/__Secure-authjs\.session-token\.0=;/);
    expect(setCookie).toMatch(/__Secure-authjs\.session-token\.1=;/);
    expect(setCookie).toMatch(/Secure/);
  });

  it("changes nothing for a visitor who is not signed in", async () => {
    const res = await proxy(get("/start", "NEXT_LOCALE=en"), event);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("x-middleware-request-cookie")).toBeNull();
  });

  it("keeps the session on /change-password", async () => {
    const res = await proxy(get("/change-password", "authjs.session-token=abc"), event);
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});

describe("opening a staff page while signed out", () => {
  it("is sent to the sign-in page", async () => {
    const res = await proxy(get("/supervisor/cases"), event);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/login?next=%2Fsupervisor%2Fcases`);
  });
});

# Anushka's updates

Only Anushka (or her Claude) edits this file. Hasini (and her Claude) read it after every pull, before changing any file. Hasini's log is `docs/hasini_updates.md`. Newest entry at the bottom.

Entry format:

```markdown
## YYYY-MM-DD · task · short title
- **Did:** what was built or changed
- **Decided:** decisions taken (and doubts answered)
- **Files:** files created or changed
- **Hasini should know:** anything that affects her work or files
- **Next:** what comes next
```

---

## 2026-11-19 · Setup · Update logs and Hasini's plan
- **Did:** added the "Team update logs" rule to `CLAUDE.md`; created this log; wrote `docs/hasini_portals.md` (staff portals, live case tracking, sample cases, branch and conflict rules) for Hasini.
- **Decided:** each person edits only their own update log; pull before every push; on any merge conflict, abort and ask Anushka.
- **Files:** `CLAUDE.md`, `docs/anushka_updates.md` (new), `docs/hasini_portals.md` (new)
- **Hasini should know:** start with task H.0 in the plan; the doubts in its section 8 need Anushka's answers before H.2.
- **Next:** answer the section 8 doubts.

## 2026-11-19 · Reframe · Nivara is an integrated portal
- **Did:** removed every use of the old "presentation layer" wording from code, text and docs. Renamed `/api/…` relay to `/api/portal/*`, `core/portal/`, `contracts/portal.ts`, `PORTAL_ENABLED`, `PORTAL_API_KEY`, stored flag `isPortal`, permission `portal.takeover`, analytics filter `portal=include|exclude|only`, seeded staff `@staff.nivara.test` ("Nivara Counsellor" …), seed files `staff-credentials.txt` and `integration-api-key.txt`. Removed the staff-screen source tag, the footer and journey notices, and the old URL redirects. Added `npm run db:migrate-portal-names`.
- **Decided:** Nivara is one working integrated portal (public portal + staff portals) with the module plugged in; the module still runs on its own with the portal switched off. I work on branch `anushka` and merge into `master` every night.
- **Files:** most of `web/src`, `web/tests`, `web/scripts`, `web/messages/*.json`, every doc, `CLAUDE.md`.
- **Hasini should know:** create your branch only after tonight's merge. In your plan the old source tag is gone, so the Sample pill is a new component (`components/staff/sample-tag.tsx`). Use `isPortal`, `PORTAL_*`, `/api/portal/track`.
- **Next:** on the deployment: rename the two Vercel variables, run `npm run db:migrate-portal-names`, then `npm run db:indexes` and `npm run seed`.

## 2026-11-20 · UI · Themed language dropdown and README
- **Did:** replaced the native `<select>` in the language switcher with a Base UI Select styled in the Nivara theme (petrol panel with a marigold tick on the public header; white panel with a petrol tick on paper pages and staff screens). Each option shows the language in its own script and its code. Keyboard and screen-reader behaviour stay the same. Rewrote the root `README.md` for Nivara and replaced the boilerplate `web/README.md`.
- **Decided:** these two commits go straight on `master` (after fast-forwarding `master` to `anushka`).
- **Files:** `web/src/components/ui/language-switcher.tsx`, `web/src/components/public/mobile-menu.tsx`, `web/tests/e2e/portal.spec.ts`, `README.md`, `web/README.md`
- **Hasini should know:** the switcher is no longer a `<select>`: in Playwright, click `language-switcher` and then `language-option-<code>` instead of `selectOption`.
- **Next:** push `master`.

## 2026-11-20 · CI · Two long lines in the analysis-service text test
- **Did:** wrapped the docstring and the request body in `test_previous_question_is_context_only` so `ruff check` passes (E501, over 100 characters). CI had failed on every branch at this step. No change to what the test checks.
- **Decided:** nothing new.
- **Files:** `analysis-service/tests/test_text.py`
- **Hasini should know:** the red CI on your branch came from this file, not from your work; it clears once you take `master` after the next merge.
- **Next:** check that CI passes (pytest was not run locally: no Python 3.12 environment on this laptop).

## 2026-12-01 · Fix · Supervisor sign-in: authenticator code rejected (401)
- **Did:** traced the TOTP flow. The code was already right: the secret is made once by `npm run seed` (kept between runs), saved encrypted in `totpSecretEnc`, and `/api/v1/staff/auth/totp` decrypts that same field for the signed-in user and allows ±1 time step (otplib `epochTolerance: 30`). Added `npm run totp -- check|reset [email]` (`web/scripts/reset-totp.ts`): `check` says whether the stored secret decrypts with this `.env.local`; `reset` gives one user a new secret and writes the link to `.seed-output/totp-<email>.txt`, leaving every password and every other user's secret alone (unlike `seed --reset-totp`).
- **Decided:** no change to the sign-in code. The 401 comes from either an old authenticator link or a server whose `ENCRYPTION_KEYS` differ from the ones that encrypted the secret (a decrypt failure shows up as the same 401).
- **Files:** `web/scripts/reset-totp.ts` (new), `web/package.json`, `docs/anushka_updates.md`
- **Hasini should know:** use the same `ENCRYPTION_KEYS` and `ENCRYPTION_ACTIVE_KEY` as Anushka's `.env.local`; the authenticator entry should read "Nivara: nhaa-supervisor@staff.nivara.test" (an "NHAA Assist" or `demo.nhaa.test` entry is an old link). Re-scan the new link Anushka sends privately.
- **Next:** Anushka runs `npm run totp -- check`, then `reset`, and sends Hasini the new link privately.
- **Superseded (2026-12-02):** `web/scripts/reset-totp.ts` and the `totp` npm script were never committed: Hasini's branch removes the authenticator step (merged on 2026-12-02), so there is nothing left to check or reset.

## 2026-12-02 · UI · Landing page for complainants
- **Did:** rebuilt the public header, home page and footer. Header: a sticky help strip (14566, 112, language, Quick exit) above a main navbar (How it works, Questions, Track your complaint, Staff login, Register a complaint). Home: hero with Register a complaint and a docket card (track field plus the five statuses, same words as the tracking page), how it works, your privacy and safety, six questions, an urgent-help band. Footer: links for complainants and the numbers to call. New text in all five languages (non-English are drafts, already covered by the `public.*` row in `TRANSLATION_REVIEW.md`).
- **Decided:** the landing page is for complainants only. Staff login stays on the navbar. The engine diagram is dropped entirely (not moved to another page). The "who sees what" role list is replaced by four plain privacy points. Tracking by docket ID without signing in stays. The SIH26093 credit and the footer link to `/api/docs` come off (the API docs themselves stay). Complainant accounts are still undecided, so there is no complainant Sign in yet; Register a complaint opens `/start`. The nav link now reads "Track your complaint".
- **Files:** `web/src/app/(public)/page.tsx`, `web/src/components/public/site-nav.tsx`, `web/src/components/public/mobile-menu.tsx`, `web/src/components/public/site-footer.tsx`, `web/messages/{en,hi,mr,ta,bn}.json`, `docs/NIVARA_FLOW_AND_UI_PLAN.md` (§6.1, §6.2)
- **Hasini should know:** the public header is now two rows; the help strip is `data-testid="help-strip"`, the navbar's register button `nav-register`. `call-helpline` and `call-emergency` moved into the strip. `public.home.*` keys were replaced (old `label`, `start`, `role*`, `engine*`, `source*`, `track*` keys are gone) and `public.footer.*` now has `tagline`, `colUse`, `colHelp`, `colNow`, `privacy`.
- **Next:** the info pages (About, How it works, FAQs, Your rights, Privacy, Contact), then point the navbar and footer links at them.

## 2026-12-02 · Merge · hasini/portals-tracking into master (allocation, shifts, TOTP removed)
- **Did:** merged `hasini/portals-tracking` (up to `e634931`) into `anushka` and fast-forwarded `master`. It brings: automatic case allocation and staff shifts (A.0–A.11: counsellors see only their own cases, supervisors assign, the rota page, the every-minute `shift.sweep` job); allocation limits in `scoring_configs.allocationPolicy`; `cases.autoAssign` (a case kept for a supervisor); the live waiting-case notice for supervisors (`allocation.unassigned`); the "Unassigned cases" list, Assign buttons and count badge for supervisors (`GET /api/v1/staff/cases/unassigned`); staff sign-in with e-mail + password only (TOTP removed, Hasini's decision).
- **Conflicts (3, all TOTP removal vs the demo → Nivara rename `fc4e092`):** (1) `web/src/core/auth/totp.ts` modify/delete: kept the deletion. (2) `web/scripts/seed.ts`: kept the staff wording, `staff.nivara.test`, `STAFF_NAMES` and `staff-credentials.txt`; no TOTP code is left (git had already merged the code; only the header comment conflicted); Hasini's `seedShifts` call stays after `seedUsers(home)`. (3) `web/tests/e2e/helpers.ts`: kept `portalUser` / `PortalUser`; no `otplib`, `totpSecret` or second sign-in step; the hint is `Run: npm run seed`; Hasini's `assignToDemoCounsellor` and `releaseDemoAssignments` stay. After the merge, `demoUser` → `portalUser` in `helpers.ts`, `allocation.spec.ts` and `unassigned.spec.ts` (name only, no behaviour change).
- **Checked:** `npm run typecheck`, `lint`, `i18n:check` and `npm test` pass (1015 unit tests). Hasini's branch alone runs 1017 here; the two not in the merge (`portal.test` "sends the old demo URLs to /start", `staff-nav` "lists no demo page") were already removed on master by `fc4e092`; every other test is present, the demo ones under their portal names. No test skipped or deleted. Not run: `npm run e2e`, `npm run seed` (shared database).
- **Decided:** nothing new; the conflict resolution follows Hasini's merge note of 1 Dec.
- **Files:** merge commit; `web/src/core/auth/totp.ts` (deleted), `web/scripts/seed.ts`, `web/tests/e2e/helpers.ts`, `web/tests/e2e/allocation.spec.ts`, `web/tests/e2e/unassigned.spec.ts`, `docs/anushka_updates.md`
- **Hasini should know:** use `portalUser` (not `demoUser`) in new e2e code. Run `npm install` after pulling (`otplib` is gone) and restart the dev server (Case, User and ScoringConfig models changed). The public header and home page were rebuilt today (entry above).
- **Next (Anushka):** (1) spec docs still describe TOTP: REQUIREMENTS NFR-SEC-02, ARCHITECTURE.md (auth component, security and stack tables), CLAUDE.md (tech stack), IMPLEMENTATION_PLAN 1.6 and P.10, API_CONTRACTS §5.1 (`/auth/login` returns `{ user }`; `/auth/totp` and `TOTP_REQUIRED` gone), `totpSecretEnc` in DATABASE.md and docs/models.ts. (2) Add Hasini's endpoints and events to API_CONTRACTS §4 (permission matrix), §7 (`allocation.unassigned`, `private-user-{id}`) and §9 (`OFF_SHIFT`, `EXTEND_NOT_ALLOWED`, `SHIFT_CONFLICT`); her §5.1a–§5.1c describe them. (3) About 607 old open demo cases on the shared database have no counsellor; the sweep keeps giving them to whoever is on duty (5 each at most); decide whether to close that backlog. (4) Decide whether the Critical-alert beep stays (doubt D4); everything Hasini added is silent.

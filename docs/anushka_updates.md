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

## 2026-12-02 · UI · Landing page restyled after the reference design
- **Did:** restyled the public header and home page to the layout of my reference design, in the existing Nivara palette (no new colours). Light top bar (wordmark, 14566, 112, Quick exit; sticky), floating rounded navbar (Home, How it works, Questions, Track your complaint, language, Staff login), light hero with a large "Nivara" title, the headline, Register a complaint + How it works buttons, an arched sunrise artwork (`hero-art.tsx`, SVG) and a strip of four facts; the track section now sits below the hero.
- **Decided:** keep Nivara's own palette and branding; do not copy the reference's government emblem, ministry names, NHAA logo, "government initiative" badge or "AI Assessment" wording. No Register button on the desktop navbar (it is in the hero; phones still get it in the menu).
- **Files:** `web/src/components/public/site-nav.tsx`, `mobile-menu.tsx`, `hero-art.tsx` (new), `web/src/app/(public)/page.tsx`, `web/messages/{en,hi,mr,ta,bn}.json` (`public.nav.homeLink`, `public.home.feat*`; `factSkip` removed), `docs/NIVARA_FLOW_AND_UI_PLAN.md` (§6.1, §6.2)
- **Hasini should know:** the header is light on every public page now (no dark variant on `/`). Test IDs are unchanged (`help-strip`, `call-helpline`, `call-emergency`, `quick-exit`, `menu-toggle`, `start`); `nav-register` is gone from the desktop navbar (`nav-register-menu` stays in the menu).
- **Next:** the info pages, then point the navbar and footer links at them.

## 2026-12-02 · UI · Header after the reference, wider page, lotus mark
- **Did:** top bar now has the Nivara wordmark with a divider and a two-line description, helpline 14566 and Emergency 112 at a larger size, and Quick exit; the navbar has six items (Home, How it works, Your privacy, Questions, Track your complaint, Contact) with the language switcher and Staff login. Public pages widened from `max-w-6xl` to `max-w-7xl`; hero artwork larger. The wordmark's mark is now a five-petal lotus (also shows on the login page and the staff bar). "Contact" scrolls to the urgent-help band (`id="contact"`).
- **Decided:** no State Emblem, ministry name or invented authority name in the header (Nivara must not present itself as an official government site); no "AI Assessment" item. The nav links fold into the menu below 1280 px.
- **Files:** `web/src/components/public/site-nav.tsx`, `mobile-menu.tsx`, `wordmark.tsx`, `site-footer.tsx`, `web/src/app/(public)/page.tsx`, `web/messages/*.json` (`public.nav.contact`, `public.header.tagline1`, `tagline2`), `docs/NIVARA_FLOW_AND_UI_PLAN.md` §6.1
- **Hasini should know:** the wordmark mark changed in the staff top bar too (same component, no layout change).
- **Next:** the info pages (About, Support, Contact and the rest), then point the navbar links at them.

## 2026-12-02 · UI · Navbar items as in the reference header
- **Did:** the navbar now reads Home, About Nivara, AI Assessment, Support & Resources, For Professionals, Contact, with a **Login** button (staff sign-in). For now they scroll to home-page sections: About → `#how-it-works`, AI Assessment → `#privacy`, Support & Resources → `#questions`, Contact → `#contact`; For Professionals opens `/login`. Track your complaint stays in the hero area, the track section and the footer.
- **Decided:** no separate info pages yet (Anushka: scroll to home sections for now).
- **Files:** `web/src/components/public/site-nav.tsx`, `web/messages/*.json` (`public.nav.about`, `ai`, `support`, `professionals`, `login`)
- **Hasini should know:** nothing changes for staff pages; the `nav-staff-login` test ID stays on the Login button.
- **Next:** info pages for these five items, then point the links at them.

## 2026-12-02 · UI · Home hero fits the first screen
- **Did:** the hero (title, headline, buttons, artwork) and the four-fact strip now fit in the first screen on laptop sizes. Top bar and navbar 64 px each; on wide screens the "Nivara" title, headline and hero artwork scale with the window height (`clamp` with `vh`/`svh`). Checked at 1280×620, 1280×650, 1366×657, 1440×760, 1536×730, 1920×960 and 1024×700: the strip is fully visible in each and nothing overflows sideways.
- **Files:** `web/src/app/(public)/page.tsx`, `web/src/components/public/site-nav.tsx`, `web/src/components/public/hero-art.tsx`
- **Hasini should know:** nothing for her files.
- **Next:** info pages for the navbar items.

## 2026-12-02 · UI · Top bar: ministry credit and logo placeholder
- **Did:** removed the Nivara wordmark from the top bar (it stays as the hero title and in the phone navbar). The top bar now shows a dashed circle marked "Ministry logo", the credit "Smart India Hackathon 2026 · SIH26093" / "Ministry of Social Justice and Empowerment", a divider, and "National Helpline Against Atrocities (NHAA)" / "Complaint registration and tracking" (the NHAA block shows from 1280 px wide), then 14566, 112 and Quick exit.
- **Decided:** a labelled placeholder instead of the State Emblem. The site is public (master is deployed), so it must never pass as an official government website.
- **Files:** `web/src/components/public/site-nav.tsx`, `web/messages/*.json` (`public.header.credit1`, `credit2`, `nhaa1`, `nhaa2`, `logoSlot`; `tagline1`/`tagline2` removed), `docs/NIVARA_FLOW_AND_UI_PLAN.md` §6.1
- **Hasini should know:** new test ID `logo-slot` in the top bar.
- **Next:** info pages for the navbar items.

## 2026-12-02 · UI · Top bar credit without SIH
- **Did:** the top-bar credit now reads "Problem statement by" / "Ministry of Social Justice and Empowerment" (no "Smart India Hackathon 2026 · SIH26093"), next to the dashed "Ministry logo" placeholder.
- **Decided:** keep "Problem statement by", so the ministry name reads as a credit and not as the site's owner.
- **Files:** `web/messages/*.json` (`public.header.credit1`), `docs/NIVARA_FLOW_AND_UI_PLAN.md` §6.1
- **Hasini should know:** nothing for her files.


## 2026-12-02 · UI · Lotus favicon
- **Did:** the site icon is now the Nivara lotus (marigold on night): `web/src/app/icon.svg` (new), `web/src/app/apple-icon.png` (new, 180 px) and a regenerated `web/src/app/favicon.ico` (16–64 px). Next.js picks these up from `app/` automatically. Hero lead text is 15 px and the hero buttons 15 px medium.
- **Files:** `web/src/app/icon.svg`, `apple-icon.png`, `favicon.ico`, `web/src/app/(public)/page.tsx`
- **Hasini should know:** the staff portals get the same tab icon.

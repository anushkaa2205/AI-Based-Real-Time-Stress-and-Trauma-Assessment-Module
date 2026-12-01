# Hasini's updates

Only Hasini (or her Claude) edits this file. Anushka (and her Claude) read it after every pull, before changing any file. Anushka's log is `docs/anushka_updates.md`. Newest entry at the bottom.

Entry format:

```markdown
## YYYY-MM-DD · task · short title
- **Did:** what was built or changed
- **Decided:** decisions taken (and doubts answered)
- **Files:** files created or changed
- **Anushka should know:** anything that affects her work or files
- **Next:** what comes next
```

---

## 2026-11-19 · Setup · Started my update log
- **Did:** pulled `origin/master` (fast-forward, 4 commits: P.11 language switch, a11y fixes, e2e header fix, Anushka's plan and team logs); read `docs/anushka_updates.md` and `docs/hasini_portals.md` §2; created this log.
- **Decided:** follow the "Team update logs" rule already in `CLAUDE.md` (no second copy added, since `CLAUDE.md` is a shared file); every change I make gets an entry here in the same commit.
- **Files:** `docs/hasini_updates.md` (new)
- **Anushka should know:** nothing changed in shared files.
- **Next:** create my `hasini/` branch and start task H.0 in `docs/hasini_portals.md`.

## 2026-11-19 · H.1 · Lifecycle rules
- **Did:** pure `autoStatus(facts)` that gives the stage a case should be at from four facts (current stage, seen by staff, support arranged, follow-up scheduled); 13 unit tests, 100% coverage of the file. Nothing calls it yet (that is H.2).
- **Decided:** forward only (a stage set by hand is never pulled back); Closed stays Closed and the rules never close a case; a follow-up without arranged support does not move the case to Follow-up planned. Stage order comes from `CASE_STATUSES`. Requirement is FR-CASE-05 (the five statuses), not FR-CASE-02 (assignment) as the plan's example commit says.
- **Files:** `web/src/core/cases/lifecycle.ts` (new), `web/tests/unit/lifecycle.test.ts` (new)
- **Anushka should know:** no shared files touched. Section 8 doubts sent for answers; H.2 waits on D3 and D5.
- **Next:** H.6 alert sound (without the mute button, D4).

## 2026-11-19 · H.0 · Anushka's answers to doubts D1–D8
- **Did:** recorded all eight answers in `hasini_portals.md` §9.
- **Decided (all option A):**
  - **D1:** a closed case is never reopened automatically; a new message on it shows the case in the default queue with a "New message on a closed case" note; safety alerts and the emergency panel fire as normal. Rule goes in the flow plan.
  - **D2:** analytics batch later and optional; synthetic only, marked as samples so analytics can filter them out.
  - **D3:** add `statusChangedAt`; update `DATABASE.md` and `models.ts` in the same commit as the code (H.2).
  - **D4:** mute button: banner stays, "Sound off" always visible, session-only, resets at sign-in; note under FR-ALR in `REQUIREMENTS.md` (H.6).
  - **D5:** one `syncCaseStatus` line in `score.ts` inside the existing transaction, events after commit; pull before touching it.
  - **D6:** `--reset` before each demo; add the command to the pre-presentation checklist.
  - **D7:** referral progress does not change what the person sees, for now.
  - **D8:** "Try a sample" on `/track`, sample dockets only, worded "sample case", never "demo".
- **Files:** `docs/hasini_portals.md` (§9), `docs/hasini_updates.md`
- **Anushka should know:** D1's queue rule needs `core/cases/queue.ts` (not on my file lists) and probably a new case field; I will ask which task it belongs to. D6: no pre-presentation checklist exists yet (`IMPLEMENTATION_PLAN.md` 9.9 is deferred), so I need to know where to put the command. D4 adds "Sound off" text to `messages/*.json`; I will tell you the day before.
- **Next:** D1 rule in the flow plan, then H.6 with the mute button.

## 2026-11-19 · H.0 · D1 rule in the flow plan
- **Did:** added one bullet to `NIVARA_FLOW_AND_UI_PLAN.md` §6.4: a new message on a closed case keeps it Closed, shows it in the default queue with a note, and the safety check, alerts and emergency panel run as normal.
- **Decided:** wording only; no code yet (the queue change needs a task and Anushka's OK for `queue.ts`).
- **Files:** `docs/NIVARA_FLOW_AND_UI_PLAN.md` (§6.4, one bullet), `docs/hasini_updates.md`
- **Anushka should know:** I edited the flow plan, as you asked in D1; only that one bullet.
- **Next:** H.6 with the mute button (D4).

## 2026-11-19 · H.6 (part 1) · Alert beep: once per new or escalated Critical alert
- **Did:** the banner remembers which Critical alerts already beeped (and at what escalation level) in `sessionStorage`, so a reload in the same tab does not beep again; at most one beep per check; an escalation beeps once; High stays silent; one `AudioContext` per tab. Pure decision in a small helper with 12 unit tests (100% coverage).
- **Decided:** the helper lives beside the component (`components/staff/alert-sound.ts`, same pattern as `components/portal/relabel.ts`); it is a new file not on my plan's list, agreed with Hasini. A brand-new tab beeps once for alerts already open (it has no memory yet). Storage holds alert ids and levels only, never case text.
- **Files:** `web/src/components/staff/alert-sound.ts` (new), `web/tests/unit/alert-sound.test.ts` (new), `web/src/components/staff/alert-banner.tsx`
- **Anushka should know:** only the beep logic in `alert-banner.tsx` changed; layout and text are untouched. Part 2 (the "Sound off" button, D4) needs your OK for `app/(staff)/layout.tsx`, `app/(staff)/sign-out-button.tsx` and two strings in `messages/*.json`.
- **Next:** check it in the running app; then part 2 once Anushka answers.

## 2026-11-19 · H.6 (part 1) · Checked in the app; memory survives the 50-alert list
- **Did:** checked part 1 in the running app (counsellor, local dev server, beeps counted by a temporary in-page script): a reload with 50 open Critical alerts made no beep; a new Critical alert (synthetic demo case NHAA-2026-MH-114895) beeped once and did not repeat; its escalation to level 1 about 2 minutes later beeped once. Then fixed an edge case found there: the open-alerts list returns only the newest 50, and the memory forgot any alert not in it, so an older alert coming back onto the list would beep once more. The memory now keeps alerts that drop off the list, up to 500; the ones not seen for longest go first, and alerts in the current check are always kept. 17 unit tests, 100% coverage; reload re-checked in the app (no beep).
- **Decided:** limit of 500 remembered alerts per tab (ids and levels only).
- **Files:** `web/src/components/staff/alert-sound.ts`, `web/tests/unit/alert-sound.test.ts`
- **Anushka should know:** the demo key in `web/.seed-output/demo-api-key.txt` is older than the `DEMO_API_KEY` in `web/.env.local` (the file's key is rejected); the check left demo case NHAA-2026-MH-114895 with an open Critical alert in my local database.
- **Next:** part 2 (the "Sound off" button) once Anushka answers about `layout.tsx`, `sign-out-button.tsx` and the strings.

## 2026-11-19 · H.7 (part) · Approvals grouped by urgency
- **Did:** "Waiting for approval" is split into groups, most urgent first (Immediate → within 15 min → 24 h → 72 h → none), each with a heading and a count; empty groups hidden; the "review after the fact" group stays on top. The district page uses the same inbox, so it is grouped too. Pure `groupByUrgency()` exported from the component, 4 unit tests. Checked in the app as counsellor at 1280 px and 375 px (no sideways scroll).
- **Decided:** headings reuse the existing urgency labels (no new strings), first letter capitalised with CSS only.
- **Files:** `web/src/components/staff/approval-inbox.tsx`, `web/tests/unit/portal-groups.test.ts` (new)
- **Anushka should know:** the approval rows, buttons and `data-testid`s are unchanged; groups add `data-testid="approval-group"`.
- **Next:** police and welfare cards grouped by status.

## 2026-11-20 · H.7 (part) · Police and welfare cards grouped by status
- **Did:** on the police and welfare pages, referral cards are grouped by status in the order pending → accepted → in progress → done → declined, each with a heading and a count; empty groups hidden. The two district lists ("missed" and "open", which use a filter) stay flat. While loading, the list shows the grey skeleton bar instead of the word "Loading". Pure `groupByStatus()` exported from the component, 3 unit tests.
- **Decided:** five groups using the existing status labels instead of the plan's three (a combined "Accepted / in progress" heading would need a new string). Grouping turns on when the list has no filter, so no page files changed (option A1). The cards show exactly the same fields: nothing new reaches police or welfare (rule 8).
- **Files:** `web/src/components/staff/referral-queue.tsx`, `web/tests/unit/portal-groups.test.ts`
- **Anushka should know:** not checked in the browser yet as police or welfare (needs those sign-ins). The accessibility e2e could not sign in: `web/.seed-output/demo-credentials.txt` is out of date (counsellor login 401), so the staff part of AC-ACC-01 was not re-checked; public pages and login passed. Unit tests time out (5 s) at random when the laptop is busy; with `--maxWorkers=4` all 763 pass.
- **Next:** check police and welfare in the browser; the rest of H.7 waits on H.4, H.5 and the strings.

## 2026-11-20 · H.7 (part) · Police cards checked in the app
- **Did:** signed in as the demo police liaison and opened `/police` at 1280 px and 375 px: cards grouped as Pending (1) then Accepted (19), each card in its right group, headings with counts, no sideways scroll, and no score, band or indicator words on the cards. No referral was changed during the check.
- **Decided:** nothing new.
- **Files:** `docs/hasini_updates.md`
- **Anushka should know:** welfare uses the same component but was not opened in the browser (needs the welfare sign-in).
- **Next:** waiting on Anushka's answers (mute button files, D1 queue, D6 checklist) and on H.4/H.5 for the rest of H.7.

## 2026-11-20 · H.7 (Batch 1) · District table scrolls inside its card
- **Did:** wrapped the district "High and Critical cases" table in the same scrolling card the case queue uses. Checked as district officer at 375 px: 220 rows, the table scrolls inside its card and the page no longer scrolls sideways.
- **Decided:** wrapper only; columns and data unchanged.
- **Files:** `web/src/components/staff/district-cases.tsx`
- **Anushka should know:** nothing else on the district page changed.
- **Next:** police and welfare order.

## 2026-11-20 · H.7 (Batch 1) · Police and welfare: sorted by due time, finished groups closed
- **Did:** inside each status group, cards are sorted by due time (most overdue first, no due time last). Done and Declined groups start closed (native show/hide; the existing heading with its count is the toggle, so no new text). District lists unchanged. 3 unit tests. Checked as police: Accepted (19) now runs from the most overdue to the least; no sideways scroll.
- **Decided:** no new strings; the browser's own `<details>` element for the closed groups.
- **Files:** `web/src/components/staff/referral-queue.tsx`, `web/tests/unit/portal-groups.test.ts`
- **Anushka should know:** the closed Done/Declined groups were not seen in the app, because there are no done or declined referrals in the data yet (covered by unit tests only). Cards show the same fields (rule 8).
- **Next:** approvals overdue line.

## 2026-11-20 · H.7 (Batch 1) · Approvals: red "Overdue since…" line
- **Did:** a proposal past its due time shows the red "Overdue since …" line instead of "due …"; re-checked on every refresh. 3 unit tests. Checked as counsellor (100 of 100 demo proposals overdue) and as district officer (50 requests awaiting them).
- **Decided:** reused the existing `staff.referrals.overdueSince` string (no new text); asked Anushka in my message whether that is OK.
- **Files:** `web/src/components/staff/approval-inbox.tsx`, `web/tests/unit/portal-groups.test.ts`
- **Anushka should know:** the district page shows it too (same inbox).
- **Next:** alert count in the tab title.

## 2026-11-20 · H.7 (Batch 1) · Open Critical alert count in the tab title
- **Did:** when Critical alerts are open, the tab title starts with their number, e.g. "(3) Nivara"; it is put back after page navigation and removed when none are open. Only roles that get alerts (operator, counsellor, supervisor, district officer) see it. 5 unit tests. Checked: "(50) Nivara" for counsellor across Approvals and Case queue, and for district officer; plain "Nivara" for police.
- **Decided:** number only, no case text; Critical only.
- **Files:** `web/src/components/staff/alert-banner.tsx`, `web/src/components/staff/alert-sound.ts`, `web/tests/unit/tab-title.test.ts` (new)
- **Anushka should know:** the count tops out at 50 because the alert list returns 50 at a time (there are more open demo alerts than that).
- **Next:** band filter on the queue.

## 2026-11-20 · H.7 (Batch 1) · Band filter on the case queue
- **Did:** buttons above the queue: All · Critical · High · Moderate · Low; the chosen band goes to the existing `band` query (no server change) and works with the docket search, "Only my cases" and live refresh. 2 unit tests. Checked as counsellor: High shows only High cases, Low only Low, All everything; fits one row at 375 px.
- **Decided:** reused the band names and `staff.analytics.all` ("All"); no counts (would need server work). With a band chosen and nothing found, the existing "No cases are waiting" text shows.
- **Files:** `web/src/components/staff/case-queue.tsx`, `web/tests/unit/portal-groups.test.ts`
- **Anushka should know:** first idea of my proposal list done inside my files; the rest wait for your answers.
- **Next:** H.2 once GitHub is reachable (the network blocks it with an SSL certificate error), so I can pull before touching `score.ts`.

## 2026-11-20 · Workflow · I do not merge master into my branch
- **Did:** read your `anushka` branch log (the portal rename, and the H.0 note not to seed the shared database) and pushed my 8 commits to `hasini/portals-tracking`.
- **Decided:** I will **not** merge `origin/master` (or any branch) into `hasini/portals-tracking`. My work stays on my branch; you review it and merge it into `master`. This is a change from `hasini_portals.md` §2.1.1 and the "Team update logs" step in `CLAUDE.md` (merge `origin/master` before every push). Instead, before every push I fetch, read your log, and run a trial merge in memory (`git merge-tree`) against `origin/master` and `origin/anushka`; if it shows a conflict, I stop and tell you, and never resolve it by guessing. The trial merge on 20 Nov against `origin/anushka`: no conflicts in the 6 files we both changed.
- **Files:** `docs/hasini_updates.md`
- **Anushka should know:** my branch still uses the old names (`isDemo`, `DEMO_*`, `/api/demo/track`) until you merge. Code I add that uses those names may need renaming at your merge; before H.3 or the Sample tag I will check with you first. Please send me the `.env.local` values and staff logins privately (I have not run the seed).
- **Next:** H.2 (pull is working again); waiting on your answers about the mute button files, the D1 queue and the D6 checklist.

## 2026-11-20 · H.2 (1/4) · `statusChangedAt` on the case
- **Did:** added `statusChangedAt` (Date, optional, no index) to the case model, with the same line in `docs/models.ts` and a row in `docs/DATABASE.md` §4.1, all in this commit as you asked (D3). A stage change by hand ("Mark as", `PATCH /cases/{id}`) now sets it too.
- **Decided:** unset until the first change (H.3 falls back to the registration date); no index (nothing queries by it).
- **Files:** `web/src/models/case.ts`, `docs/models.ts`, `docs/DATABASE.md`, `web/src/app/api/v1/staff/cases/[id]/route.ts`
- **Anushka should know:** my lines sit next to `status`, away from your `isDemo → isPortal` lines in the same files (trial merge: no conflict).
- **Next:** `syncCaseStatus`.

## 2026-11-20 · H.2 (2/4) · `syncCaseStatus`: the case moves forward after real staff actions
- **Did:** new `web/src/core/cases/sync-status.ts`. `syncCaseStatus(caseId, …)` (for staff actions) reads the facts (support approved or auto-triggered? follow-up scheduled?), asks `autoStatus()` (H.1) for the stage, saves it only if the case is still at the stage it read (so two people acting at once cannot overwrite each other), sets `statusChangedAt`, writes an audit entry, and returns the `case.updated` events for the caller to publish after its commit. `applyCaseStatus(caseDoc, …)` does the same on the case the scoring pipeline already holds. 12 unit tests for the pure parts (stage per event, audit entry).
- **Decided:** new audit action `case.stage.auto` with `{fromStatus, toStatus, trigger}` only (rule 9). There is no fixed list of action names, so nothing else changes; the auditor finds them by typing the name in the existing action filter (§4.8, no new text). Unit tests have no database, so the database part is checked in the app.
- **Files:** `web/src/core/cases/sync-status.ts` (new), `web/tests/unit/sync-status.test.ts` (new)
- **Anushka should know:** nothing calls it yet (next two commits).
- **Next:** call it from the five staff actions.

## 2026-11-20 · H.2 (3/4) · Five staff actions move the case stage
- **Did:** `syncCaseStatus` is called from: opening the case page (counsellor or supervisor only) → Being reviewed; acknowledging its alert → Being reviewed; an operator's "Take call" → Being reviewed; approving support (inside the existing decision transaction) → Support arranged, or Follow-up planned if one is already scheduled; scheduling a follow-up → Follow-up planned only if support is arranged. Each publishes `case.updated` after its write, so the queue, district view and operator console update live. The case page returns the new stage straight away.
- **Decided:** a district officer opening a case does not count as "seen by staff" (the plan names counsellor or supervisor). Rejecting a proposal changes nothing. Done, missed or cancelled follow-ups and referral progress change nothing (D7).
- **Files:** `web/src/app/api/v1/staff/cases/[id]/route.ts`, `web/src/app/api/v1/staff/alerts/[id]/ack/route.ts`, `web/src/app/api/v1/staff/interactions/[id]/claim/route.ts`, `web/src/core/referrals/service.ts` (decision function only), `web/src/core/followups/service.ts`
- **Anushka should know:** in `referrals/service.ts` I added one import and lines inside and right after the decision transaction, away from your `isDemo → isPortal` lines. All 788 unit tests pass.
- **Next:** the one line in `score.ts` (D5).

## 2026-11-20 · H.2 (4/4) · Scoring pipeline: auto-triggered emergency support moves the stage
- **Did:** one call in `core/pipeline/score.ts` (plus its import): `applyCaseStatus(caseDoc, …)` inside the existing transaction, just before the pipeline queues its `case.updated` events, so those events (published after commit, as before) carry the new stage. When emergency support is auto-triggered for a Critical case, the case moves to Support arranged.
- **Decided:** as you asked in D5: fetched first (no changes to `score.ts` on `master` or `anushka`), kept to that one line, events after commit. It runs on every scored message (two small lookups by case); it only changes the stage when the facts say so.
- **Files:** `web/src/core/pipeline/score.ts` (+2 lines)
- **Anushka should know:** this is the only pipeline change. Typecheck, lint and all 788 unit tests pass. Not yet checked in the running app (waiting on whether my `.env.local` points to the shared database).
- **Next:** check H.2 in the app; then H.3.

## 2026-11-26 · H.2 · In-app check found D9; only real support counts as "Support arranged"
- **Did:** restarted dev server (it was running old code on 20 Nov, which is why the first check failed). Critical check passed: a new synthetic case (NHAA-2026-MH-026732) moved NEW → Support arranged by itself when emergency support was auto-triggered; `statusChangedAt` set; audit `case.stage.auto` NEW → ACTION_TAKEN, trigger SCORING, no case text. Then found that a calm Low case (NHAA-2026-MH-160510) also jumped to Support arranged, because the Low-band rule auto-triggers INFORMATION. Changed the rule (option A): support a person approved (any type) or auto-triggered emergency support counts; the automatic information does not. 6 tests replace the old one (the test changed on purpose; none removed to get a green run). 793 unit tests pass.
- **Decided:** going ahead with D9 option A before Anushka's answer (Hasini's call); recorded in §9 as waiting for confirmation. The tracking page still lists "Information has been shared with you" (`status.ts` untouched).
- **Files:** `web/src/core/cases/sync-status.ts`, `web/tests/unit/sync-status.test.ts`, `docs/hasini_portals.md` (§9, D9)
- **Anushka should know:** please confirm D9 (A, B or C). Test case NHAA-2026-MH-160510 stays at Support arranged (stages never move back); it is synthetic.
- **Next:** finish the H.2 check in the app (Low stays Registered; counsellor open, approve, follow-up; live queue), then push.

## 2026-11-26 · H.2 · Checked in the app: done
- **Did:** the plan's "done when" for H.2, on new synthetic cases (rules-only mode, analysis service off), as counsellor, with the case queue open in a second tab watched for changes without reloading:
  - Low case with automatic information (NHAA-2026-MH-101235): **stays Registered** (D9 fix).
  - Critical case (NHAA-2026-MH-433054): emergency support auto-triggered → **Support arranged** on its own (trigger SCORING).
  - Case NHAA-2026-MH-041704 (police intervention proposed): opened by the counsellor → **Being reviewed**; police intervention approved (referral "Protection visit or patrolling near the complainant" sent to the police liaison) → **Support arranged**; follow-up scheduled for 29 Nov → **Follow-up planned**. The queue tab changed New → Under review → Action taken → Follow-up by itself, same page load. Tracking status shows FOLLOW_UP_SCHEDULED with support INFORMATION and POLICE_INTERVENTION; `statusChangedAt` set; audit has three `case.stage.auto` entries (CASE_OPENED, SUPPORT_DECIDED, FOLLOW_UP_SCHEDULED), stage names only.
- **Decided:** H.2 is done, pending your confirmation of D9.
- **Files:** `docs/hasini_updates.md`
- **Anushka should know:** test cases created today (all synthetic, marked as portal cases): NHAA-2026-MH-026732, -160510, -101235, -433054, -743577, -198948, -405841, -041704 (with one police referral and one follow-up). The first check on 20 Nov failed only because the dev server was running old server code; restarting it fixed that.
- **Next:** push H.2; then H.3 on a fresh branch from `master` once you have merged H.2.

## 2026-11-26 · Allocation · Phase 1 plan: automatic case allocation and staff shifts
- **Did:** wrote `docs/hasini_allocation.md` (plan only, no app code): three India-time shifts with handover overlaps, a supervisor-kept rota (weekly pattern, leave, change, extra shift) and a once-per-shift extension; the duty switch follows the shift (server-enforced); a pure `chooseCounsellor` with filters and nine tie-breakers, the deciding rule saved and shown; reassignment when a case is not opened in time; race safety through a transaction that writes the counsellor's user document; supervisor coverage strip and "Assign to" menu; seed changes. Checked in the code: the case has no language (only the interaction); a returning person is only linked by the same docket; alert timing already lives in `scoring_configs`, so allocation limits go there too.
- **Decided:** stay on `hasini/portals-tracking`, never merge `master` in (Hasini, 26 Nov). Allocation is the final word where it clashes with on-hold items: "Take case" is replaced, samples skip automatic allocation (plan §8). Open cases counted by query, not the unused `openCaseCount`. Nothing seeded on the shared database by Hasini.
- **Files:** `docs/hasini_allocation.md` (new), `docs/hasini_updates.md`
- **Anushka should know:** 14 doubts in §9 of the plan (AL-D1 to AL-D14), including permission changes in `rbac.ts` (new `shift.manage`, `shift.self`, `case.assign`; today any counsellor can reassign any case through `PATCH /cases/{id}`), new collections and fields, a new real-time event, and the seed (more demo staff; a shifts-only seed that never changes passwords).
- **Next:** your answers to §9; then A.1 (shift times, pure) once Hasini says go.

## 2026-11-26 · A.0 · Going ahead with the suggested answers
- **Did:** recorded all 14 allocation doubts (AL-D1 to AL-D14) in §11 of `hasini_allocation.md` with the suggested answers; ticked A.0.
- **Decided:** Hasini's call: build with the suggested answers now; Anushka confirms or changes them in review.
- **Files:** `docs/hasini_allocation.md`, `docs/hasini_updates.md`
- **Anushka should know:** please fill in your answer column in §11; anything you change, I will adjust.
- **Next:** A.1 shift times.

## 2026-11-26 · Allocation · Who sees which cases, alerts follow the assignment, URGENT identity gap
- **Did:** added Hasini's visibility rules to `hasini_allocation.md` (new §3A, plus §1.1, §5.2, §6, §7.2, §8, §9, §10, §11, §12): the shared queue is a backend pool counsellors never see; a counsellor's portal (queue, counts, Approvals, case page, transcripts) shows only cases assigned to them, enforced on the server; supervisors see the whole pool and are the only ones who assign; alerts go to the case's assignee and supervisors (supervisors only when unassigned), escalation unchanged. Checked in the code: `identity.read` depends on the assignment and any counsellor can set `assignedCounsellorId` through `PATCH /cases/{id}`, so a counsellor can assign a case to themselves and read the victim's identity; counsellors can also approve, review and schedule follow-ups on any case; alerts and queue events reach every counsellor through `private-oncall` and the queue channels.
- **Decided:** the identity gap is URGENT (AL-D0) and gets its own task, A.U, before everything else: a non-supervisor sending `assignedCounsellorId` gets 403 (not ignored); counsellors can still change the stage. New doubts AL-D15 to AL-D20 (own-cases rules, alerts and operators, a personal channel `private-user-{id}`, more samples so each counsellor sees 2, the authorisation matrix). AL-D1(c) changed to "counsellors open only their own cases". New task A.6b. Permission tests listed in §12.
- **Files:** `docs/hasini_allocation.md`, `docs/hasini_updates.md`
- **Anushka should know:** please look at AL-D0 first; it is a privacy gap on `master` today. A.1 (pure shift-time helpers, 29 tests, 100% coverage) is written but not committed yet, waiting for Hasini.
- **Next:** stop; Hasini decides whether to start with A.U.

## 2026-11-26 · A.U (URGENT) · Only a supervisor can assign a case
- **Did:** closed the self-assignment identity gap (AL-D0). New pure guard `checkCasePatch(role, body)` in `core/cases/assignment.ts`, called first in `PATCH /cases/{id}`, before anything is read or saved: a non-supervisor sending `assignedCounsellorId` (anyone, themselves, or `null`) gets 403 `FORBIDDEN`, and the whole request is refused, not quietly trimmed. Stage-only requests are unchanged. 11 unit tests: counsellor cannot assign someone else, themselves, or unassign; a mixed stage+assign request is refused; counsellor can still change the stage; supervisor can assign, reassign, unassign; no other role can assign; after a blocked self-assignment `identity.read` is still denied (assigned-to-other and unassigned cases); identity opens only after a supervisor assigns. Checked that no screen or e2e test sends `assignedCounsellorId`. Typecheck, lint and 833 unit tests pass.
- **Decided:** no change to `rbac.ts` in this task (the permission table changes come with A.6b); the guard is a separate small file so A.U can be reviewed and merged on its own.
- **Files:** `web/src/core/cases/assignment.ts` (new), `web/src/app/api/v1/staff/cases/[id]/route.ts`, `web/tests/unit/case-assignment.test.ts` (new), `docs/hasini_allocation.md` (A.U ticked)
- **Anushka should know:** this is a privacy fix for what is on `master` today; it can be merged on its own. The route test is at the guard level (unit tests have no database); not yet checked against the running app.
- **Next:** commit A.1 (shift times, already written and checked) if Hasini agrees, then A.2.

## 2026-11-26 · A.1 · Shift times (pure)
- **Did:** `core/shifts/times.ts`: the three India-time shifts (Morning 06:00–14:30, Evening 14:00–22:30, Night 22:00–06:30 next day, belonging to the date it starts), India dates (fixed UTC+05:30, no library), effective windows from a weekly pattern plus leave, change, swap, extra shift (≤ 12 h) and extension (+30/+60), continuous cover across handovers, minutes left, wind-down (last 30 min), next shift start, whether an extension is allowed (last 30 min, once, not on an extra shift), and the 24-hour coverage strip with gaps (too few counsellors, a language with nobody, no supervisor). Enum lists `SHIFTS`, `SHIFT_EXCEPTION_KINDS`, `SHIFT_ROLES` added at the end of `models/enums.ts`. 29 unit tests, 100% coverage (including the night shift crossing midnight and India-date edges).
- **Decided:** a person counts for an hour on the coverage strip when scheduled for at least half of it, so both sides of a handover count. Overlapping windows stay separate (an extension needs to know which shift it extends); cover treats them as one.
- **Files:** `web/src/core/shifts/times.ts` (new), `web/tests/unit/shift-times.test.ts` (new), `web/src/models/enums.ts` (added at the end; your branch did not touch this file)
- **Anushka should know:** nothing calls it yet.
- **Next:** A.2 rota data and API.

## 2026-11-26 · A.2 · Rota data and API
- **Did:** two new collections, `shift_patterns` (weekly pattern per person) and `shift_exceptions` (LEAVE, CHANGE, EXTRA, EXTENSION; a unique index makes "extend once per shift" hold at the database too). `core/shifts/service.ts`: the rota for a set of people, my shift (current, cover end, next, wind-down, can extend, ended), extend (audited `shift.extend`), weekly patterns (audited `shift.pattern.set`), exceptions with clash checks (audited `shift.exception` / `shift.extra` / `shift.exception.delete`), the coverage strip and the staff list. Eight routes: `GET /me/shift`, `POST /me/shift/extend`, `GET /shifts/patterns`, `PUT /shifts/patterns/{userId}`, `GET`/`POST /shifts/exceptions`, `DELETE /shifts/exceptions/{id}`, `GET /shifts/coverage`, `GET /shifts/staff`. Contracts in a new `contracts/shifts.ts`. New permissions `shift.self` (counsellor, operator, supervisor) and `shift.manage` (supervisor only), so a counsellor gets 403 on every `/shifts/*` route. New error codes `OFF_SHIFT`, `EXTEND_NOT_ALLOWED`, `SHIFT_CONFLICT`. Docs in the same commit: `DATABASE.md` (§2 map, new §4.7a), `docs/models.ts` (schemas at the end), `API_CONTRACTS.md` (new §5.1a with the permissions and error codes). 18 service tests (clash checks, my-shift view, contracts, who may call) plus the permission-matrix rows; typecheck, lint and 876 unit tests pass.
- **Decided:** audit entries carry ids, kinds, dates and minutes only (never the reason text, which stays in the exception record). Placed every change away from the lines your rename touched: the new matrix rows, error codes and contracts sit next to existing unrelated lines, and the docs go in new subsections (§4.7a, §5.1a) instead of the matrix and error tables you changed. Trial merge against `origin/master` and `origin/anushka`: no conflicts.
- **Files:** `web/src/models/shift-pattern.ts`, `shift-exception.ts` (new), `web/src/models/index.ts`, `web/src/core/policies/rbac.ts`, `web/tests/unit/policies.test.ts`, `web/src/contracts/shifts.ts` (new), `web/src/lib/problem.ts`, `web/src/core/shifts/service.ts` (new), 8 route files under `web/src/app/api/v1/staff/me/shift` and `.../shifts` (new), `web/tests/unit/shift-service.test.ts` (new), `docs/DATABASE.md`, `docs/models.ts`, `docs/API_CONTRACTS.md`
- **Anushka should know:** the §4 matrix and §9 error table in `API_CONTRACTS.md` still need the new rows (listed in §5.1a); I left them out to avoid clashing with your edits there. The routes are checked by unit tests and the route review, not yet against the running app with a supervisor sign-in (the rota screen in A.4 will use them).
- **Next:** A.3, the duty switch follows the shift.

## 2026-11-26 · A.3 · The duty switch follows the shift
- **Did:** `PATCH /me/duty { isOnDuty: true }` is refused outside the person's shift with 409 `OFF_SHIFT` ("Your next shift starts at …" or "No shift planned. Ask your supervisor."), checked on the server; switching off is always allowed. The switch (`duty-toggle.tsx`) now shows the current shift ("Evening shift · until 22:30", India time), is disabled outside a shift with the next start, shows the wind-down line and an Extend button (30 min or 1 hour, with a reason) in the last 30 minutes, and "Your shift has ended" when someone is still on duty after the end. Supervisors now have the switch too (AL-D10). `/me/shift` gains `enforced`. New `staff.shift` text block in all five languages (Hindi, Marathi, Tamil, Bengali are drafts for native review), inserted right after `staff.shell`, away from your text edits. 10 new unit tests; typecheck, lint, 886 unit tests and `i18n:check` pass; trial merge with `origin/master` and `origin/anushka`: no conflicts.
- **Decided:** **transition rule (new doubt AL-D21):** the shift check applies only once at least one rota pattern exists anywhere. Without it, merging A.3 would lock every counsellor, operator and supervisor on the shared database out of going on duty, because nobody has a rota yet. "Your shift has ended" also only shows once the rule is active.
- **Files:** `web/src/core/shifts/service.ts`, `web/src/contracts/shifts.ts`, `web/src/app/api/v1/staff/me/duty/route.ts`, `web/src/app/(staff)/duty-toggle.tsx`, `web/src/app/(staff)/layout.tsx`, `web/messages/{en,hi,mr,ta,bn}.json`, `web/tests/unit/shift-service.test.ts`, `docs/hasini_allocation.md` (A.3 ticked, AL-D21)
- **Anushka should know:** not checked in the running app: creating even one test pattern on the shared database turns the shift check on for everyone. It needs a private database, or your OK and a planned moment. The automatic switch-off at the end of a shift comes in A.7.
- **Next:** A.4, the rota editor and coverage strip.

## 2026-11-26 · A.3 · Shift check only for people with a schedule
- **Did:** changed the duty-switch rule (AL-D21, Hasini's decision): someone with **no weekly pattern at all** switches on and off as before, at any time; the shift check applies only to people the supervisor has given a schedule, who may switch on only inside one of their windows (pattern, extra shift or extension). `/me/shift` `enforced` and "Your shift has ended" follow the person's own schedule. This replaces the earlier global rule ("only once any rota exists anywhere"). Tests rewritten for the new rule (no schedule → let through at any hour for every shift role; scheduled → checked). Typecheck, lint and 886 unit tests pass; trial merge with `origin/master` and `origin/anushka`: no conflicts.
- **Decided:** AL-D7 changes from "new staff cannot go on duty" to "not limited until given a pattern". For allocation (A.5), a counsellor with no schedule counts as inside a shift while on duty. Plan §2.2, §2.3, §3.1, §9 and §11 updated.
- **Files:** `web/src/core/shifts/service.ts`, `web/src/contracts/shifts.ts`, `web/tests/unit/shift-service.test.ts`, `docs/hasini_allocation.md`
- **Anushka should know:** nothing changes for anyone until a supervisor saves a pattern for them, so merging A.3 locks nobody out. Checking it in the app is now safe: a test pattern affects only the person it is given to (but the seeded demo accounts are shared, so a pattern on one of them affects whoever uses that account).
- **Next:** A.4, the rota editor and coverage strip.

## 2026-11-27 · A.4 · Rota page: coverage strip, weekly pattern, leave and extra shifts
- **Did:** new supervisor page `/rota` (menu entry "Rota" with a calendar icon; only `shift.manage`, i.e. supervisors). **Coverage strip:** pick a date; 24 India-time hours with counsellors, operators, supervisors and counsellors per language; an hour with a gap is shaded red **and** the gap is written in a "Gaps" row ("1 of 2 counsellors", "No Tamil counsellor", "No supervisor"). **Weekly pattern:** one row per counsellor/operator/supervisor, a shift picker per weekday (Monday first), Save per person (the pattern starts today); each row says "On shift now", "Not on shift now" or "No schedule: not limited by shifts". **Leave, changes and extra shifts** for the next 14 days: add leave (whole day or one shift), a different shift, or an extra shift (an end before the start is the next morning), and remove. Saving refreshes the strip. Text `staff.nav.rota` and `staff.rota` in five languages (hi, mr, ta, bn are drafts for native review). Also fixed the indentation of the `staff.shift` block from A.3 (separate whitespace-only commit). 8 new unit tests (weekly grid both ways, extra-shift times, the menu entry is the supervisor's only); typecheck, lint, 894 unit tests and `i18n:check` pass; trial merge: no conflicts.
- **Decided:** commit without the supervisor browser check (Hasini, 27 Nov): the `.seed-output` supervisor login is from the old seed and probably no longer works. A.4 stays unticked until that check is done. In the browser, a counsellor opening `/rota` gets 403.
- **Files:** `web/src/app/(staff)/rota/page.tsx` (new), `web/src/components/staff/coverage-strip.tsx` (new), `web/src/components/staff/rota-editor.tsx` (new), `web/src/lib/staff-nav.ts`, `web/src/app/(staff)/staff-nav-links.tsx`, `web/messages/{en,hi,mr,ta,bn}.json`, `web/tests/unit/rota-editor.test.ts` (new), `docs/hasini_allocation.md`
- **Anushka should know:** please send me the current `.env.local` values and the staff logins (supervisor, counsellor, operator); my `.seed-output` files are out of date. The open checks (A.3 duty switch on a test schedule, A.4 at 1280/375 px, accessibility e2e) are waiting for them.
- **Next:** A.5, `chooseCounsellor` (pure).

## 2026-11-27 · A.5 · chooseCounsellor (pure)
- **Did:** `core/allocation/choose.ts`: `chooseCounsellor(facts, candidates, now, random, policy)`, pure (no database, no clock, no randomness inside). Filters: counsellor, active, on duty, not excluded, inside their shift and not winding down (no schedule counts as inside a shift, AL-D21), below the open-case limit (5), speaks the case's language, else falls back to Hindi/English speakers (marked FALLBACK). Nobody left gives the most specific reason: NO_ONE_ON_DUTY, ALL_WINDING_DOWN, ALL_AT_LIMIT, NO_LANGUAGE_MATCH. Tie-breakers in plan order (continuity, exact language, fewest open, fewest High/Critical for High/Critical cases, fewest today, longest idle, most shift left, same district, random); a rule that keeps nobody is skipped; the decision records the rule, how many were tied and the language match. New enum `ALLOCATION_RULES` (adds `ONLY_ELIGIBLE` when the filters leave exactly one, and `MANUAL` for A.8). 33 unit tests with 100% coverage (every filter, every rule deciding alone, the fallback, each reason, random with a fixed function and with a bad value, night shift, wind-down, purity); typecheck, lint and 927 unit tests pass; trial merge: no conflicts.
- **Decided:** "exact language" can never decide within one pass (the pool is all exact or all fallback); kept in the order and noted in the code. Someone with no schedule counts as having the most shift left.
- **Files:** `web/src/core/allocation/choose.ts` (new), `web/tests/unit/allocation-choose.test.ts` (new), `web/src/models/enums.ts` (added at the end), `docs/hasini_allocation.md` (A.5 ticked)
- **Anushka should know:** nothing calls it yet (A.6 wires it in).
- **Next:** A.6, the allocation service and its triggers.

## 2026-11-27 · A.6 · Automatic allocation: service and triggers
- **Did:** `core/allocation/service.ts`. `allocateCase` loads the case and every active counsellor (shifts from the rota; open and High/Critical cases counted by query; assigned today and last assignment from the new `case_assignments` history), asks `chooseCounsellor` (A.5), and records the assignment in one transaction: read the counsellor's `allocationSeq`, count their open cases, claim the case only if still unassigned (or still held by the expected person), bump `allocationSeq` only if unchanged, write the history row and an audit entry (`case.assign`, SYSTEM, ids/rule/numbers only). A parallel assignment to the same counsellor fails one of the two, which is rolled back and chosen again (up to 5 tries). Nobody eligible: the case waits in the pool with `assignment.waitingReason`. `case.updated` is published after commit. Triggers: the end of `startInteraction` (sets `cases.language`, AL-D14, then allocates; never throws, so a conversation cannot fail because of allocation) and switching on duty (a counsellor picks up waiting cases, most urgent first). The stage is never changed. New: `case_assignments` collection, `cases.language` and `cases.assignment`, `users.allocationSeq`, enums `ASSIGNMENT_TRIGGERS`, `ASSIGNMENT_END_REASONS`, `OPEN_CASE_STATUSES`; `DATABASE.md` (4.1 rows, new §4.7b) and `docs/models.ts` in the same commit. 9 race tests with an in-memory stand-in (two cases for the last free slot: one wins, the other rolls back, never 6 open; the same case for two counsellors: one claim wins; interrupted claim undone; reassignment needs the expected holder; manual can exceed the limit). Typecheck, lint and 936 unit tests pass; trial merge: no conflicts.
- **Checked against the database:** test case NHAA-2026-MH-729874 (synthetic) assigned to the only on-duty counsellor (rule ONLY_ELIGIBLE, exact language, trigger NEW_CASE), stage still NEW, language set, one history row, audit by SYSTEM with ids only, `allocationSeq` 0 → 1. Through the running dev server the hook first failed safely (error code 2, the case waited in the pool, the conversation was unaffected): the server still had the old case and user models in memory from before the new fields; run with fresh code it works. **To re-check the full request path, restart the dev server.**
- **Decided:** placed every change away from your rename lines: the hook is one call at the end of `startInteraction` (not in `Case.create` or the function's input), the case fields sit next to `assignedCounsellorId`, the user field next to `openCaseCount`, docs in new rows/sections. Not done here (noted in the plan): limits from `scoring_configs.allocationPolicy` (defaults 5 / 30 min / hi,en for now, AL-D4), the supervisor real-time event (AL-D9), and an `autoAssign` switch for the sample seed (H.5 on hold).
- **Files:** `web/src/core/allocation/service.ts` (new), `web/src/models/case-assignment.ts` (new), `web/src/models/{case,user,enums,index}.ts`, `web/src/core/interactions/service.ts` (one import, one call at the end), `web/src/app/api/v1/staff/me/duty/route.ts`, `web/tests/unit/allocation-race.test.ts` (new), `docs/DATABASE.md`, `docs/models.ts`, `docs/hasini_allocation.md`
- **Anushka should know:** once merged, every new case is assigned automatically to an on-duty counsellor; with no schedules anywhere, counsellors are limited only by being on duty and the 5-open-case limit. Counsellors still see every case until A.6b (visibility) lands.
- **Next:** A.6b (counsellors see only their own cases; alerts follow the assignment).

## 2026-11-27 · A.6 · Full request path checked after a dev-server restart
- **Did:** after restarting the dev server, a new synthetic case (NHAA-2026-MH-897027) sent through the integration API was assigned automatically on arrival (rule ONLY_ELIGIBLE, trigger NEW_CASE), stage still NEW, language set, one history row, audit by SYSTEM; no allocation errors in the server log. Confirms the earlier "error code 2" was the old models held in memory by the running server.
- **Decided:** after model changes, restart the dev server before checking in the app (worth remembering for A.6b and A.7).
- **Files:** `docs/hasini_updates.md`
- **Anushka should know:** after you merge model changes, restart any running dev server.
- **Next:** A.6b.

## 2026-11-27 · A.6b · Counsellors see only their own cases; alerts follow the assignment
- **Did:** permissions (`rbac.ts`): for counsellors, `case.read`, `case.transcript.read`, `case.assessment.read`, `case.review`, `recommendation.decide`, `referral.list`, `alert.read` and `followup.manage` now need the case to be assigned to them (being on duty no longer opens other cases); new list scope `own` for counsellors. Server filters: the case queue always adds "assigned to me" for a counsellor whatever filter is sent; Approvals, follow-ups, referrals and alerts list only their own cases; deciding on a proposal checks the assignee (fetched on a new line, away from your renamed lookup); alert acknowledgement checks it too. Operators see alerts only for the calls they hold. Real time: new personal channel `private-user-{id}` (only that user may join); counsellors no longer join the queue channels; case updates, follow-up reminders and alerts also go to the assignee's channel (and the previous holder's on reassignment); `alert.created` goes to supervisors, the assignee and the call holder instead of `private-oncall`; `alert.acknowledged` to supervisors and the assignee; escalation unchanged. Screens: a counsellor's queue listens on their own channel and the "Only my cases" checkbox is hidden for them (supervisors keep it). Docs: new `API_CONTRACTS.md` §5.1b (matrix and event changes), A.6b ticked. Tests: 8 old tests described the old rule (counsellors could act on any case, on-duty counsellors could open unassigned cases, counsellor list scope "all"); I updated them to the new rule, none deleted. New `counsellor-visibility.test.ts` (12 tests): cannot list, open or read the transcript of a case that isn't theirs; cannot approve, review, schedule a follow-up or acknowledge an alert on it; cannot assign, even to themselves; can still change the stage of their own case; supervisor can assign and sees the pool; identity still denied after a blocked self-assignment; channels: only their own. Typecheck, lint and 948 unit tests pass; trial merge with `origin/master` and `origin/anushka`: no conflicts.
- **Decided:** used the existing `case.updated` event on the personal channel instead of a new `case.assigned` event (AL-D18 suggested one; not needed for the queue to update live). `private-oncall` stays parseable but no longer carries alerts.
- **Files:** `web/src/core/policies/rbac.ts`, `web/src/core/cases/queue.ts`, `web/src/core/followups/service.ts`, `web/src/core/referrals/service.ts`, `web/src/core/alerts/access.ts`, `web/src/app/api/v1/staff/alerts/route.ts`, `.../alerts/[id]/ack/route.ts`, `web/src/lib/realtime/channels.ts`, `web/src/lib/realtime/authorize.ts`, `web/src/core/pipeline/score.ts`, `web/src/core/cases/sync-status.ts`, `.../cases/[id]/route.ts`, `.../cases/[id]/band-override/route.ts`, `web/src/core/allocation/service.ts`, `web/src/app/(staff)/counsellor/page.tsx`, `web/src/app/(staff)/layout.tsx`, `web/src/components/staff/case-queue.tsx`, `web/tests/unit/policies.test.ts`, `web/tests/unit/counsellor-visibility.test.ts` (new), `docs/API_CONTRACTS.md`, `docs/hasini_allocation.md`
- **Anushka should know:** this is the big permission change (AL-D15 to AL-D18); the §4 matrix and §7 event table in `API_CONTRACTS.md` need the rows from §5.1b (I left those tables to you). Some e2e tests may assume a counsellor sees every case (for example opening an alerted case as counsellor); they need a case assigned to that counsellor first. Not yet checked in the app or e2e: the staff logins in my `.seed-output` are out of date.
- **Next:** A.7 (not opened in time, end of shift).

## 2026-11-27 · A.7 · Not opened in time, going off duty, end of shift
- **Did:** pure rules in `core/allocation/timeouts.ts` (100% covered, 8 tests): open-within limits by band (Critical 2 min, High 10, Moderate 30, Low/unscored 60, AL-D2); a case is reassigned only if it is open, still held by that counsellor, not opened, and not assigned by hand (AL-D13); end of shift: someone with a schedule still on duty after their cover ends is switched off, unless they have work in hand, then at most two hours after the end (AL-D8); people with no schedule are never touched (AL-D21). Wiring: every automatic assignment schedules a `case.openCheck` job; the first time the **assigned** counsellor opens the case page sets `assignment.openedAt`; the check reassigns an unopened case to the next best counsellor (excluding the holder; if nobody else is eligible it stays with them); going off duty by hand hands the counsellor's unopened cases to someone else, or back to the pool (`case.unassign`, audited); a new recurring `shift.sweep` job (every minute) switches people off at the end of their shift (audited as `staff.duty` with reason SHIFT_END, by SYSTEM), releases their unopened cases, and retries up to 20 waiting unassigned cases. Opened cases stay with their counsellor. `JOB_TYPES` gains `case.openCheck` and `shift.sweep`; `runDue` dispatches them and starts the sweep once per process. Typecheck, lint and 956 unit tests pass; trial merge: no conflicts.
- **Decided:** "work in hand": an operator with a live call they hold; a counsellor with a case they opened in the last 15 minutes whose conversation is still live. **Not run in the app yet:** on the shared database there are 610 open unassigned (mostly old demo) cases and 1 counsellor on duty, so the sweep would start assigning the most urgent old demo cases to that shared account (about 3, up to the limit of 5). Waiting for Hasini's OK.
- **Files:** `web/src/core/allocation/timeouts.ts` (new), `web/tests/unit/allocation-timeouts.test.ts` (new), `web/src/core/allocation/service.ts`, `web/src/models/enums.ts`, `web/src/core/jobs/runDue.ts`, `web/src/app/api/v1/staff/cases/[id]/route.ts`, `web/src/app/api/v1/staff/me/duty/route.ts`, `docs/hasini_allocation.md`
- **Anushka should know:** after merging, the sweep runs on any server with this code and starts assigning the shared database's backlog of unassigned open cases to on-duty counsellors (5 each at most). You may want to close or clean up old demo cases first. Servers on older code ignore the two new job types.
- **Next:** check A.7 in the app (with OK), then A.8 (supervisor "Assign to" and the decided-by line).

## 2026-11-27 · A.7 · Checked against the database
- **Did:** with Hasini's OK, ran the A.7 code (fresh, from a script; the running dev server started before A.7) against the shared database: the sweep assigned 3 of the most urgent waiting cases to the only on-duty counsellor (trigger SWEEP), filling them to the limit of 5, scheduled the next sweep and an open check for each (2 minutes, Critical); the open check on one of them left it with the holder (no other counsellor eligible); releasing the counsellor's unopened cases "as if going off duty" (without switching them off) sent all 5 back to the pool (5 `case.unassign` audit entries by SYSTEM, ids and reason only; 5 history rows ended OFF_DUTY). The shared database is back where it was (the counsellor holds nothing); only history and audit rows remain. The end-of-shift switch-off was not run (it would need a schedule on the shared demo account); it is covered by unit tests.
- **Decided:** nothing new.
- **Files:** `docs/hasini_updates.md`
- **Anushka should know:** a `shift.sweep` job is now queued in the shared database; only servers running A.7 code pick it up (yours on older code ignore it). Once a dev server runs A.7 code, it sweeps every minute and assigns waiting cases to on-duty counsellors (5 each at most); switching the demo counsellor off duty stops that.
- **Next:** A.8 (supervisor "Assign to" and the decided-by line).

## 2026-11-27 · A.8 · Supervisor "Assign to" and the decided-by line
- **Did:** new permission `case.assign` (supervisor only; a counsellor gets 403). `manualAssign` service: assign, reassign or unassign (back to the pool); a manual choice ignores the open-case limit and wind-down and is not undone by the not-opened check (AL-D13); closed case refused; target must be an active counsellor; audited with the supervisor as actor (`case.assign` rule MANUAL, or `case.unassign`); history row with `byUserId`; `case.updated` to the queues, the new holder and the previous holder; never changes the stage. Endpoints: `POST /cases/{id}/assign` and `GET /cases/{id}/assignment` (who holds the case, rule, how many were tied, language fallback, who assigned by hand, why it is waiting; the counsellor options with on-duty state, open cases and languages only for a supervisor). A supervisor's `PATCH /cases/{id}` with `assignedCounsellorId` now goes through the same service (was a bare field write with no history or audit). Case page: new assignment panel under the header with the "decided by" line for everyone who can see the case ("Assigned automatically: fewest open cases (of 3)", "Assigned by Nivara Supervisor", "Waiting in the pool: no counsellor is on duty") and, for supervisors, "Assign to" (on-duty counsellors first, then off-duty, each "name · n open · languages") with Assign and Unassign. New `staff.assign` text in five languages (hi, mr, ta, bn drafts for native review). Docs: `API_CONTRACTS.md` §5.1c. 7 new tests (decided-by line for every case, text for every rule, only supervisors may assign, request shape) plus the `case.assign` matrix row; typecheck, lint, 975 unit tests and `i18n:check` pass; trial merge: no conflicts.
- **Decided:** a separate `/assignment` endpoint instead of adding fields to `CaseDetailDto` (your rename changed those lines); the panel sits after the page header and the last import, away from your edits in `case-detail.tsx`.
- **Files:** `web/src/core/policies/rbac.ts`, `web/tests/unit/policies.test.ts`, `web/src/core/allocation/service.ts`, `web/src/contracts/shifts.ts`, `web/src/app/api/v1/staff/cases/[id]/assign/route.ts` (new), `.../cases/[id]/assignment/route.ts` (new), `.../cases/[id]/route.ts`, `web/src/components/staff/assignment-panel.tsx` (new), `web/src/components/staff/case-detail.tsx`, `web/messages/{en,hi,mr,ta,bn}.json`, `web/tests/unit/assignment-panel.test.ts` (new), `docs/API_CONTRACTS.md`, `docs/hasini_allocation.md`
- **Anushka should know:** add `case.assign` (supervisor) to the §4 matrix. Not yet checked in the app: needs a working supervisor login.
- **Next:** A.9 (seed: demo staff and shift patterns; shifts-only seed).

## 2026-11-27 · A.9 · Seed: demo staff and 24-hour shift cover
- **Did:** pure demo rota (`core/shifts/demo-rota.ts`): 6 counsellors, 2 per shift, whose languages together cover en, hi, mr, ta and bn in every shift; 1 operator and 1 supervisor per shift; everyone all week. A test runs the real coverage check on it: no gap in any hour on a Monday, Saturday or Sunday (≥ 2 counsellors, every language, a supervisor). `core/shifts/seed.ts` `seedShifts`: with `demoStaff` (called from `npm run seed`) it creates the extra demo accounts (counsellors 2–6, operators 2–3, supervisors 2–3) with passwords (and authenticator secrets for supervisors) written only to `.seed-output/shift-staff-credentials.txt`, keeps existing accounts' passwords, sets the rota languages and gives everyone in the rota a weekly pattern; without it (`npm run seed:shifts`, new) it creates no account and changes no password, and only gives a pattern to active counsellors/operators/supervisors who have none (spreading each role over Morning, Evening, Night). The demo e-mail domain and names are read from the main seed's own accounts, so it follows your renamed `@staff.nivara.test` accounts after your merge. 6 tests; typecheck, lint and 981 unit tests pass; trial merge (including `seed.ts` and `package.json`): no conflicts.
- **Decided:** kept the work in new files; `seed.ts` gets one import and one call in `main()`, `package.json` one line after `api:client`, both away from your edits. **Not run** by me: the full seed gives every staff login a new password on the shared database, and `seed:shifts` would put the shared demo accounts on shift rules (they could then only go on duty during their shift). The "empty database gets 24-hour cover" check needs a database of its own.
- **Files:** `web/src/core/shifts/demo-rota.ts` (new), `web/src/core/shifts/seed.ts` (new), `web/scripts/seed-shifts.ts` (new), `web/tests/unit/demo-rota.test.ts` (new), `web/scripts/seed.ts` (one import, one call), `web/package.json` (one line), `docs/hasini_allocation.md`
- **Anushka should know:** running `npm run seed` after this merge also creates 10 extra demo staff accounts and weekly patterns for all 12, so those accounts can go on duty only during their shift (others are unaffected, AL-D21). `npm run seed:shifts` is the gentle option for a shared database.
- **Next:** A.10 (text review: all new strings are already in five languages as drafts) and A.11 (e2e and finish).

## 2026-11-27 · A.10, A.11 · Words in five languages; allocation end-to-end test
- **Did:** A.10: every new staff string (`staff.shift`, `staff.rota`, `staff.nav.rota`, `staff.assign`) is in en, hi, mr, ta and bn; `npm run i18n:check` passes and no shift, rota or assignment screen has hard-coded text. A.11: `web/tests/e2e/allocation.spec.ts`: makes the demo counsellor the only one on duty (no shift pattern), sends a calm synthetic message through the integration API, and expects the new case in the counsellor's queue without a reload, assigned to that counsellor with rule ONLY_ELIGIBLE and trigger NEW_CASE, stage still NEW, and "Assigned automatically" on the case page; a second test checks a counsellor gets 403 on a case that is not theirs. It restores the duty flags and the counsellor's earlier cases afterwards and closes the case it made. Typecheck, lint and unit tests pass; trial merge: no conflicts.
- **Decided:** nothing new.
- **Not run:** `npm run e2e` (the staff logins in my `.seed-output` are out of date, so every staff e2e test fails at sign-in).
- **Files:** `web/tests/e2e/allocation.spec.ts` (new), `docs/hasini_allocation.md`
- **Anushka should know:** the hi, mr, ta and bn texts of the four blocks above are drafts and need a native speaker's review. The allocation e2e changes duty flags on the shared database while it runs and puts them back afterwards.
- **Next:** the allocation plan (A.0–A.11) is done on `hasini/portals-tracking`, waiting for your review and merge. Left: app checks for A.3, A.4, A.6b and A.8 and the e2e run, once I have current staff logins.

## 2026-12-01 · A.6b follow-up · Older end-to-end tests: counsellors see only their own cases
- **Did:** since A.6b a counsellor gets 403 on a case that is not theirs and only sees alerts for their own cases, so the older e2e tests that sign in as the demo counsellor and open a new case would fail. New helpers in `tests/e2e/helpers.ts`: `assignToDemoCounsellor(docket or case id)` gives the case to the demo counsellor the way a supervisor would (rule MANUAL, so the "not opened in time" check leaves it alone), and `releaseDemoAssignments()` (in `afterAll`) sends those cases back to the pool so the demo counsellor does not pile up open cases. Used in `staff.spec.ts` (`makeCritical` assigns before the first message, so the Critical alert still reaches the counsellor live within 5 s), `stakeholders.spec.ts` (`policeCase`) and `demo.spec.ts` (the queue search and the Pune approval). `accessibility.spec.ts` only loads the dashboard and needed nothing. No assertion was changed or removed. Typecheck, lint and 981 unit tests pass.
- **Decided:** the tests assign by a direct database write rather than through the supervisor endpoint, because a supervisor login is not needed just to set up a counsellor test.
- **Not run:** `npm run e2e` (staff logins in my `.seed-output` are out of date).
- **Files:** `web/tests/e2e/helpers.ts`, `web/tests/e2e/staff.spec.ts`, `web/tests/e2e/stakeholders.spec.ts`, `web/tests/e2e/demo.spec.ts`
- **Anushka should know:** on master `demo.spec.ts` is now `portal.spec.ts`; my two small changes there sit next to the counsellor sign-ins (see the trial-merge note in the commit). Any new e2e test that signs in as a counsellor and opens a case should call `assignToDemoCounsellor` first.
- **Next:** task 2 (allocation settings in the database), waiting for Hasini's yes.

## 2026-12-01 · A.6 follow-up · Allocation limits in the scoring config (AL-D4)
- **Did:** the allocation limits now live in `scoring_configs.allocationPolicy`, next to `alertPolicy`: `maxOpenCases` 5, `windDownMin` 30, `minCounsellorsPerHour` 2, `fallbackLanguages` ["hi","en"], `openWithinSec` {CRITICAL 120, HIGH 600, MODERATE 1800, LOW 3600, NONE 3600}. The built-in values are in a new `core/scoring/allocationDefaults.ts`, used by the built-in config. Validation (`core/scoring/config.ts`): whole numbers in range (1–50 open cases, 0–120 min wind-down, 1–50 counsellors, 30 s to a day to open), fallback languages from the five site languages with no repeats, and a higher band never gets longer to open (CRITICAL ≤ HIGH ≤ MODERATE ≤ LOW). A config saved before this has no `allocationPolicy`: validation fills in the defaults (a copy), so the active config on the shared database keeps working and nothing needs migrating. `allocateCase` reads the active config (the same 60 s cache scoring uses), the "not opened in time" job uses its `openWithinSec`, and the rota's coverage strip uses `minCounsellorsPerHour`. Changing a limit is done by creating and activating a new scoring config (versioned and audited, like `alertPolicy`). 13 new tests; typecheck, lint and 994 unit tests pass.
- **Decided:** the shift page's "last 30 minutes" and the extend-once window stay fixed at 30 minutes (the extension rule in §2.2); `windDownMin` only controls when allocation stops giving someone new cases.
- **Files:** `web/src/core/scoring/allocationDefaults.ts` (new), `web/src/core/scoring/types.ts`, `web/src/core/scoring/config.ts`, `web/src/core/scoring/defaultConfig.ts`, `web/src/models/scoring-config.ts`, `web/src/core/allocation/choose.ts`, `web/src/core/allocation/timeouts.ts`, `web/src/core/allocation/service.ts`, `web/src/core/shifts/service.ts`, `web/tests/unit/allocation-policy.test.ts` (new), `docs/DATABASE.md` §4.8, `docs/models.ts`, `docs/hasini_allocation.md`
- **Anushka should know:** this touches your scoring config files (one new field on the type, one validation block with a default, one line in the built-in config); scoring itself is unchanged. The admin "new config" form will now show and save `allocationPolicy`.
- **Next:** task 3 (sample cases: `autoAssign` switch), waiting for Hasini's yes.

## 2026-12-01 · A.6 follow-up · Cases held for a supervisor (`autoAssign` switch)
- **Did:** `startInteraction` takes a server-side option `autoAssign` (default on; never read from a request body). When it is `false`, the new case is stored with `autoAssign: false` and automatic allocation never assigns it: not as a new or returning case, not when someone goes on duty, not by the every-minute sweep (the waiting-case query `WAITING_FILTER` leaves it out, and `allocateCase` refuses it with reason `HELD`). The case page then says "Waiting in the pool: kept for a supervisor to assign"; a supervisor's "Assign to" still works. Cases without the field (every existing case) are assigned automatically as before. New text `staff.assign.reasons.HELD` in five languages (hi, mr, ta, bn are drafts for native review). 3 new tests; typecheck, lint, `i18n:check` and 997 unit tests pass.
- **Decided:** (Hasini, 1 Dec) a flag on the case instead of the sweep skipping the reserved sample docket range (`isSampleDocket`) as §8 of my plan said: it needs no docket range, works before H.5 exists, and also covers going on duty. §8 is updated. The sample cases themselves still wait for H.5 (on hold); its seed will call `startInteraction` with `autoAssign: false` and set each sample's starting assignment.
- **Files:** `web/src/models/case.ts`, `web/src/core/interactions/service.ts`, `web/src/core/allocation/service.ts`, `web/src/components/staff/assignment-panel.tsx`, `web/messages/{en,hi,mr,ta,bn}.json`, `web/tests/unit/allocation-hold.test.ts` (new), `docs/DATABASE.md` §4.1, `docs/models.ts`, `docs/hasini_allocation.md`
- **Anushka should know:** one new optional case field, `autoAssign`, stored only as `false`; nothing in the integration API sets it. `startInteraction` has one more optional input next to `isDemo`.
- **Next:** task 4 (supervisor event when a case is left waiting, AL-D9) or 5 (app checks as counsellor), waiting for Hasini's choice.

## 2026-12-01 · A.3, A.6b · Checked in the app as the counsellor
- **Did:** with Hasini signed in as the demo counsellor (dev server on localhost, shared database), checked:
  - **A.6b:** the queue showed exactly the 5 open cases held by this counsellor (all 5 given by the sweep), matching the database; no "Only my cases" filter; of the 284 open alerts in the database only the 3 for their own cases showed (on the page and from `/alerts`); opening someone else's case through the API gave 403 `FORBIDDEN` with nothing about the case in the reply.
  - **A.3:** this counsellor has no weekly pattern, so `/me/shift` says `hasPattern: false, enforced: false` and the duty switch shows no shift line (AL-D21). "Go off duty" worked: the 5 unopened cases went back to the pool (5 `case.unassign`), and the queue and the alerts emptied live without a reload. "Go on duty" picked up the 5 most urgent waiting cases again (trigger ON_DUTY, 5 `case.assign`), and they and their 3 alerts appeared live.
  - The counsellor is back as found: on duty, 5 open cases, 607 unassigned open cases in the database. No case was opened.
- **Decided:** nothing new.
- **Noticed:** going off duty took about 10 s with 5 cases (each is a reassignment try and then a release, one transaction at a time); the button stays greyed until it finishes. Fine for now; could be batched later. The dev server was not restarted after today's model changes; neither check uses the new fields.
- **Not checked:** the shift line and the off-shift refusal for someone who has a schedule (it would mean giving the shared demo counsellor a pattern); still covered by unit tests.
- **Files:** `docs/hasini_updates.md`, `docs/hasini_allocation.md`
- **Next:** task 4 (supervisor event when a case is left waiting, AL-D9), waiting for Hasini's yes.

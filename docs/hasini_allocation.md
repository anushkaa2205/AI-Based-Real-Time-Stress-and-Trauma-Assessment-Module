# Automatic Case Allocation and Staff Shifts: Plan for Hasini (`docs/hasini_allocation.md`)

> **Owner of the work:** Hasini Boddu (member 2). **Owner of the project and final say:** Anushka Kumari (member 1).
> **Written:** 26 Nov 2026. **Status:** Phase 1 (plan only). Nothing is built until Hasini says go and the doubts in section 9 are answered.
> **Requirement:** FR-CASE-02 "A case shall be assigned to a counsellor or responder, manually or automatically, based on language, district and workload." Also FR-ALR-01 (alerts reach on-duty counsellors and supervisors) and FR-ALR-03 (escalation after 2 minutes).
> **Read with:** `/CLAUDE.md` (rules), `docs/hasini_portals.md` §2 (how Hasini works: branch, files, doubts, logs), `docs/NIVARA_FLOW_AND_UI_PLAN.md` §9 (the look).
> **Branch:** `hasini/portals-tracking` (Hasini's decision, 26 Nov 2026: one branch; `master` is never merged into it; Anushka reviews and merges). Before every push: fetch, read Anushka's log, trial merge in memory against `origin/master` and `origin/anushka`; stop and ask on any conflict.
> **This plan replaces** parts of the on-hold items in `hasini_portals.md` where they clash (section 8).
> **Updated 26 Nov 2026 (Hasini's addition):** who sees which cases, alerts following the assignment, and an **URGENT** identity gap. See section 3A and doubts AL-D0, AL-D15 to AL-D20.

---

## 1. What this plan does, in short

1. **Shifts for 24/7 cover.** Counsellors, operators and supervisors work three fixed India-time shifts. The supervisor keeps the rota (weekly pattern, leave, swaps, extra shifts). Staff can extend once near the end.
2. **The on-duty switch follows the shift.** Outside your shift you cannot switch on (the server refuses too). Inside it you switch on by hand when you start. At the end you are switched off, but never in the middle of a case or call.
3. **Automatic allocation.** Every new case is given to one on-duty counsellor, chosen by fixed rules (language, workload, fairness), with the deciding rule saved and shown. If the counsellor does not open it in time, it goes to the next best one.
4. **Supervisor control.** A coverage strip shows gaps (too few counsellors, a language nobody covers, no supervisor). An "Assign to" menu lets the supervisor override any assignment.

### 1.1 What the code does today (checked 26 Nov 2026)

| Fact | Where |
|---|---|
| New cases land unassigned; nothing assigns them | `core/interactions/service.ts` (`startInteraction`) |
| `PATCH /cases/{id}` can set `assignedCounsellorId`, but no screen uses it. **Counsellors have `case.review` too, so today any counsellor could reassign any case through the API** | `app/api/v1/staff/cases/[id]/route.ts`, `core/policies/rbac.ts` (`case.review`: supervisor, counsellor) |
| The duty switch stores only `isOnDuty`, for counsellors and operators (supervisors have no switch) | `app/(staff)/duty-toggle.tsx`, `PATCH /me/duty`, `app/(staff)/layout.tsx` |
| `users.languages[]`, `districtId`, `isOnDuty` exist; `openCaseCount` is never updated (always 0) | `models/user.ts` |
| Any on-duty counsellor can open any case (`assignedOrOnDuty`) | `rbac.ts` line 68 |
| The **case does not store a language**; the interaction does (`uiLanguage`, `detectedLanguages[]`) | `models/case.ts`, `models/interaction.ts` |
| **Every new case gets a new `Subject`.** A returning person is linked only when the calling system sends the **same docket number** (then it is the same case). `subject_identities.phoneHash` exists "for de-duplication" but nothing writes or reads it | `startInteraction`, `DATABASE.md` §4.12 |
| Alert timing already lives in the versioned admin config: `scoring_configs.alertPolicy.criticalAckTimeoutSec = 120` | `models/scoring-config.ts` |
| Jobs run inside requests through `runDue()`; types in `JOB_TYPES` | `core/jobs/runDue.ts`, `models/enums.ts` |
| The seed makes **one account per role** (one counsellor, `en` + `hi`); every run gives every staff login a **new password** | `scripts/seed.ts` |
| Since H.2 the stage moves only after real staff actions; assigning must not move it | `core/cases/sync-status.ts` |
| **URGENT identity gap.** `identity.read` lets a counsellor read the victim's identity when `assignedCounsellorId` is their own id. Any counsellor can set `assignedCounsellorId` through `PATCH /cases/{id}` (they have `case.review` and `case.read`), so they can assign a case to themselves and then read the identity | `rbac.ts` (`identity.read`, `case.review`), `app/api/v1/staff/cases/[id]/route.ts` |
| Counsellors see and act on **every** case: `case.list` scope is "all"; `case.read` and `case.transcript.read` use `assignedOrOnDuty` (any on-duty counsellor); `case.review`, `recommendation.decide` and `followup.manage` are "full" for counsellors | `rbac.ts`, `core/cases/queue.ts`, `core/referrals/service.ts` (`recommendationInbox`) |
| Alerts reach **every** counsellor: `alert.created` is published only on `private-oncall`, which any role with full `alert.read` (operator, supervisor, counsellor) may join; `GET /alerts` is not filtered for counsellors; the banner's "Open case" link is shown to every counsellor | `core/pipeline/score.ts` (`raiseAlertIfNeeded`), `lib/realtime/authorize.ts`, `app/api/v1/staff/alerts/route.ts`, `app/(staff)/layout.tsx` |
| Counsellors listen on the queue channels (`private-queue-national` / `-{district}`), whose `case.updated` events carry every case's docket, band and SVI | `app/(staff)/counsellor/page.tsx`, `lib/realtime/authorize.ts` |

### 1.2 Answers to Hasini's questions

1. **Does the case store its language?** No, only the interaction (`uiLanguage`, chosen by the person or the calling system; `detectedLanguages[]` from analysis). **Plan:** copy `uiLanguage` onto a new `cases.language` when the case is created, and update it when a later interaction on the same docket uses another language. Allocation reads `cases.language`.
2. **How do we know "this person has written before"?** Today only through the **same docket**: a later interaction on an existing case. For that case the continuity rule picks **the counsellor who last held it** (from the new assignment log, section 3.3). A *new* docket from the same person cannot be linked: no code writes `subject_identities`, and linking by phone would read the PII database for routing. That is a doubt (**AL-D6**); the plan does not do it.
3. **Where should the limits live?** In the same versioned admin config as the alert timing: a new `allocationPolicy` block in `scoring_configs` (max open cases, not-opened limits per band, minimum counsellors per hour, wind-down minutes, fallback languages). Changing it then follows the existing versioned, audited "activate a config" flow, and the pure function receives it as an argument (doubt **AL-D4**). The **shift times** (06:00 / 14:00 / 22:00) are fixed constants in code, as the task says.
4. **Query or stored counter for open cases?** **Query, plus a write on the counsellor's user document to make it race-safe** (section 4.4). The stored `openCaseCount` would drift (every close, reassign, deletion or failed write must adjust it). A query is always right, and the race is handled by a transaction that also writes the counsellor's document, so two parallel assignments to the same person conflict and one retries. `openCaseCount` stays in the schema, unused (doubt **AL-D5**: remove it later).

---

## 2. Shifts (Part A)

### 2.1 The three shifts (India time, Asia/Kolkata)

| Shift | Start | End | Note |
|---|---|---|---|
| `MORNING` | 06:00 | 14:30 | |
| `EVENING` | 14:00 | 22:30 | |
| `NIGHT` | 22:00 | 06:30 next day | belongs to the **date it starts**: "Monday night" = Mon 22:00 → Tue 06:30 |

30-minute overlaps are the handover. India has no daylight saving, so India time is always UTC+05:30. The pure helpers use that fixed offset (no library) and `Intl.DateTimeFormat` only for showing times. This is written down so nobody adds a timezone library.

### 2.2 The rota (kept by the supervisor)

- **Weekly pattern** per person: shift + weekdays, valid from a date (and optionally to a date). Example: "Priya: MORNING, Mon–Fri".
- **One-off exceptions** for a date:
  - `LEAVE`: no shift that date.
  - `CHANGE`: a different shift that date (swaps are two `CHANGE`s, one per person).
  - `EXTRA`: an extra window with exact start and end (≤ 12 h), e.g. "today 22:00–02:00, covering for Ravi". Audited (`shift.extra`).
- **Extension** (by the staff member, not the supervisor): once per shift, only in its last 30 minutes, +30 or +60 minutes, reason 5–200 characters. Audited (`shift.extend`). Stored as an exception of kind `EXTENSION`.
- **People with no schedule** (no weekly pattern), for example staff the admin has just created, are **not limited by shifts**: their duty switch works as before, at any time (AL-D7, AL-D21, Hasini 26 Nov 2026). The rules below apply only once the supervisor gives someone a pattern.

The **effective windows** of a person around `now` = pattern shifts for the dates around now − `LEAVE`, replaced by `CHANGE`, plus `EXTRA`, with `EXTENSION` added to the end of the shift it extends. Overlapping windows are merged.

### 2.3 The duty switch follows the shift

| Moment | Switch | What the person sees |
|---|---|---|
| Has a schedule, outside every effective window | **Off and disabled** (server returns `OFF_SHIFT`, see §5.3) | "Your next shift starts at 14:00" (or "No shift planned. Ask your supervisor.") |
| Inside a window | Enabled; switching on is by hand | "Evening shift · until 22:30" |
| Last 30 minutes (wind-down) | Still on; **no new cases** | "Shift ends at 22:30 · Extend" (button, once) |
| Shift over, nothing in hand | Switched **off automatically** (audit `staff.duty`, reason `SHIFT_END`) | "Your shift has ended" |
| Shift over, a case or call in hand | Stays on until it is done, then off | "Your shift has ended. Finish what you are doing; you will be switched off." |

"In hand" (doubt **AL-D8**): an operator with an `ACTIVE` interaction they claimed, or a counsellor whose assigned case was opened in the last 15 minutes and still has an `ACTIVE` interaction. A hard stop at end + 2 h switches them off anyway, and the supervisor sees it.

At the end, cases assigned to them that they **have not opened** go back and are reassigned at once. Cases they **opened** stay with them unless they or the supervisor hand them over.

### 2.4 Coverage strip (supervisor)

For a chosen date, 24 columns (one per hour, India time). Rows: counsellors scheduled, operators scheduled, supervisors scheduled, and one row per language (en, hi, mr, ta, bn) with the number of scheduled counsellors who speak it. A column is **red** when:
- fewer counsellors than `allocationPolicy.minCounsellorsPerHour` (default 2),
- any supported language has 0 counsellors,
- no supervisor (supervisors are escalation level 1 for Critical alerts, FR-ALR-03).

"Scheduled" means effective windows (patterns + exceptions), not who is on duty right now. Hovering or tapping a column lists the names. Every cell has a written value (colour is never the only signal).

---

## 3. Allocation (Part B)

### 3.1 The pure choice

`core/allocation/choose.ts`, the same pattern as `core/cases/lifecycle.ts`: no database, no clock, no randomness inside.

```ts
export interface CaseFacts {
  caseId: string;
  language: string | null;          // cases.language
  band: RiskBand | null;
  districtId: string | null;
  previousCounsellorId: string | null; // continuity (§1.2 answer 2)
  excludeCounsellorIds: string[];      // e.g. the one who did not open it in time
}
export interface Candidate {
  id: string;
  role: Role; isActive: boolean; isOnDuty: boolean;
  languages: string[];
  districtId: string | null;
  shiftWindows: { start: Date; end: Date }[]; // effective windows around now (§2.2)
  openCases: number;          // query, §4.4
  openHighOrCritical: number; // query
  assignedToday: number;      // India date, from case_assignments
  lastAssignedAt: Date | null;
}
export type Decision =
  | { counsellorId: string; decidedBy: DecidedBy }
  | { counsellorId: null; reason: "NO_ONE_ON_DUTY" | "ALL_AT_LIMIT" | "ALL_WINDING_DOWN" | "NO_LANGUAGE_MATCH" };
export interface DecidedBy { rule: AllocationRule; tiedBefore: number; languageMatch: "EXACT" | "FALLBACK" }
export function chooseCounsellor(c: CaseFacts, candidates: readonly Candidate[], now: Date, random: (n: number) => number, policy: AllocationPolicy): Decision;
```

`random(n)` returns an integer in `[0, n)`. Production passes Node's built-in `crypto.randomInt`; tests pass a fixed function. No new dependency.

**Step 1: filters** (all must pass): role `COUNSELLOR`, `isActive`, `isOnDuty`, inside an effective window **and** not in its last `windDownMin` (30) minutes (a counsellor with **no schedule** counts as inside a shift while on duty, AL-D21), `openCases < maxOpenCases` (5), not in `excludeCounsellorIds`, and speaks `language`. If nobody passes the language filter, run the filters again with `fallbackLanguages` (`hi`, `en`) and mark the match `FALLBACK`. A case with no language skips the language filter. If still nobody: no assignment, with the most specific reason.

**Step 2: tie-breakers**, in order; stop at the first that leaves exactly one:

| # | `AllocationRule` | Keeps |
|---|---|---|
| 1 | `CONTINUITY` | `previousCounsellorId`, if still in the list |
| 2 | `EXACT_LANGUAGE` | exact language matches over fallback matches |
| 3 | `FEWEST_OPEN` | fewest `openCases` |
| 4 | `FEWEST_HEAVY` | **High or Critical cases only:** fewest `openHighOrCritical` |
| 5 | `FEWEST_TODAY` | fewest `assignedToday` (India date) |
| 6 | `LONGEST_IDLE` | earliest `lastAssignedAt` (never assigned = earliest) |
| 7 | `MOST_SHIFT_LEFT` | most minutes left in the current window |
| 8 | `SAME_DISTRICT` | same `districtId` as the case |
| 9 | `RANDOM` | `random(tied.length)` among those left |

A rule that keeps nobody (for example no previous counsellor) is skipped, not applied. `decidedBy` records the rule that left one, and how many were tied before it (e.g. "rule 3: fewest open cases" or "random among 2").

### 3.2 When allocation runs

| Trigger | Where | What |
|---|---|---|
| A new case is created | `startInteraction`, **after** the case is saved | allocate this case |
| A later interaction on an existing **unassigned** case | `startInteraction` | allocate (continuity applies) |
| A counsellor switches on duty | `PATCH /me/duty` | allocate waiting unassigned cases, most urgent first (queue order), until nobody eligible is left |
| An assigned case is not opened in time | new job `case.openCheck` | reassign, excluding the one who missed it |
| A counsellor goes off duty (by hand, or at shift end) with unopened cases | `PATCH /me/duty`, job `shift.sweep` | unassign those and reallocate them |
| Every minute | recurring job `shift.sweep` | end-of-shift switch-offs, and a retry for any still-unassigned open case |

Never allocated: `CLOSED` cases (D1: a new message on a closed case does not reopen or reassign it), and cases a supervisor assigned by hand (§3.5) until that person goes off duty.

### 3.3 Not opened in time

When a case is assigned, a `case.openCheck` job is created for `assignedAt + limit`. Limits (`allocationPolicy.openWithinSec`, to confirm, doubt **AL-D2**): Critical 120 s (same as alert escalation), High 600 s, Moderate 1 800 s, Low and not yet scored 3 600 s. If the job finds the case still assigned to the same person and **not opened by them** (`cases.assignment.openedAt` empty), it reassigns with `excludeCounsellorIds = [that person]`. If nobody else is eligible, it stays with them and the supervisor is told (§3.6).

"Opened" = the assigned counsellor loads the case page (`GET /cases/{id}`, which already writes `case.view`). The route sets `assignment.openedAt` the first time `user.id === assignedCounsellorId`. Opening by someone else does not count.

### 3.4 Race safety (two cases at the same moment)

Each assignment is one MongoDB transaction:
1. read the counsellor's open cases (query) inside the transaction;
2. if `< maxOpenCases`: set the case's assignment **only if it is still unassigned (or still held by the expected person, for reassignment)** and `$inc` a small counter `allocationSeq` on **the counsellor's user document**;
3. insert the `case_assignments` row and the audit entry.

Two parallel transactions for the same counsellor both write that user document, so MongoDB rejects one with a write conflict; it re-runs the choice with fresh counts (up to 5 tries, then the case stays in the shared queue and the sweep retries it). Two transactions for the same case both write the case, so only one wins. Result: never more than `maxOpenCases`, never two people on one case. `case.updated` is published **after** commit.

### 3.5 Supervisor "Assign to" (manual override)

On the case page, supervisors see "Assign to": on-duty counsellors with their open-case count and languages (and off-duty ones, greyed, in a second group). Choosing one assigns at once, even over the limit or in wind-down (a manual choice always wins), with `decidedBy.rule = "MANUAL"`. Audited. Choosing "Unassign" puts it back for automatic allocation. A manual assignment is not undone by `case.openCheck` (the supervisor decided), only by that person going off duty.

### 3.6 Nobody eligible

The case stays unassigned in the shared queue (as today). The supervisor is told: an "Unassigned: no counsellor available" tag on the case in every queue (from `assignment.waitingReason`) and a count on the coverage page. How to notify in real time is doubt **AL-D9** (new event vs. reuse `case.updated`). The next `PATCH /me/duty` (switch on) or `shift.sweep` assigns it.

### 3.7 What allocation never does

- **Never changes the case stage** (H.2): only the assigned or any counsellor opening the case moves it to "Being reviewed".
- Never approves or rejects anything (rule 7).
- Audit entries carry rule names, counts and ids only, never victim text (rule 9).
- Never uses caste, community or any identity field (rule 10). Language is the person's chosen language, not identity.

---

## 3A. Who sees which cases, alerts, and the identity gap (Hasini's decision, 26 Nov 2026)

### 3A.1 The rule

- **The shared queue is a backend pool. Counsellors never see it.**
- **A counsellor's portal shows only the cases assigned to them**: the case queue (and the stage tabs and counts of H.4), Approvals, the case page, transcripts, assessments, notes, follow-ups. Enforced **on the server**, not only in the UI.
- **Supervisors see the whole pool**, including unassigned cases, and are the **only** ones who assign or reassign.
- District officers, state and ministry admins, police and welfare keep their current views (unchanged).

### 3A.2 What changes on the server

| Where | Today | After |
|---|---|---|
| `core/cases/queue.ts` (`caseQueue`) | filters by what the client sends (`assignedTo=me` is optional) | for a **counsellor**, `assignedCounsellorId = user.id` is always added, whatever filter is sent (a counsellor's `assignedTo=unassigned` or someone else's id returns nothing) |
| `rbac.ts` `case.read`, `case.transcript.read` (COUNSELLOR) | `assignedOrOnDuty` (any on-duty counsellor) | **assigned to this counsellor** (`r.assignedCounsellorId === u.id`); otherwise 403 |
| `rbac.ts` `case.assessment.read`, `case.review`, `recommendation.decide`, `followup.manage` (COUNSELLOR) | full (any case) | **own cases only** (same check), doubt AL-D16 |
| `recommendationInbox` (Approvals) | all proposals for a counsellor | a counsellor's inbox lists only proposals on cases assigned to them (supervisor: all, as today) |
| `PATCH /cases/{id}` | any counsellor may set `assignedCounsellorId` | **a non-supervisor sending `assignedCounsellorId` gets 403** (`FORBIDDEN`), even with other fields; the field is not ignored. Counsellors can still change the **stage** of their own case through this route. Supervisors may assign here or through `POST /cases/{id}/assign` (same service) |
| `rbac.ts` `identity.read` (COUNSELLOR) | assigned + `shareWithCounsellor` | unchanged rule, but now safe, because only a supervisor (or the allocation system) can make someone the assignee |
| `rbac.ts` `case.list` (COUNSELLOR) | scope "all" | scope "own" (new `ListScope` kind, or the queue override above), doubt AL-D16 |

### 3A.3 Alerts follow the assignment

- A **Critical or High** alert goes to the **case's assigned counsellor** and to **supervisors**. If the case is unassigned, to **supervisors only**. Escalation is unchanged: level 1 supervisors, level 2 district officer (FR-ALR-03).
- **Channels.** `alert.created` today goes only to `private-oncall`, which every counsellor, operator and supervisor joins. After: a new personal channel **`private-user-{userId}`** (only that user may subscribe) for the assigned counsellor, plus `private-supervisors`. When a case is (re)assigned while its alert is open, the new assignee gets the alert on their channel. `private-oncall` is no longer used for alerts (doubt AL-D17: what operators get).
- **`GET /alerts`** for a counsellor lists only alerts on cases assigned to them; `POST /alerts/{id}/ack` by a counsellor is allowed only for their own cases (`alert.read` becomes resource-checked for COUNSELLOR).
- **The banner's "Open case" link** is then always a case the counsellor can open, because the list only holds their own cases. Supervisors keep the link for every alert.
- **Queue updates.** Counsellors stop subscribing to the queue channels; their queue listens on `private-user-{id}`, where `case.updated` (and `case.assigned`, doubt AL-D18) is published for their own cases only. Supervisors keep the queue channels.
- **Assignment ends an alert's reach.** When a case is reassigned, the previous counsellor no longer sees its alert (the list is filtered on every poll).

### 3A.4 The URGENT identity fix (its own task, before everything else)

Task **A.U** (section 10) fixes only the gap, so it can ship on its own: `PATCH /cases/{id}` returns 403 when a non-supervisor sends `assignedCounsellorId`. It touches one route and its test, no permission table, no model. Everything else in this section waits for its doubts.

### 3A.5 Sample cases

Each seeded counsellor must still see at least 2 cases. With 6 seeded counsellors (AL-D12) that needs 12 assigned samples, but `hasini_portals.md` §5.1 has 8 (and S2 is meant to be unassigned, so supervisors see the pool). Suggested: add S9–S13 (synthetic, calm, non-graphic, same reserved docket range), assign 12 of them two per counsellor by name in `seed-samples`, keep S2 unassigned (doubt AL-D19).

---

## 4. Data model changes (need Anushka's OK, doubt AL-D3; `DATABASE.md` and `docs/models.ts` updated in the same commit)

### 4.1 New collection `shift_patterns`

| Field | Type | Notes |
|---|---|---|
| `userId` | ObjectId → users | COUNSELLOR, OPERATOR or NHAA_SUPERVISOR |
| `shift` | enum `SHIFTS` (`MORNING`, `EVENING`, `NIGHT`) | |
| `weekdays` | int[] (0 = Sunday … 6) | India date the shift **starts** |
| `validFrom`, `validTo` | String `YYYY-MM-DD` (India date) | `validTo` optional |
| `createdById`, timestamps | | |

Index `{userId: 1, validFrom: 1}`.

### 4.2 New collection `shift_exceptions`

| Field | Type | Notes |
|---|---|---|
| `userId` | ObjectId → users | |
| `date` | String `YYYY-MM-DD` | India date |
| `kind` | enum `SHIFT_EXCEPTION_KINDS` (`LEAVE`, `CHANGE`, `EXTRA`, `EXTENSION`) | |
| `shift` | enum `SHIFTS` | for `CHANGE`, and for `EXTENSION` (which shift it extends) |
| `start`, `end` | Date | for `EXTRA` |
| `minutes` | 30 or 60 | for `EXTENSION` |
| `reason` | String ≤ 200 | for `EXTRA` and `EXTENSION`; staff wording, **never** case or victim text |
| `createdById`, timestamps | | |

Index `{userId: 1, date: 1}`; unique partial index on `{userId, date, shift}` where `kind = EXTENSION` (once per shift).

### 4.3 New collection `case_assignments` (append-only history)

| Field | Type | Notes |
|---|---|---|
| `caseId`, `counsellorId` | ObjectId | |
| `at` | Date | |
| `trigger` | enum `ASSIGNMENT_TRIGGERS` (`NEW_CASE`, `RETURNING`, `ON_DUTY`, `NOT_OPENED`, `OFF_DUTY`, `SWEEP`, `MANUAL`) | |
| `rule` | enum `ALLOCATION_RULES` (+ `MANUAL`) | |
| `tiedBefore`, `languageMatch` | number, `EXACT`/`FALLBACK` | |
| `byUserId` | ObjectId | supervisor for `MANUAL`, else empty (system) |
| `endedAt`, `endReason` | Date, enum (`NOT_OPENED`, `OFF_DUTY`, `MANUAL`, `CLOSED`) | |

Indexes `{counsellorId: 1, at: -1}` (today's count, last assignment), `{caseId: 1, at: -1}` (continuity).

### 4.4 Changes to existing collections

- `cases`: `language` (String); `assignment` sub-document `{ at, rule, tiedBefore, languageMatch, trigger, openedAt, manual: Boolean, waitingReason }` next to the existing `assignedCounsellorId`.
- `users`: `allocationSeq` (Number, default 0; only written to make parallel assignments conflict, §3.4). `openCaseCount` stays, unused (AL-D5). Supervisors can have a duty switch (AL-D10).
- `scoring_configs`: `allocationPolicy { maxOpenCases: 5, windDownMin: 30, minCounsellorsPerHour: 2, fallbackLanguages: ["hi","en"], openWithinSec: { CRITICAL: 120, HIGH: 600, MODERATE: 1800, LOW: 3600, NONE: 3600 } }` (AL-D4).
- `models/enums.ts`: `SHIFTS`, `SHIFT_EXCEPTION_KINDS`, `ALLOCATION_RULES`, `ASSIGNMENT_TRIGGERS`; `JOB_TYPES` += `case.openCheck`, `shift.sweep`.

"Open cases" for the limit = cases assigned to the counsellor with stage `NEW`, `UNDER_REVIEW` or `ACTION_TAKEN`. `FOLLOW_UP_SCHEDULED` and `CLOSED` do not count, otherwise every counsellor reaches 5 within days (doubt **AL-D11**).

---

## 5. API changes (contracts in Zod; `API_CONTRACTS.md` updated after approval, AL-D3)

### 5.1 Staff: shifts

| Method | Path | Who | Body → Response |
|---|---|---|---|
| `GET` | `/me/shift` | self | → `{ current: Window \| null, next: Window \| null, windDown: boolean, canExtend: boolean, ended: boolean }` |
| `POST` | `/me/shift/extend` | self (in last 30 min, once) | `{ minutes: 30 \| 60, reason }` → `{ current: Window }` |
| `GET` | `/shifts/patterns?userId=` | supervisor | → `{ items: Pattern[] }` |
| `PUT` | `/shifts/patterns/{userId}` | supervisor | `{ patterns: { shift, weekdays[], validFrom, validTo? }[] }` → `{ items }` (replaces the person's pattern) |
| `GET` | `/shifts/exceptions?from=&to=&userId=` | supervisor | → `{ items }` |
| `POST` | `/shifts/exceptions` | supervisor | `{ userId, date, kind: LEAVE \| CHANGE \| EXTRA, shift?, start?, end?, reason? }` → item |
| `DELETE` | `/shifts/exceptions/{id}` | supervisor | → `204` |
| `GET` | `/shifts/coverage?date=` | supervisor | → `{ date, hours: [{ hour, counsellors, operators, supervisors, languages: Record<lang, number>, gaps: Gap[] }] }` |
| `GET` | `/shifts/staff` | supervisor | → people with role, languages, isOnDuty, open cases, current window (for the rota editor and "Assign to") |

`Window = { shift: Shift \| "EXTRA", start: ISO, end: ISO }`.

### 5.2 Staff: assignment

| Method | Path | Who | Body → Response |
|---|---|---|---|
| `POST` | `/cases/{id}/assign` | supervisor | `{ counsellorId: ObjectId \| null }` → case detail (null = unassign, back to automatic) |
| `GET` | `/cases/{id}` | (as today) | adds `assignment: { at, rule, tiedBefore, languageMatch, manual }` to the staff case detail |
| `PATCH` | `/cases/{id}` | counsellor (own case), supervisor | stage changes as today. `assignedCounsellorId` from a **non-supervisor → 403 `FORBIDDEN`** (never silently ignored); from a supervisor → the same service as `/assign` (§3A.2, AL-D0) |

### 5.3 Changed: duty

`PATCH /me/duty { isOnDuty: true }` outside an effective window → `409 OFF_SHIFT` (new error code, problem+json, detail "Your next shift starts at …"). Switching on runs allocation for waiting cases; switching off returns unopened cases.

### 5.4 Errors (new codes, `API_CONTRACTS.md` §9)

`OFF_SHIFT` (409), `EXTEND_NOT_ALLOWED` (409: not in the last 30 minutes, or already extended), `SHIFT_CONFLICT` (409: an exception that contradicts another on the same date).

---

## 6. Screens (look: `NIVARA_FLOW_AND_UI_PLAN.md` §9; every string in `messages/*.json`, five languages)

1. **Duty switch** (sidebar, `duty-toggle.tsx`): shows the current or next shift under the switch; disabled with the next-start text outside a shift; "Extend" button (30 or 60 minutes + reason) in wind-down; "Your shift has ended" state. For counsellors, operators and (AL-D10) supervisors.
2. **Rota editor** (new page `/rota`, supervisor; new nav entry): a table, people × weekdays, each cell a shift picker; below it, a list of exceptions for the next 14 days with "Add leave / change / extra shift". Real table with an empty state and a skeleton.
3. **Coverage strip** (top of `/rota`): date picker and the 24-hour strip (§2.4), gaps in red with a written label, names on hover/tap.
4. **"Assign to" menu** (case page header, supervisor only, `assign-menu.tsx`): on-duty counsellors with "3 open · en, hi", off-duty ones greyed; "Unassign".
5. **"Decided by" line** (case page, under "Assigned to"): "Assigned automatically · rule 3: fewest open cases" / "random among 2" / "assigned by Nivara Supervisor". Staff only; never on any public page.
6. **Queue**: a counsellor's queue holds only their own cases, so the "Only my cases" checkbox is hidden for counsellors (kept for supervisors, next to a new "Unassigned" filter). A newly assigned case appears live (`private-user-{id}`). Unassigned-with-no-one-available cases carry a tag (supervisors only).
7. **Alert banner**: counsellors see only alerts on their own cases; supervisors see all (§3A.3).

---

## 7. Files

### 7.1 New files (Hasini's)

| File | What |
|---|---|
| `web/src/core/shifts/times.ts` | pure: `SHIFT_TIMES`, `indiaDate`, `windowsFor(patterns, exceptions, around)`, `isWithinShift`, `minutesLeftInShift`, `nextShiftStart`, `inWindDown`, `canExtend`, `coverageFor(day)` |
| `web/src/core/shifts/service.ts` | rota CRUD, extend, extra, the effective windows for a set of users |
| `web/src/core/allocation/choose.ts` | pure: `chooseCounsellor` |
| `web/src/core/allocation/service.ts` | load candidates, run the choice, the race-safe transaction, assignment log, audit, events; `allocateCase`, `allocateWaiting`, `releaseUnopened` |
| `web/src/models/shift-pattern.ts`, `shift-exception.ts`, `case-assignment.ts` | models (after AL-D3) |
| `web/src/contracts/shifts.ts` | Zod contracts for §5 (contracts folder is shared: AL-D3) |
| `web/src/app/api/v1/staff/me/shift/route.ts`, `me/shift/extend/route.ts`, `shifts/**/route.ts`, `cases/[id]/assign/route.ts` | routes |
| `web/src/app/(staff)/rota/page.tsx` | rota page |
| `web/src/components/staff/rota-editor.tsx`, `coverage-strip.tsx`, `assign-menu.tsx` | screens |
| `web/scripts/seed-shifts.ts` | shifts-only seed for a shared database (does not touch passwords, AL-D12) |
| `web/tests/unit/shift-times.test.ts`, `allocation-choose.test.ts`, `allocation-race.test.ts` | unit tests |
| `web/tests/e2e/allocation.spec.ts` | e2e |

### 7.2 Existing files to change

**On Hasini's lists already:** `core/cases/sync-status.ts` (untouched in behaviour; only read), `app/api/v1/staff/cases/[id]/route.ts` (set `openedAt`; drop `assignedCounsellorId` from PATCH after AL-D1), `components/staff/case-detail.tsx` (decided-by line, Assign menu), `components/staff/case-queue.tsx` (no-one-available tag).

**For §3A (visibility and alerts), shared, need Anushka's OK (AL-D0, AL-D15 to AL-D18):** `core/policies/rbac.ts` (case.read, case.transcript.read, case.assessment.read, case.review, recommendation.decide, followup.manage, alert.read, case.list for COUNSELLOR), `core/cases/queue.ts`, `core/referrals/service.ts` (`recommendationInbox`), `lib/realtime/channels.ts` (`private-user-{id}`), `lib/realtime/authorize.ts`, `core/pipeline/score.ts` (`raiseAlertIfNeeded` publish targets), `app/api/v1/staff/alerts/route.ts`, `app/api/v1/staff/alerts/[id]/ack/route.ts`, `app/(staff)/counsellor/page.tsx`, `app/(staff)/layout.tsx` (channels), `components/staff/case-queue.tsx`, `tests/unit/policies.test.ts`, `tests/unit/route-guards.test.ts`, `docs/API_CONTRACTS.md` §4 (matrix) and §7 (events).

**Shared, need Anushka's OK (AL-D3):** `models/case.ts`, `models/user.ts`, `models/scoring-config.ts`, `models/enums.ts`, `models/index.ts`, `core/policies/rbac.ts` (AL-D1), `core/interactions/service.ts` (call allocation after the case is created), `core/jobs/runDue.ts` (two job types), `app/api/v1/staff/me/duty/route.ts`, `app/(staff)/duty-toggle.tsx`, `app/(staff)/layout.tsx` (switch for supervisors, shift line), `lib/staff-nav.ts` (`/rota`), `contracts/staff.ts`, `messages/*.json`, `scripts/seed.ts`, `docs/DATABASE.md`, `docs/models.ts`, `docs/API_CONTRACTS.md`.

**Note on Anushka's rename:** this branch still has the old names (`isDemo`, `core/demo`). The plan does not touch those files or names, so nothing here should clash; every push gets a trial merge first.

---

## 8. What this replaces in `hasini_portals.md` (allocation is the final word)

| On-hold item | Now |
|---|---|
| Idea ⑤ "Take case" button (counsellor claims a case) | **Replaced** by automatic allocation plus the supervisor "Assign to" menu. Counsellors do not claim cases (AL-D1 asks whether they may still pick an unassigned case). |
| Idea ⑥ supervisor handover page | **Partly replaced**: the coverage strip and the "no counsellor available" count live on `/rota`. A full handover page stays on hold. |
| D1 (closed case with a new message) | Compatible: allocation never touches `CLOSED` cases. The "show in the default queue" part stays on hold. |
| H.5 sample cases | Samples are created through `startInteraction`, which would now allocate them. `startInteraction` gets an `autoAssign` option (default on); `seed-samples` passes `false` and sets each sample's starting assignment itself, so S2 stays unassigned. ~~The sweep skips the reserved sample range (`isSampleDocket`).~~ *Changed 2026-12-01 (Hasini): instead, `autoAssign: false` is stored on the case (`cases.autoAssign`), and automatic allocation (new case, returning, on duty, sweep) skips it with waiting reason `HELD`; a supervisor can still assign it. This needs no docket range and works for any case.* **And** every seeded counsellor must see at least 2 samples (§3A.5): add S9–S13 and assign 12 samples two per counsellor (AL-D19). |
| `hasini_portals.md` §4.2 counsellor queue ("decide who to help first", all open samples visible) | **Replaced**: a counsellor's queue shows only their own cases (§3A). The stage tabs and counts of H.4 count only their own cases. The full pool view belongs to supervisors. |
| `hasini_portals.md` §4.3 Approvals (S1, S3, S4 for counsellors) | Counsellors see only proposals on their own cases; supervisors see all. |
| `hasini_portals.md` §7 "no permission changes" | Superseded for this plan by AL-D1 (only with Anushka's OK). |
| H.4, H.6 part 2, other ideas | Unaffected. |

---

## 9. Doubts: ask Anushka before building on them

| # | Question | Suggested answer (needs Anushka's yes) |
|---|---|---|
| **AL-D0** | **URGENT, fix on its own first (task A.U).** Any counsellor can set `assignedCounsellorId` through `PATCH /cases/{id}` (they have `case.review` and `case.read`). `identity.read` lets the assigned counsellor read the victim's name, phone and address (with `shareWithCounsellor`). So a counsellor can assign any case to themselves and read the identity. | Fix now, alone: `PATCH /cases/{id}` returns **403** when a non-supervisor sends `assignedCounsellorId` (not silently ignored); counsellors can still change the stage. Tests: blocked self-assignment, then `identity.read` still denied. |
| AL-D1 | **Permissions (`rbac.ts`).** (a) New actions `shift.manage` (supervisor: rota, extra shifts, coverage) and `shift.self` (counsellor, operator, supervisor: own shift, extend). (b) Assignment is supervisor-only: new action `case.assign`, used by `POST /cases/{id}/assign` and by `PATCH` when it carries `assignedCounsellorId`. (c) Can an on-duty counsellor still open **any** case (`assignedOrOnDuty`)? | (a) yes; (b) yes; (c) **no (Hasini's decision, §3A)**: a counsellor opens only cases assigned to them; otherwise 403. |
| AL-D2 | Not-opened limits | Critical 2 min (same as alert escalation), High 10, Moderate 30, Low and unscored 60. |
| AL-D3 | New collections `shift_patterns`, `shift_exceptions`, `case_assignments`; new fields on `cases`, `users`, `scoring_configs`; new enums and job types; new contracts file and endpoints; new error codes. OK to change the shared model, contract and doc files listed in §7.2? | Yes, each with `DATABASE.md`, `docs/models.ts` and `API_CONTRACTS.md` in the same commit. |
| AL-D4 | Allocation limits in `scoring_configs.allocationPolicy` (versioned, audited, admin-activated), not a new settings collection | Yes: same place and flow as `alertPolicy`. |
| AL-D5 | `users.openCaseCount` is never updated. Leave it unused (open cases counted by query) or remove it? | Leave it now; remove in a later clean-up. |
| AL-D6 | Continuity across **different** dockets (same person, new docket) would need `subject_identities.phoneHash`, i.e. reading the PII database for routing. Do it? | No. Continuity only within the same docket. |
| AL-D7 | A newly created counsellor/operator/supervisor has no rota. Can they go on duty? | **Yes (Hasini, 26 Nov 2026):** people with no schedule switch on and off as before; the shift check applies only to people who have been given a pattern (AL-D21). |
| AL-D8 | End of shift with work in hand: what counts as "in hand", and is there a hard stop? | Operator: an `ACTIVE` claimed interaction. Counsellor: an assigned case opened in the last 15 min that still has an `ACTIVE` interaction. Hard stop at end + 2 h. |
| AL-D9 | Telling the supervisor that nobody could be assigned: new real-time event `allocation.unassigned` on the supervisors' channel (API_CONTRACTS §7), or only a tag and a count from the existing `case.updated`? | New event: supervisors need to know at once (it is a staffing gap). |
| AL-D10 | Supervisors get shifts. Do they also get the duty switch (today only counsellors and operators)? | Yes, so coverage and escalation match who is really there. Alerts still go to the supervisors' channel as today. |
| AL-D11 | Which stages count as an "open case" for the limit of 5? | `NEW`, `UNDER_REVIEW`, `ACTION_TAKEN`. Not `FOLLOW_UP_SCHEDULED` or `CLOSED`. |
| AL-D12 | **Seed.** 24-hour cover needs about 6 counsellors (2 per shift, ≥ 2 languages each), 3 operators and 3 supervisors; today the seed makes one of each. And every `npm run seed` gives every staff login a new password (your H.0 note: do not run it on the shared database). OK to (a) add these demo staff to `seed.ts`, and (b) add `npm run seed:shifts`, which only adds shift patterns for existing staff and never touches passwords? | (a) yes, synthetic names; (b) yes. Hasini never runs `seed` on the shared database; you run it, or the supervisor sets the rota in the app. |
| AL-D13 | Manual assignment beats the limit and wind-down, and is not undone by the not-opened job, only by that person going off duty | Yes. |
| AL-D14 | `cases.language`: copy the interaction's `uiLanguage` when the case is created, update it when a later interaction on the same docket uses another language | Yes. |
| AL-D15 | **Counsellors see only their own cases (§3A).** `case.read` and `case.transcript.read` for COUNSELLOR become "assigned to this counsellor"; `core/cases/queue.ts` always filters a counsellor's list to their own cases, whatever filter is sent; opening someone else's case → 403. Supervisors see the whole pool. | Yes (Hasini's decision). |
| AL-D16 | The same "own cases only" rule for the counsellor's other actions, which today work on **any** case: `case.assessment.read`, `case.review` (notes, band override, indicator review), `recommendation.decide` (Approvals inbox filtered too), `followup.manage`; and `case.list` scope "own" for COUNSELLOR | Yes, all of them; otherwise a counsellor could still act on a case they cannot see. |
| AL-D17 | **Alerts follow the assignment.** New personal channel `private-user-{id}` (only that user may join); `alert.created` goes to the assignee's channel and `private-supervisors` (unassigned: supervisors only); `GET /alerts` and acknowledging are limited to a counsellor's own cases. `private-oncall` stops carrying alerts. **What do operators get?** Today they receive every alert on `private-oncall`. | Operators get alerts only for the call they hold (the interaction's `operatorId` channel), so the person on the line knows. Escalation unchanged. |
| AL-D18 | Counsellors stop joining the queue channels (their `case.updated` events carry every case's docket, band and SVI). Their queue listens on `private-user-{id}`, where `case.updated` for their own cases and a new `case.assigned` / `case.unassigned` event are published. New events in API_CONTRACTS §7. | Yes. |
| AL-D19 | Samples: each seeded counsellor must see at least 2 cases. 6 counsellors × 2 = 12, but §5.1 has 8 samples, with S2 meant to stay unassigned. | Add S9–S13 (synthetic, calm), assign 12 samples two per counsellor; S2 stays unassigned for the supervisor's pool. |
| AL-D20 | `API_CONTRACTS.md` §4 (authorisation matrix) changes for COUNSELLOR rows, and `hasini_portals.md` §7 said "no permission changes" | Update the matrix in the same commit as each `rbac.ts` change; this plan supersedes §7 for these rules. |
| AL-D21 | **Who the shift check applies to.** No rota exists yet (shared database included); refusing everyone without a shift would lock all staff out of going on duty. | **Only people with a schedule (Hasini, 26 Nov 2026):** someone with no weekly pattern at all is let through as now; someone with a pattern may switch on only inside one of their windows (pattern, extra shift or extension). A counsellor with no schedule counts as inside a shift for allocation while on duty. |

---

## 10. Tasks, in order

Tick each one here when it is done (`[x]`, date, one line). Do not start a task that depends on an open doubt.

- [x] **A.0 Doubts.** 2026-11-26: Hasini went ahead with every suggested answer (section 11); Anushka to confirm. Send section 9 to Anushka; record answers in section 11 and in `hasini_updates.md`.
  *Done when:* every doubt that a task below depends on has an answer.
- [x] **A.U URGENT: close the self-assignment identity gap** (needs AL-D0). 2026-11-26: done (`core/cases/assignment.ts`, guard first in `PATCH /cases/{id}`, 11 tests). `PATCH /cases/{id}`: a non-supervisor sending `assignedCounsellorId` gets 403 `FORBIDDEN`; counsellors can still change the stage. One route and its tests; nothing else.
  *Done when:* tests pass: a counsellor's PATCH with `assignedCounsellorId` (someone else, or themselves) → 403 and nothing saved; a counsellor's PATCH with only `status` on their own case → 200; a supervisor's PATCH with `assignedCounsellorId` → 200; after the blocked self-assignment, `identity.read` for that counsellor is still denied. Can be pushed and merged on its own.
- [x] **A.1 Shift times (pure).** 2026-11-26: done (`core/shifts/times.ts`, 29 tests, 100% coverage). `core/shifts/times.ts` + `tests/unit/shift-times.test.ts`.
  *Done when:* tests pass with full coverage: each shift's window, night shift crossing midnight (Mon 22:00 → Tue 06:30, and a query at Tue 03:00 finds Monday's night shift), overlaps merged, leave, change, swap, extra shift, extension (only in the last 30 min, once), wind-down, `nextShiftStart` across a week end, India date at 23:59 and 00:01.
- [x] **A.2 Rota data and API** (needs AL-D1, AL-D3). 2026-11-26: done (2 models, 8 routes, `shift.self`/`shift.manage`, 3 error codes, docs; 30 tests). Models, contracts, `core/shifts/service.ts`, the `/shifts/*` and `/me/shift*` routes, `DATABASE.md`, `docs/models.ts`, `API_CONTRACTS.md`.
  *Done when:* unit tests pass; extra and extend write audit entries with ids only; a counsellor calling `/shifts/*` gets 403.
- [x] **A.3 Duty switch follows the shift** (needs AL-D7, AL-D10). 2026-11-26: done in code and unit tests (server refuses `OFF_SHIFT`, switch shows the shift and extend, supervisors get the switch, rule AL-D21: only people with a schedule are checked); not yet checked in the app (a test pattern affects only the person it is given to). Server refuses `OFF_SHIFT`; switch shows current/next shift; Extend in wind-down.
  *Done when:* outside a shift the switch is disabled and `PATCH /me/duty` returns 409; inside it switches on; extend works once in the last 30 minutes.
- [ ] **A.4 Rota editor and coverage strip** (needs A.2). 2026-11-27: built and unit-tested; `/rota` answers 403 to a counsellor in the browser. **Open:** the supervisor check at 1280 px and 375 px and `npm run e2e -- accessibility`, waiting for a working supervisor login (the `.seed-output` logins are from the old seed). `/rota`, nav entry, `rota-editor.tsx`, `coverage-strip.tsx`.
  *Done when:* checked in the browser at 1280 px and 375 px; gaps show red with a written label; `npm run e2e -- accessibility` passes.
- [x] **A.5 The choice (pure).** 2026-11-27: done (`core/allocation/choose.ts`, 33 tests, 100% coverage; adds the rule name ONLY_ELIGIBLE for when the filters leave one counsellor). `core/allocation/choose.ts` + `tests/unit/allocation-choose.test.ts`.
  *Done when:* a test for every filter, every tie-breaker (each one deciding alone), the language fallback, "nobody eligible" with each reason, the random fallback with a fixed `random`, wind-down, night-shift windows; full coverage of the file.
- [x] **A.6 Allocation service and triggers** 2026-11-27: done (`core/allocation/service.ts`, race test with an in-memory stand-in, checked against the database: assigned, stage unchanged, audit ids only). `allocationPolicy` in `scoring_configs` done 2026-12-01 (AL-D4: allocation, the open check and the rota's minimum counsellors read the active config). `startInteraction` `autoAssign` done 2026-12-01 (`cases.autoAssign`, §8; the samples themselves wait for H.5). Supervisor event done 2026-12-01 (AL-D9: `allocation.unassigned` on the supervisors channel, live notice on every supervisor page). (needs AL-D3, AL-D11, AL-D14). `core/allocation/service.ts`; called from `startInteraction` (after save) and `PATCH /me/duty`; `case_assignments`; `cases.assignment`; audit; `case.updated` after commit.
  *Done when:* `tests/unit/allocation-race.test.ts` (the transaction logic with an in-memory stand-in: two cases at once never exceed the limit, a write conflict retries) passes; a new case is assigned in the app; assigning never changes the stage.
- [x] **A.6b Counsellors see only their own cases; alerts follow the assignment** 2026-11-27: done in code and unit tests (own-case rules and list scope `own`, server-side filters, `private-user-{id}`, alert routing, 12 permission tests); not yet checked in the app with a counsellor sign-in. (needs AL-D15 to AL-D18, AL-D20). §3A.2 and §3A.3: `rbac.ts` rules and `case.list` scope, `queue.ts` override, Approvals inbox filter, `private-user-{id}` channel and its subscribe rule, alert publish targets, `GET /alerts` and ack filtered, counsellor page channels, "Only my cases" hidden for counsellors, API_CONTRACTS §4 and §7. Must land together with or after A.6, so counsellors never face an empty portal while cases are still unassigned.
  *Done when:* the permission tests in §12 pass; in the app a counsellor's queue, Approvals and alert banner show only their cases and opening another case gives 403; a supervisor sees the whole pool and every alert.
- [x] **A.7 Not opened in time and end of shift** 2026-11-27: done in code and unit tests (`core/allocation/timeouts.ts` 100% covered; jobs `case.openCheck` and `shift.sweep`; `openedAt` on the case page; release on going off duty). Not yet checked in the app (it acts on the shared database). (needs AL-D2, AL-D8). Jobs `case.openCheck` and `shift.sweep`; `openedAt` on the case page route.
  *Done when:* an unopened Critical case moves to another counsellor after 2 minutes (excluding the first); at shift end the counsellor is switched off and their unopened cases move; a counsellor mid-case is not cut off.
- [x] **A.8 Supervisor "Assign to" and the decided-by line** 2026-11-27: done in code and unit tests (`case.assign`, `POST /cases/{id}/assign`, `GET /cases/{id}/assignment`, assignment panel on the case page); not yet checked in the app (needs a supervisor sign-in). (needs AL-D1, AL-D13). `POST /cases/{id}/assign`, `assign-menu.tsx`, case page line; `PATCH /cases/{id}` stops accepting `assignedCounsellorId`.
  *Done when:* a supervisor assigns and unassigns; a counsellor gets 403 on `/assign`; the line shows the rule.
- [x] **A.9 Seed** 2026-11-27: done in code and unit tests (demo rota proven gap-free for 24 h; `seed:shifts` adds patterns only). **Not run:** the full seed resets every password on the shared database, and the "empty database" check needs a database of its own. (needs AL-D12). `seed.ts` demo staff and patterns; `scripts/seed-shifts.ts`; `package.json` line `seed:shifts` (ask first).
  *Done when:* on an empty database, `npm run seed` gives 24-hour cover with ≥ 2 counsellor languages per shift; `seed:shifts` on an existing database adds patterns and changes no password. **Not run on the shared database by Hasini.**
- [x] **A.10 Words in five languages.** All new strings in one block per screen (`staff.shift.*`, `staff.rota.*`, `staff.assign.*`), English plus draft hi, mr, ta, bn; `npm run i18n:check` passes; drafts noted for native review. *Done 27 Nov: `i18n:check` passes, no hard-coded staff text; the hi, mr, ta, bn text in `staff.shift`, `staff.rota`, `staff.nav.rota` and `staff.assign` are drafts awaiting a native speaker's review.*
- [x] **A.11 Finish.** `tests/e2e/allocation.spec.ts`: a case arrives and is assigned to the right on-duty counsellor, and that counsellor's queue updates live. `npm run typecheck && npm run lint && npm test && npm run e2e`; push to `hasini/portals-tracking` after the trial merge; list anything noticed and not fixed. *Done 27 Nov: test written (plus a counsellor-gets-403 check); typecheck, lint and unit tests pass; `npm run e2e` not run, the staff logins in `.seed-output` are out of date.*
  *Checked in the app 2026-12-01 as the demo counsellor: A.6b (own cases only, own alerts only, 403 on others) and A.3 for someone with no schedule (duty switch off and on, live queue). See hasini_updates.md.*
  *Checked in the app 2026-12-01 as the supervisor: A.4 rota page at 1280 and 375 px, A.8 decided-by line and Assign to / Unassign, AL-D9 waiting notice. See hasini_updates.md.*

---

## 11. Doubts log (Hasini fills this in)

On 26 Nov 2026 Hasini decided to go ahead with every suggested answer in section 9, until Anushka confirms or changes them. Each row below records that; Anushka's own answer goes in the last two columns.

| # | Date | Question | Answer used | Anushka's answer | Date answered |
|---|---|---|---|---|---|
| AL-D0 | 2026-11-26 | **URGENT** self-assignment identity gap | Fix on its own first (task A.U): non-supervisor `assignedCounsellorId` → 403 | | |
| AL-D1 | 2026-11-26 | Permissions | (a) `shift.manage` (supervisor), `shift.self` (counsellor, operator, supervisor); (b) assigning is supervisor-only (`case.assign`, via `/assign` or `PATCH`); (c) **changed by Hasini's addition: counsellors open only their own cases** | | |
| AL-D2 | 2026-11-26 | Not-opened limits | Critical 120 s, High 600 s, Moderate 1 800 s, Low and unscored 3 600 s | | |
| AL-D3 | 2026-11-26 | Shared model, contract and doc files | Yes, docs in the same commit | | |
| AL-D4 | 2026-11-26 | Where the limits live | `scoring_configs.allocationPolicy` | | |
| AL-D5 | 2026-11-26 | `openCaseCount` | Left unused | | |
| AL-D6 | 2026-11-26 | Continuity across dockets | No; same docket only | | |
| AL-D7 | 2026-11-26 | New staff with no rota | Not limited: switch works as before (changed with AL-D21) | | |
| AL-D8 | 2026-11-26 | Work in hand at shift end | Operator: active claimed call; counsellor: assigned case opened in the last 15 min with an active interaction; hard stop end + 2 h | | |
| AL-D9 | 2026-11-26 | Telling supervisors | New event `allocation.unassigned` on the supervisors' channel | | |
| AL-D10 | 2026-11-26 | Duty switch for supervisors | Yes | | |
| AL-D11 | 2026-11-26 | Open stages | NEW, UNDER_REVIEW, ACTION_TAKEN | | |
| AL-D12 | 2026-11-26 | Seed | More demo staff in `seed.ts`; `seed:shifts` never changes passwords; Hasini never runs `seed` on the shared database | | |
| AL-D13 | 2026-11-26 | Manual assignment | Beats the limits; not undone by the not-opened job | | |
| AL-D14 | 2026-11-26 | `cases.language` | Copied from the interaction, updated by later interactions on the same docket | | |
| AL-D15 | 2026-11-26 | Counsellors see only their own cases | Hasini's decision (§3A) | | |
| AL-D16 | 2026-11-26 | Own-cases rule for assessments, review, decisions, follow-ups, list scope | Yes, all of them | | |
| AL-D17 | 2026-11-26 | Alerts follow the assignment; operators | Assignee + supervisors (supervisors only when unassigned); operators only for the call they hold | | |
| AL-D18 | 2026-11-26 | Counsellors off the queue channels | Personal channel `private-user-{id}`; new `case.assigned` / `case.unassigned` events | | |
| AL-D19 | 2026-11-26 | Samples per counsellor | Add S9–S13; 12 assigned two per counsellor; S2 unassigned | | |
| AL-D20 | 2026-11-26 | Authorisation matrix | `API_CONTRACTS.md` §4 updated with each `rbac.ts` change | | |
| AL-D21 | 2026-11-26 | Who the shift check applies to | Only people with a weekly pattern; no pattern = let through as now (Hasini) | | |

---

## 12. Tests (summary)

**Unit (pure, no database, fixed `now` and `random`):**
- *Shift times:* every shift window; night shift crossing midnight; India date edges; overlaps; leave, change, swap; extra shift; extension (allowed only in the last 30 min, once, +30/+60); wind-down; next shift start (same day, next day, after leave, after a week end).
- *Choice, filters:* wrong role, inactive, off duty, outside shift, in wind-down, at the limit, excluded, language mismatch, fallback to hi/en, no language on the case.
- *Choice, tie-breakers:* each of the nine rules deciding on its own; a rule that keeps nobody is skipped; `FEWEST_HEAVY` applies only to High/Critical; `RANDOM` uses the passed function and reports "random among n".
- *Race:* two allocations for the same counsellor at their last free slot: one succeeds, the other retries and goes elsewhere; two allocations for the same case: one wins.
- *Audit:* metadata holds rule names, counts and ids only.
- *Permissions (§3A; `tests/unit/policies.test.ts` for the rules, `tests/unit/route-guards.test.ts` for the routes):*
  - a counsellor cannot **list**, **open** or **read the transcript of** a case that is not assigned to them (list: their filter is overridden; open and transcript: 403);
  - a counsellor cannot **assign** a case to anyone, **or to themselves** (`PATCH` with `assignedCounsellorId` → 403, and `POST /assign` → 403);
  - a counsellor **can still change the stage** of their own case (`PATCH` with only `status` → 200);
  - a **supervisor can assign** (and reassign, and unassign);
  - **after a blocked self-assignment, `identity.read` is still denied** for that counsellor (A.U);
  - a counsellor cannot approve, review, schedule a follow-up for, or acknowledge the alert of, a case that is not theirs (AL-D16, AL-D17);
  - a counsellor may subscribe only to their own `private-user-{id}`, not another user's and not the queue channels (AL-D18).

**E2E:** a portal case arrives → assigned to the eligible on-duty counsellor whose language matches → that counsellor's "Only my cases" view shows it without a reload; the case page shows the decided-by line. (Needs working staff logins: `.seed-output` is out of date today.)

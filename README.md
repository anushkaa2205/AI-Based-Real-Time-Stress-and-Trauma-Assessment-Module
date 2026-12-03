# Nivara

**A real-time stress and trauma assessment module for people reaching out to the National Helpline Against Atrocities (NHAA 14566), with a complaint portal and staff portals built around it.**

Live: **https://nivara-black.vercel.app**

When someone first reaches out, often in distress, the helpline has to work out quickly who needs help most urgently. Nivara listens to what the person writes or says, picks up warning signs, and calculates a **Stress Vulnerability Index (SVI, 0–100)** with a risk band (Low, Moderate, High, Critical). It recommends support and puts the people at highest risk in front of a human responder first.

The person never sees a score. The AI never talks to them. A human approves every action.

## How it works

```
 Person                     Nivara module                                  Helpline staff
 ──────                     ─────────────                                  ──────────────
 writes or speaks  ──►  safety check on every message (rules, always on)  ──►  live case queue,
 (portal, chatbot,      AI finds warning signs in the words and voice          highest risk first
  helpline, IVRS)       rules compute the SVI, band and recommendations   ──►  alerts, approvals,
                                                                                referrals
```

1. **The person shares in their own words**, by writing or speaking. There is no questionnaire: an assistant asks only scripted, pre-translated questions chosen by rules, and the person can answer however they like.
2. **A safety check runs on every message**, in-process and rule-based, before and regardless of any AI. If the AI service is down, Nivara keeps working in fallback mode.
3. **The AI finds indicators; rules compute the score.** Language models read the text (and, with permission, how the person speaks) and return warning signs, each backed by a word-for-word quote. Deterministic code turns those into the SVI, the band, safety overrides and recommendations. No model is ever asked for a score.
4. **Humans decide.** Recommendations are proposals until a counsellor or supervisor approves them. Safety overrides can only raise a band; only a person, with a written reason, can lower it.

## For the person reaching out

- **One conversation, two ways to share.** Write or speak in the same conversation, and switch at any time. Voice is turned into text as they speak; the audio is never stored.
- **In control.** Clear consent before anything is analysed, with optional permissions off by default. A plain explanation of what is collected, who can see it and how long it is kept. Exit at any time.
- **Help straight away.** If something they share suggests danger, emergency numbers appear on screen at once and helpline staff are alerted.
- **A case number, no account needed.** After review and submit, the person gets a docket ID to follow their case and see what support has been arranged.
- **Five languages.** English, Hindi, Marathi, Tamil and Bengali. Choosing a language switches the whole site.

## For helpline staff

- **A portal for each role:** operator, counsellor, supervisor, district officer, police liaison, welfare officer and analytics. The supervisor also runs staff accounts, rotas and settings (there is no separate admin). Each sees only what its role needs, enforced on the server.
- **A live case queue** ordered by risk, with real-time alerts, automatic allocation to counsellors on duty, and an unassigned-cases safety net for supervisors.
- **Case detail** with the person's words (when they allowed it), the evidence behind each indicator, the SVI breakdown and the proposed support to approve.
- **Referrals, not records.** Police and welfare officers receive only the referral approved for them, never the person's words, indicators or score.

## Privacy and safety by design

- Names, phone numbers and addresses live only in a separate, encrypted identity store, and are removed before any text is sent to an outside AI service.
- Sensitive fields are encrypted at rest. Raw audio is never kept without explicit consent.
- No caste or community field anywhere, and identity is never used as a risk signal.
- Every access to a case, transcript or identity is written to an audit log.
- Everything in this repository (test cases, seeds, scenarios) is synthetic. No real victim data is used.

## Built to plug in

Nivara is a channel-independent module. NHAA's own systems (chatbot, helpline, IVRS, mobile app, operator desk) hold the conversation and call Nivara through its **integration API** (`/api/v1/integration/*`) with an API key. The public portal uses the same API with its own key, so the module also runs on its own with the portal switched off. Interactive API documentation is served at `/api/docs`.

NHAA 14566 is the Ministry of Social Justice and Empowerment's helpline for the Protection of Civil Rights Act, 1955 and the Scheduled Castes and the Scheduled Tribes (Prevention of Atrocities) Act, 1989.

## Tech stack

| Part | Technology |
|---|---|
| Web app | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, shadcn/ui, Base UI, next-intl, Zod |
| Database | MongoDB Atlas + Mongoose (assessment data and personal data in separate databases, sensitive fields encrypted) |
| Auth | Auth.js v5 for staff (e-mail and password); API keys for integrations |
| Real time | Pusher Channels (SSE locally) |
| Analysis service | Python 3.12, FastAPI; Groq (LLM and Whisper), AI4Bharat IndicConformer, Silero VAD, Praat (parselmouth), librosa, emotion2vec+ |
| Tests | Vitest, Playwright, pytest |
| Hosting | Vercel (web), MongoDB Atlas (database) |

Every external service runs on a free tier.

## Repository layout

| Folder | Contents |
|---|---|
| `web/` | Next.js app: complaint portal, staff portals, integration and staff APIs, scoring, safety lexicon, recommendations |
| `analysis-service/` | Python FastAPI service: speech-to-text, voice features, text analysis |
| `evaluation/` | Synthetic scenarios, the evaluation runner and its reports |

## Getting started

You need Node.js 20+, Python 3.12 and free accounts for MongoDB Atlas, Groq and Pusher.

**Web app** (from `web/`):

```bash
npm install
cp .env.example .env.local   # fill in the values; never commit .env.local
npm run db:indexes
npm run dev                  # http://localhost:3000
```

`npm run seed` sets up states, districts, the scoring settings, the integration key and the seeded backup staff logins (`@staff.nivara.test`). Existing accounts keep their passwords; only missing ones are created.

**Analysis service** (from `analysis-service/`, Windows):

```bash
py -3.12 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Set `ANALYSIS_URL=http://localhost:8000` in `web/.env.local`. Without the analysis service, text still works in fallback mode (safety check and rules only); voice analysis needs it.

## Staff roles, the first supervisor and the rota

- **Roles.** Supervisor, counsellor, operator and police liaison are the everyday roles (district officer, welfare officer, state and ministry admin, system admin and auditor also exist). There is no separate admin: a **supervisor** manages staff accounts, rotas, shift times, allocation settings and the audit log. Every permission is checked on the server.
- **First supervisor.** Set `SEED_SUPERVISOR_EMAIL`, `SEED_SUPERVISOR_NAME` and optionally `SEED_SUPERVISOR_PASSWORD` in `web/.env.local`, then run `npm run seed:supervisor`. Running it again changes nothing (no duplicate, password kept; `-- --reset-password` gives a new one). The supervisor must choose their own password at first sign-in, then adds everyone else from **Staff accounts**.
- **Rota.** A supervisor gives each person a weekly pattern (shift and days) and adds changes for single days (leave, another shift, an extra shift). One function combines them, and the on-duty check, the dashboard and automatic case allocation all use it. Someone with **no rota at all** can go on duty as before; someone **with a rota** only during their shift (with a short early grace). Supervisors can always go on duty.
- **Allocation.** New cases go automatically to on-duty counsellors inside their shift, up to the maximum open cases each. Counsellors see only their own cases. Cases nobody can take wait in the supervisor's **Unassigned cases** list, and the system keeps retrying every minute.

## Test database

Never test on the shared database. The same cluster holds separate test databases (free):

| Task | Command |
|---|---|
| Create the test indexes | `npm run db:indexes:test` |
| Seed the test database | `npm run seed:test` |
| Dev server on the test database | `npm run dev:test` |
| End-to-end tests on the test database | `npm run e2e:test` |

These set `MONGODB_DB=nhaa_assess_test` and `MONGODB_PII_DB=nhaa_pii_test` for that command only.

## Useful commands

Run from `web/`.

| Task | Command |
|---|---|
| Type-check | `npm run typecheck` |
| Lint | `npm run lint` |
| Unit tests | `npm test` |
| End-to-end tests | `npm run e2e` |
| Check translations | `npm run i18n:check` |
| Evaluation report | `npm run eval` |
| Create the portal API key | `npm run api:client -- --portal` |
| Create the first supervisor | `npm run seed:supervisor` |
| Close leftover test cases (dry run first) | `npm run db:close-test-cases` |

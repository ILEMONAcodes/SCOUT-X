# SCOUT-X

SCOUT-X is an AI-assisted go-to-market research and outreach workspace. Describe the companies you want to reach, the decision-maker role you are targeting, and what you offer; the app runs a four-step research pipeline, saves completed runs to Supabase, and lets you revisit past results in the dashboard history. Companies, contacts, and signals carry their sources and a confidence value, each company gets an explainable fit score, and drafts connect a verified signal to your offer.

## What it does

1. **Finds target companies** that match your market criteria.
2. **Finds decision-makers** at those companies for the selected role.
3. **Researches company signals**, such as recent news, product updates, funding, and hiring activity.
4. **Drafts personalized outreach emails** using your offer, proof points, and call to action plus the company, contact, and research context. Drafts are returned for review; the app does not send them. Anything partial or unverified is reported in the result's `warnings` instead of failing the whole run.

The frontend is a Next.js dashboard. The backend is a FastAPI service that coordinates the agents, validates structured results with Pydantic, and returns companies, contacts, research, and email drafts. The execution panel uses `POST /api/run-pipeline/stream` to receive live progress events for each agent stage and the final result. `GET /api/pipeline-runs` and `GET /api/pipeline-runs/{run_id}` list saved searches and load their results.

## Requirements

- Python 3.12 (backend dependencies are pinned and verified on 3.12)
- Node.js 18 or later and npm
- An OpenRouter API key, an Exa API key, and a Supabase project

## Run locally

### 1. Configure the backend

From the repository root, copy `backend/.env.example` to `backend/.env` and fill in your values. In Supabase, open your project’s **Connect** panel and copy its PostgreSQL connection string into `DATABASE_URL`. Use the direct connection when your network supports its IP version; if it does not, use the **Session pooler** connection string. Keep the entire string private and URL-encode reserved characters in the database password.

```env
OPENROUTER_API_KEY=your_openrouter_api_key
EXA_API_KEY=your_exa_api_key
# Optional: specific OpenRouter model (defaults to openrouter/free)
OPENROUTER_MODEL=openrouter/free
# Optional: max pipeline runs per user per hour (default 10)
PIPELINE_RUNS_PER_HOUR=10
DATABASE_URL=postgresql://postgres:YOUR_ENCODED_PASSWORD@YOUR_SUPABASE_HOST:5432/postgres?sslmode=require
FRONTEND_ORIGINS=http://localhost:3000
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
# Needed only for legacy HS256-signed tokens; asymmetric keys are verified through Supabase JWKS.
SUPABASE_JWT_SECRET=your_legacy_jwt_secret
```

SCOUT-X connects to Supabase Postgres over SSL. Apply `supabase/migrations/202610240001_phase2_auth_multitenancy.sql` and then `supabase/migrations/202612280001_phase3_offer_sources.sql` in the Supabase SQL Editor before starting the API; the phase 3 migration adds the offer/source/score columns and must be applied before the updated API will start. Startup verifies that required tables have RLS enabled and the phase 3 columns exist, and will not create unsecured tables. Existing MVP runs have no trustworthy owner, so they remain inaccessible until an administrator backfills `user_id` with the correct Supabase Auth UUID. Keep `DATABASE_URL` on the backend; do not add it to frontend environment variables. See [Supabase’s connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres) for connection modes and where to get the exact URL.

Install and start the API:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000
```

The API docs are available at `http://localhost:8000/docs`.

### 2. Start the frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`. The frontend defaults to `http://localhost:8000` for the API. To use another backend URL, set `NEXT_PUBLIC_API_URL` in the frontend environment.

Copy `frontend/.env.example` to `frontend/.env.local` and fill in the Supabase project URL and publishable/anon key. In Supabase Auth URL Configuration, add `http://localhost:3000` to the allowed redirect URLs for local email confirmation and password reset. The frontend provides email/password registration, sign-in, password reset, and sign-out. Each backend request sends the current Supabase session token, and the dashboard stays behind the auth screen until signed in. Organization runs also require a server-controlled `organization_id` JWT claim and a matching `organization_members` row.

## Repository layout

```text
backend/
  agents/       Company, contact, research, and email agents
  main.py       FastAPI application and pipeline endpoint
  models.py     Validated request and response models
  workflow.py   Four-step orchestration
frontend/
  app/          Next.js application entry and metadata
  components/   SCOUT-X dashboard and views
  lib/          API client and TypeScript types
```

## Configuration

| Variable | Used by | Purpose |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | Backend | Model access for the agents |
| `OPENROUTER_MODEL` | Backend | OpenRouter model id for the agents; defaults to `openrouter/free` |
| `PIPELINE_RUNS_PER_HOUR` | Backend | Max pipeline runs per user per hour (per API instance); defaults to `10` |
| `EXA_API_KEY` | Backend | Web search and company/contact research |
| `DATABASE_URL` | Backend | Supabase PostgreSQL connection URL |
| `FRONTEND_ORIGINS` | Backend | Comma-separated allowed browser origins; defaults to `http://localhost:3000` |
| `SUPABASE_URL` | Backend | Project URL used to validate JWT issuer and fetch signing keys |
| `SUPABASE_JWT_SECRET` | Backend | Legacy HS256 JWT secret; not needed for asymmetric signing keys |
| `SUPABASE_JWT_AUDIENCE` | Backend | Expected JWT audience; defaults to `authenticated` |
| `NEXT_PUBLIC_API_URL` | Frontend | Backend base URL; defaults to `http://localhost:8000` |
| `NEXT_PUBLIC_SUPABASE_URL` | Frontend | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Frontend | Browser-safe Supabase publishable/anon key |

Keep API keys in local environment files and out of version control.


## Pipeline request fields

`POST /api/run-pipeline` and `POST /api/run-pipeline/stream` accept:

| Field | Required | Purpose |
| --- | --- | --- |
| `criteria` | Yes | Companies to find, in plain words (3-500 characters) |
| `target_role` | No | Decision-maker title to look for |
| `offer` | No* | What you offer and who it helps; drives the drafts |
| `sender_name` / `sender_company` | No | Who the email is from |
| `proof_points` | No | Evidence you can honestly claim |
| `call_to_action` | No | The small next step the email asks for |
| `tone` | No | Writing tone; defaults to "friendly and direct" |
| `max_companies` | No | 1-10, defaults to 8 |
| `exclude_companies` | No | Company names/domains to skip |

\* The API keeps `offer` optional for compatibility, but drafts without one
are generic and the result says so in `warnings`. The dashboard asks for it.

Results include `sources` and `confidence` on companies, contacts, and
research, sourced `signals`, an explainable `icp_score` with
`score_reasons` per company, `signal_used` on each draft, and `warnings`
for anything partial or dropped. `GET /api/pipeline-runs` accepts
`limit` (default 50, max 100) and `offset`.


## Development and security notes

- Backend dependencies in `backend/requirements.txt` are pinned to exact
  versions; update them deliberately and re-run the tests. Test-only deps
  live in `backend/requirements-dev.txt`
  (`pytest backend/tests -q` runs with fake agents, no keys needed).
  `backend/manual_pipeline_check.py` is a manual live-API check, not a test.
- Copy `backend/.env.example` and `frontend/.env.example` for local setup.
  Real `.env*` files are git-ignored; only the examples are committed.
  Never put API keys or `DATABASE_URL` in frontend variables or in git.
- The API restricts CORS to `FRONTEND_ORIGINS` with GET/POST/OPTIONS, rate
  limits pipeline runs per user, and returns generic error messages. The
  frontend sends standard security headers (nosniff, frame denial, referrer
  and permissions policies).
- CI (`.github/workflows/ci.yml`) runs backend tests plus frontend
  typecheck, lint, and build on pushes and pull requests to `main`.

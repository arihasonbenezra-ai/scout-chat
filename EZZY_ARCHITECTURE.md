# Ezzy: build and architecture

How Ezzy is built and deployed today. Current as of 2026-12-20 (commit 4365f95).
The September 2026 version of this file was a set of recommendations; most of them have since been built, and git history keeps the original.

## At a glance

| Piece | What it is |
|---|---|
| App | `app.meetezzy.com`: this repo. Plain HTML, CSS and JavaScript, no framework, no build step |
| Server | Vercel serverless functions in `api/` (Node runtime) |
| Database and auth | Supabase (Postgres, row-level security, email and password auth) |
| AI | Anthropic Claude API, called only from the server |
| Payments | Stripe Checkout, plus a webhook |
| Voice | Interviewer voice: Google Cloud Text-to-Speech, through the server. Voice input: the browser's own speech recognition |
| Job listings | Public Greenhouse, Lever, Ashby (and similar) job-board feeds, synced daily |
| Marketing site | `meetezzy.com`: a separate repo at `~/code/ezzy-landing` |

## Build and deploy

There is no build step: the files in the repo are the files that get served.

1. Push to `main` on GitHub.
2. Vercel deploys automatically, usually live within a minute.
3. The app, admin shell and shared media are static. Private tool pages in `api/_admin-pages/` are bundled with the admin function. Each file in `api/` without a leading underscore becomes one serverless function.

Things that break silently if skipped:

- **Bump the cache key when you edit a JS file.** `index.html` loads each one as `/js/NAME.js?v=HASH`. After an edit, set `HASH` to the first 8 characters of `shasum js/NAME.js`, or phones and browsers keep running the old file.
- **Load-check before pushing.** A syntax check is not enough. Copy the `js/` files in load order (below) to `blk0.js`, `blk1.js` and so on, then run `node ~/.cache/ezzy-tools/vm_all.js <dir> <count>`. It must print `done` with no `ERROR` lines.
- **Run `node --check` on any edited file in `api/`.**
- **Vercel's 12-function cap.** The project is at exactly 12 functions. A new endpoint must be an `action` on an existing function, with the code in a file whose name starts with `_` (for example `api/_directions.js`, served through `api/extract.js`).
- **Database migrations are not applied by deploy.** See Database below.

Environment variables (set in Vercel; never in the repo):

| Variable | Used for |
|---|---|
| `ANTHROPIC_API_KEY` | All model calls. When it expires, every AI feature fails, which is what caused the 2026-11-06 outage |
| `SUPABASE_SERVICE_ROLE_KEY` | Server reads and writes that bypass row-level security, including the coaching library |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Checkout and the webhook |
| `GOOGLE_TTS_SA_JSON` (or `GOOGLE_TTS_API_KEY`) | Interviewer voice |
| `CRON_SECRET` | Protects the daily job sync |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET` | `/admin` login |
| `INGEST_SECRET` | Protects `api/ingest-knowledge` |

The Supabase URL and publishable key are in `js/supabase-init.js` and are public by design. Row-level security is what protects the data.

`vercel.json` holds admin routes for the dashboard, design system, access, email and social tools and one cron job (`/api/jobs-sync` daily at 09:00 UTC).

## Front end

`index.html` holds the markup, all the CSS and two small inline scripts. Libraries come from CDNs: supabase-js v2, marked 12 (markdown), DOMPurify 3.2.4 (sanitizing), pdf.js 3.11 (reading resume PDFs) and jsPDF 2.5 (exports).

The app's own code lives in `js/` as plain global scripts. Load order matters, because later files call functions defined in earlier ones:

| Order | File | Contents |
|---|---|---|
| 1 | `supabase-init.js` | Creates `window.supabaseClient` |
| 2 | `face.js` | The animated Ezzy face |
| 3 | `app-core.js` | Chat engine: modes, sending, streaming, `safeMarkdown`, voice, resume drop |
| 4 | `auth.js` | Sign-in and sign-up modal |
| 5 | `auth-session.js` | Session state, user menu, cancel and delete account |
| 6 | `onboarding.js` | First-run name and target steps |
| 7 | `conversations.js` | Saving sessions |
| 8 | `conversation-load.js` | Reopening past sessions |
| 9 | `signup-bridge.js` | Carries a signed-out session into a new account |
| 10 | `features.js` | My Career dashboard, Roles for you, Opportunities, Directions, pricing modal, help page |

Rules:

- **Chat replies are never put into the page without sanitizing.** Every markdown render goes through `safeMarkdown()` in `app-core.js` (marked, then DOMPurify). Never call `marked.parse` straight into `innerHTML`.
- **Other text from users or the database goes through `escapeHtml()`.**
- **Phone layout lives in `@media` blocks in `index.html` at 420, 600 and 640px.** It was checked screen by screen at 390x844 on 2026-12-07.

## Server functions (`api/`)

| Function | What it does |
|---|---|
| `chat.js` | The coach. Builds the system prompt on the server for each mode (Practice, STAR, Mock, Resume, Research, Decide), streams the reply, scores sessions against rubrics, saves STAR stories, writes learn cards. Also serves `action: 'tts'` (interviewer voice) |
| `extract.js` | Reads a resume into structured claims and profile fields. Also serves `action: 'directions'` (from `_directions.js`) |
| `gap-analysis.js` | Resume review against a pasted job posting: requirements, evidence and gaps |
| `opportunity.js` | Saves an opportunity, reads the posting and runs the fit check. Also serves `action: 'wants'` ("Is it for you?", from `_wants.js`) |
| `opportunity-fixes.js` | "Show me how to fix these": resume edits per gap, each checked against the resume text |
| `company-ratings.js` | Employer rating chips, from search results and cached |
| `jobs-sync.js` | Daily cron: refreshes `job_listings` from the feeds in `job_sources`, then hands any unfinished work to a fresh call of itself |
| `create-checkout-session.js` | Starts a Stripe Checkout session |
| `stripe-webhook.js` | Updates `subscriptions` when Stripe says a payment or cancellation happened. Kept on Node because it needs the raw request body |
| `account.js` | Self-serve `cancel`, `delete` (account) and `delete_session` |
| `admin.js` | `/admin` `login`, `session`, `tool` (authenticated HTML) and `grant` (temporary access) |
| `ingest-knowledge.js` | Admin-only: adds one source page to the coaching library |

Files starting with `_` are helpers, not endpoints. `_jobs.js` holds the feed readers, pay parsing and level and family detection.

Every function that costs money checks the Supabase session token first. Signed-out use is rate-limited through `anon_rate_limit`. Functions that call models use the Node runtime with a 60-second limit. The Edge runtime cut long calls off at 25 seconds with no response.

## AI

All prompts live on the server. The browser sends a mode and the conversation, never a system prompt or a model name.

| Use | Model |
|---|---|
| Mock, Resume review, Research | `claude-sonnet-5-5`, with server-side fallback enabled |
| Practice, STAR, Decide | `claude-haiku-5-5` |
| Structured reads (extraction, fit, gaps, fixes, directions, wants, scoring, STAR capture) | `claude-haiku-5-5`, forced tool call with a fixed schema |
| Employer ratings | `claude-haiku-4-5` |

Effort per mode is set in `EFFORT_BY_MODE` in `chat.js`. Research uses Anthropic's web search tool.

The rules that shape every AI feature:

- **Nothing ungrounded.** Every claim, score or fix must point to the person's own words, resume or a source. This is enforced in code, not just asked for in prompts. For example, resume quotes are matched against the real resume text and downgraded to "Ezzy's guess" when not found, and fixes that fail the check are regenerated or dropped.
- **Today's date goes into every prompt that reasons about time**, so "2022 to present" is counted correctly.
- **Model and API errors are shown on screen.** Vercel logs are hard to get at, so the on-screen error text is usually the fastest way to diagnose a problem.

Coaching library: `knowledge_sources`, `knowledge_items` and `question_archetypes` hold interview and recruiting knowledge fed into prompts. Since migration 0034 they can only be read with the service key.

## Database (Supabase)

Every user table has row-level security keyed on `auth.uid()`.

| Area | Tables |
|---|---|
| Career profile | `career_profile`, `career_claims`, `career_stories`, `career_opportunities`, `career_outcomes`, `career_decisions` |
| Sessions and scores | `conversations`, `messages`, `profiles` (older tables), `prep_scores`, `resume_scores`, `resume_gap_analyses` |
| Plans | `subscriptions`, `anon_rate_limit` |
| Coaching library | `knowledge_sources`, `knowledge_items`, `question_archetypes`, `scoring_rubrics` (server-only) |
| Jobs | `job_sources`, `job_listings` (full-text search on `title_tsv`), `role_summary()` function, `company_ratings`, `company_research_cache` |

Migrations live in `supabase/migrations/` (0001 to 0034). **They are applied by hand: paste the SQL into the Supabase SQL editor.** Never run `supabase db push`, because the remote migration history is empty and it would try to re-run everything. Two different files share the number 0033.

Seed data for the job feeds (company lists and the mapped sources) is in `supabase/seed/`. Branded auth emails are in `supabase/email-templates/`.

## Plans and gating

Free, Resume Review ($9.99, one-time) and Career ($19.99 a month, everything). The plan is read from `subscriptions`. The client uses it to show or hide features (`isCareerPlan()` in `features.js`). The server enforces it again and returns `upgrade_required`, which opens the pricing modal. `job_search` is a retired plan still recognized for old rows.

## Job listings (Roles for you)

1. `jobs-sync` pulls open roles from about 185 company job boards with public feeds.
2. It stores title, location, remote, posted pay, level and family in `job_listings`.
3. Roles for you searches titles for the person's target as an exact phrase. A listing only counts when the target appears word for word ("Product Manager" matches "Senior Product Manager, Payments", but not "Product Marketing Manager").
4. Results are ranked by freshness, then location, level and remote fit.
5. Pulling from company careers pages (not public feeds) is not approved. It needs a decision from Ari and a lawyer.

## Other things in the repo

| Path | What it is |
|---|---|
| `admin.html`, `js/admin.js` | Admin dashboard at `/admin`. Existing bookmarks render the same shell and preserve the requested tool through sign-in. |
| `api/_admin-pages/` | Protected design gallery, invite builder, post editor and social gallery. Keep exported email images and social artwork under `email/` for recipients. |
| `email/social/` | Instagram post templates and reels. Source and pipeline in `email/social/src` |
| `marketing/` | Rendered reels and posts. Git-ignored on purpose |
| `EZZY_CAREER_BRAIN.md`, `EZZY_ROADMAP.md`, `EZZY_UX_STRATEGY.md`, `EZZY_PRODUCT_AUDIT.md` | Earlier planning documents. Useful background, but not kept current |

## Known limits

- **No automated tests.** Checks are the load-check, `node --check`, and walking the live site at phone size with a throwaway account (deleted afterwards).
- **No separate development database.** Changes are checked against production with throwaway accounts.
- **At the Vercel function cap.** New server features go behind an `action` on an existing function.
- **Spend limits.** Anthropic and Vercel spend caps should be set in their dashboards.

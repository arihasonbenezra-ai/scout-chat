# Mock scoring checks

Run `node --test` for local regression tests with simulated responses. No key is needed.

The following checks use the development Anthropic key and incur API charges. They send fictional interview turns to the same scoring code used by Mock. Auth, database calls and debrief generation are simulated. The grading rubric comes from the fallback definitions in api/chat.js. No production data is read or written.

| Command | Cases | Scoring calls |
| --- | --- | --- |
| `node --env-file=.env.local evals/consistency.mjs` | Recruiting | 4 |
| `node --env-file=.env.local evals/consistency.mjs --strong` | Recruiting with stronger examples | 4 |
| `node --env-file=.env.local evals/consistency.mjs --roles` | Engineering, product, sales | 12 |

Each run scores each transcript four times. The check flags missing scores on these fully covered fixtures, an overall spread above 0.5/10, or a dimension spread above 1/5. The additional roles also check rubric selection. These thresholds are engineering review triggers. Repeatability alone cannot establish agreement with a recruiter. Use separate cases for untested skills where abstention is expected.

## Local browser and PostgreSQL check

Run from the repository root with Chrome installed. Set CHROME_PATH to override the macOS default. Set EZZY_TEST_DEPS to an existing test node_modules directory to skip the install.

```sh
npm install --prefix evals --no-save --ignore-scripts playwright-core@1.52.0 @electric-sql/pglite@0.6.3 marked@12.0.0 dompurify@3.2.4 @supabase/supabase-js@2.120.1
node evals/release.mjs
```

The check uses a fresh in-memory PostgreSQL database, a simulated auth schema, the staging legacy tables and all committed migrations in filename order. The schema builder uses Git HEAD and excludes uncommitted migration edits. Browser requests are intercepted locally. The Supabase REST adapter, login and Claude replies are simulated. The test covers desktop and phone widths, a mid-interview reload, score saving, archive, transcript retrieval, coaching history and score visibility for a different database user. It does not verify hosted PostgREST, Vercel or live credentials.

## Hosted staging check, December 20, 2026

A disposable Supabase Micro project loaded the staging legacy schema and 35 committed migrations (22 public tables). A separate protected Vercel preview used only that database and the development Claude key. Payments were disabled.

- Two fictional accounts authenticated through Supabase. The free account received HTTP 403 for paid Mock.
- Headless Chrome used the hosted assets and API through Vercel CLI authentication. Third-party JS libraries were local. The browser started with a real staging session. Signup, email delivery, OAuth and the login form were outside this test.
- A six-turn Mock produced one saved rating across six dimensions. The dashboard and all 13 messages including the scorecard reopened after reload at 390 by 844.
- A sample resume produced ten claims. Both grading endpoints matched team management and time-to-hire improvement, gave partial credit for budget planning against budget ownership, and found no Workday evidence.
- The other user saw no messages, conversations, scores, claims, gap analyses or opportunities belonging to the first user.

The temporary Vercel deployment and Supabase project were deleted. The production project was unchanged. This check covered selected paths, not payments or a full release of every feature.

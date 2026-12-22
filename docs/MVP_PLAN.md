# Barbarillion MVP plan

Dec 21, 2026 · Rich Wang

Companion documents: [PRD.md](./PRD.md) · [ARCHITECTURE.md](./ARCHITECTURE.md)

This is a proposal. It narrows version 1 of the PRD to the smallest game worth putting in front of students, and breaks the build into eight phases. Each phase has a list of tests and an exit condition, and the next phase does not start until the exit condition is met.

## MVP scope

The MVP is the daily run, instant rarity feedback, a shareable result, a daily leaderboard and the content pipeline that keeps prompts loaded.

| Area | In the MVP | Deferred to after the MVP |
| --- | --- | --- |
| Gameplay | G1 to G11: seven prompts, 25-second server timer, alias matching with a narrow typo allowance, frozen rarity, five tiers, resume on reload, share text | Nothing |
| Leaderboard | L1 to L3, L5, L6, L8: UCSB sign-in, display name, daily board, own rank, 30-second refresh | L4 weekly board; L7 history, streak and best day |
| Prompt types | Place and campus prompts built from public signals | People prompts, class and professor prompts, the roster importer |
| Content volume | 14 days loaded at launch of the beta, which is 98 prompts | The PRD's 30 days before any code |
| Content tooling | Loader, bank builder with tier checks, export tool, enqueue tool | Place lister through the Google Places API; lists are gathered by hand first |
| Worker | `draft-prompt`, `triage-rejected`, `bank-update`, `buffer-check` | Fitting the signal weights to real data |
| Operations | Uptime check, error tracking, alerts, one restore drill | Pull request previews with their own database branch |

Three reasons for these cuts:

- **People prompts wait.** They carry the privacy rules and the visibility bands. Place prompts need neither, so the game can launch while those are tested on paper.
- **Content runs alongside code.** Writing 210 prompts before building anything delays the first playable run by weeks. Phase 1 here needs only one day of prompts, and the worker from Phase 5 then speeds up the rest.
- **The daily board stays in.** Comparing scores with friends is the reason a student comes back, and the daily board is most of the sign-in work anyway.

## Phases at a glance

| Phase | Delivers | Exit condition |
| --- | --- | --- |
| 0 | Repository, CI, local database | CI is green on an empty project |
| 1 | Game rules as pure functions | Every rule in the PRD has a passing test |
| 2 | Schema and content loader | One day of real prompts loads into a fresh database |
| 3 | Game API | A full run passes through the API in a test |
| 4 | Frontend | A full run passes in a phone-sized browser |
| 5 | Worker and OpenAI drafting | A drafted prompt goes from queue to merged content file |
| 6 | Sign-in and daily leaderboard | Two signed-in test players appear ranked correctly |
| 7 | Hardening and closed beta | Wrongly rejected answers fall under 2% |

Test tools: Vitest for unit and integration tests, Playwright for browser tests, k6 for load tests. Integration tests run against a real Postgres in Docker, not a mock. OpenAI and Google are always replaced by fakes in tests.

## Phase 0: Foundation

Build:

- One repository with workspaces: `web/`, `api/`, `worker/`, `rules/`, `tools/`, `migrations/`, `content/`.
- TypeScript, lint and format settings shared by every workspace.
- Postgres in Docker for local work and CI.
- A CI pipeline that runs type checks, lint and tests on every push.
- An API with one endpoint, `GET /healthz`.
- Environment loading that fails at startup when a required variable is missing.

Tests:

- [ ] Type check and lint pass in every workspace.
- [ ] `GET /healthz` returns 200 when Postgres is reachable and 503 when it is not.
- [ ] The API refuses to start when a required environment variable is missing, and names the variable.
- [ ] Migrations apply to an empty database and apply a second time without error.

Exit: CI is green and a new developer can run the API locally from the README in under ten minutes.

## Phase 1: Game rules

Build, all in `rules/` with no database or network access:

- `normalize`: lowercase, trim, remove punctuation and accents, collapse spaces, drop a leading "the".
- `checkTimer`: accept within 27 seconds of `sent_at`.
- `share` and `tierFor`: seed count over seed total, then the tier and points.
- `bankFromBands`: band weights to shares to seed counts.
- `validateBank`: the three checks in the PRD under Visibility bands.
- One day of seven real place prompts, written by hand, to test against.

Tests:

- [ ] `normalize`: "The  Arbor!", "the arbor" and "ARBOR" all give "arbor"; "Café" gives "cafe"; an input that is only "the" does not become empty by accident.
- [ ] `normalize` is idempotent: normalizing twice gives the same result as once.
- [ ] `checkTimer`: accepted at 26.999 seconds, accepted at exactly 27.000, rejected at 27.001.
- [ ] `tierFor` at every boundary: 10% is Plankton, 9.99% is Schooler, 5% is Schooler, 4.99% is Rare, 2% is Rare, 1.99% is Deepcut, 0.5% is Deepcut, 0.49% is One in a Barbarillion.
- [ ] Points are 10, 30, 60, 85 and 100, and seven top-tier answers total 700.
- [ ] `bankFromBands` reproduces the PRD's worked example: 1, 3, 6, 20 and 30 answers give shares of 18.4%, 8.6%, 3.7%, 1.2% and 0.3%.
- [ ] `validateBank` rejects a bank with an empty tier, a bank with 49 answers, and a banded list whose total weight is 280 or 561.
- [ ] `validateBank` accepts a banded list at a total weight of 281 and of 560.
- [ ] Property test: for random valid band counts, every answer lands in its band's tier after rounding to seeds.

Exit: every gameplay rule in the PRD that does not need a database has a passing test.

## Phase 2: Schema and content loader

Build:

- Migrations for the six game tables with their keys and constraints.
- A JSON schema for content files.
- The loader: validate, normalize aliases, upsert, check the buffer.
- The bank builder as a command in `tools/`.

Tests:

- [ ] The loader rejects a content file that fails the schema, and names the file and the field.
- [ ] Loading the same files twice leaves the database unchanged.
- [ ] The loader rejects two answers in one prompt whose aliases normalize to the same text.
- [ ] The loader throws when a deploy would change the answers, aliases or seed counts of a prompt scheduled for today, and allows the same change for a prompt scheduled tomorrow.
- [ ] The buffer check fails at 6 days remaining and passes at 7.
- [ ] A date with six or eight prompts is rejected.
- [ ] The database rejects a second `schedule` row for the same date and position, and a second `submissions` row for the same player and schedule.
- [ ] Stored aliases equal the output of `normalize` from Phase 1, so loader and matcher can never disagree.

Exit: the hand-written day from Phase 1 loads into a fresh database with one command.

## Phase 3: Game API

Build:

- `POST /api/run/next`, `POST /api/run/answer`, `GET /api/run/summary`.
- The signed player cookie.
- Rate limiting on new player IDs per IP address.
- Structured request logs with timing.

Tests, each against a real database with a controllable clock:

- [ ] A first call to `next` sets a signed, HttpOnly cookie and returns prompt 1 with a deadline 25 seconds ahead.
- [ ] A second call to `next` before answering returns the same prompt with the original deadline.
- [ ] A correct answer returns the canonical text, the share and the points, and stores them.
- [ ] An answer not in the bank returns `retry: true`, stores `raw_input`, counts the try and leaves the prompt open; the ninth returns 429.
- [ ] A plain misspelling is accepted with `corrected: true`; a changed digit, a wrong first letter or a short answer is not.
- [ ] An answer after the deadline returns 410, and the next call to `next` returns prompt 2.
- [ ] Answering a prompt twice returns 409 and the stored points do not change.
- [ ] Answering a prompt never served to this player returns 404.
- [ ] After seven prompts, `next` returns 409 and `summary` returns seven results and the total.
- [ ] `summary` before the run is complete returns 409.
- [ ] A day without exactly seven prompts returns 500 from `next`.
- [ ] A run started at 23:59 Pacific finishes after midnight on the earlier date's prompts, and a new player at 00:01 gets the new date's prompts.
- [ ] The day boundary is correct on both daylight-saving change dates.
- [ ] No response from `next` contains an accepted answer or alias.
- [ ] A tampered cookie is treated as no cookie.
- [ ] Input longer than 100 characters is rejected or cut before it is stored.
- [ ] The rate limit blocks new player IDs past the cap and never blocks a player who already has a cookie.

Exit: a scripted player completes a run through the API, and the stored points match what Phase 1's functions give for the same answers.

## Phase 4: Frontend

Build:

- The game screens: start, prompt with countdown, per-answer result, end screen with breakdown.
- One design: the painted campus landing page in `web/src/components/Landing.tsx` over `Scene.tsx`, with the leaderboard and the display name on it.
- The share button and its spoiler-free text.
- Error states for an unreachable API and for a day with no prompts.
- Plausible page-visit counting.

Tests:

- [ ] Browser test, phone-sized viewport: a full run of seven prompts reaches the end screen with the right total.
- [ ] Reloading in the middle of a prompt returns to the same prompt, and the countdown shows the time left by the server's deadline, not a fresh 25 seconds.
- [ ] Letting the countdown reach zero shows the prompt as missed and moves on.
- [ ] The share text contains the score and the tier of each prompt and contains no prompt text and no answer text.
- [ ] A complete run can be played with the keyboard alone.
- [ ] An automated accessibility scan of every screen finds no serious violations, and each result is announced to a screen reader.
- [ ] With the API unreachable, the page shows an error and does not show a broken game.
- [ ] The built JavaScript contains no accepted answers.
- [ ] The landing page shows the leaderboard from `GET /api/leaderboard`, and starting a run moves the camera without spending prompt time.

Exit: a full run passes in the browser test on a phone-sized viewport, in Chromium and WebKit.

## Phase 5: Worker and OpenAI drafting

Build:

- The worker process with pg-boss, on the direct database connection.
- Migrations for `content_drafts` and `ai_usage`.
- The four jobs: `draft-prompt`, `triage-rejected`, `bank-update`, `buffer-check`.
- The OpenAI client wrapper: schema-shaped output, cost recording, the monthly cap.
- The enqueue tool and the export tool.

Tests, with OpenAI replaced by a fake:

- [ ] `draft-prompt` saves a draft that matches the content schema, with aliases already normalized.
- [ ] A reply from the model that fails the schema fails the job and saves no draft.
- [ ] Running the same job twice leaves one draft, not two.
- [ ] A failed call is retried, and after the last retry the job is marked failed and an alert is raised.
- [ ] Every call adds a row to `ai_usage` with tokens and cost.
- [ ] With the month's recorded cost at the cap, the next job makes no call to OpenAI and is deferred.
- [ ] OpenAI's quota error stops the job without a retry.
- [ ] `triage-rejected` sends each distinct rejected input once, with no player ID in the request.
- [ ] `triage-rejected` and `bank-update` for a date do not run while a run for that date is still open.
- [ ] `bank-update` gives seed count plus real count for every answer, checked against a hand-computed example.
- [ ] `buffer-check` alerts at 13 days loaded and is silent at 14.
- [ ] The worker holds no permission to write to the six game tables; an attempted write fails.
- [ ] The export tool writes a draft to a content file that the Phase 2 loader accepts.
- [ ] A `draft-prompt` job for a prompt marked as a people prompt is refused.

One manual test with a real key and a small cap:

- [ ] A real `draft-prompt` job runs end to end, the recorded cost is within a cent of the cost OpenAI's dashboard shows, and the draft is reviewed and merged.

Exit: one prompt goes from the enqueue tool to a merged content file, and the remaining days of the 14-day buffer are drafted through the worker.

## Phase 6: Sign-in and daily leaderboard

Build:

- `POST /api/auth/google`, `PUT /api/me/name`, `GET /api/leaderboard` for the daily period.
- The sign-in button, the display name screen and the leaderboard screen.

Tests, with Google's token check replaced by a fake:

- [ ] A valid ucsb.edu token creates a player and sets the cookie; an invalid token returns 401; a valid token from another domain returns 403.
- [ ] The domain is checked from the verified token's claims, never from text the browser sends.
- [ ] A player who signs in after an anonymous run keeps that run and appears on the board.
- [ ] Signing in on a second device switches the cookie to the account's player ID, and that account cannot play a second ranked run that day.
- [ ] Display names: 2 characters fails, 3 passes, 20 passes, 21 fails; a taken name returns 409; a profane name returns 422; uniqueness ignores letter case.
- [ ] The daily board orders by total points, and two players with the same total inside the top 100 are ordered by who finished first.
- [ ] The viewer's rank is right for a player outside the top 100, and players with equal totals there share a rank.
- [ ] Anonymous players never appear on the board.
- [ ] No leaderboard response contains an email address, a real name or a Google account ID.
- [ ] Two requests within 10 seconds run the ranking query once.
- [ ] A period other than day returns 400.

Exit: two test accounts play, sign in and see each other ranked in the right order in a deployed test environment.

## Phase 7: Hardening and closed beta

Build:

- The production environment on Render and Neon, with scale to zero turned off.
- The custom domain with the API on the `api.` subdomain.
- Uptime check, error tracking and the alerts in the architecture document.
- About 50 beta players for two weeks.

Tests:

- [ ] Load test: 70 requests per second for ten minutes with the answer endpoint's 95th percentile under 300 ms and no errors.
- [ ] Load test: 1,000 simulated leaderboard viewers polling every 30 seconds leave the answer endpoint under 300 ms.
- [ ] Restarting one API instance during the load test causes no failed requests.
- [ ] The cookie is first-party on the real domain in Safari on iOS, where a full run is played by hand.
- [ ] Each alert is triggered once on purpose and reaches the owner.
- [ ] A database restore to a point in time is carried out once and timed.
- [ ] Stopping the worker for an hour leaves the game playable, and the jobs run when it restarts.
- [ ] A deploy with fewer than 7 days of prompts fails.
- [ ] Each day of the beta, wrongly rejected answers are counted from the rejected-input review.

Exit: wrongly rejected answers are under 2% of submissions for three days in a row, every alert has been seen to fire, and 14 days of prompts are loaded.

## After the MVP

In suggested order:

1. Weekly leaderboard and the personal history page, L4 and L7.
2. People prompts with visibility bands and the roster importer, after the removal process is in place.
3. Class and professor prompts from the Academic Curriculums API.
4. The place lister, and fitting the signal weights to real data.
5. Pull request previews with a Neon branch each.
6. A multiplayer party mode.

## Open decisions

- [ ] Is the daily leaderboard in the MVP, as proposed, or does the first beta run without sign-in?
- [ ] Which OpenAI model, and what monthly cap? A low cap is enough to draft the first 14 days.
- [ ] Who reviews drafted prompts, and how many per week?

## Deferred until the MVP works (decided 2026-12-21)

- **Google sign-in in production.** The API starts without `GOOGLE_CLIENT_ID`; play is anonymous and the sign-in endpoint answers that sign-in is unavailable. To switch it on: create an OAuth web client in Google Cloud with `https://barbarillion.com` as an authorized origin, then set the ID on Render (API) and Vercel (frontend).

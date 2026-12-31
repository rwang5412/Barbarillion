# Barbarillion

A daily browser trivia game for UCSB and Isla Vista. Seven prompts a day, 25 seconds each, and rarer correct answers score higher.

The name is **Barbarillion**. Older notes may say "Barbrillion"; that spelling is retired.

## Status

The backend for the MVP is built and tested: `rules/`, `db/`, `api/`, `worker/`, `tools/` and `migrations/` (MVP plan Phases 0 to 3, 5 and 6, backend side). The frontend in `web/` is being built separately. Not done yet: real UCSB content in `content/`, lint, browser tests, deployment and monitoring (Phase 7).

Two agents work in this repository. `web/` belongs to the frontend work; everything else is backend. `rules/` is imported by both, so do not rename or remove an export there without checking `web/`. The contract between the two sides is `docs/API.md`.

## Read first

- `docs/PRD.md`: what the game does. Requirement IDs (G1 to G11, L1 to L8, C1 to C9) are referred to in code comments and tests.
- `docs/ARCHITECTURE.md`: components, data model, API, tool choices.
- `docs/API.md`: every endpoint, with request and response shapes. The frontend is written against this.
- `docs/MVP_PLAN.md`: build phases, with the tests each phase must pass. Work one phase at a time and do not start the next until its exit condition is met.

When a change contradicts one of these documents, update the document in the same change.

## Stack

TypeScript everywhere, in one pnpm workspace. Nothing is compiled: `tsx` runs the TypeScript directly, and each package exports `./src/index.ts`.

- `web/`: React with Vite, built to a static single-page app.
- `api/`: Hono on Node. Stateless. Two always-on instances on Render.
- `worker/`: Node with pg-boss. One Render background worker. Content jobs only.
- `rules/`: pure game functions. No database, no network, no clock except the one passed in.
- `db/`: the Postgres pool, the migration runner, the content file schema and the content loader.
- `tools/`: scripts run on a developer's machine or in the deploy. They write to `content/`.
- `migrations/`: every schema change, as a numbered SQL file. Never edit one that has been applied; add a new one.
- `content/`: prompts, answers, aliases and seed counts as reviewed JSON. `content/prompts/<id>.json` and `content/schedule.json` are loaded; `content/drafts/` is not.
- Database: Neon Postgres. The API uses the pooled connection; the worker, the loader and migrations use the direct one.

## Commands

pnpm is run through corepack: `corepack pnpm <command>`, or `corepack enable` once to get a plain `pnpm`.

```
pnpm install
pnpm db:up             # local Postgres in Docker, port 54329
pnpm db:migrate
pnpm db:migrate:prod    # the same, against Neon (reads .env.production)
pnpm content:load:prod  # the loader, against Neon
pnpm dev:seed          # writes sample prompts to .dev-content/ and loads them
pnpm dev:api           # API on PORT (default 3000), restarts on change
pnpm dev:worker
pnpm dev:web
pnpm test              # backend: Vitest, needs pnpm db:up
pnpm vitest run api    # one package's tests
pnpm typecheck         # backend
pnpm test:web          # frontend tests
pnpm typecheck:web
pnpm content:load      # the loader: content/ into Postgres
pnpm content:enqueue   # add a worker job
pnpm content:export    # write the worker's drafts into content/
pnpm content:rank      # propose a band for every answer in a draft
pnpm content:bank      # build a rarity bank from a reviewed draft
pnpm roster <orgs|import|add|status|drafts|autoband|remove>   # rosters for people prompts
pnpm feedback [--kind feedback|idea] [--limit 50]   # read notes players sent from the landing page
pnpm feedback:prod     # the live site's notes, as a page (exports/feedback.html) that opens in the browser
pnpm ucsb:catalog <import|status>   # courses and faculty from the official General Catalog
```

Tests use the database `barbarillion_test` and refuse any database whose name does not end in `_test`. Test files share that database, so they run one at a time.

## Rules that must not be broken

These are the invariants the design depends on. A change that breaks one is wrong even if the tests pass.

1. **The server owns every rule.** The browser's countdown is display only. Deadlines use the server's clock.
2. **Accepted answers never reach the browser before the player has answered.** Not in a response, not in the bundle.
3. **Today's content is locked.** Nothing changes the answers, aliases or seed counts of a prompt scheduled for today, except a load the owner runs with `--allow-today` (beta override, decided 2026-12-22). Stored points never change; a line-up changed this way swaps prompts in place.
4. **Rarity is frozen for the day.** Share is seed count over seed total. No live counting on the answer path. A long list (`fixedTiers` in its draft) stores each answer's tier in `answers.tier`; every other answer's tier comes from its share.
5. **Matching is exact after normalization, plus one narrow typo and short-form allowance.** `closestAnswer` in `rules/` is the only looser match. A misspelling: one slip (two in long answers), never in short answers, never a first letter or a digit, never when two answers are equally close. A short form: the typed words are words of one answer in order, and the words left out are on the optional-word list (not on people prompts) or sit between the answer's typed first and last words. Do not widen it without changing PRD G5. No AI judging at play time. The loader and the matcher use the same `normalize` function.
6. **Points are written once.** Never recompute a stored submission's points.
7. **The loader is the only path into the game tables.** Content changes go through files in `content/` and a reviewed pull request.
8. **The worker is off the play path.** The API never calls OpenAI and never waits on a job. The worker writes drafts and never writes to the game tables.
9. **AI output is a draft.** Nothing from OpenAI reaches players without editor review. The model may propose bands by ranking which answers players would give most often (`pnpm content:rank`, decided 2026-12-21); the number of answers per band is fixed by rule, the bank builder checks the result, and the editor reviews bands 1 to 3. The model never supplies a person's name from memory; it may only copy names from a fetched official page, and each name must appear on that page.
10. **The API keeps no game state in memory.** Only the 10-second leaderboard copy and rate-limit counters.
11. **Days are Pacific time.** A run belongs to the date it started. A player may also play an earlier day from the calendar; that run belongs to the day picked, is never ranked, and a future day is never served.
12. **No personal data beyond what the PRD lists.** No email addresses or real names are stored. People prompts store a name and a role only.

## Conventions

- Game logic goes in `rules/` as pure functions with unit tests. Request handlers fetch data and call them.
- Integration tests use a real Postgres, not a mock. OpenAI and Google Places are always faked in tests; no test spends credits.
- Every worker job is idempotent and keyed by what it works on.
- All SQL is parameterized.
- New environment variables are added to `.env.example` in the same change, and validated at startup.
- Tier thresholds, points and band weights live in one constants file in `rules/`.
- Secrets live in `.env`, which is never committed.

## Do not

- Do not add Redis, a cache server or a second queue.
- Do not add sign-in of any kind, payments or ads. A player is the cookie ID and, if they choose one, a display name.
- Do not scrape UCSBPlat, personal profiles or any site whose terms forbid it.
- Do not use official UCSB logos or seals.
- Do not copy Krillion's name, wording or visuals.

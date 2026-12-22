# Barbarillion architecture

Dec 21, 2026 · Rich Wang

Companion document: [PRD.md](./PRD.md)

## Summary

Barbarillion is a daily browser trivia game for UCSB and Isla Vista in which rarer correct answers score higher. Every player gets the same seven prompts each day and has 25 seconds per answer.

The system is a static frontend, a stateless API on two always-on instances, a background worker that runs content jobs, and one Postgres database that holds all prompts, answers and submissions. It is sized for 10,000 daily players, which peaks at about 70 requests per second.

This document covers how the game is built, hosted and operated. The PRD covers what the game does and how success is measured.

## System overview

The browser loads a static frontend from a CDN and plays the game through a stateless API; Postgres holds all state.

> The source document had an embedded diagram here that did not survive the copy. The diagram below is redrawn from the text of this document.

```mermaid
flowchart LR
    Browser["Player's browser<br/>React + Vite SPA"]
    CDN["CDN<br/>Render static site"]
    API["API<br/>Hono on Node<br/>2 always-on Render instances"]
    DB[("Neon Postgres<br/>the only store")]
    Plausible["Plausible analytics"]
    Loader["Content loader<br/>runs on each deploy"]
    Content["content/*.json<br/>reviewed files in the repo"]
    Worker["Worker<br/>1 Render background worker"]
    OpenAI["OpenAI API"]
    Export["Export tool<br/>developer's machine"]

    Browser -->|static files| CDN
    Browser -->|HTTPS, player cookie| API
    Browser -->|page visits| Plausible
    API -->|connection pool| DB
    Content --> Loader
    Loader -->|upsert| DB
    Worker -->|job queue, drafts| DB
    Worker -->|drafting calls| OpenAI
    DB -->|drafts| Export
    Export -->|pull request| Content
```

The browser never talks to the database, and the API keeps no game state in memory. Content reaches Postgres only through the loader, which runs on each deploy.

The worker sits off the play path. The API never calls OpenAI and never waits on a job. The worker writes drafts and never writes to the tables the game reads.

## Components and hosting

The system has four running parts: the frontend, the API, the worker and the database. The job queue is a set of tables in Postgres, so there is no separate queue service. All of it is TypeScript in one repository, hosted on Render and Neon in a US West region. The reasons for each tool are in the next section.

| Component | Technology | Responsibility | Runs on |
| --- | --- | --- | --- |
| Frontend | React with Vite, built to a static single-page app | Game screens and a display-only countdown | A Render static site, served from its CDN |
| API | Hono on Node, in a container | Serves prompts, checks answers, looks up rarity, enforces the timer | A Render web service: 2 always-on instances behind its load balancer |
| Database | Neon Postgres, reached through a connection pool | The only store: prompts, answers, aliases, submissions, players | One Neon project with point-in-time recovery |
| Content loader | TypeScript script in the repository | Loads reviewed JSON files into Postgres and fails the deploy if fewer than 7 days of prompts remain | The deploy pipeline |
| Worker | Node process using pg-boss | Runs content jobs: drafting, nightly sorting of rejected inputs, the nightly bank update and a daily buffer check | A Render background worker: 1 instance |
| Job queue | pg-boss, stored in its own Postgres schema | Holds jobs, retries and the nightly schedules | The Neon database |
| AI drafting | OpenAI API, paid with prepaid credits | Drafts answer lists and aliases and labels rejected inputs | OpenAI |
| Rate limiting | Middleware in the API | Limits new player IDs per IP address | The API instances |
| Analytics | Plausible | Counts page visits without cookies | Plausible |
| Monitoring | Uptime check, error tracking, structured logs | Pages the owner on failure | Managed services |

The daily rollover needs no scheduled job. Each schedule row has a play date, and the API selects the prompts for today's date in Pacific time. The scheduled jobs are all content work that follows a day of play, and a late or failed one never affects players.

Two additions sit outside the running parts:

- **Identity.** There is no sign-in and no identity provider. A player is a random ID in a signed cookie, and may attach a display name to it.
- **Roster importer.** A script in `tools/`, with one small module per approved source, fetches a published roster and writes a file into `content/`. It runs on a developer's machine, never in production, and its output goes through the same review as hand-written content.

Three more scripts in `tools/` support the rarity bank. A **place lister** pulls candidate places from the Google Places API. A **bank builder** turns a file of signals into shares and seed counts. A **bank report** compares starting shares with real shares after a day closes. All three run on a developer's machine and write to `content/`.

The bank builder also validates each bank and refuses to write one that fails: every tier must have at least one answer, the prompt must have at least 50 answers, and for a banded prompt every answer's share must fall in its band's tier. The bands are set out under Visibility bands in the PRD.

Two more scripts connect a developer to the worker. An **enqueue tool** adds a drafting job to the queue. An **export tool** reads finished drafts from Postgres and writes them into `content/`, where they go through the same review as everything else.

## Tool choices, box by box

Each box in the system overview has one chosen tool, and each choice favors fewer services to run.

### Player's browser

- **Job:** draw the screens and show the countdown.
- **Options:** a React single-page app built with Vite, Next.js, or SvelteKit.
- **Pick:** React with Vite, built to static files. No screen needs server rendering, so a framework with its own server adds a moving part and no benefit. React is chosen over Svelte because it is the most widely known, which matters for a student-run project.
- **One scene, by day or by night:** the frontend is a single app with one scene, the dive off the Isla Vista bluffs (`web/src/components/DiveScene.tsx` and `web/src/dive.css`; its words and its depth scale are in `web/src/world.ts`). The "Night dive" switch under Settings (`settings.ts`, this browser only, off by default) shows the same dive by moonlight: the night painting (`night-surface.webp`, `night-sky.webp`) replaces the sunset coast, the water column runs navy to black at the same depths, the landmarks are cooled with a filter, a few stars twinkle, and on wide screens the title and controls stand in one column on the left so the moon and the campus keep the right of the picture. The sunset is painted in layers, far to near (`day-sky.webp`, `day-coast.webp`, `day-sea.webp`, and kelp and rock in both corners): they hold still, with a band of haze and the sun's glow between sky and coast. Under water each landmark is drawn with its own way of being held up (a cliff ledge, a sandbar, pier timbers, kelp, a sunken ship, a sea stack, an oil platform's own legs, a seamount), so none hangs in open water; each is keyed out of its artwork, graded toward the water's colour and faded where its support leaves the picture. Shafts of light fall from the surface and are gone by the first landmark. Twenty-four animals of the Santa Barbara Channel and the deep Pacific (`web/src/assets/sea/`, the `SEA` list in `DiveScene.tsx`) each keep to their own depth: most cross the screen behind the landmarks, a few drift in place, and none moves under reduced motion. The surfers, pelicans and clouds are drawn over those layers, and none of the day layers is drawn at night. The diver carries a torch in both: a soft beam ahead of his mask whose strength rises and falls, brighter at night. The Storke Tower climb that used to be a second scene was removed on 2026-12-22. In the dive every point is ten feet of depth, to 7,000 ft, drawn at two painting pixels per foot (the scale measured from Krillion's ruler, in feet where it uses metres), so a screen is about 470 ft and a perfect day is about fifteen screens down: the surface painting sits on top of one tall column of open water with landmarks set into it at their depths, each cut out of its painting so it drifts in open water and only the last one stands on a seabed, ordered so the water only darkens on the way down (the Arbor 450 ft, drawn small and below the landing page's view, De La Guerra 950, Anacapa Hall 1,550, the research boat 2,250, the Rec Cen 3,050, Campbell Hall 3,950, an old oil platform 4,950, the Library 5,950, San Nicolas Hall 7,000, closer together near the top and about 1,000 ft apart at the bottom; the list is `SITES` in `DiveScene.tsx`), and the column is one gradient from the landing page's water to black, with each cutout graded to the colour at its depth, the diver drops by what each answer scored past the captioned landmarks, a ruler fixed to the water reads his depth, and a miss knocks a breath out of him. Earlier designs, seven day-of-week looks and a Beach/Campus pair, are kept unused in `web/src/stash/`.
- **Landing page:** the controls sit over the painting (`Landing.tsx`, the landing rules in `dive.css`), placed in the painting's own unit so they keep their place against the art: the rules line, the name box, the gold start button and the party note down the middle, with the countdown to the next prompts, the leaderboard and the feedback link on the right. The leaderboard collapses to its title and one line until someone has a ranked run. Enter starts the run from the name field or the start button, as any form does; there is no page-wide shortcut. On a phone or a tall screen they stack in one column under the title, the title scrolls away with them, and the painting is framed on Storke Tower (it stands left by day and right by night); the view pans across to the landmark side as the run starts.
- **Motion:** starting a run tips the camera under the surface; the first prompt is requested only when that shot is nearly over, so it costs none of the 25 seconds. Each answer then drops the diver by what it scored, a miss knocks a breath out of him, and the camera follows him down. The scene is animated with GSAP and the cards with Motion. Decoration only: no rule depends on it, and it is off when the player asks for reduced motion.
- **Depth and standing on the end screen:** the end screen leads with the depth reached (points times ten feet) and a sentence placing it against the landmarks (`whereHeStopped` in `web/src/world.ts`), with the points beneath. For today's run it also shows how the day's ranked players are spread over seven 1,000 ft bands, with the player's band marked (`Standing.tsx`). The spread is built in the browser from `totals` in `GET /api/leaderboard`, so it needs no endpoint of its own, and it stays hidden until at least 10 ranked players have finished. An earlier day's run shows no spread, because the board is today's.
- **Answer bank on the end screen:** each row of the end screen opens that prompt's whole bank (`AnswerBank.tsx`): a band showing how the day's answers split across the tiers, tier filters, a search box and the list with share and points. It is fetched from `GET /api/run/answers` only when a row is opened, and the server refuses until the run is complete (rule 2).
- **Feedback:** the landing page's feedback button opens a box (`Feedback.tsx`) that posts to `/api/feedback`. Notes land in the `feedback` table (migration 007: kind, body, created_at, nothing about the sender), which is off the play path and is read with `pnpm feedback`.
- **Settings:** `settings.ts` keeps the player's switches in `localStorage` (sound lives in `sound.ts`). "Spelling fixes" off sends `exact: true` with each answer, which makes the server skip the typo allowance; "Share link" adds the page's origin to the share text.
- **Depth:** how far he dives is display fiction in `web/src/world.ts`: ten feet per point, to 7,000 ft for a perfect day. The HUD, the ruler and the scene all read it; no rule or stored value depends on it.
- **Scene art:** the paintings carry no lettering or buttons. The wordmark is live text (Jersey 25: cream fill, coloured edge, stepped block shadow) laid over the sky on the landing page and left behind when a run starts.
- **Answering:** an answer the server turns away keeps the prompt on screen: the field clears and shakes, a line says it is not one of today's answers, and the clock keeps running. A corrected misspelling is marked on the result card.
- **Progress strip:** during a run the browser shows a pip per prompt and the score so far, built from the results seen in this page load. After a reload it shows earlier prompts as plain "done" and hides the score, because only the server knows them until the summary.
- **Art and fonts:** the scene image and the fonts are bundled with the app, so the page loads nothing from a third party. All interface text is set in VT323 (`@fontsource/vt323`), bundled like the rest; the wordmark uses Jersey 25 and the two lines around it Hanken Grotesk.
- **State:** the server is the only authority on what a player has played and scored. The browser holds the player cookie and nothing else, so history and streaks are the same on every device and cannot be edited locally.
- **Given up:** per-page server rendering, which a one-screen game does not need.

### CDN

- **Job:** serve the static frontend files.
- **Options:** Render static sites, Vercel, Cloudflare Pages, Netlify, or S3 with CloudFront. All of them do this job equally well.
- **Pick:** Render's static site hosting, because Render also runs the API. That gives one deploy, one dashboard and a preview address for every pull request.
- **Settings:** JavaScript and CSS files have hashed names and are cached forever. `index.html` has a short cache so a new deploy shows up right away.
- **Given up:** independence from a single vendor for the frontend and the API.

### API

- **Job:** serve prompts, match answers, look up rarity, enforce the timer and rank players.
- **Options:** serverless functions (Vercel Functions, Cloudflare Workers) or always-on containers (Render, Fly.io, Railway, Cloud Run).
- **Serverless:** scales to zero, absorbs spikes without tuning and leaves no servers to run. An idle function is slower on its first request, nothing can be kept in memory, and it cannot hold a live connection.
- **Containers:** answer at a steady speed, keep a database connection pool, and can hold memory and live connections. They must be sized, monitored and paid for whether or not anyone is playing.
- **Pick:** Hono on Node, as two always-on instances on Render. A game with a 25-second clock is sensitive to slow responses, and always-on instances have no cold starts.
- **Two instances, not one:** one can crash or restart during a deploy while the other keeps serving.
- **Render over Fly.io, Railway and Cloud Run:** it hosts the static frontend, the API and pull request previews in one place, and it handles load balancing, health checks and zero-downtime deploys, which removes most of the operating work.
- **Hono over Express:** it is small and runs unchanged on Node, Vercel and Cloudflare Workers, so moving later is cheap.
- **Endpoint shape:** prompts are served one at a time. A single endpoint returning all seven would be simpler, but the browser could read ahead, and the server could not stamp when each prompt was shown.
- **Given up:** scaling to zero. The instances cost the same at 3am as at peak, and their number is set by hand or by autoscaling rules.

### Postgres

- **Job:** hold every prompt, answer, alias, submission and player.
- **Options:** Neon, Supabase, AWS RDS, or Render's Postgres.
- **Neon:** has branching, which gives every preview its own copy of the database, and point-in-time recovery. It can scale compute to zero when idle.
- **Supabase:** bundles authentication and realtime features. That is more product than this game needs, and the game has no sign-in for its authentication to serve.
- **RDS:** the most control and the most to operate.
- **Pick:** Neon, with scale to zero turned off in production. A database that has scaled to zero is slower on its first query, and that delay would eat into a player's 25 seconds. Turning it off needs a paid plan.
- **Given up:** Supabase's built-in realtime, which a party mode could have used.

### Content loader

- **Job:** get reviewed prompts, answers, aliases and seed counts into Postgres.
- **Options for the tool:** a script that loads files from the repository, or an admin page that writes to the database.
- **Pick:** a TypeScript script that reads reviewed JSON files and upserts them on every deploy. Files in the repository get review and history for free, and the script is the only path into the database.
- **Options for starting rarity:** word-frequency or familiarity datasets, AI estimates reviewed by a person, public signals, polls, or real player counts.
- **Pick for rarity:** public signals and visibility rankings, tuned with real counts, as set out under Rarity bank in the PRD. Word-frequency data and AI estimates are not used for rarity because neither knows UCSB. An AI model may draft answer lists and aliases for an editor to correct.
- **Given up:** editors must work through pull requests, so a non-technical editor needs help to publish.

### Sign-in

- **Job:** decide who counts as one player on the leaderboard.
- **Options:** Google Identity Services limited to ucsb.edu accounts, another auth library, or no sign-in at all.
- **Pick:** no sign-in (decided 2026-12-22; Google sign-in was built first and then removed). The signed cookie ID is the player, and a display name chosen on the landing page puts that player on the board.
- **Why:** nothing stands between a student and the first prompt, there is no identity provider to configure or depend on, and no account identifier is stored.
- **Given up:** proof that a ranked player is a UCSB student, and one-player-per-person. Clearing cookies or opening a second browser makes a new player, who can be ranked again.

### Analytics

- **Job:** count page visits, including visitors who never start a run.
- **Options:** Vercel Web Analytics, Plausible, or Google Analytics.
- **Pick:** Plausible. It sets no cookies, so no consent banner is needed. Vercel Web Analytics is tied to hosting on Vercel, and Google Analytics is far more than a visit counter needs.
- **Given up:** detailed funnels and cohorts. Game metrics come from Postgres instead.

### Job queue and worker

- **Job:** run content work in the background: drafting jobs that an editor requests, and three scheduled jobs.
- **Options:** pg-boss on the existing Postgres, BullMQ on a new Redis, or a hosted queue such as AWS SQS or Inngest.
- **Pick:** pg-boss, with one Render background worker. It stores jobs in Postgres, so the queue adds no new service, and it has retries and cron-style schedules built in.
- **Connection:** the worker uses Neon's direct connection string, not the pooled one. The API keeps using the pool.
- **Jobs:**

  | Job | Trigger | Calls OpenAI | Output |
  | --- | --- | --- | --- |
  | `draft-prompt` | The enqueue tool | Yes | A draft answer list with aliases |
  | `triage-rejected` | Nightly, 00:15 Pacific, for the date that just closed | Yes | A label for each distinct rejected input |
  | `bank-update` | Nightly, 00:15 Pacific, for the date that just closed | No | Updated seed counts as a draft |
  | `buffer-check` | Daily | No | An alert if fewer than 14 days of prompts are loaded |

- **Idempotent jobs:** every job is keyed by what it works on, such as a prompt and a date, and replaces its own earlier draft. A retry or a second run changes nothing.
- **Why 00:15:** a run that starts just before midnight finishes within about three and a half minutes, so by 00:15 the date's last run has ended.
- **Given up:** the claim of no queue and no scheduler. There is one more process to deploy, monitor and pay for.

### AI drafting

- **Job:** turn a prompt into a first draft of answers and aliases, and sort each night's rejected inputs.
- **Options:** OpenAI, Anthropic or Google models through their APIs.
- **Pick:** the OpenAI API, by the owner's choice, paid with prepaid credits. The model name is configuration, not code, so it can change without a deploy of new logic.
- **Output shape:** every call asks for JSON that matches a schema, and the worker validates the reply against that schema before saving it. A reply that fails validation fails the job.
- **Budget:** the worker records the tokens and cost of every call. Before each call it adds up the month's cost, and at the cap it stops calling and alerts the owner. An alert also fires at 80%.
- **Out of credits:** OpenAI's quota error is treated as a stop, not as something to retry.
- **Limits:** the model is never called from the API, never sets rarity and never drafts people prompts. The reasons are under AI-assisted drafting in the PRD.
- **Given up:** a second paid vendor, and review time spent removing answers the model made up.

### Boxes left out of version 1

- **Payments and ads:** none. A fan game should not charge or show ads.
- **Friends lists:** these need invite links and more account features than one campus board does.
- **Realtime service:** a party mode needs a service that holds live connections, such as Cloudflare Durable Objects or a hosted service such as Ably. It would be the first new box in the diagram.

## Data model

Six tables hold the game and the leaderboard, and two more support the worker. Postgres is the single source of truth for all of them. pg-boss keeps its own tables in a separate schema.

| Table | Columns | Keys and constraints |
| --- | --- | --- |
| `prompts` | id, text | Primary key on id |
| `schedule` | id, play_date, position (1 to 7), prompt_id | Unique on (play_date, position) |
| `answers` | id, prompt_id, canonical_text, seed_count | Foreign key to prompts |
| `aliases` | prompt_id, normalized_text, answer_id | Primary key on (prompt_id, normalized_text) |
| `submissions` | player_id, schedule_id, sent_at, received_at, raw_input, answer_id, points, attempts | Primary key on (player_id, schedule_id); index on (schedule_id, answer_id) |
| `players` | id, display_name, created_at | Unique on display_name, ignoring case |
| `content_drafts` | id, kind, prompt_id, play_date, payload (JSON), status, created_at | Unique on (kind, prompt_id, play_date) |
| `ai_usage` | id, job_id, model, input_tokens, output_tokens, cost_usd, created_at | Index on created_at |

The game never reads `content_drafts` or `ai_usage`, and the worker never writes to the six game tables.

A prompt is a question with its answers, aliases and seed counts. `schedule` places a prompt on a date, so the same prompt can run again later with its improved bank and aliases, and a player's answers from each run stay separate.

Two rules keep a day consistent:

- **Today's content is locked.** The loader throws if a deploy would change the answers, aliases or seed counts of a prompt scheduled for today. Rarity and correctness cannot shift during play.
- **A run belongs to the date it started.** A run whose first prompt was served before midnight Pacific can finish after midnight on that date's prompts. The bank update for a date runs only after its last run has ended.

A `submissions` row is created when a prompt is served, with `sent_at` set. An accepted answer fills in `received_at`, `raw_input` and `answer_id`. A rejected answer adds one to `attempts` and puts its text in `raw_input`, and the row stays open. An `answer_id` of null on a closed row means the prompt ended with no accepted answer.

Three properties follow from this shape:

- The primary key on `submissions` allows one accepted answer per player per prompt, so a retry or double-click can never count twice.
- Rarity during play is read from seed counts alone. The nightly bank update is a count over `submissions`, so no separate counter can drift out of step.
- `raw_input` on rows with no accepted answer is the data for the daily rejected-input review. It holds the last rejected try; earlier tries on the same prompt, and tries followed by an accepted answer, are not kept.

`points` is written once, when the answer is scored, and never recomputed. The leaderboard sums it.

Most players have no row in `players`; they are a random ID in a signed cookie, and `submissions.player_id` holds that ID with no foreign key. A `players` row is created, with the same ID, when the player chooses a display name. Unique players and daily players are therefore counted from `submissions`, not from `players`.

## API

The API has four game endpoints, four for accounts and the leaderboard, and one health check. Accepted answers are never sent to the browser before the player has answered.

| Endpoint | What it does | Fails when |
| --- | --- | --- |
| `GET /api/today` | Returns today's Pacific date, the day name the frontend uses to pick its design, and whether this player's run is not started, in progress or complete. It serves no prompts and starts no clock, so the start screen can load without beginning a run. | Never, short of the database being unreachable |
| `POST /api/run/next` | Issues the player cookie on first call. Returns the player's next prompt for today with its deadline and stamps `sent_at`. A prompt already in progress is returned with its original deadline. | Today does not have exactly seven prompts (500); the run is complete (409) |
| `POST /api/run/answer` | Takes a prompt ID and text. Checks the timer, matches the answer, stores it with its points, and returns correct or not, the canonical answer, the share and the points. | The prompt was not served to this player (404); it is already answered (409); the deadline has passed (410) |
| `GET /api/run/summary` | Returns today's per-prompt results and total score. | The run is not complete (409) |
| `POST /api/feedback` | Stores a note from the landing page: kind, text and time only. | Bad kind or length (400), more than 5 an hour from one address (429) |
| `GET /api/run/answers` | Returns every accepted answer to one prompt of a finished run, with share, tier and points. | The run is not complete (409), unknown position (400) |
| `PUT /api/me/name` | Sets this browser's display name, creating the cookie if there is none yet. | Too many new players from one address (429); the name is taken (409); the name fails the length or profanity check (422) |
| `GET /api/me/history` | Returns the player's past daily scores, streak and best day. Not built. | |
| `GET /api/leaderboard` | Takes a period of day or week. Returns the top 100 and the number of players at each total, from which the browser works out the viewer's rank. The response is the same for everyone, and each instance keeps it in memory for 10 seconds. | The period is not day or week (400) |
| `GET /healthz` | Confirms the instance can reach Postgres. Used by the load balancer and the uptime monitor. | The database is unreachable (503) |

## Matching, rarity and timer logic

Each game rule is a pure function with no database access. The request handler fetches the data and calls them in order.

1. **Check the timer.** The answer is accepted if it arrives within 27 seconds of `sent_at`: the 25-second limit plus a 2-second network allowance.
2. **Normalize the input.** Lowercase, trim, remove punctuation and accents, collapse spaces, and drop a leading "the".
3. **Match.** Look up (prompt, normalized text) in `aliases`. On a miss, `closestAnswer` compares the text with the prompt's aliases and returns an answer only for a plain misspelling or a short form (PRD G5); on a people prompt it is told so, and treats no word of a name as optional. Its limits live in the constants file.
4. **Reject or store.** With no answer, count the try on the `submissions` row and leave it open; the ninth try is refused. With an answer, close the row.
5. **Look up the share.** The share is the answer's seed count divided by the prompt's seed total. It is fixed for the day.
6. **Assign points.** Map the share to a tier and save the points on the submission row.

```
share = seed_a / Σ seed_i
```

Here *a* is the matched answer and the sum runs over every accepted answer for the prompt. After midnight Pacific the day's real counts are added to the bank, which affects only later runs of the prompt. Seeds come from the prompt's rarity bank and sum to about 1,000.

Tiers, from the PRD:

| Share of the prompt's correct answers | Tier | Points |
| --- | --- | --- |
| 10% or more | Plankton | 10 |
| 5% to under 10% | Schooler | 30 |
| 2% to under 5% | Rare | 60 |
| 0.5% to under 2% | Deepcut | 85 |
| Under 0.5% | One in a Barbarillion | 100 |

## Capacity and scalability

At 10,000 daily players the system runs at a small fraction of what two small instances and one Neon database can serve.

| Measure | Value |
| --- | --- |
| Submissions per day | 70,000 (10,000 players x 7 prompts) |
| Average request rate | Under 1 per second |
| Peak request rate | About 70 per second, with 1,000 people playing at once |
| Rows added per year | About 25 million |
| Database connections | About 25 (a pool of 10 per API instance, and up to 5 direct connections for the worker) |

Three properties keep it scalable:

- **The API is stateless.** No game state is held in memory, only a 10-second copy of the leaderboard and rate-limit counters, so capacity is added by running more instances.
- **Scoring is a lookup.** Rarity is frozen for the day, so scoring an answer reads stored seed counts and runs no live count.
- **The frontend is static.** The CDN serves it regardless of player count.

With no live count on the answer path, the first limit is write volume on a single Postgres primary, which is well past 100,000 daily players.

The leaderboard adds read load, not write load. Each open board polls every 30 seconds, which is about 33 requests per second with 1,000 viewers. The response is identical for every viewer, and each API instance keeps it in memory for 10 seconds, so Postgres runs each board's ranking query at most 12 times a minute across both instances however many people are watching. The cached response is derived from `submissions`, so the instances stay interchangeable. Totals are multiples of 5, up to 700 for a day and 4,900 for a week, so the count of players at each total is a short list.

## Reliability and security

The target is 99.5% monthly availability, which allows about 3.6 hours of downtime a month.

| Failure | What players see | Recovery |
| --- | --- | --- |
| One API instance crashes or is mid-deploy | Nothing | The load balancer routes to the other instance, and Render restarts the failed one |
| A request is retried or double-submitted | Nothing | The primary key on submissions rejects the duplicate |
| The database fails | The page loads but the game shows an error | Restore from point-in-time recovery, up to about an hour |
| Today has no prompts | The game shows an error | The API returns 500 and pages the owner; the deploy check should have caught it a week earlier |
| The API is down entirely | The page loads but the game shows an error | Uptime monitor pages the owner |
| The worker is down | Nothing | Jobs wait in the queue and run when Render restarts the worker |
| OpenAI is down or the credits run out | Nothing | Drafting and sorting pause, the owner is alerted, and the bank update still runs |

There is no standby database replica. It would roughly double the database cost to avoid a rare outage of up to an hour, which fits inside the availability target.

Always-on instances have no cold starts, so answer times are steady. Neon's scale to zero is turned off in production so the database is always warm as well.

Security measures:

- The player ID is a random value in a signed, HttpOnly, Secure cookie. The only other thing stored about a player is the display name they chose; there are no accounts, email addresses or real names.
- Accepted answers and aliases stay on the server until the player has answered.
- The server's clock decides every deadline; the browser's countdown is display only.
- All database queries are parameterized, and all traffic uses HTTPS.
- Rate limiting in the API caps new player IDs per IP address. The cap is generous, because thousands of students on campus Wi-Fi share a few addresses.
- Free-text input is length-limited to 100 characters before it is stored.
- The OpenAI key exists only in the worker's environment. The API and the frontend never hold it.
- The only player data sent to OpenAI is the text of rejected inputs, with no player ID.

The frontend and the API share one custom domain, with the API on an `api.` subdomain, so the player cookie is a first-party cookie. On a host's default addresses the two can count as different sites, and some browsers block cookies between sites. The cookie is set with `SameSite=Lax`, and the API accepts credentialed requests only from the frontend's origin.

## Maintainability and operations

One repository, one language and one automated pipeline keep the system small enough for one or two people to run.

- **Repository layout.** `web/` for the frontend, `api/` for the server, `worker/` for the background jobs, `rules/` for the pure game functions, `migrations/` for schema changes, and `content/` for prompt and answer files. (`tools/` holds the developer-machine scripts: roster importer, place lister, bank builder, bank report, enqueue tool and export tool.)
- **Tests.** The functions in `rules/` have unit tests for normalization, matching, share, tiers and the timer. These are the tests that protect the game. Worker jobs are tested with OpenAI replaced by a fake, so no test spends credits. The tests for each build phase are listed in [MVP_PLAN.md](./MVP_PLAN.md).
- **Schema changes.** Every change is a migration file, reviewed and applied automatically on deploy.
- **Pipeline.** Each push runs type checks and tests and gets a preview environment with its own Neon database branch. A merge to the main branch runs migrations, loads content, checks the prompt buffer and deploys with no downtime.
- **Content workflow.** Prompts and answer sets are files in `content/`, changed through reviewed pull requests. The loader is the only path into the database.
- **Monitoring.** Alerts fire on a failed uptime check, on any 500 response, and when the answer endpoint's 95th percentile exceeds 300 ms. Lower-priority alerts fire when a job fails its last retry and when AI spending passes 80% of the monthly cap.

Recurring work:

| Task | How often |
| --- | --- |
| Review rejected inputs and add aliases | Daily |
| Write and review new prompts | Weekly, keeping 14 days loaded |
| Review stale answers | Quarterly |
| Test a database restore | Quarterly |

## Decisions and tradeoffs

Each decision picks the simpler option and accepts a known cost.

| Decision | Chosen | What is given up |
| --- | --- | --- |
| Server model | Two always-on instances on Render | A fixed monthly cost even when idle, and instances to size and monitor |
| Rarity during play | Frozen for the day from the rarity bank | A poor estimate mis-scores answers for that whole day; it is corrected only that night |
| Scoring time | At the moment of answering, from frozen rarity | Players do not see how that day's crowd actually answered |
| Answer matching | Exact match on aliases | Some honest typos are rejected until the daily review adds them |
| Answer judging | Lists prepared before launch | Review time per prompt; live AI judging would add cost, delay and inconsistent rulings |
| Identity | A cookie ID, with a display name to be ranked; no sign-in | One person can be ranked from two browsers, and can scout the day's prompts from one before a ranked run in another |
| Timer | Server-side with a 2-second allowance | A determined player gains up to 2 seconds |
| Database availability | Single primary with point-in-time recovery | Up to about an hour of downtime during a rare restore |
| Extra infrastructure | A queue in Postgres and one worker; no Redis or cache server | One more process to deploy and monitor |
| AI in content | OpenAI drafts lists and sorts rejected inputs; an editor reviews everything | A second paid vendor, and review time spent removing invented answers |

## Sources

- Neon: Postgres setup for serverless APIs, for branching and scale to zero
- Render: Scaling services and Static sites, for load balancing across instances, CDN hosting and pull request previews
- UCSB API Developer Portal, for the Academic Curriculums API
- UCSBPlat, home page

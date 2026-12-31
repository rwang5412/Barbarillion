# Barbarillion API

The contract between the frontend and the API. It matches the shapes in `web/src/api.ts`; endpoints the frontend does not use yet are marked.

## Basics

- Base URL: `http://localhost:3000` in development, the `api.` subdomain in production. The frontend reads it from `VITE_API_URL`.
- Every request must send cookies: `fetch(url, { credentials: "include" })`.
- Request and response bodies are JSON.
- Every error is `{ "error": "<code>" }` with the status shown below. An unexpected failure is `500 { "error": "internal" }`.
- The player is a signed, HttpOnly cookie named `bb_player`. The browser cannot read it and does not need to. `POST /api/run/next` creates it, and so does `PUT /api/me/name` if the player chooses a name first.
- Times are the server's clock in epoch milliseconds. Use `deadline - now` from the response for the countdown, not the device's clock.
- Responses are sent with `Cache-Control: no-store`.
- A write from an origin other than `WEB_ORIGIN` is refused with `403 bad_origin`.

Tier keys are `plankton`, `schooler`, `rare`, `deepcut` and `barbarillion`, as in `TIERS` from `@barbarillion/rules`.

## Game

### `GET /api/today`

```json
{ "date": "2026-12-21", "day": "monday", "run": "not_started" }
```

`run` is `not_started`, `in_progress` or `complete`. `date` is the Pacific date of the player's run, which for up to ten minutes after midnight can be yesterday if they started before midnight.

### `POST /api/run/next`

No body. Serves the next prompt and starts its clock. A prompt already in progress is returned again with its original deadline, so a reload resumes it. A prompt whose time ran out is settled as missed, and the following prompt is served.

```json
{ "promptId": "iv-streets", "position": 1, "total": 7, "text": "Name a street in Isla Vista", "deadline": 1797875423905, "now": 1797875398905 }
```

| Status | Code | Meaning |
| --- | --- | --- |
| 409 | `run_complete` | All seven prompts are done. Call the summary. |
| 429 | `rate_limited` | Too many new players from this address in the last hour. |
| 500 | `no_prompts` | The day does not have exactly seven prompts. Show an error. |

### `POST /api/run/answer`

Body: `{ "promptId": "iv-streets", "text": "dp" }`. Text past 100 characters is cut. The server accepts an answer up to 2 seconds after `deadline`. An optional `"exact": true` is the player's own setting: the server then skips the misspelling and short-form allowance for this answer, so only an exact match after normalization is accepted. It can only make matching stricter.

```json
{ "correct": true, "canonical": "Del Playa Drive", "share": 0.184, "tier": "plankton", "points": 10, "retry": false, "corrected": false }
```

`share` is a fraction: 0.184 is 18.4%. `corrected` is true when the text was accepted as a misspelling or a short form of `canonical` ("del plya", "girvetz" for Girvetz Hall).

An answer that is not in the prompt's bank is `200` with `{ "correct": false, "canonical": null, "share": null, "tier": null, "points": 0, "retry": true, "corrected": false }`. The prompt is still open on the same deadline: keep it on screen and let the player try again. Up to 8 answers are turned away this way.

Empty text (or only punctuation) gives the prompt up: the same body with `"retry": false`, and the prompt is closed with 0 points. Send it when the countdown ends.

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `bad_request` | `promptId` is missing. |
| 404 | `prompt_not_served` | This prompt was not served to this player. |
| 409 | `already_answered` | The prompt already has an answer. The first one stands. |
| 410 | `deadline_passed` | Too late. The prompt scores 0; call `next`. |
| 429 | `too_many_attempts` | 8 answers were already turned away. The prompt stays open until its deadline but takes no more answers; empty text still closes it. |

### `GET /api/run/summary`

```json
{
  "date": "2026-12-21",
  "day": "monday",
  "total": 335,
  "results": [
    { "position": 1, "prompt": "Name a street in Isla Vista", "status": "correct", "correct": true, "canonical": "Del Playa Drive", "share": 0.184, "tier": "plankton", "points": 10 }
  ]
}
```

`status` is `correct`, `wrong` (at least one answer was turned away and none accepted) or `expired` (no answer was sent). For the last two, `canonical`, `share` and `tier` are null and `points` is 0. Accepted answers the player did not give are never included here; they come from `GET /api/run/answers`.

| Status | Code | Meaning |
| --- | --- | --- |
| 409 | `run_not_complete` | The run is not finished, or not started. |

### `GET /api/run/answers?position=N`

Every accepted answer to one prompt of the player's run, rarest first (ties by name), for the end screen (PRD G9). Served only when the run is complete, so no answer reaches the browser while a prompt can still be played. Takes the same optional `date` as the summary.

```json
{
  "position": 1,
  "prompt": "Name a street in Isla Vista",
  "answers": [
    { "canonical": "El Nido Lane", "share": 0.001, "tier": "barbarillion", "points": 100 },
    { "canonical": "Del Playa Drive", "share": 0.37, "tier": "plankton", "points": 10 }
  ]
}
```

`share`, `tier` and `points` are the day's frozen values. Aliases are not included.

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `bad_position` | `position` is missing or is not one of the run's prompts. |
| 409 | `run_not_complete` | The run has prompts left, or was never started. |

### `POST /api/feedback`

A note from the landing page (PRD G12). No cookie is needed and none is read.

```json
{ "kind": "idea", "text": "Name a bike path on campus" }
```

`kind` is `idea` or `feedback`. `text` is trimmed and must be 3 to 1,000 characters. Returns `{ "ok": true }`.

When `RESEND_API_KEY` and `FEEDBACK_NOTIFY_EMAIL` are set, the saved note is also emailed to the owner as plain text. The reply does not wait for the email, and a failed email does not fail the request.

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `bad_kind` | `kind` is not one of the two. |
| 400 | `too_short` / `too_long` | The text is outside 3 to 1,000 characters. |
| 429 | `rate_limited` | More than 5 notes from this address in the last hour. |

### `POST /api/dev/reset`

Development only; `404` in production. Forgets the player's current run so it can be played again. Returns `{ "ok": true }`.

## Accounts and leaderboard

There is no sign-in. The player is the `bb_player` cookie, and a display name is the only thing a player can attach to it.

### `GET /api/me`

```json
{ "displayName": "Storke Tower" }
```

Always `200`. `displayName` is null until the player has chosen one.

### `PUT /api/me/name`

Body: `{ "displayName": "Storke Tower" }`. Returns the name as stored, trimmed with single spaces: `{ "displayName": "Storke Tower" }`. Any player may call it, before or after playing; it sets the cookie for a browser that has none. Calling it again changes the name.

| Status | Code | Meaning |
| --- | --- | --- |
| 429 | `rate_limited` | Too many new players from this address in the last hour. Only a browser with no cookie can get this. |
| 409 | `name_taken` | Another player has it. Letter case is ignored. |
| 422 | `invalid_name` | Empty, over 20 characters, has control or invisible characters, is `Anonymous`, or is profane. Any other characters are allowed. |

### `GET /api/leaderboard?period=day`

Today's board, the same response for every viewer, refreshed on the server every 10 seconds. Poll it every 30 seconds. Each day is ranked on its own; scores are never added up across days.

```json
{
  "period": "day",
  "date": "2026-12-21",
  "top": [{ "rank": 1, "displayName": "Storke Tower", "points": 335 }],
  "totals": [{ "points": 335, "players": 1 }],
  "players": 12,
  "minPlayers": 10,
  "open": true,
  "generatedAt": 1797875423905
}
```

- The board stays closed until `minPlayers` players (10; `LEADERBOARD_MIN_PLAYERS`) have finished today's run: `open` is false, `top` and `totals` are empty, and `players` says how many have finished so far.
- `top` is the first 100 players, ordered by points and then by who finished first.
- `totals` is how many ranked players hold each total, highest first.
- A player appears once they have finished today's run. One who has not chosen a name is listed as `Anonymous`; each such browser is its own row. A run of an earlier day, played from the calendar, never counts.
- The viewer's own rank: find `displayName` from `/api/me` in `top`. If it is not there, the rank is 1 plus the sum of `players` over every entry in `totals` with more points than the viewer's total.

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `bad_period` | Anything other than `day`. |

## Health

### `GET /healthz`

`200 { "ok": true }` when the instance can reach Postgres, otherwise `503 { "ok": false }`.

## Not built yet

`GET /api/me/history` and `period=week` are after the MVP (L4 and L7).

## Calendar and earlier days (added 2026-12-21)

`GET /api/calendar` lists every day, up to today and at most 120 days back, that has a full set of seven prompts, with the caller's progress on each. Future days are never listed.

```json
{ "today": "2026-12-23", "days": [{ "date": "2026-12-21", "run": "complete", "points": 210 }, { "date": "2026-12-22", "run": "not_started", "points": null }] }
```

Three endpoints take an optional date to act on an earlier day in place of the current run:

- `GET /api/today?date=YYYY-MM-DD`
- `POST /api/run/next` with body `{ "date": "YYYY-MM-DD" }`
- `GET /api/run/summary?date=YYYY-MM-DD`

A future date, a date with no prompts, a date more than 120 days back or a malformed date returns `404 day_not_available`. `POST /api/run/answer` is unchanged: it scores the caller's open prompt.

An earlier day is played under the same rules (25 seconds, one run per player per day, points written once). It never appears on a leaderboard, because the board only shows the current day.


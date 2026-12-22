# Barbarillion API

The contract between the frontend and the API. It matches the shapes in `web/src/api.ts`; endpoints the frontend does not use yet are marked.

## Basics

- Base URL: `http://localhost:3000` in development, the `api.` subdomain in production. The frontend reads it from `VITE_API_URL`.
- Every request must send cookies: `fetch(url, { credentials: "include" })`.
- Request and response bodies are JSON.
- Every error is `{ "error": "<code>" }` with the status shown below. An unexpected failure is `500 { "error": "internal" }`.
- The player is a signed, HttpOnly cookie named `bb_player`. The browser cannot read it and does not need to. `POST /api/run/next` creates it.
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

Body: `{ "promptId": "iv-streets", "text": "dp" }`. Text past 100 characters is cut. The server accepts an answer up to 2 seconds after `deadline`.

```json
{ "correct": true, "canonical": "Del Playa Drive", "share": 0.184, "tier": "plankton", "points": 10, "retry": false, "corrected": false }
```

`share` is a fraction: 0.184 is 18.4%. `corrected` is true when the text was accepted as a misspelling of `canonical` ("del plya").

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

`status` is `correct`, `wrong` (at least one answer was turned away and none accepted) or `expired` (no answer was sent). For the last two, `canonical`, `share` and `tier` are null and `points` is 0. Accepted answers the player did not give are never included.

| Status | Code | Meaning |
| --- | --- | --- |
| 409 | `run_not_complete` | The run is not finished, or not started. |

### `POST /api/dev/reset`

Development only; `404` in production. Forgets the player's current run so it can be played again. Returns `{ "ok": true }`.

## Accounts and leaderboard

Not used by the frontend yet.

### `POST /api/auth/google`

Body: `{ "credential": "<Google ID token>" }`, the `credential` string that Google Identity Services gives the sign-in callback. With `DEV_FAKE_SIGNIN=true` (development only) any credential of the form `dev:<name>` signs in instead.

```json
{ "signedIn": true, "displayName": null }
```

A null `displayName` means the player still has to choose one before they appear on the board. A first sign-in keeps the run already played in this browser. Signing in to an account that already exists switches this browser to that account's player.

| Status | Code | Meaning |
| --- | --- | --- |
| 401 | `invalid_token` | The token is missing, expired or not from Google. |
| 403 | `wrong_domain` | The account is not a verified ucsb.edu account. |
| 503 | `signin_unavailable` | No Google client ID is configured on this server. |

### `GET /api/me`

```json
{ "signedIn": true, "displayName": "Storke Tower" }
```

Always `200`. An anonymous player is `{ "signedIn": false, "displayName": null }`.

### `PUT /api/me/name`

Body: `{ "displayName": "Storke Tower" }`. Returns the name as stored, trimmed with single spaces: `{ "displayName": "Storke Tower" }`.

| Status | Code | Meaning |
| --- | --- | --- |
| 401 | `not_signed_in` | |
| 409 | `name_taken` | Another player has it. Letter case is ignored. |
| 422 | `invalid_name` | Not 3 to 20 characters, has characters other than letters, digits, spaces, `_`, `.` and `-`, or is profane. |

### `GET /api/leaderboard?period=day`

The same response for every viewer, refreshed on the server every 10 seconds. Poll it every 30 seconds.

```json
{
  "period": "day",
  "date": "2026-12-21",
  "top": [{ "rank": 1, "displayName": "Storke Tower", "points": 335 }],
  "totals": [{ "points": 335, "players": 1 }],
  "generatedAt": 1797875423905
}
```

- `top` is the first 100 players, ordered by points and then by who finished first.
- `totals` is how many ranked players hold each total, highest first.
- A player appears once they are signed in, have a display name and have finished today's run.
- The viewer's own rank: find `displayName` from `/api/me` in `top`. If it is not there, the rank is 1 plus the sum of `players` over every entry in `totals` with more points than the viewer's total from `/api/run/summary`.

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `bad_period` | Anything other than `day`. The weekly board is after the MVP. |

## Health

### `GET /healthz`

`200 { "ok": true }` when the instance can reach Postgres, otherwise `503 { "ok": false }`.

## Not built yet

`GET /api/me/history` and `period=week` are after the MVP (L4 and L7).

# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Current UCSB students on a phone, playing once a day and comparing scores with friends. Alumni and Santa Barbara locals play for nostalgia and local knowledge. The game must load fast on a phone, need no account, and work with a keyboard and a screen reader (PRD, Players and use cases; G10, G11).

## Product Purpose

Barbarillion is a daily browser trivia game for UCSB and Isla Vista. Every player gets the same seven prompts each day, has 25 seconds per prompt, and types one free-text answer. Each prompt has many correct answers, and the rarer the answer, the more it scores. A run takes about three minutes and ends with a spoiler-free result to share. Success is a student coming back the next day (PRD, Success metrics).

## Positioning

The prompts are hyperlocal: residence halls, Isla Vista streets, campus buildings, Santa Barbara beaches. Rarity is frozen for the day from a bank built before play, so an answer earns the same points for every player whenever they play.

## Operating Context

- One run per player per day. Reloading resumes the run and the clock keeps running.
- The server owns every rule. The browser's countdown is display only.
- The game has one scene: a dive off the Isla Vista bluffs, where each point takes the diver ten feet deeper, to 7,000 ft for a perfect day. It has two looks, a sunset and a moonlit "Night dive" the player switches on in Settings. The look changes the picture only: the prompts, the score and the leaderboard are the same in both. Confirmed by the owner on 2026-12-22; the earlier Campus look with the Storke Tower climb was removed that day.
- A player who types a display name appears on the daily leaderboard. Anonymous play is not ranked. Confirmed by the owner on 2026-12-22.

## Capabilities and Constraints

- Screens: landing, prompt with countdown, per-answer result, end screen with breakdown and share.
- API contract: `docs/API.md`. Prompts arrive one at a time; accepted answers never reach the browser before the player answers.
- The clock starts when the server serves a prompt. Nothing in the browser can pause it or delay it.
- Tier names and points are fixed: Plankton 10, Schooler 30, Rare 60, Deepcut 85, One in a Barbarillion 100.
- No ads, no payments and no sign-in of any kind. A player is a cookie and, if they choose one, a display name. Confirmed by the owner on 2026-12-22.
- The seven day-of-week designs built first (Monday to Sunday pixel scenes) are stashed in `web/src/stash/days/`, not deleted, and are not shown. The owner may bring them back.
- A player may also play an earlier day from the calendar. That run belongs to the day picked and is never ranked.
- Not built: a pause button (it cannot exist under the timer rule) and a streak counter (streak and history are after the MVP, L7).
- Open: the title line "The Daily Dive" and the button "Begin descent" match wording Krillion uses. They stay on the page for now and are to be renamed; the owner has not chosen replacements (2026-12-22).

## Brand Commitments

- The name is Barbarillion. "Barbrillion" is retired.
- No official UCSB logos or seals.
- Do not copy Krillion's name, wording or visuals.
- Voice in the existing interface: short, plain, second person.

## Evidence on Hand

- `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/MVP_PLAN.md`.
- The owner's painted scenes, as files in `web/src/assets/`: the sunset coast, the night coast, six underwater landmarks down to 7,000 ft, and the pixel diver.
- All scene art in the app is the owner's. No stand-in art remains.
- No real leaderboard names, scores or player counts exist yet. Do not invent any; the leaderboard shows what `GET /api/leaderboard` returns.

## Product Principles

1. The game is the page. A player should be answering within seconds of arriving.
2. The server decides; the screen shows. No interface element may imply the player controls time or scoring.
3. Rarity is the reward. Every result makes it obvious how rare the answer was.
4. Phone first, one hand, one thumb.
5. Decoration never carries information that words do not also carry.

## Accessibility & Inclusion

Works with a keyboard alone and with a screen reader; each result is announced. Motion is decoration and is removed when the device asks for reduced motion (G11; MVP plan, Phase 4).

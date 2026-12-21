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
- The player chooses between two versions of the game's look, Beach and Campus, and can switch between them. Confirmed by the owner on 2026-12-21. The choice changes the scene and the character only: the prompts, the score and the leaderboard are the same in both. (The owner did not pick the "different prompts" option; treated as look only, in line with G1.)
- Signed-in UCSB students appear on a daily leaderboard. Anonymous play is not ranked.

## Capabilities and Constraints

- Screens: landing, prompt with countdown, per-answer result, end screen with breakdown and share.
- API contract: `docs/API.md`. Prompts arrive one at a time; accepted answers never reach the browser before the player answers.
- The clock starts when the server serves a prompt. Nothing in the browser can pause it or delay it.
- Tier names and points are fixed: Plankton 10, Schooler 30, Rare 60, Deepcut 85, One in a Barbarillion 100.
- No ads, no payments, no sign-in other than UCSB Google.
- The seven day-of-week designs built first (Monday to Sunday pixel scenes) are stashed in `web/src/stash/days/`, not deleted, and are not shown. The owner may bring them back.
- Open: the owner's reference image shows a streak counter, a pause button and a "feet climbed" meter. None is in the PRD. A pause cannot exist under the timer rule. Streak and history are after the MVP (L7).

## Brand Commitments

- The name is Barbarillion. "Barbrillion" is retired.
- No official UCSB logos or seals.
- Do not copy Krillion's name, wording or visuals.
- Voice in the existing interface: short, plain, second person.

## Evidence on Hand

- `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/MVP_PLAN.md`.
- The owner's reference image of 2026-12-21: four painted frames (beach landing, underwater play with a scuba diver, campus landing with Storke Tower, play with a climber on the tower).
- Artwork: the owner will provide the painted scenes and the two characters as files. Until they arrive the app uses stand-in vector art. Do not present stand-in art as final.
- No real leaderboard names, scores or player counts exist yet. Do not invent any; the leaderboard shows what `GET /api/leaderboard` returns.

## Product Principles

1. The game is the page. A player should be answering within seconds of arriving.
2. The server decides; the screen shows. No interface element may imply the player controls time or scoring.
3. Rarity is the reward. Every result makes it obvious how rare the answer was.
4. Phone first, one hand, one thumb.
5. Decoration never carries information that words do not also carry.

## Accessibility & Inclusion

Works with a keyboard alone and with a screen reader; each result is announced. Motion is decoration and is removed when the device asks for reduced motion (G11; MVP plan, Phase 4).

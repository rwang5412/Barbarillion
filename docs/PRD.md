# Barbarillion PRD

Dec 21, 2026 · Rich Wang

Companion document: [ARCHITECTURE.md](./ARCHITECTURE.md)

## Summary

Barbarillion is a daily browser trivia game for UCSB and Isla Vista in which rarer correct answers score higher. Every player gets the same seven prompts each day and has 25 seconds per answer. The format is modeled on Krillion; the name, content and visual design are Barbarillion's own.

The system is a static frontend, a stateless API on two always-on instances, a background worker that runs content jobs, and one Postgres database that holds all prompts, answers and submissions. It is sized for 10,000 daily players, which peaks at about 70 requests per second.

This document covers what the game does and how success is measured. The architecture document covers how it is built, hosted and operated.

## Goals and non-goals

Version 1 delivers one thing: a daily local trivia run that takes about three minutes and gives instant rarity feedback.

Goals:

- A complete run takes under four minutes: seven prompts at 25 seconds each.
- Every prompt is about UCSB, Isla Vista or Santa Barbara, including the people who hold public roles there.
- The player sees how rare each answer was the moment it is submitted.
- The player can share a spoiler-free result at the end.
- No sign-up is needed to play.
- Players who choose a display name can track themselves on a live leaderboard.
- The service supports 10,000 daily players at 99.5% monthly availability.

Non-goals for version 1:

- Multiplayer or party modes
- Friends lists and private groups
- Native mobile apps
- Paid features, ads, unlimited play or replaying past days
- Judging answers with an AI model at play time

## Scope compared with Krillion

Barbarillion keeps Krillion's daily run and leaves out everything that needs payments, ads or live connections.

| Feature | Krillion | Barbarillion version 1 | Reason |
| --- | --- | --- | --- |
| Daily run of seven timed prompts | Yes | Yes | The core game |
| Leaderboard | Friends-only, built from an invite link | One campus-wide board for players who choose a display name | A campus is already one group; friends lists need invites and more account features |
| Sign-in | Not confirmed | None. A player is a cookie ID plus an optional display name (decided 2026-12-22) | Nothing stands between a student and the first prompt; the cost is that one person can be ranked from two browsers |
| Paid extras | Unlimited mode, archive and themed packs | None | A fan game should not charge |
| Ads | Shown to players who have not paid | None | Same reason, and no ad scripts on the page |
| Multiplayer party mode | Puffer Party, with private and public rooms | None | Needs a realtime service; planned after version 1 |
| Analytics | Not known | One cookieless tool for page visits | Game metrics already come from the database |

Krillion's features are as reported by MobileSyrup and EverybodyWiki.

## Players and use cases

The primary player is a current UCSB student on a phone. Two other groups shape the requirements.

| Who | What they want | What the product must do |
| --- | --- | --- |
| Current students | A quick daily game to compare with friends | Load fast on a phone, need no account, produce a shareable result |
| Alumni and locals | Nostalgia and local knowledge | Mix campus prompts with Isla Vista and Santa Barbara prompts |
| Content editor (internal) | To publish prompts and fix missed answers quickly | Load answer sets from reviewed files and report rejected inputs |

## Gameplay requirements

The server owns every rule; the browser only displays.

| ID | Requirement |
| --- | --- |
| G1 | All players get the same seven prompts on a given calendar day, in Pacific time. |
| G2 | Each prompt has many correct answers. The player types free-text answers until one is accepted: an answer that is not in the prompt's answer bank is turned away and the player may try again while the clock runs, up to 8 tries. The first accepted answer is final. |
| G3 | Each prompt has a 25-second limit, enforced by the server with a 2-second network allowance. |
| G4 | The next prompt is revealed only after the current one is answered or has expired. |
| G5 | An answer is accepted only if, after normalization, it matches an accepted answer or one of its aliases: exactly, or as a plain misspelling. A misspelling is at most one wrong, missing, extra or swapped character (two in answers of nine characters or more), in an answer of at least five characters, with the first letter and every digit right, and with only one answer that close. If no answer is that close, a short form is accepted: every typed word is a word of one answer, in order, each spelled within the same limits (at most two wrong letters in all), and the words left out are either optional words on a fixed list ("and", "of", "hall", "beach", "street" and the like, so "girvetz" is Girvetz Hall and "minuteman" is Minuteman Beach) or lie between the answer's first and last words when both were typed ("angela zurita" is Angela Garcia-Zurita, "mac pizza" is Mac and Cheese Pizza). The typed words must carry at least half of the answer's other words, numbers must match, and two answers fitting equally well means neither is chosen. On a people prompt no word is optional, so a first name or a surname alone is never stretched into a full name. Nothing looser is corrected, so a guess cannot be turned into an answer. A player may turn the misspelling allowance off for themselves in settings ("Spelling fixes"); nothing makes matching looser. The game never suggests an answer ("did you mean"), because that would show an accepted answer before the player has given one. |
| G6 | After an accepted answer the player sees the canonical answer matched, whether a misspelling was corrected, the answer's rarity share, and the points earned. After a rejected one the player sees only that it was not accepted. |
| G7 | Points come from the rarity tiers below. A prompt that ends with no accepted answer scores 0. The maximum daily score is 700. |
| G8 | One run per player per day. The page always opens on the landing screen; a run in progress is resumed from its button ("Resume ascent"), never automatically, and the clock has kept running. A finished run's results open from the same button. |
| G9 | The end screen shows the total score, a per-prompt breakdown and a share button that copies a spoiler-free text summary. Once all seven prompts are closed, the player can open any prompt to see every accepted answer with its share, tier and points. Nothing from a bank is shown before the run is complete. |
| G10 | Play needs no sign-up and there is no sign-in. A player is an anonymous ID stored in a cookie. A display name is needed only for the leaderboard. |
| G11 | The game is designed for phone browsers first and works with keyboard and screen reader. |
| G12 | The landing page has a feedback button. A player picks "Question idea" or "Feedback" and sends up to 1,000 characters. Only the kind, the text and the time are stored: no player ID, name or address goes with a note, and the box asks players to leave out personal details. Notes are read by the team with `pnpm feedback` (or `pnpm feedback:prod`, which opens them as a page), and each one is emailed to the owner when the server has a mail key and an address set (owner, 2026-12-30). They are never shown to other players, and never become content without going through the normal content review. |
| G13 | A settings button holds three switches, kept in the browser only: sound, spelling fixes (G5) and whether the share text ends with the game's link. All three start on. |

Tier names and points are fixed. The share thresholds are starting values to tune during the beta.

| Share of the prompt's correct answers | Tier | Points |
| --- | --- | --- |
| 10% or more | Plankton | 10 |
| 5% to under 10% | Schooler | 30 |
| 2% to under 5% | Rare | 60 |
| 0.5% to under 2% | Deepcut | 85 |
| Under 0.5% | One in a Barbarillion | 100 |

## Leaderboard

Players who choose a display name are ranked on a live leaderboard; play without a name stays available and is not ranked. There is no sign-in (decided 2026-12-22): the player is the browser's cookie ID.

| ID | Requirement |
| --- | --- |
| L1 | A player joins the leaderboard by choosing a display name. The name belongs to the browser's cookie ID, which has one run per day. Nothing checks that a player is a UCSB student, and the same person can be ranked again from another browser. |
| L2 | Any player may pick a display name: unique, 1 to 20 characters of any kind, filtered for profanity. No real name, email address or account of any kind is collected. |
| L3 | The daily board ranks players by today's total points. Within the top 100, ties go to the player who finished first. |
| L4 | The weekly board ranks players by total points over the last seven days. |
| L5 | Each board shows the top 100 and always shows the viewer's own rank. Outside the top 100, players with the same total share a rank. |
| L6 | Boards refresh every 30 seconds without a page reload. |
| L7 | A personal page shows the player's past daily scores, current streak and best day. |
| L8 | Rarity is frozen for the day, so an answer earns the same points for every player whenever they play. |

## Content requirements

Content quality decides whether the game is fun, and running out of prompts is the likeliest outage.

| ID | Requirement |
| --- | --- |
| C1 | Each prompt has at least 15 accepted answers (a prompt file may set its own `minAnswers`, never below 5), including enough obscure ones that every tier can be reached. |
| C2 | Each accepted answer has aliases: abbreviations, nicknames and common misspellings. |
| C3 | Each prompt has a rarity bank built before it goes live: a starting count for every accepted answer. The method is under [Rarity bank](#rarity-bank). |
| C4 | Every accepted answer is checked against a source. Answers that go stale, such as businesses that close, are reviewed each quarter. |
| C5 | At least 14 days of prompts are loaded at all times. A deploy fails if fewer than 7 days remain. |
| C6 | Rejected inputs are reviewed daily. Real answers that were missed become new answers, and misspellings become aliases. Fixes take effect from the next day, so the rules never change during a day of play. |
| C7 | A prompt names a person only when that person is public in the role asked about. The rules are under [Prompts about people](#prompts-about-people). |
| C8 | An AI model may draft answer lists and aliases and sort rejected inputs. Nothing it produces reaches players until an editor has reviewed it in a pull request. The rules are under [AI-assisted drafting](#ai-assisted-drafting). |
| C9 | AI spending has a monthly cap. When the cap is reached, drafting pauses and the game is unaffected. |

Example prompts: "Name a UCSB residence hall", "Name a street in Isla Vista", "Name a building on the UCSB campus", "Name a beach in Santa Barbara County".

## Rarity bank

Every prompt's starting rarity is worked out before play and stored as a seed count per accepted answer. Prompts about places start from public signals. Hyperlocal prompts, such as naming someone in a club, start from a visibility ranking, because no public signal exists for them.

### Build the answer list

For a place prompt such as "Name a restaurant or coffee shop near campus":

1. List every matching place within about a mile of campus from Google Maps or Yelp, by hand or through the Google Places API.
2. Add what a map search misses: dining commons, on-campus cafés, food trucks, and places that have closed but are still remembered.
3. Write down each place's aliases: the short name, the full name and common spellings.

### Estimate familiarity from public signals

The estimate is how likely a student is to think of each place. Four free signals feed it.

| Signal | What it captures | How it is scored |
| --- | --- | --- |
| Review count on Google or Yelp | How many people have been there; the strongest single signal | Natural log of the count |
| Distance to campus | Students name places on their daily routes | Closeness factor: 1.0 within half a mile, 0.6 within a mile, 0.2 beyond |
| Student mentions | Favorites that review counts underrate, such as on-campus cafés | 1 point each for the UCSB subreddit, the student newspaper and campus Instagram accounts |
| Chain or famous name | Places named because everyone knows them | 1 point |

```
score = ln(reviews + 1) × closeness + student mentions + chain bonus
```

Each score is divided by the total to give a starting share, so the shares add up to 100%. The weights are starting values. An editor who knows the area then reads the list and corrects anything that looks wrong, which catches errors no formula does. The signals for each answer are saved in the prompt's content file so the weights can be fitted later.

Illustrative shares for a coffee shop prompt, with made-up numbers:

| Place | Signals | Starting share | Tier |
| --- | --- | --- | --- |
| A national chain in Isla Vista | Everyone knows it | 18% | Plankton |
| The busiest independent café in Isla Vista | On daily routes, many reviews | 14% | Plankton |
| An on-campus café | Few reviews, many student mentions | 6% | Schooler |
| A café downtown | Many reviews, far from campus | 1.5% | Deepcut |
| A small café off student routes | Few reviews | 0.3% | One in a Barbarillion |

### Rank hyperlocal prompts by visibility, then freeze

Hyperlocal prompts use the first step below. Every prompt uses the last two.

1. **Sort into five visibility bands.** The editor places every answer in one of five bands, one per tier. Each band has a fixed weight, and the weights are scaled to shares. The bands, the weights and the check that goes with them are under [Visibility bands](#visibility-bands).
2. **Convert shares to seed counts.** Treat the bank as 1,000 imaginary players who have already answered. An answer with a 10% share gets a seed of 100. An accepted answer with no signal gets a seed of 1, a 0.1% share, so the top tier can be reached.
3. **Freeze for the day, update at night.** During play, rarity = seed count / seed total, and it does not move. Real answers are final at midnight Pacific and are then added to the bank: updated count = seed count + real count. A nightly worker job computes the updated counts and saves them as a draft, and the export tool writes them back to the prompt's content file for review. The updated bank applies when the prompt runs again and shows how accurate the estimate was.

The content file for each prompt records whether its bank came from public signals or from a visibility ranking.

### Visibility bands

Each band is named for the tier its answers should land in. The weights are in the same ratio as the middle of each tier's share range, so an answer stays in its tier across a wide range of list sizes.

| Band | Weight | Target tier | Club example |
| --- | --- | --- | --- |
| 1 | 60 | Plankton | The president |
| 2 | 28 | Schooler | The best-known officers |
| 3 | 12 | Rare | Other officers and committee leads |
| 4 | 4 | Deepcut | Active, visible members |
| 5 | 1 | One in a Barbarillion | Everyone else on the published list |

An answer's share is its weight divided by the total weight of the list. Every answer lands in its target tier when the total weight is above 280 and at most 560.

Worked example, for a club list of 60 names:

| Band | Answers | Weight each | Share each | Tier |
| --- | --- | --- | --- | --- |
| 1 | 1 | 60 | 18.4% | Plankton |
| 2 | 3 | 28 | 8.6% | Schooler |
| 3 | 6 | 12 | 3.7% | Rare |
| 4 | 20 | 4 | 1.2% | Deepcut |
| 5 | 30 | 1 | 0.3% | One in a Barbarillion |

The total weight is 326.

The bank builder enforces three checks on every prompt, whichever method built its bank, and refuses to write the bank if one fails:

- Every tier has at least one answer. This is what makes C1 testable.
- For a banded prompt, every answer's final share, after rounding to seed counts, falls in its band's tier.
- The prompt has at least 15 accepted answers (a prompt file may set its own `minAnswers`, never below 5).

When a check fails, the editor fixes the list, not the weights:

- **Total weight of 280 or less.** The list is too bottom-heavy and every share is inflated. Move answers up a band or add answers.
- **Total weight above 560.** Too many answers sit in the top bands and every share is deflated. Move answers down a band or split the prompt.
- **Fewer than 50 answers.** Widen the prompt. "Name an officer of a UCSB business club" works where one club's roster is too short.

This replaces an earlier scheme of three weights: 30, 10 and 1. Under that scheme a typical club list put the president at 24%, officers at 8% and members at 0.8%, so no answer could land in Rare or One in a Barbarillion.

### Tune after every day

- **Fix the next estimate.** After a prompt closes, compare its starting shares with the real shares. When the prompt or a similar one returns, the real results become its starting estimate. This is the largest single improvement.
- **Fix the formula.** After dozens of prompts there are hundreds of places with both signals and real shares. Fit the signal weights to that data, so prompts with no history start out more accurate.
- **Review rejected answers.** Every day, read what players typed that matched nothing. Real places that were missed become new answers, and misspellings become aliases.
- **Watch the extremes.** If nobody picks a Plankton answer, or one Deepcut answer is picked by 20% of players, the signals missed something about student habits. Record what it was in the prompt's content file.

## AI-assisted drafting

An OpenAI model drafts content in the background so that an editor reviews lists instead of writing them from nothing. It never judges an answer during play and never sets rarity.

| Job | What the model does | What the editor still does |
| --- | --- | --- |
| Draft a prompt | Proposes accepted answers and their aliases for a prompt, starting from the place lister's output where there is one | Checks every answer against a source, removes inventions, builds the rarity bank |
| Sort rejected inputs | Each night, labels what players typed that matched nothing: a misspelling of an existing answer, a possible missed answer, or neither | Approves or discards each suggestion in the daily review |

Rules:

- Drafts are saved apart from live content. They reach the game only through an exported content file, a reviewed pull request and the loader.
- People prompts are never drafted by the model. Their names come only from the sources under [Prompts about people](#prompts-about-people).
- The only player data sent to the model is the text of rejected inputs, with no player ID attached.
- The API is paid for with prepaid credits. The worker records the cost of every call and stops calling the model once the month's cap is reached.

## Prompts about people

People prompts name individuals who hold a public role at UCSB, using lists that the organization itself publishes or submits.

| Category | Example prompt | Source | In scope |
| --- | --- | --- | --- |
| Varsity athletes and coaches | Name a player on the men's soccer roster | Official athletics roster pages | Yes |
| Faculty | Name a professor in the Computer Science department | Department directories | Yes |
| Student government | Name a current Associated Students senator | Associated Students website | Yes |
| Officers and members of clubs, fraternities and sororities | Name someone in the consulting club | The organization's own public website or official account, or a roster it submits | Yes, when listed there |
| Notable alumni | Name a UCSB alum who played professional sports | Published alumni lists | Yes |

Rules for people data:

- A name qualifies when the organization lists it on its own public website or official account, or submits it. This covers officers and general members alike. Names the organization has not published are not used.
- An organization's official page or account may be used for its officers and members. Personal profiles and group chats are never a source of names.
- Automated collection is used only where a site's terms and robots.txt allow it. Otherwise the list is requested from the organization or entered by hand.
- Only a name and the role are stored.
- Anyone can ask to be removed, and removal takes effect within 48 hours.
- Rosters are re-imported each quarter, and answers from past rosters expire unless the prompt asks about past members.
- Prompts ask about membership of a group, never about an individual's traits, reputation or personal life.

## Prompts about classes and professors

Class and instructor lists come from UCSB's official Academic Curriculums API. UCSBPlat is not scraped.

| Source | What it offers | Decision |
| --- | --- | --- |
| UCSB Academic Curriculums API | The schedule of classes by quarter, with instructor names. A key is available to anyone with a UCSB login. | Use for the answer lists |
| UCSBPlat | Enrollment trends, grading trends and professor reviews, built by UCSB's ACM club | Do not scrape. Ask its maintainers for an export of review counts. |

- UCSBPlat's home page states no data source and no terms that allow reuse, so scraping it has no clear permission. Its course and instructor lists are available from the official API in any case.
- The one thing UCSBPlat has that the API lacks is review activity, which is a familiarity signal. Its maintainers are a campus club and can be asked directly.
- Professor prompts name instructors of record only. Teaching assistants are students and are excluded.
- Prompts ask who teaches or what is offered, never how good it is. No ratings, grades or reviews appear in a prompt or an answer.
- Starting rarity for a class or professor comes from how many students they reach: enrollment size and the number of recent quarters taught, where the API provides them.

## Success metrics

Game metrics are computed from the submissions table and the API logs. Page visits come from one cookieless analytics tool. Targets are proposals to confirm before launch.

| Metric | Proposed target | Measured from |
| --- | --- | --- |
| Daily players | 1,000 within 8 weeks of launch | Distinct players per day in submissions |
| Run completion | 80% of started runs reach prompt 7 | Submissions per player per day |
| Day-7 return | 30% of new players play again 7 days later | Submissions by player and date |
| Wrongly rejected answers | Under 2% of submissions | Daily rejected-input review |
| Answer response time | 95th percentile under 300 ms | API logs |
| Availability | 99.5% per month | Uptime monitor |

## Release plan

The release runs in five phases, each with an exit condition. No dates are set yet. [MVP_PLAN.md](./MVP_PLAN.md) proposes a narrower first cut of this plan, broken into build phases with tests.

1. **Content foundation.** Write and review 30 days of prompts with full answer sets and rarity banks. Exit: all 210 prompts pass review.
2. **Core game.** Build the schema, API, frontend, leaderboard and rule tests. Exit: a full run works end to end in a test environment.
3. **Closed beta.** About 50 players for two weeks. Tune the rarity tiers, seeded counts and aliases. Exit: wrongly rejected answers fall under 2%.
4. **Public launch.** Exit: monitoring and alerts are live and 14 days of prompts are loaded.
5. **After launch.** A multiplayer party mode.

## Risks and open questions

The largest risks are about content and audience size, not infrastructure.

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Prompts run out | The game is down for everyone | 14-day buffer, a deploy check, and an API that fails loudly |
| Small audience makes rarity noisy | Early players get meaningless scores | A rarity bank for every prompt, built before play |
| Honest typos are rejected | Players feel cheated and leave | The typo allowance (G5), generous aliases and the daily rejected-input review |
| Players clear cookies and replay | Scores can be gamed | Accepted for now: without sign-in, a cleared cookie is a new player, who can scout the day's prompts and then play a ranked run. New players are rate-limited per address, and display names are unique. Revisit if the board is visibly gamed |
| Similarity to Krillion | A complaint from the original game's creator | Original name, wording and visuals; get legal advice before charging money |
| Use of UCSB names and marks | A complaint from the university | No official logos or seals; check the university's trademark policy before launch |
| The model invents answers | A wrong answer is accepted as correct | Every drafted answer is checked against a source before it is merged |
| OpenAI credits run out | Drafting and the nightly sorting stop | A monthly cap with an alert at 80%; the game does not depend on the model |

Open questions:

- [ ] What is the target launch date?
- [ ] Who writes and reviews prompts each week?
- [ ] Which Render and Neon plans are needed, at current prices?
- [ ] Is up to an hour of downtime during a database restore acceptable? The architecture assumes yes.
- [ ] Which OpenAI model is used, and what is the monthly spending cap?

## Sources

- MobileSyrup: Trivia game Krillion will have you diving deep for rare answers
- EverybodyWiki: Krillion
- UCSB API Developer Portal, for the Academic Curriculums API
- UCSBPlat, home page

### Rosters (added 2026-12-21)

People prompts are built from rosters held in Postgres (`organizations`, `org_members`, `roster_removals`), covering varsity teams, IFC fraternities and professional fraternities. `pnpm roster import` reads an organization's own website; `pnpm roster add` records a roster the organization submitted.

- The model may copy names out of a fetched official page. It still never supplies a name from memory: any name it returns that is not written on that page is dropped.
- The importer obeys robots.txt and each site's crawl delay. A site whose terms forbid storing its content is not imported without permission.
  - Exception, decided by the project owner on 2026-12-21: varsity rosters are imported from ucsbgauchos.com although the site vendor's terms restrict storing content. Only names and positions are kept; no photos, bios or statistics. Asking UCSB Athletics for permission remains open.
- LinkedIn and other personal profiles are never a source.
- A short roster uses a lower answer minimum and the short-list band rule: bands 2 to 5 keep shares of 7%, 3%, 1% and 0.25%, and band 1 takes the remainder.
- `pnpm roster remove "<name>"` deletes a person, blocks re-import and lists live prompts that still hold the name.
- Roster files and people prompt files are git-ignored while the repository is public.

### Course catalog and faculty (added 2026-12-21)

Courses and professors come from the official UCSB General Catalog (catalog.ucsb.edu), whose robots.txt allows every page. `pnpm ucsb:catalog import` stores every department, its courses (code, title, units, college) and the faculty its catalog page lists.

- Faculty are stored like any other roster: a name and an academic title, with the catalog page as the source. They are university employees named by the university in a professional capacity. Emeriti and staff are left out.
- The same reading rule applies: the model copies names from the page, and a name not written on it is dropped.
- UCSBPlat, RateMyProfessors and other third-party course or professor sites are never a source. No grades, ratings or reviews are stored.
- The removal process covers faculty as well.

### Suggested bands and very long lists (added 2026-12-21)

- Bands may be proposed automatically. `pnpm content:rank` asks the model which answers UCSB undergraduates would give most often, in order; a fixed rule then decides how many answers each band gets (at most 2, 4, 8 and 20 in bands 1 to 4). The editor reviews bands 1 to 3 before a prompt ships. Athlete pools are ranked by team and class year, not by the model.
- A list too long for the fixed weights (over about 450 answers) is still valid: bands 1 to 4 are scaled up together so each band 5 answer becomes rarer. Every answer stays in its band's tier.

### One answer per prompt is the One in a Barbarillion (decided 2026-12-21)

- Every prompt has exactly one answer in the last tier. Bands 1 to 3 hold up to 2, 4 and 8 answers; every other answer is band 4 (Deepcut), and one answer, the most obscure, is band 5.
- Seeds for such a prompt, out of 1,000: band 2 gets 50 each, band 3 gets 20, band 4 gets 5, band 5 gets 1, and the band 1 answers split the rest. Tiers are still calculated from share.
- Because every Deepcut answer needs at least 0.5%, a prompt holds at most 169 answers. A longer list must be narrowed (one team, one GE area) and cannot be banked whole.
- `pnpm content:rank` asks the model for the single most obscure answer as well as the best-known ones; `pnpm content:bank` refuses a banded prompt with more than one answer in the last tier.

### Calendar (added 2026-12-21)

- A calendar button in the top right opens a month view. Every day that had prompts, up to today, can be opened and played; a day already played shows its score. Future days are never shown or served.
- An earlier day is one run per player, under the same timer and scoring. It is not ranked: the leaderboard only ever shows the current day.
- The calendar cannot be opened in the middle of a prompt.
- Exception (owner, 2026-12-21): a prompt whose draft sets `"manyTop": true` may have many answers in the last tier. It exists for lists that must accept everyone and are too long for one top answer; the first is "Name a person in a professional fraternity" (295 names). It is granted one prompt at a time, by the owner.
- Long lists (owner, 2026-12-22): a prompt whose draft sets `"fixedTiers": true` stores each answer's tier outright instead of deriving it from share, so a list of any length has exactly one One in a Barbarillion answer. The best-known answers are Plankton and Schooler, the long tail is Deepcut, and the editor picks the one top answer: obscure, but one a few players will actually get. The share shown after an answer still comes from the seeds and no longer explains the tier on these prompts. First use: "Name a food from any dining hall" (1,587 answers).
- Leaderboards (owner, 2026-12-22): rankings persist. There are two boards: today's, and an all-time board that adds up every ranked day a player finished. A player who has not chosen a name is ranked as Anonymous, one row per browser. Today's board is shown only once 10 players have finished today's run; until then the panel says how many have. Runs of earlier days from the calendar count on neither.
- Line-up changes during the beta (owner, 2026-12-22): the owner may change a prompt in play, or today's line-up, with `content:load --allow-today`. Stored points never change.
- Leaderboards, revised (owner, 2026-12-30): there is one board, today's. Each day is ranked on its own and scores are never added up across days; the all-time board added on 2026-12-22 is removed. The 10-player minimum and Anonymous ranking stay.


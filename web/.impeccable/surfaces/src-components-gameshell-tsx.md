---
version: 1
slug: "src-components-gameshell-tsx"
primary_target: "src/components/GameShell.tsx"
related_targets: ["src/components/screens.tsx","src/App.tsx"]
---

# Landing and play shell

Scope: the landing screen, the move from landing into play, and the play shell (prompt, result, end) in `web/src`. Visitor mode: Experience on the landing, Operate once the clock is running.

Audience and job: a UCSB student on a phone who wants to start today's run in one tap, and who can choose between two looks of the same game, Beach and Campus.

Constraints: the server starts the 25-second clock when it serves a prompt, so the opening move must finish before the first prompt is requested. No pause control. No invented leaderboard names. Artwork is the owner's to supply; vector stand-ins ship until then.

Unresolved: where Feedback goes (no address or form exists); streak (after the MVP).

## Direction contract

THESIS: The landing is the first frame of the run, not a menu in front of it. The character who will do the run is already standing in the scene, and pressing the button moves the camera with them into play. Refused: a title card that cuts to a separate game screen.

OWN-WORLD: Two painted Santa Barbara places, one sunset beach and one campus under Storke Tower. Over the art sit cream paper surfaces with navy ink, fully rounded pills for actions, a soft-serif wordmark with a hibiscus and a wave stroke beneath it, and a plain grotesque for labels and figures. Gold marks progress. No pixel art, no hard offset shadows, no monospace.

STORY: The player sees where they are, sees who is going in, picks beach or campus, and goes. Each answer moves the character: deeper for the diver, higher for the climber, further for a rarer answer.

FIRST VIEWPORT: Full-bleed scene. Wordmark top center with the place line under it. Today's leaderboard on a cream card at left (below the wordmark on phones). Beach and Campus switch above the primary pill, bottom center, in thumb reach. The character stands small in the scene: the diver at the waterline, the climber at the foot of the tower.

FORM: One vertical strip per world, landing plate and play plate joined, with one persistent character layer. Signature interaction: the plunge (camera drops through the waterline) and the ascent (camera rises up the tower). Motion grammar: long ease-in-out camera moves, short ease-out arrivals for paper surfaces. seed: none (pinned) "use this as a guideline for what it should look like" (owner's reference image, 2026-12-21).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

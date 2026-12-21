# Stashed: the seven day-of-week designs

Set aside on 2026-12-21 when the game moved to two looks, Beach and Campus. Nothing here is compiled or shipped (`src/stash` is excluded in `web/tsconfig.json`).

What is here:

- `days/`: one component per day, Monday to Sunday, each a theme and a pixel-art SVG scene.
- `scenes/parts.tsx`: the shared drawing parts (ridges, palms, clouds, stars).
- `App.tsx`, `GameShell.tsx`, `Header.tsx`, `screens.tsx`, `styles.css`, `motion.css`: the app shell, screens and styles as they were, so the days can be seen in context.

To bring them back: the day name still arrives from `GET /api/today` as `game.day`. Restore `App.tsx`'s lazy `days` registry, move `days/` and `scenes/` back under `src/`, and adapt each day to the current `GameShell` props.

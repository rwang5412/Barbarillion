# Content

Real game content lives here and reaches the game only through the loader (`pnpm content:load`).

- `prompts/<id>.json`: one prompt with its answers, aliases and seed counts.
- `schedule.json`: which seven prompts run on which date, as `{ "2026-12-22": ["id1", ..., "id7"] }`.
- `drafts/`: output of `pnpm content:export`. Not loaded. An editor checks a draft, gives each answer a `band` or `signals`, and runs `pnpm content:bank` to turn it into a file in `prompts/`.

There is no real content yet. `pnpm dev:seed` loads clearly labeled sample prompts from `.dev-content/` for development only.

A prompt file:

```json
{
  "id": "iv-streets",
  "text": "Name a street in Isla Vista",
  "kind": "place",
  "bank": { "method": "bands" },
  "answers": [
    { "text": "Del Playa Drive", "aliases": ["DP", "Del Playa"], "band": 1, "seed": 180, "source": "https://..." }
  ]
}
```

The loader rejects a file with fewer than 50 answers, with no answer in one of the five tiers, or with two answers whose aliases normalize to the same text.

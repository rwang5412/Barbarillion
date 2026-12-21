# Barbarillion

A daily browser trivia game for UCSB and Isla Vista. See `docs/` for the PRD, the architecture, the MVP plan and the API contract.

## Run it locally

Needs Node 22 or later and Docker.

```
corepack enable                 # once, to get pnpm
pnpm install
cp .env.example .env            # then set COOKIE_SECRET: openssl rand -hex 32
pnpm db:up                      # Postgres on port 54329
pnpm db:migrate
pnpm dev:seed                   # sample prompts, for development only
pnpm dev:api                    # http://localhost:3000
pnpm dev:web                    # http://localhost:5173
```

To point the frontend at the real API instead of its mock, put `VITE_API_URL=http://localhost:3000` in `web/.env.local`.

The worker (`pnpm dev:worker`) is only needed for content jobs. It runs without an OpenAI key; jobs that need the model then stop with an alert.

## Test

```
pnpm db:up
pnpm test          # backend
pnpm typecheck
```

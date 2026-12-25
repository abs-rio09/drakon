# DRAKON

Premium dark collectible & lifestyle brand — e-commerce website (Bangladesh, ৳, Cash on Delivery).

**Stage now: Coming soon.** Visitors tap a heart on the products they want, and nothing is sold yet. The Shop links stay hidden until `shopOpen` in `web/src/lib/launch.ts` is set to `true`.

| Folder | What |
|---|---|
| `web/` | Frontend — Vite + React + TypeScript + Tailwind. All customer pages and the admin panel (`/admin`). Reads everything from the Go API. `web/worker/` + `wrangler.jsonc`: the Cloudflare Worker. |
| `api/` | Backend — Go `net/http` + pgx + sqlc + goose. Catalog, hearts for Coming soon products, reviews, Google sign-in for customers, Cash on Delivery orders, tracking, background jobs, admin login and the admin API. `api/Dockerfile` for Render. |
| `docs/` | Blueprint, brand vision, open questions, design reference, progress logs, `api.md` (every endpoint), `deploy.md` (going live), `admin-guide.md` (running the shop day to day) |

## Live

| What | Address |
|---|---|
| Shop (Cloudflare Worker) | https://drakon.abubakkar.workers.dev |
| API (Render, database on Neon Singapore) | https://drakon-api-uq0h.onrender.com |

Read-only check of the live site (GET requests only, no login, no orders, prints OK / FAIL per line):

```zsh
cd ~/Desktop/projects/Drakon/drakon/api
make smoke URL=https://drakon.abubakkar.workers.dev API=https://drakon-api-uq0h.onrender.com
```

How it was deployed, and what went wrong the first time: `docs/deploy.md`.

## How a change goes live

1. Work on a branch and open a pull request. `check.yml` runs the web and Go checks on it.
2. If the pull request adds a file in `api/db/migrations/`, run that migration on Neon **before** merging (`docs/deploy.md`, "Database changes before merging").
3. Merge when the checks are green. Render builds the API from `main`, and `deploy-web.yml` puts the website live when `web/` changed.

This repo is public: secrets stay in GitHub, Cloudflare and Render, never in a file here.

## Run everything locally

Needs Docker, Go 1.27+ and Node 22+. Copy `.env.example` to `.env` once and set a password.

Add the Go tools folder to your PATH once (for `goose` and `sqlc`):

```zsh
echo 'export PATH="$PATH:$(go env GOPATH)/bin"' >> ~/.zshrc && source ~/.zshrc
go install github.com/pressly/goose/v3/cmd/goose@latest   # if missing
go install github.com/sqlc-dev/sqlc/cmd/sqlc@latest       # if missing
```

```zsh
cd ~/Desktop/projects/Drakon/drakon/api
make db-up      # start PostgreSQL 18 in Docker and wait until healthy
make migrate    # apply new goose migrations to the dev database
make seed       # sample catalogue (safe to run twice)
make dev-owner  # first time: a local admin; its password goes into .env (DEV_ADMIN_PASSWORD)
make run        # API on http://localhost:8080 (Ctrl+C to stop)
```

In a second terminal:

```zsh
cd ~/Desktop/projects/Drakon/drakon/web
npm install     # first time only
npm run dev     # http://localhost:5173 (Vite forwards /api to the Go server)
```

The admin panel is at http://localhost:5173/admin (log in with `DEV_ADMIN_EMAIL` and `DEV_ADMIN_PASSWORD` from `.env`). It is never linked from the shop.

## Admin accounts

| Command (in `api/`) | What |
|---|---|
| `make dev-owner` | local only: the dev Owner with a new random password, saved in the repo-root `.env` |
| `make create-owner EMAIL=you@example.com` | the real Owner, on any `DATABASE_URL` (password typed hidden, twice) |
| `make reset-password EMAIL=you@example.com` | new password, ends the lockout, logs out every browser |
| `make reset-2fa EMAIL=you@example.com` | turn off 2-step login after losing both the phone and the backup codes |
| `make reset-dev` | local only: delete every order and product, reload the sample catalogue, keep the admin (type `reset drakon` to confirm) |

## Checks

| Where | Command | What |
|---|---|---|
| `api/` | `make check` | gofmt + go vet + go test (tests use the separate `drakon_test` database, created automatically) |
| `api/` | `make sqlc` | regenerate `internal/db` after changing `db/queries` or a migration |
| `api/` | `make migrate-status` | which migrations ran |
| repo root | `scripts/backup.sh` | save a copy of a database (`docs/deploy.md`, Backups) |
| `web/` | `npm run build` | type-check and production build into `web/dist/` |
| `web/` | `npm run lint` | oxlint |
| `web/` | `npm test` | unit tests with Node's own test runner (`src/**/*.test.ts`, `worker/**/*.test.ts`) |

Open the database: `docker compose exec db psql -U drakon -d drakon`

## Status

| Part | State |
|---|---|
| Shop, checkout, orders, tracking, returns | built (roadmap steps 1–10), hidden until products are on sale |
| Coming soon products with the "I'm interested" heart | live |
| Home page: the dream world, a 3D walk through four worlds | live (`web/src/dream/README.md`) |
| Customer accounts (Google sign-in, hearts follow the account) | live |
| Comments and reviews without an account, public after approval | live |
| Admin: Today inbox, Launch, Insights, customers, audit log, 2-step login, AI Advisor | live (`docs/admin-guide.md`) |

First deployed on 2026-10-30. Plan: `docs/blueprint.md` (part 10). Endpoints: `docs/api.md`. Older work logs: `docs/progress/` and `docs/*_LOG.md`.

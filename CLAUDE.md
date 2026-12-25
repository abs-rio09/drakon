# DRAKON — rules for Claude Code

## Who you are working with
- Abu Bakkar Siddik, CSE student. Knows C, C++, Go basics, HTML, CSS. **New to** JavaScript, TypeScript, React, Tailwind, SQL, PostgreSQL.
- **Explain in simple English**, beginner-friendly (not Bangla: it renders broken in his terminal). Code, commands and comments stay in English.
- Work in **small steps, one at a time**. After each step: say what to run, what he should see, then stop and wait.
- Every implementation step covers: what we build → why → files → code → how to run → how to test → common errors.
- Teach only the minimum concept needed for the current step, then apply it to DRAKON immediately.
- Address him as "Abu Bakkar Siddik" (or "Abu Bakkar"). Never just "Abu", and never a nickname. This is professional work.
- He uses Ubuntu + zsh. Give exact commands ready to paste.

## What DRAKON is
Premium dark collectible / lifestyle brand (cards, sports toys, tech toys, clothes). Bangladesh only, prices in ৳ (BDT).
Full plan: `docs/blueprint.md` (business rules = source of truth). Brand story: `docs/brand-vision.md`.
Open decisions: `docs/open-questions.md` — **do not build anything marked 🟡 until Abu Bakkar Siddik answers it.**

## Stack (decided — do not change without asking)
- `web/` — Vite + React + TypeScript + Tailwind CSS. **Not Next.js.** Routing with react-router.
- `api/` — Go standard `net/http` + pgx + sqlc + goose. **No ORM. No Node/Express backend.**
- PostgreSQL (Docker locally, Neon in production).
- Hosting later: Cloudflare Workers Static Assets (web + `/api` proxy), Render (api), Neon (db), R2 (images). Free tiers only.
- In dev, Vite proxies `/api` → Go server, so the browser always talks to one origin.

## Hard rules
1. **Server decides money.** Prices, stock, delivery charge, limits are computed in Go from the database. Never trust prices sent by the browser.
2. **Money is integer paisa** (`BIGINT`, `price_paisa`), with a `currency` column. Never float. Format to ৳ only in the UI.
3. **No hard-coded business values.** 60/100 delivery, 48 h COD call, purchase limit 5, return 3 days, archive 7 days → `settings` / `delivery_zones` tables.
4. **Payment = Cash on Delivery only** for the MVP. No fake payment integrations, no fake gateways.
5. **Never delete products or orders.** Lifecycle: `DRAFT → ACTIVE ⇄ SOLD_OUT → ARCHIVED`.
6. **Stock decrement** inside a transaction with `UPDATE ... SET stock = stock - $1 WHERE id = $2 AND stock >= $1`; 0 rows = out of stock → rollback.
7. Order statuses: `PENDING → CONFIRMED → SHIPPED → DELIVERED`, or `CANCELLED`.
8. Auth: HttpOnly session cookie + bcrypt. No JWT in localStorage.
9. **Secrets never in git.** `.env` is ignored; commit only `.env.example`.
10. Schema changes only through new goose migration files. Never edit an applied migration.
11. Original art only — no real-brand logos, characters or card designs.

## Design
- Dark only. Tokens: `docs/design/tokens.json`. Rules: `docs/design/README.md` + `docs/design/components/*/README.md`.
- Screen mockups to copy layout from: `docs/design/screens/*.dc.html` — read them as HTML/CSS reference (they need the canvas runtime, so they don't render standalone). Live view: https://claude.ai/code/artifact/c00ae8d0-de73-4f36-850c-fcc74e04bd75
- Dummy product photos (original art, OK to use in dev): `docs/design/screens/img/` — copy needed ones into `web/public/img/`.
- Home page = the pieces first (the 3D ring, `web/src/components/home/Opening.tsx`, he asked 2026-12-24), then a short dream world walk (`web/src/dream/`): one night through four worlds, one card suit each. Switch: `dreamWorld` in `web/src/lib/launch.ts` (false = the old hero). `dreamFirstNight` there is night 1 of 30: set it to the go-live date. `three` is the only 3D package and is imported only in `web/src/dream/scene/`, which loads when the visitor starts to scroll. Try a version with `/?dream=full`, `light` or `still`.
- The front page follows the products, nothing is set by hand (he asked 2026-12-26): light and air from the photo's colours (`web/src/lib/photoColours.ts`), movement from the words in "What it is", then the name, then the collection (`web/src/lib/productLook.ts`), the other photos shown in turn in the middle of the ring, and a painted playing card for each product in the 3D walk (`web/src/dream/scene/pieces.ts`). A new kind of product that needs its own movement = a rule in `productLook.ts`, a `piece-*` block in `slow.css` and an air in `components/home/stageDust.ts`.
- Pictures of the worlds (`web/public/dream/world-*.webp`) are taken from the scene itself: after changing a world, take them again (`web/src/dream/README.md`).
- Colors: midnight `#0a0f1b` page, bone `#f6f3ee` text, steel `#b3b8c4` secondary, ember `#ed751a` **only** for the logo and the one main action per screen.
- Fonts: Outfit + Noto Sans Bengali (needed for the ৳ sign). 4/8 px spacing grid. Motion: slow and soft, never flat (`.claude/skills/drakon-motion`).
- Text with a number: settings can be 1, so never write `${n} hours`. Web: `countOf(n, 'hour')` / `pluralKind(kind)` (`web/src/lib/text.ts`); Go: `words.Count(n, "hour")` (`api/internal/words`). Money text only through `formatTaka` (web) / `money.Taka` (Go).
- Text people type (names, addresses, notes, reasons) gets `wrap-anywhere` where it is shown: a long string with no spaces ("House#12,Road#5,...") otherwise widens the page on a phone. Not on `body`: that moves the layout of 7 pages.
- An optional input's placeholder must not look like a value already filled in (an empty refund box once showed a grey "690" but saved no refund): show what empty means ("0", "Never free").

## Folder layout on Abu Bakkar Siddik's PC
- Repo: `~/Desktop/projects/Drakon/drakon` (this folder).
- Parent `~/Desktop/projects/Drakon/` also holds Abu Bakkar Siddik's planning files (`Acheving_Goal.txt`, `Technical_Direction_v2.drawio`, ER diagram HTML, `Extra File/`). Read them only if asked; they are not part of the repo.
- Note: `~/.git` exists (an accidental repo in the home folder). Never run git commands outside this repo.

## Old code
`../drakon-old-nextjs` (= `~/Desktop/projects/Drakon/drakon-old-nextjs`) is the old Next.js + Supabase version. **Reference only.** Copy pieces only when Abu Bakkar Siddik asks, converting `next/link` → react-router `Link`, `next/image` → `<img>`, and dropping Supabase. Never copy its `.env`, `node_modules`, `.next`.

## Git
- Branch `main`, remote `origin` = https://github.com/abs-rio09/drakon (public, created 2026-10-15 with `gh`). Small commits with clear messages. Ask before pushing.
- Do not commit `node_modules/`, `dist/`, `.env`, build output.

## Library notes (checked with Context7, 2026-10-15)
- **Before writing setup or config code for any library, look up current docs with the Context7 MCP.** Don't rely on memory.
- Tailwind v4: `npm install tailwindcss @tailwindcss/vite`; add `tailwindcss()` to `vite.config.ts` plugins; CSS starts with `@import "tailwindcss";`; design tokens go in `@theme { --color-…; --font-… }`. No `tailwind.config.js`.
- React Router v7: `npm i react-router`; import `BrowserRouter, Routes, Route, Link` from `"react-router"` (not `react-router-dom`).
- **Stay on React Router v7** (decided 2026-10-15). Upgrade to v8 only after the frontend MVP is done; then update this line.
- Vite: `npm create vite@latest web -- --template react-ts`; dev proxy `server.proxy: { '/api': { target: 'http://localhost:8080', changeOrigin: true } }` (keep the `/api` prefix — the Go router expects it).
- sqlc: `version: "2"`, `engine: postgresql`, `schema: db/migrations` (goose files; sqlc ignores `-- +goose Down`), `sql_package: "pgx/v5"`. Zero-pad migration names (`00001_catalog.sql`).
- Hosting (decided 2026-10-15): Cloudflare **Workers Static Assets** (not Pages) with `not_found_handling: "single-page-application"` and `run_worker_first: ["/api/*"]` proxying to Render.

## Live (deployed 2026-10-30)
- Shop: https://drakon.abubakkar.workers.dev — API: https://drakon-api-uq0h.onrender.com (Render; db on Neon Singapore, direct connection, no `-pooler`).
- It is the real shop: only read-only checks. Never place orders, create data, log in, run `wrangler deploy` / `wrangler secret`, or change Render/Neon/Cloudflare settings unless Abu Bakkar Siddik asks.
- Smoke check: `cd api && make smoke URL=https://drakon.abubakkar.workers.dev API=https://drakon-api-uq0h.onrender.com` (`scripts/smoke.sh`, GET only, OK / FAIL per line).

## Commands (fill in as the project grows)
- db: `cd api && make db-up` (= `docker compose up -d --wait db`); psql: `docker compose exec db psql -U drakon -d drakon`
- migrations: `cd api && make migrate` / `make migrate-status` (goose reads the repo-root `.env`)
- seed: `cd api && make seed` (`api/db/seed/dev_seed.sql`, safe to run twice, never overwrites)
- reset dev data: `cd api && make reset-dev` (localhost only; type `reset drakon` to confirm; deletes every order/return/product, reloads the seed, keeps admins, settings, delivery). Claude never runs it on `drakon`.
- api: `cd api && make run` (http://localhost:8080); checks: `make check` (gofmt + vet + test)
- sqlc: `cd api && make sqlc` after changing `api/db/queries/*.sql` or a migration
- tests use the `drakon_test` database (auto-created, wiped per run). Never point tests at `drakon`.
- Never run two `go test` commands at the same time (e.g. `-race` in the background plus another): they share `drakon_test`, wipe it under each other and hang.
- web: `cd web && npm run dev` (http://localhost:5173); checks: `npm run build`, `npm run lint` and `npm test`
- speed budget: `npm run size` after a build (`web/scripts/size-budget.mjs`, also in the GitHub check): the first JS/CSS download and the 3D chunk must stay under their gzip budgets. Real-visitor speed (LCP, layout shift) is sent as `speed` events and shown in Admin > Business > Speed (`GET /api/admin/speed`).
- web unit tests: `npm test` = `node --test 'src/**/*.test.ts' 'worker/**/*.test.ts'` (Node's own runner, no package). Tests import the file under test with its `.ts` extension. A source file that a test loads may import other source files at run time only with the `.ts` extension (e.g. `lib/catalog.ts` imports `./money.ts`); extensionless imports work only as `import type` (Node strips types, it does not resolve extensionless imports). Keep React out of tested files: put pure logic in its own file (e.g. `features/cart/quoteLines.ts`). Type-checked by `npm run build` via `tsconfig.test.json`.
- Go tools live in `$(go env GOPATH)/bin` (goose, sqlc)
- admin: `cd api && make dev-owner` (local only; password saved in repo-root `.env` as `DEV_ADMIN_PASSWORD`, never print it), `make create-owner EMAIL=…`, `make reset-password EMAIL=…` (`cmd/admin`, password typed hidden)
- admin web: http://localhost:5173/admin (never link it from the shop). Every new `/api/admin` route goes into `api/internal/httpapi/admin_routes.go` AND the table in `TestEveryAdminRouteNeedsASession`
- Admin lists that should stay current use `useApi(...).refresh` (quiet: keeps what is shown) with `useAutoRefresh` (pauses when the tab is hidden or idle 10 min, to spare the free Render/Neon hours). `reload` is only for Try again.
- Audit log (migration 00013): a database trigger records every admin change (who, route, old and new values) in `admin_audit_log`, append-only. A new table needs the `audit` trigger or a reason in `TestEveryBusinessTableIsAudited`; a new admin change route must write a row in some test (checked by the httpapi `TestMain`) and get a sentence in `web/src/admin/core/activityText.ts`. A new connection pool that serves admin requests is made with `audit.NewPool`.
- Risky admin routes (people's data leaving the site, live prices, shop rules, security) go into `needsConfirm` in `admin_routes.go` and the list in `TestRiskyRoutesNeedThePasswordAgain`: they need the password typed again within 10 minutes (the web asks by itself). Admin logins are in `admin_login_events` (Setup → Security). 2-step login (authenticator app, migration 00018, `internal/totp`) needs `TOTP_KEY`; never print or change it; lost phone + codes: `make reset-2fa EMAIL=…`.
- admin curl: changes need `-H 'Origin: http://localhost:5173'` and a cookie jar (`-c`/`-b`); see `docs/api.md`
- deploy: `docs/deploy.md` (`api/Dockerfile`, `web/wrangler.jsonc`, `web/worker/index.ts`)
- Endpoints: `docs/api.md`

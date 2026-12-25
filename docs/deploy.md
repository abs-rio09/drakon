# Deploying DRAKON (step by step, for later)

DRAKON went live on 2026-10-30 by following these steps. Everything stays on **free plans**.

- Shop: https://drakon.abubakkar.workers.dev
- API (Render): https://drakon-api-uq0h.onrender.com
- Database: Neon, Singapore

The notes marked **Learned on launch day** are things that went wrong the first time.

```
Browser ──► Cloudflare Worker (drakon.<you>.workers.dev)
              ├─ the website (the files from `npm run build`)
              └─ /api/*  ──► Render (the Go API, Docker)  ──► Neon (PostgreSQL)
```

Steps marked **🔑** need one of your own accounts (I could not and did not do them). The other steps run on your PC.

| Service | What it runs | Free plan notes |
|---|---|---|
| **Neon** 🔑 | the PostgreSQL database | sleeps after a few idle minutes, wakes on the next query |
| **Render** 🔑 | the Go API from `api/Dockerfile` | sleeps after ~15 idle minutes; the first visit then takes 30–60 s |
| **Cloudflare** 🔑 | the website + the `/api` forwarder (`web/worker/index.ts`) | 100,000 requests per day |
| **GitHub** 🔑 | your code (Render builds from it) | you already have it |

Before you start: `git push` your work, because Render builds from GitHub.

---

## 1. Neon: the database 🔑

1. Sign up at neon.tech (a GitHub login works).
2. Create a project:
   - name `drakon`
   - Postgres version: the newest
   - region: **AWS Asia Pacific (Singapore)**, the closest one to Bangladesh
3. Create (or use) a database called `drakon`.
4. On the project dashboard, open **Connect** and copy the connection string. It looks like
   `postgresql://drakon_owner:XXXX@ep-something-123456.ap-southeast-1.aws.neon.tech/drakon?sslmode=require`
   - Turn **Connection pooling OFF** so you get the **direct** address. The host must **not** contain `-pooler`.
   - **Learned on launch day:** with the pooled `-pooler` address, goose fails with
     `prepared statement name is already in use`. The pooler (PgBouncer) mixes up the prepared statements that pgx uses. The direct address fixes it.
   - Use the same direct address for `DATABASE_URL` on Render too.
   - This string contains the password. **Never** put it in a file in the repo, a commit, a chat or a screenshot.

## 2. Create the tables on Neon (your PC)

goose (the migration tool) runs the same files that built your local database.

```zsh
cd ~/Desktop/projects/Drakon/drakon/api      # api/ has no .env, so nothing local gets mixed in
read -s NEON_URL                              # paste the Neon string, press Enter (nothing shows)
GOOSE_DRIVER=postgres GOOSE_DBSTRING="$NEON_URL" GOOSE_MIGRATION_DIR=db/migrations \
  $(go env GOPATH)/bin/goose up
GOOSE_DRIVER=postgres GOOSE_DBSTRING="$NEON_URL" GOOSE_MIGRATION_DIR=db/migrations \
  $(go env GOPATH)/bin/goose status           # every migration says "Applied At ..."
```

Why `read -s`: the password goes into a shell variable for this terminal only. It is not shown on the screen and not saved in your zsh history.

**Do not run `make seed` on Neon.** The sample products are for your PC. On the live site you add the real categories and products in the admin panel. (The migrations already add the settings, the two delivery zones and all 64 districts.)

## 3. Create your Owner account on Neon (your PC)

In the same terminal (it still has `$NEON_URL`):

```zsh
DATABASE_URL="$NEON_URL" go run ./cmd/admin create-owner --email you@example.com
```

- It prints `Database: ep-...neon.tech/drakon`: check that it is Neon, not localhost.
- Type a strong password twice (at least 12 characters, nothing shows while you type). Use a password manager.
- `dev-owner` refuses to run here on purpose (it only works on a local database).
- Lost the password later? `DATABASE_URL="$NEON_URL" go run ./cmd/admin reset-password --email you@example.com`

Close the terminal when you are done (that forgets `$NEON_URL`).

## 4. Render: the API 🔑

1. Sign up at render.com with GitHub and allow it to read the `drakon` repository.
2. **New → Web Service**, choose the `drakon` repository.
3. Settings:

| Field | Value |
|---|---|
| Name | `drakon-api` (Render adds a random ending; ours became `https://drakon-api-uq0h.onrender.com`) |
| Region | **Singapore** (next to Neon) |
| Branch | `main` |
| Root Directory | `api` |
| Runtime / Language | **Docker** (Render finds `api/Dockerfile`) |
| Instance type | **Free** |
| Health Check Path | `/api/health` |

4. **Environment variables** (Render → Environment):

| Key | Value | Why |
|---|---|---|
| `DATABASE_URL` | the Neon string from step 1 | where the data is (secret) |
| `ALLOWED_ORIGINS` | `https://drakon.<your-subdomain>.workers.dev` | only your site may send admin changes (CSRF guard). Fill in after step 5, then redeploy |
| `COOKIE_SECURE` | `true` | the admin cookie only travels over HTTPS |
| `TRUSTED_PROXY` | `cloudflare` | the per-IP rate limits use the visitor's IP that the Worker passes on |
| `PROXY_SECRET` | a long random text: `openssl rand -hex 32` (secret) | proves a request really came through your Worker. The **same** value goes into the Worker in step 5 |

   Do **not** set `PORT`: Render sets it, and the server listens on it.

   **Learned on launch day:** the name must be exactly `PROXY_SECRET` (not `DRAKON_PROXY_SECRET` or anything else). With `TRUSTED_PROXY=cloudflare` the server **refuses to start** when `PROXY_SECRET` is missing, so a wrong name shows up as a failed deploy in the Render logs.
5. Create the service. The first build takes a few minutes. When it is "Live", Render shows your real address at the top of the page (ours: `https://drakon-api-uq0h.onrender.com`). Open `<that address>/api/health`: you should see `{"database":"ok","status":"ok"}`.

The background sweep (auto-cancel after 48 h, auto-archive after 7 days) runs inside this server: when it starts and every hour while it is awake (every 10 minutes before 2026-12-11; slowed down so the keep-awake ping does not keep Neon awake), and before the admin opens orders. A sleeping server misses nothing: the next request catches up.

## 5. Cloudflare: the website and the /api forwarder 🔑

1. Sign up at dash.cloudflare.com. Under **Workers & Pages** you get a free subdomain, like `drakon-abu.workers.dev`.
2. Point the Worker at your Render API: in `web/wrangler.jsonc`, set
   `"API_ORIGIN": "https://drakon-api-uq0h.onrender.com"` (your **real** Render address, no slash at the end). Commit this change.
   **Learned on launch day:** Render added a random ending (`-uq0h`), so the address is not simply `drakon-api.onrender.com`. Copy it from the Render page; if it does not match, every `/api` call through the Worker fails.
3. On your PC:
   ```zsh
   cd ~/Desktop/projects/Drakon/drakon/web
   npm run build                   # makes web/dist
   npx wrangler login              # 🔑 opens the browser, log in to Cloudflare, allow wrangler
   npx wrangler deploy             # uploads dist/ + worker/index.ts; prints your https://drakon.<sub>.workers.dev address
   ```
   (`npx wrangler` downloads the Cloudflare tool the first time. It is Cloudflare's official tool.)

   **Learned on launch day:**
   - The first `wrangler deploy` asks you to register a `workers.dev` subdomain (ours: `abubakkar`). Say yes and pick a name.
   - A brand new subdomain can show `ERR_SSL_VERSION_OR_CIPHER_MISMATCH` in the browser for several minutes. The HTTPS certificate is not ready yet. Nothing is broken: wait 5 to 15 minutes and reload.
4. Go back to Render and set `ALLOWED_ORIGINS` to exactly the address wrangler printed (with `https://`, no slash at the end). Save; Render restarts the API.
5. Give the Worker the same `PROXY_SECRET` as Render (a Worker secret, never in `wrangler.jsonc`, never in git):
   ```zsh
   npx wrangler secret put PROXY_SECRET   # 🔑 paste the value from Render when it asks
   ```
   Why: behind the Worker, every request reaches Render from a Cloudflare address, so without the visitor's real IP all buyers would share one rate limit. But the Render address is public too, and anyone can send a fake `X-Forwarded-For` header to it. So the API believes the visitor IP only from a request that carries this secret.

## 6. Check that everything works

First the quick automatic check (only GET requests: it never logs in, never orders, never changes data):

```zsh
cd ~/Desktop/projects/Drakon/drakon/api
make smoke URL=https://drakon.abubakkar.workers.dev API=https://drakon-api-uq0h.onrender.com
```

Every line should say `OK`, and the last line `All checks passed.` It checks the health endpoint (directly and through the Worker), the home page, the public API answers, the security headers, and that `/admin` pages send `noindex` + `no-store`. The first run after a quiet time can take a minute while Render wakes up.

After deploying the night of 2026-11-01 changes, also check that hashed files got the long cache (the file name comes from `curl -s <site>/ | grep -o '/assets/[^"]*js'`):

```zsh
curl -sI https://drakon.abubakkar.workers.dev/assets/<file>.js | grep -i cache-control   # public, max-age=31536000, immutable
```

Then by hand:

1. `https://drakon.<sub>.workers.dev/api/health` → `{"database":"ok","status":"ok"}` (this goes through the Worker to Render to Neon).
2. `https://drakon.<sub>.workers.dev/` → the shop (empty until you add products).
3. `https://drakon.<sub>.workers.dev/admin/login` → log in with your Owner email and password.
4. Admin → Categories: add your categories. Products → New product: add one, a photo, a variant, stock, then Publish.
5. On your phone: place a test order, confirm it in the admin, cancel it (the stock comes back).

If login does not stick (you land on the login page again): `ALLOWED_ORIGINS` or the address is not exactly the same (https, no trailing slash). If an admin change answers "This change did not come from the DRAKON admin site", it is the same problem.

## Keeping secrets safe

- **Never paste a secret** (the Neon string, `PROXY_SECRET`, a password) into a chat, an issue, a commit or a screenshot. That includes chats with an AI helper.
- After typing or showing a secret in a terminal, run `clear` (and close the terminal), so it is not left on screen for the next screenshot.
- Use `read -s` (step 2) so a secret never lands in your zsh history.
- If a secret did leak: make a new one (Neon: reset the password; `PROXY_SECRET`: `openssl rand -hex 32`), put it on Render and in the Worker, and redeploy.

## Environment variables, all in one place

| Variable | Where | Example | Secret? |
|---|---|---|---|
| `DATABASE_URL` | Render (and your PC's `.env`) | `postgresql://...neon.tech/drakon?sslmode=require` (direct, no `-pooler`) | **yes** |
| `ALLOWED_ORIGINS` | Render | `https://drakon.<sub>.workers.dev` | no |
| `COOKIE_SECURE` | Render | `true` | no |
| `TRUSTED_PROXY` | Render | `cloudflare` (empty on your PC) | no |
| `PROXY_SECRET` (exactly this name) | Render **and** the Worker (`npx wrangler secret put PROXY_SECRET`) | `openssl rand -hex 32` | **yes** |
| `PORT` | set by Render itself | `10000` | no |
| `API_ORIGIN` | `web/wrangler.jsonc` (`vars`) | `https://drakon-api-uq0h.onrender.com` | no |
| `ANALYTICS_ACCOUNT_ID` | Render (optional, both or neither) | your 32-character Cloudflare account id | no |
| `ANALYTICS_API_TOKEN` | Render (optional) | a token with only *Account Analytics: Read* | **yes** |
| `RESEND_API_KEY` | Render (optional, with `DIGEST_EMAIL`) | a Resend key with *Sending access* only | **yes** |
| `DIGEST_EMAIL` | Render (optional) | your own email: the Monday digest goes there | no (but keep it out of git) |
| `DIGEST_FROM` | Render (optional) | sender; empty = `DRAKON <onboarding@resend.dev>` | no |
| `TOTP_KEY` | Render (optional, needed for 2-step login) | `openssl rand -hex 32`; never change it once 2-step login is on | **yes** |
| `AI_API_TOKEN` | Render (optional; empty = AI Advisor off) | a Cloudflare token with only *Workers AI: Read* (free plan: 10,000 neurons a day) | **yes** |
| `AI_ACCOUNT_ID` | Render (optional) | the Cloudflare account id for Workers AI; empty = `ANALYTICS_ACCOUNT_ID` | no |
| `AI_API_URL` | Render (optional) | another OpenAI-compatible Chat Completions URL (e.g. Gemini, Groq); empty = Workers AI | no |
| `GOOGLE_CLIENT_ID` | Render (optional, all three Google ones or none; none = no customer sign-in) | from Google Cloud → Clients (ends in `.apps.googleusercontent.com`) | no |
| `GOOGLE_CLIENT_SECRET` | Render (optional) | from the same Google client | **yes** |
| `GOOGLE_REDIRECT_URL` | Render (optional) | `https://drakon.abubakkar.workers.dev/api/auth/google/callback` (exactly as in Google Cloud) | no |
| `DEV_ADMIN_EMAIL`, `DEV_ADMIN_PASSWORD` | only your PC's `.env` (dev) | made by `make dev-owner` | yes, never on a server |

## Customer sign-in with Google

Customers sign in with their Google account (migration 00023,
`internal/customers`). DRAKON stores no customer password. Only the basic
scopes are asked (`openid email profile`), so Google does not need to review
the app. Without the three `GOOGLE_*` settings the sign-in is simply off.

1. Open https://console.cloud.google.com/auth/overview . Make a project if it
   asks (name: `DRAKON`), then **Get started**: app name `DRAKON`, your email
   as support and contact email, audience **External**.
2. https://console.cloud.google.com/auth/clients → **Create client**:
   type **Web application**, name `DRAKON shop`.
   - Authorized JavaScript origins: `https://drakon.abubakkar.workers.dev`
     (and `http://localhost:5173` for your PC)
   - Authorized redirect URIs:
     `https://drakon.abubakkar.workers.dev/api/auth/google/callback`
     (and `http://localhost:5173/api/auth/google/callback`)
   - **Create**. Copy the Client ID and the Client secret once, into your
     password manager. Never paste the secret in a chat, a screenshot or git.
3. https://console.cloud.google.com/auth/audience → **Publish app** (In
   production). While it is "Testing", only the test users you list can sign in.
4. Render → the API service → Environment: add `GOOGLE_CLIENT_ID`,
   `GOOGLE_CLIENT_SECRET` and `GOOGLE_REDIRECT_URL`. Save: Render restarts.
5. Check: `https://drakon.abubakkar.workers.dev/api/me` shows `"signinOn":true`.

On your PC: put the same three in the repo-root `.env`, with
`GOOGLE_REDIRECT_URL=http://localhost:5173/api/auth/google/callback`.

## 2-step login (authenticator app)

The admin can ask for a 6-digit code from a phone app after the password
(admin plan A6). The app's secret is stored encrypted with `TOTP_KEY`, so a
copy of the database alone cannot make codes.

1. Run migration `00018_admin_two_step.sql` on Neon **before** the merge that adds it,
   then `INSERT INTO goose_db_version (version_id, is_applied) VALUES (18, true);`.
2. On your PC: `openssl rand -hex 32`. Copy the 64 characters. Keep a copy in your
   password manager, never in git.
3. Render → the API service → Environment: add `TOTP_KEY` with that value. Save: Render restarts.
4. Admin → Setup → Security → **Turn on 2-step login**: scan the QR code, type the code,
   then download the 10 backup codes and keep them off the computer.

Lost the phone: log in with a backup code (each works once), then turn 2-step
off and on again with the new phone. Lost the phone **and** the codes: on a
computer that can reach the Neon database, in `api/` with `DATABASE_URL` set to
Neon, run `make reset-2fa EMAIL=you@…`. It turns 2-step off and logs out every
browser.

Never change `TOTP_KEY` while 2-step login is on: the saved secret could not be
read, and logins would need `make reset-2fa`.

## Product photos for now

Until Cloudflare R2 uploads are built, a photo is a file in `web/public/img/` that you add by its address (`/img/p-my-product.webp`) in the admin. So: copy the photo there, open a pull request and merge it (the website then deploys by itself), then add it to the product. The code is ready for R2 (`api/internal/images`): an R2 store replaces the "links" store later.

## Before real customers (short checklist)

- [ ] Strong Owner password in a password manager; nobody else knows it.
- [ ] `ALLOWED_ORIGINS` is exactly your site; `COOKIE_SECURE=true`.
- [ ] Rate limiting decided (open question 4).
- [ ] Neon backups: check what the free plan keeps (point-in-time restore window) and make a manual backup (`pg_dump`) before big changes.
- [ ] The real return, terms and privacy texts are on the policy pages.
- [ ] One full test order on a phone from start to delivered.

## Backups

Neon's free plan keeps little history, so keep your own copy (blueprint part 11). Once a week, on your PC (needs Docker). Paste the address from the Neon dashboard after `read -s`, so it stays out of the shell history:

```zsh
cd ~/Desktop/projects/Drakon/drakon
read -s 'BACKUP_DATABASE_URL?Database address: '; export BACKUP_DATABASE_URL
scripts/backup.sh                    # saves into ~/drakon-backups (only you can read it)
unset BACKUP_DATABASE_URL
```

The file holds customers' names, phones and addresses: never put it in this repo or in a shared folder.

Restore into a new, empty local database and look at it first. Never restore over a live database without thinking twice:

```zsh
docker compose exec -T db sh -c 'createdb -U "$POSTGRES_USER" drakon_restore'
docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d drakon_restore --no-owner' < ~/drakon-backups/drakon-2026-11-08-2100.dump
```

Tried on a local database only (the counts of every main table matched after the restore), not yet on Neon.

## Build the API image on your PC (optional)

Docker downloads the Go image (about 1 GB) the first time.

```zsh
cd ~/Desktop/projects/Drakon/drakon/api
docker build -t drakon-api .
# stop `make run` first (it also uses port 8080)
docker run --rm --network host -e DATABASE_URL="$(grep '^DATABASE_URL=' ../.env | cut -d= -f2-)" drakon-api
# another terminal: curl localhost:8080/api/health
```
`--network host` lets the container use your PC's network, so `localhost:5432` reaches the database container.

## Automatic website deploy from GitHub (added 2026-12-11)

Before this, a push to GitHub updated only the API (Render builds it by itself); the website changed only when `npx wrangler deploy` ran on the PC. Now `.github/workflows/deploy-web.yml` tests, builds and deploys `web/` on every push to `main` that changes `web/`.

One-time setup 🔑 (the values never go into the repo):

1. Cloudflare dashboard → My Profile → **API Tokens** → Create Token → template **Edit Cloudflare Workers** → Account: yours, Zone: All zones → Create. Copy the token once.
2. Cloudflare dashboard → **Workers & Pages** → the Account ID on the right. Copy it.
3. On the PC (GitHub CLI, logged in as the repo owner), paste each value when asked, so it stays out of the shell history:
   ```zsh
   cd ~/Desktop/projects/Drakon/drakon
   gh secret set CLOUDFLARE_API_TOKEN     # paste the token, Enter
   gh secret set CLOUDFLARE_ACCOUNT_ID    # paste the account id, Enter
   gh secret list                         # both names show; values never do
   ```
4. GitHub → Actions → **Deploy website** → Run workflow, once, to check. Green = live.

`PROXY_SECRET` stays a Worker secret in Cloudflare: a deploy keeps it.

## Database changes before merging (migrations)

Render deploys the new API as soon as a PR is merged. When a PR adds files in `api/db/migrations/`, run them on Neon **first**, or the new API cannot read its settings and refuses to start:

```zsh
cd ~/Desktop/projects/Drakon/drakon
read -s 'NEON_URL?Neon address: '; echo     # paste the direct Neon address
goose -dir api/db/migrations postgres "$NEON_URL" status
goose -dir api/db/migrations postgres "$NEON_URL" up
unset NEON_URL; clear
```

Migrations only add things, so the old API keeps working on the new database until the merge.

## Coming soon products (added 2026-12-11)

Admin → Products → New product (photo, summary, a variant with the expected price, stock can stay 0) → **Show as coming soon**. The shop shows it with "I'm interested" and a "37 of 100" bar. The goal is per product (Interested people panel) or the `default_interest_goal` setting. When it is ready to sell: add stock, then **Publish** as usual. **Copy emails** in the panel gives the addresses for one BCC email ("it is ready").

## Visitor counter (added 2026-12-12)

The Worker counts page views and time on page itself (`web/worker/events.ts`, `POST /api/e`): no cookies, no IP,
no outside tracker. It writes to Workers Analytics Engine, dataset `drakon_events` (`web/wrangler.jsonc`,
binding `EVENTS`). Free plan: 100,000 events a day. Nothing to set up: the dataset is created by the first event
after the deploy. If that deploy fails with an Analytics Engine error, open Cloudflare, Workers & Pages,
Analytics Engine once and press "Set up", then run the "Deploy website" workflow again.
The admin Insights page that reads them comes in a later step.

### Show the visits in Admin > Insights > Business (added 2026-12-12)

The API copies yesterday's and today's visit counts from Cloudflare into the
`daily_stats` table once an hour (the sweep, `api/internal/visits`). It needs
a read-only Cloudflare token:

1. Cloudflare → My Profile → API Tokens → **Create Token** → **Create Custom Token**.
   Name it `drakon-analytics-read`. Permissions: **Account → Account Analytics → Read**,
   nothing else. Account resources: your account. Create, and copy the token once.
2. Render → the API service → Environment: add `ANALYTICS_ACCOUNT_ID` (Workers & Pages
   overview, right side) and `ANALYTICS_API_TOKEN` (the token). Save: Render restarts.
3. Run migrations `00014_daily_stats.sql` and `00015_interest_milestones.sql` on Neon **before** the merge that adds them,
   like 00011/00012.

Without the two variables everything still works; the Business page then shows
only the interest numbers and says visit counting is off.

### The Monday digest email (added 2026-12-13)
Every Monday from 9 AM (Bangladesh), the hourly sweep emails the owner last
week's numbers: visitors, where they came from, top pages, the interest
board, milestones, orders and up to 3 suggestions (`api/internal/digest`).
It is sent once per week (`digest_log`, migration 00016). If Resend fails,
the next hour tries again.

1. Make a free account at https://resend.com **with the same email** you want the
   digest at. Without a domain, Resend's test sender (`onboarding@resend.dev`)
   delivers only to that account's own email, which is all the digest needs.
2. Resend → API Keys → **Create API key**. Permission: **Sending access**. Copy it once.
3. Render → the API service → Environment: add `RESEND_API_KEY` (the key) and
   `DIGEST_EMAIL` (your email). Save: Render restarts.
4. Run migration `00016_digest_log.sql` on Neon **before** the merge that adds it.

To stop the emails, delete `DIGEST_EMAIL` and `RESEND_API_KEY` on Render. If the
variables are added mid-week, last week's digest arrives within the hour (a
quick test that it works). Later, with a domain verified in Resend, set
`DIGEST_FROM` to e.g. `DRAKON <hello@your-domain>`.

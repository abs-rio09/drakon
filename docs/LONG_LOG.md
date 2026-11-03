# Long run log 2026-11-03

Branch `long/features`, made from `main` (5251f04, the code deployed today). Local work only: nothing pushed, nothing deployed, Neon, Render and Cloudflare not touched. Dev servers on localhost with the local Docker database; no order placed. Times are Dhaka time.

## Summary so far

Started 17:57. Starting point green: go build, vet, test (82.9% of Go statements covered across packages); npm build, lint, test (97 web tests).

### Done
(nothing yet)

### Blocked
(nothing yet)

### Questions for Abu Bakkar Siddik
(none yet)

## Not touched (waiting for the owner)
Contact page details, the "email for order updates" line, purchase limit rules, double-order protection, Bengali digits in phone numbers, return days minimum, placeholder product text, `web/src/components/_preview/`. Untracked `.claude/` stays out of commits.

## Task list (highest value first)

| # | Task | Why | Status |
|---|---|---|---|
| 1 | Ignore `.playwright-mcp/` in git | The browser tool saves screenshots and page dumps there, inside the repo; a careless `git add` would publish them to the public repo | |
| 2 | Admin Orders and Products: the search box follows the URL on Back / Forward | Today, after Back the list shows the old search but the box keeps the new words (Reports already does it right) | |
| 3 | Product page: swipe the big photo left / right on a phone to see the next photo | On phones people swipe photos; today only the small buttons change it | |
| 4 | Product page: arrow keys move between the photo buttons | Keyboard users tab through up to 5 buttons one by one | |
| 5 | Product page: structured data (JSON-LD) with name, photo, price in BDT and stock | Google can show price and "In stock" in results; built from the same data, no new package | |
| 6 | Round A to H review (below), each finding becomes its own task | | |

## Log

| Time | Task | Result | Commit |
|---|---|---|---|

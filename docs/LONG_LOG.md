# Long run log 2026-11-03

Branch `long/features`, made from `main` (5251f04, the code deployed today). Local work only: nothing pushed, nothing deployed, Neon, Render and Cloudflare not touched. Dev servers on localhost with the local Docker database; no order placed. Times are Dhaka time.

## Summary so far

Started 17:57. Starting point green: go build, vet, test (82.9% of Go statements covered across packages); npm build, lint, test (97 web tests).

### Done (all on `long/features`, every check green)
- **Product page, phones:** swipe the big photo sideways to see the next or previous photo (touch only, a page scroll never changes it).
- **Product page, keyboard:** the photo row is one Tab stop; arrow keys, Home and End move between photos.
- **Search engines:** each product page now carries structured data (name, photos, price in BDT per option, in stock / sold out). Google can show the price and stock in results.
- **Admin:** after Back / Forward, the Orders and Products search box shows the words of the list on screen (it kept the newer words). Not clicked in a browser: the admin needs your login.
- **Safety:** the browser tool's screenshot folder (`.playwright-mcp/`, inside the repo) is now ignored by git, so it cannot reach the public repo.

### Blocked
(nothing yet)

### Questions for Abu Bakkar Siddik
(none yet)

## Not touched (waiting for the owner)
Contact page details, the "email for order updates" line, purchase limit rules, double-order protection, Bengali digits in phone numbers, return days minimum, placeholder product text, `web/src/components/_preview/`. Untracked `.claude/` stays out of commits.

## Task list (highest value first)

| # | Task | Why | Status |
|---|---|---|---|
| 1 | Ignore `.playwright-mcp/` in git | The browser tool saves screenshots and page dumps there, inside the repo; a careless `git add` would publish them to the public repo | Done |
| 2 | Admin Orders and Products: the search box follows the URL on Back / Forward | Today, after Back the list shows the old search but the box keeps the new words (Reports already does it right) | Done (type-checked; admin not opened: needs login) |
| 3 | Product page: swipe the big photo left / right on a phone to see the next photo | On phones people swipe photos; today only the small buttons change it | Done |
| 4 | Product page: arrow keys move between the photo buttons | Keyboard users tab through up to 5 buttons one by one | Done |
| 5 | Product page: structured data (JSON-LD) with name, photo, price in BDT and stock | Google can show price and "In stock" in results; built from the same data, no new package | Done |
| 6 | Round A to H review (below), each finding becomes its own task | | Started |

## Round 1 plan (A to H)

| Round | Check | Result |
|---|---|---|
| A | Blueprint parts 6 to 8 against the pages and endpoints, looking for half-built details the last runs did not list | |
| B | Pure logic still inside page files (no test possible there): move and test what matters | |
| C | The new photo row and swipe with reduced motion, focus ring visible on the photo buttons | |
| D | The shop with the API stopped: every page must say what happened and offer a retry, never a blank page | |
| E | Admin forms: the boxes' `maxLength` against the server's limits | |
| F | Which shop pages are in the first download; lazy-load the rarely opened ones if it saves enough | |
| G | Duplicate small helpers across pages | |
| H | `docs/api.md`, README and CLAUDE.md after this run's changes | |

## Log

| Time | Task | Result | Commit |
|---|---|---|---|
| 17:58 | Task list | Written | ed1b8f5 |
| 17:59 | 1: ignore `.playwright-mcp/` | Done | 38cb312 |
| 18:01 | 2: admin search boxes follow the URL | Done, web checks pass. Same pattern as the shop search page (`key` + read on submit) | bbb03f3 |
| 18:03 | 3: swipe product photos | Done, 5 new tests (102). In a browser at 390 px with touch events: left = next, right = previous, a 30 px move, a downward scroll and a mouse drag do nothing, stops at the last photo | 5867375 |
| 18:04 | 4: arrow keys on the photo row | Done. In a browser: Right, Right, End move and focus; Tab leaves the row to the option picker | 18c8b34 |
| 18:05 | 5: product structured data | Done, 6 new tests (108). In a browser: one script tag, prices and stock match the page | a94d288 |

# Day log 2026-11-01

Branch `day/features`, made from `night/phone-and-tests`. Local work only: nothing pushed, nothing deployed, Neon, Render and Cloudflare not touched. Times are Dhaka time.

## Summary so far

### Done
- Track page: shows the courier and tracking code with a Copy button, the last day to return, and any refund. Delivered orders say "Paid on delivery".
- Admin > Reports: sales, refunds, delivery charges, best sellers and day by day, for any period.
- Dashboard: a "Running low" list.
- Admin > Delivery: add or turn off Area / Thana suggestions.
- Order page: a printable packing slip. "Hide prices" on a gift leaves every amount off the paper.
- Admin > Settings: change your password. Other browsers are logged out.
- `scripts/backup.sh`: a database backup, restored and compared on a local database only.
- Round 0 of the task list is finished.

#### Rounds A to D (fresh review, written before starting)

| Round | Task | Status |
|---|---|---|
| A | Fresh blueprint review. Only one gap left that needs no owner decision: the shop stops at 100 products. Add "Show more" | Done |
| B | Go coverage measured: 81% of statements, with real database tests. Add tests only where a rule has none | Done |
| C | Check 31 pages at 390 px: sideways scroll, labels, names, tap size, headings, duplicate ids | Done |
| D | Stop the API and see what every page does | Done |
| E | Hostile input against every public endpoint |Done |
| F | Slow SQL (EXPLAIN on the main lists) and what fills the main download |Done |
| G | Cleanup: repeated classes, leftovers |Done |
| H | README, setup steps, api.md up to date |Done |

Round C result: no sideways scroll, no unlabelled field, no missing alt text, no small tap target, no duplicate id. One real bug: the packing slip had no main heading (fixed). Two warnings from the check were false alarms and were left alone: the photo links on product cards are hidden from screen readers on purpose, and the switch in the product editor is named by `aria-labelledby`.

Round D result: with the API stopped, all 16 pages tried show a clear message and Try again, none is blank. About, Contact and the policies wait for the API too. That is on purpose (`SiteProvider`: no page may show a made-up number, and they quote the settings), so it was left alone.

Round B result: added tests for `lib/catalog.ts` (stock words, price label, cart limit) and `lib/dates.ts`, which had none. `catalog.ts` now imports `./money.ts` with its extension so Node can run it.

Round E result: 28 odd or hostile requests (huge and negative numbers, wrong types, repeated keys, SQL text, NUL characters, very long text) were all refused or answered safely. No server error. Nothing to fix.

Round F result: with 20,000 fake orders on a throwaway database every main order query took under 3 ms, so no new index. The main download is almost all React and the router (167 KB of source is ours), and the admin, checkout and track are already separate downloads, so nothing worth changing.

Round G result: removed a repeated class. No TODO, FIXME or `console.log` left.

## Blocked
Nothing.

### Questions
Two so far, see "Questions for Abu Bakkar Siddik".

## Starting point

Every check was green before any change: go build, vet, test; npm build, lint, test (46 web tests). The tests use `drakon_test`; both database addresses in `.env` were checked to be localhost (values not printed).

**One change to the instructions:** they say "Vitest". The project decided on Node's own test runner with no new package (open question 23, CLAUDE.md), so web tests stay on `node --test`.

## Blueprint compared with the code

Already built and checked against the blueprint: catalogue, variants, photos, lifecycle, sold-out showcase, cart, guest checkout, COD, safe stock, delivery zones and areas, free delivery per zone, quote, order, track, cancel, sweep, admin login with lockout, orders, call list, products, price lock, stock book, categories, settings, delivery, blocked phones, returns, rate limits, policy pages.

### Task list (Round 0: missing or half-built, highest value first)

| # | Task | Why (blueprint) | Status |
|---|---|---|---|
| 1 | Track page shows the courier and tracking code once shipped | Part 7 step 9; the admin saves them but the buyer never sees them | Done |
| 2 | "Pay on delivery" is wrong on a delivered order: say "Paid" | Half-built | Done |
| 3 | Sales report API `GET /api/admin/reports/summary?from=&to=` | Part 9, MVP "simple sales numbers" | Done |
| 4 | Admin Reports page | Same | Done |
| 5 | Delivered order on Track shows the last return date and the returns policy | Part 7 step 10, rule 3 | Done |
| 6 | Track shows a refund the admin recorded | Rule 3 | Done |
| 7 | Low stock list on the dashboard (`low_stock_threshold`) | MVP "stock" | Done |
| 8 | Admin page for the Area / Thana suggestions | Rule 5; api.md says there is none | Done |
| 9 | Printable packing slip that respects "hide prices" on gifts | Part 8 step 4, gift option | Done |
| 10 | Change the admin password inside the panel | Rule 8; only a terminal command today | Done |
| 11 | Database backup script and how-to, tried only on the local database | Part 11 risk table | Done |

### Not built, on purpose

| Item | Why |
|---|---|
| Customer accounts, audit log, separate Stock and Returns pages, Facebook share preview | Open questions 3, 15, 17, 2: the owner said later |
| Email and the `notifications` table | Needs a domain and Resend; see question 1 below |
| Photo upload to R2 | Needs Cloudflare; see question 2 below |
| Sitemap line in robots.txt | No final domain yet |
| Coupons, reviews, wishlist, rewards, Create With Drakon, online payment, SMS, Staff role | Blueprint: after the MVP |
| Contact details, the "email for order updates" line, purchase limit rules, double-order protection, Bengali digits, `_preview/` | Waiting for the owner (`docs/NIGHT_LOG.md`) |

## Blocked

Nothing yet.

## Questions for Abu Bakkar Siddik

1. **Email and notifications (rules 4 and 7).** Nothing tells a buyer about a status change unless they open Track. Sending needs your own domain and a Resend account, so it is not built. Should the `notifications` table and a sender with a place for SMS be built now, sending nothing until the domain exists, or wait? Recommended: wait.
2. **Photos.** The admin adds a photo by typing a link. Real uploads need an R2 bucket. Create one when you are ready.

## Log

| Time | Task | Result | Commit |
|---|---|---|---|
| 13:10 | Tasks 1, 2, 5, 6: Track shows courier, return date, refund; "Paid on delivery" | Done, all checks pass (48 web tests). Not yet seen in a browser | aa56296 |
| 13:14 | Tasks 3, 4: sales report API and Admin > Reports page | Done, all checks pass (52 web tests). Browser check next | dfcbdf1 |
| 13:15 | Browser check at 390 px on a throwaway local database: Reports, Track (shipped and delivered) | Passed, no sideways scroll | none |
| 13:17 | Task 7: Running low list on the dashboard | Done, all checks pass | 2f72626 |
| 13:19 | Task 8: Area / Thana suggestions in Admin > Delivery | Done, all checks pass; add and the dashboard list seen working in a browser | c820000 |
| 13:21 | Task 9: packing slip | Done, all checks pass (56 web tests); screen and print look seen in a browser. Not printed on real paper | 5b8f0c2 |
| 13:23 | Task 10: change the password in Admin > Settings | Done, all checks pass. Tested through Go tests, not clicked in a browser yet | e6975c2 |
| 13:23 | Task 11: backup script and how-to | Done; backup and restore matched on a throwaway local database. Not run on Neon | 60b7990 |
| 13:29 | Round A: Show more in the shop | Done, all checks pass; tried with 112 products in a browser (100, then 112, no repeats) | 8c409e1 |
| 13:30 | Rounds B, E, F, G, H | Done, all checks pass (65 web tests). See the round results above | 84683b0 |

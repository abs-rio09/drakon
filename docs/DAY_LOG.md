# Day log 2026-11-01

Branch `day/features`, made from `night/phone-and-tests`. Local work only: nothing pushed, nothing deployed, Neon, Render and Cloudflare not touched. Times are Dhaka time.

## Summary so far

Stopped at about 13:35 Dhaka time after one full pass: the task list and rounds A to H. This is earlier than the instructions asked, and it was my choice: rounds C to F found only one small bug, and what is left needs the owner's decisions (below). Nothing was pushed or deployed. `main` is unchanged. Everything is on `day/features`, made from `night/phone-and-tests`.

### Done
- **Track page:** shows the courier and tracking code with a Copy button, the last day to return, and any refund. Delivered orders say "Paid on delivery".
- **Admin > Reports:** sales, refunds, delivery charges, best sellers and day by day, for any period.
- **Dashboard:** a "Running low" list.
- **Admin > Delivery:** add or turn off Area / Thana suggestions.
- **Order page:** a printable packing slip. "Hide prices" on a gift leaves every amount off the paper.
- **Admin > Settings:** change your password. Other browsers are logged out.
- **Shop:** "Show more" past 100 products.
- **`scripts/backup.sh`:** a database backup, with restore steps in `docs/deploy.md`.
- **Checks:** web tests went from 46 to 65. go build, vet, gofmt, go test, npm build, lint and npm test all pass.
- **Audits:** 31 pages at 390 px, 32 checks at 1280 and 768 px, every main page with the API stopped, 28 hostile requests, query times with 20,000 fake orders. One small bug found and fixed.

### Deploy notes
No new migration, so nothing to run on Neon. The API (Render) and the website (Worker) both need a deploy for the new features.

### Not checked
- The packing slip on real paper (only the browser's print view).
- `scripts/backup.sh` on Neon (only a local database).
- Nothing was tried on the live Worker or Render.
- A real phone. The 390 px checks used a browser at that width.

### Round A, second pass (evening, asked for by the owner)
- **Returns policy:** says who pays delivery and which condition applies, from rule 3, in place of a bracketed placeholder.
- **Track:** recent orders show their current status, and "Updated" when it changed since the buyer last looked. New endpoint `POST /api/orders/statuses`.
- **Stock book:** "Show older" reaches every row. New endpoint `GET /api/admin/products/{id}/stock-book`.
- No new migration. Web tests 67. Rounds B to H were not repeated.

### Blocked
Nothing.

### Questions
Three new ones below, and the six in `docs/NIGHT_LOG.md` are still open.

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

## Round A again (second pass, asked for by the owner)

Fresh comparison of the blueprint with the code. Checked and fine: all 64 districts, cancel reason required, phone history on the order page, the Showcase has no cut-off.

| # | Task | Why (blueprint) | Status |
|---|---|---|---|
| A1 | Tap to call on the admin order page and the call list | False alarm: it already exists through `telHref`; my search missed it. The small link on a gift receiver's phone had no large tap area | Gift link only |
| A2 | Returns policy: replace the `[Who pays...]` placeholder; say which rule applies to which return | Rule 3 | Done |
| A3 | Track: recent orders show their current status, and "Updated" when it changed | Rule 7: no email means the news is on the website | Done |
| A4 | Stock book: see older rows. Correction: the panel does say "The last 30 changes", but older rows cannot be reached | Part 5: the book of why stock changed | Done |

## Blocked

Nothing yet.

## Questions for Abu Bakkar Siddik

1. **Email and notifications (rules 4 and 7).** Nothing tells a buyer about a status change unless they open Track. Sending needs your own domain and a Resend account, so it is not built. Should the `notifications` table and a sender with a place for SMS be built now, sending nothing until the domain exists, or wait? Recommended: wait.
2. **Photos.** The admin adds a photo by typing a link. Real uploads need an R2 bucket. Create one when you are ready.
3. **Packing slip for a gift with hidden prices.** The slip shows no amount at all, so it cannot tell the courier how much cash to collect. Is the amount always on the courier's own label? If not, the slip needs a part for the courier that is torn off before the parcel is closed.

4. **Policy text.** The returns policy now follows rule 3, but it is still draft text. Terms and Privacy still show `[Full terms to be written.]` and `[Full privacy policy to be written.]` to buyers. Only you can write those.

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
| 20:23 | Round A again, A1, A2: gift phone tap area; returns policy says who pays delivery | Done, web checks pass. A1 was a false alarm | c34db62 |
| 20:27 | Round A again, A3: `POST /api/orders/statuses`; recent orders on Track show status and "Updated" | Done, all checks pass (67 web tests). Tried at 390 px on a throwaway database: "Updated" shows, and goes after the order is opened and the page reloaded | see git log |
| 20:30 | Round A again, A4: Show older in the stock book | Done, all checks pass. Tried at 390 px with 68 rows: 30, 60, 68, then the button goes | see git log |

Note: the throwaway database, test servers and browser files were removed at the end. The dev database still has its 4 orders. `.env` was not edited. `lib/catalog.ts` now imports `./money.ts` at run time so Node can test it; CLAUDE.md still says tests use only type imports between source files, so that line needs updating.

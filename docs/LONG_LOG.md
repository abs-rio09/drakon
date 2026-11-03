# Long run log 2026-11-03

Branch `long/features`, made from `main` (5251f04, the code deployed today). Local work only: nothing pushed, nothing deployed, Neon, Render and Cloudflare not touched. Dev servers on localhost with the local Docker database; no order placed. Times are Dhaka time, taken from the commits.

## Summary so far

Started 17:57; paused by the usage limit after 19:17, continued 22:31. Starting point green: go build, vet, test (82.9% of Go statements covered across packages); npm build, lint, test (97 web tests). Now: every check green, race detector clean (before the pause), 132 web tests.

### Done (all on `long/features`, every check green)

**Buyers will notice**
- **Search:** "dragon card", "black tee", "tee black" and "hoodies" found nothing before (the whole text had to be one piece of the name). Now every word must match, in any order, and a plural finds the singular ("hoodies", "boxes", "watches").
- **Product page, phones:** swipe the big photo sideways for the next or previous photo (touch only; scrolling the page never changes it).
- **Product page, keyboard:** the photo row is one Tab stop; arrow keys, Home and End move between photos.
- **Stock words (rule 9):** a restockable product's empty size said "Sold out in size M"; now "Out of stock in size M", on the page, to screen readers and in the cart. A limited run still says "Sold out". The cart says for each piece why it cannot be ordered.
- **Full cart:** the button says the true reason: "All 3 left are in your cart" when stock (not the limit) stops it.
- **Track:** tapping two recent orders quickly could show the first one's answer under the second number; fixed. An order link opened on another phone now fills the number in on Track.
- **Order news on the website (rule 7):** a dot on "Track order" when an order you placed in this browser has a new status. Before, only the Track page said "Updated". The Privacy page got one sentence about it; please read it.
- **Broken product links** (cut short in a message) now offer a search with the product's words.
- **Sold-out product pages** (where old Facebook links land) now point to the newer edition when one is on sale.
- **Screen readers in the cart:** each Remove and Quantity control names its option (two options of one product sounded the same).
- **Free delivery** (when you switch it on): the product page and cart say "Free delivery from ৳3,000", and checkout says "Add ৳2,310 more for free delivery". Before, buyers learned it only at the checkout total.
- **Checkout, screen readers:** the district picker says how many districts match while typing.
- **Checkout:** the browser's autofill no longer treats the gift receiver's boxes as the buyer's own name and phone.
- **Search engines:** every indexable page names its one address (canonical), so Facebook's `?fbclid=` links do not split a product into many; each product page carries structured data (name, photos, price in BDT, in stock / sold out), so Google can show price and stock in results.

**For you in the admin** (not clicked in a browser: it needs your login; checked by tests and type checks)
- **Dashboard, Orders and the waiting-orders badge keep themselves up to date** while open (every minute, only while the tab is on screen and you used it in the last 10 minutes, so a forgotten tab does not use the free server hours). Before, new orders appeared only after a reload.
- **New: "Copy for courier"** on confirmed and shipped orders: the receiver's name, phone, address and the cash to collect, ready to paste into the Steadfast / Pathao / RedX form. Easy to remove if you do not want it.
- **New doc: `docs/admin-guide.md`**, your daily work in plain English (orders, returns, products, settings). Please read it once and tell me what does not match how you work.
- Product search: every word in the name or a SKU ("hoodies 02"). Order search: every word in the number, name or phone ("nusrat 01712"); a phone typed with spaces still works.
- A free delivery zone or a zero refund can be typed as "0.00" or "৳0" (only "0" worked). The refund message says "৳3,660", not "৳3660".
- Orders and Products: after Back / Forward the search box shows the words of the list on screen.
- **Settings warns** before you lower "hours to confirm" (waiting orders older than the new value are cancelled at once), archive days or return days.
- "Running low" names a size "Size L", not "L".
- The Variants panel no longer says "all at 0 means sold out" for products that restock.
- Photo and newer-edition address boxes stop at the server's limits.
- Product form, Settings, the internal order note and a return being filled in: reloading or closing the tab with unsaved changes asks first.
- Block a number: the browser no longer offers your own phone number in that box.
- Change password: a password manager now knows which login the new password is for.

**Safety and tests**
- About 60 new Go test cases for business rules and form checks that had none (publish with a price missing, option on an archived run, ship without courier, the return form, a return without collected payment, every checkout box, option / photo / stock / area forms, search). All already behaved correctly. Worker: proxy headers, cookies and bodies. Web tests 97 -> 132.
- `.playwright-mcp/` (the browser tool's screenshots, inside the repo) is ignored by git, so it cannot reach the public repo.

### Blocked
- **Browser checks after the pause (22:31):** the local dev servers were stopped by Claude Code for low memory and not restarted, so the last changes (canonical link, plural rule, password-manager field, leave warnings, block-number autofill) are checked by tests and builds only.
- **Admin pages in a browser:** the login needs your dev password, which I must not read, so the admin changes above were checked by tests and the type checker only. To see them: log in at http://localhost:5173/admin and open an order (Copy for courier) and Products (search).
- **Real autofill on a phone** (gift boxes): only the attributes could be checked; a phone with a saved address is needed to see it work.

### Questions for Abu Bakkar Siddik
1. **A Content-Security-Policy for the website?** The site already refuses to be shown in frames (clickjacking) and the admin cookie is HttpOnly + Secure + SameSite. A CSP would be one more wall against injected scripts (it tells the browser which places scripts, styles, fonts and images may come from). It goes in `web/public/_headers`, which only the live Cloudflare site uses, so it can only be tested there, after a deploy, and a mistake would blank the shop. Recommended: yes, together with your next deploy, in "report-only" mode first (it reports, blocks nothing), then enforced once a few days show no reports. Not done tonight.

2. **Day log question 3 (gift with hidden prices: how does the courier know the cash amount?)** may now be answered: "Copy for courier" always includes "Cash to collect: ৳…", which you paste into the courier's booking form, so it prints on their label, while the packing slip in the box keeps no amount. Please confirm that is how you book parcels.

3. **Let Cloudflare keep the public catalogue for a short time?** Every API answer is `no-store` today, also the product list, categories and delivery areas, so each visitor's page waits for Render (and wakes it when it sleeps). Allowing the edge to keep those answers for about 60 seconds would make pages open faster and spare the free server, but a product page could show stock up to a minute old (prices are locked once live; the checkout quote always asks the server fresh, so no wrong charge). Recommended: yes for categories and delivery areas (they rarely change), maybe for product lists; never for anything with personal data. Not done: it changes what buyers see and needs a live test.

The other open ones from earlier runs are still open (Night 1: 6, Day: 3 more, Night 2: 2).

### Deploy notes
No migration (the search change is a query only). Both the API (Render) and the website (Worker) changed, so both need a deploy. Nothing was deployed.

### Next steps
1. Read `docs/admin-guide.md` and the one new sentence on the Privacy page ("On this device").
2. Log in to the local admin and try "Copy for courier" on a confirmed order, and the order search with two words.
3. Answer the three questions above.
4. Review and merge `long/features` into `main`, deploy both, then run `make smoke` (it now also tries a two-word search).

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
| 6 | Round A to H review (below), each finding becomes its own task | | Round 1 done |

## Round 1 plan (A to H)

| Round | Check | Result |
|---|---|---|
| A | Blueprint parts 6 to 8 against the pages and endpoints, looking for half-built details the last runs did not list | Every page and step is built; what is missing is "later" (accounts, returns list page, stock page, email) or waiting for you. No task |
| B | Pure logic still inside page files (no test possible there): move and test what matters | Found a bug while doing it: an ordinary product's empty size said "Sold out in size M" under the picker, which itself said "Out of stock" (rule 9). Both stock lines moved to `lib/catalog.ts` with tests, wording fixed. Same slip in the picker's screen-reader label, fixed |
| C | The new photo row and swipe with reduced motion, focus ring visible on the photo buttons | No new motion added; the global focus outline shows (outlines are not cut by `overflow-hidden`). No task |
| D | The shop with the API stopped: every page must say what happened and offer a retry, never a blank page | All 13 shop pages show "The shop is not answering right now" with Try again; after the API came back, Try again loaded the shop without a reload. No task |
| E | Admin forms: the boxes' `maxLength` against the server's limits | All matched except the photo / category image addresses (server 500) and the newer-edition address (80): limits added |
| F | Which shop pages are in the first download; lazy-load the rarely opened ones if it saves enough | Tried About, Contact and Policies lazy: the main file looked 19 kB smaller, but the code only moved into a new shared file the first page still loads. Real saving about 4 kB (gzip), with a loading flash on those pages. Not done. Images in `public/img` are all under 180 kB. No task |
| G | Duplicate small helpers across pages | 20 hand-made "1 item / 2 items" texts, all correct; replacing them with `countOf` would be churn. No task |
| H | `docs/api.md`, README and CLAUDE.md after this run's changes | No endpoint or command changed. No task |

## Round 2 plan (A to H)

| Round | Check | Result |
|---|---|---|
| B | Go coverage merged across packages (a line counts if any test reaches it): business-rule refusals with no test | Found 20+ untested refusals (publish with a price missing, archived run getting a new option, same-price fix, product following itself, ship without courier, return form, return without collected payment, every checkout box, option / photo / stock forms). All now tested; all already behaved correctly. One suspected bug (photo number below 0 on an option) was already refused in `clean()`; the test pins it |
| B | Customer cancel and Track paths not reached by tests | Only database-failure lines are unreached; every rule (incl. an archived product staying archived after a cancel) is tested. No task |
| E | Admin delivery area and category checks (`checkArea` 69%) | Short label, long hint, unknown zone and missing on/off had no test. Added; all behaved correctly |
| C | Product page at 1440 px with the new photo row (desktop keyboard use) | Layout unchanged; photo row as before. No task |
| D | Checkout when the connection drops while placing the order | Shows "We could not reach the shop... try again", but the order may have gone through, so a retry can double it. This is the double-order question (waiting for you). Not touched |
| G | Read `orders/track.go` and `orders/returns.go` (money) once more | Correct (row locks, refund cap without overflow, stock back only for resellable pieces). One slip: the refund-too-high message used its own money text ("৳3660"), not `money.Taka` ("৳3,660"). Fixed. Then the web's money parser: a free zone or zero refund typed as "0.00" or "৳0" was refused. Fixed |
| H | Log and summary | Done |

## Round 3 (A to H)

| Round | Check | Result |
|---|---|---|
| A | Admin flow part 8, step 4 (pack and give to the courier): what the owner must type by hand | The courier's booking form needs name, phone, address and cash to collect, copied by hand from the order page. Added "Copy for courier" on confirmed and shipped orders (gift: the receiver; the cash amount always, even with hidden prices). Not clicked in a browser (admin login). Easy to remove if you do not want it |
| H | Page titles and descriptions of every shop page | All set; private pages are `noindex`. No task |
| B | `lib/useApi.ts` (the data cache) has no test | It sits in a React hook file and is short; testing it would mean loading React in Node, which CLAUDE.md avoids. Left |
| G | Rate limiter: where the buyer's IP comes from behind Cloudflare | Only the Worker's header with the shared secret is trusted; IPv6 grouped by /64. Correct. No task |
| C | Checkout district picker by keyboard at 390 px (no order placed) | Type, ArrowDown, Enter picks the district without sending the form; the delivery charge updates. The hidden status line speaks only when nothing matches (by design). No task |
| E | Admin > Settings boxes against `settings/rules.go` | The page reads min and max from the server's rule list, so they cannot drift. No task |

## Round 4

| Round | Check | Result |
|---|---|---|
| G | Careful read of the Track page | Race: tapping one recent order and then another quickly could show the first order's answer under the second number. Fixed. Proved in a browser with a slowed answer: the old code showed the wrong order, the new code the right one |
| G | The same race in the checkout price quote (a wrong delivery charge would be worse) | Already safe: old requests are cancelled, answers are tagged with the cart and area, and Place order needs the quote of the area on screen. No task |
| A | Order page opened on a device without the saved order | It asked the buyer to type the number on Track. Track now opens with it filled in (valid-looking numbers only) |
| H | A guide for the owner's daily admin work | None existed. Wrote `docs/admin-guide.md` (orders, returns, products, settings, reports) with the names on screen, every name and starting value checked against the code and the settings migration. Linked from the README |
| G | Home and Cart pages; the quote's subtotal | Correct (sold-out lines shown but not counted; a line over the limit still counts so the buyer sees the real amount). No task |

## Round 5

| Round | Check | Result |
|---|---|---|
| B | The Cloudflare Worker (every `/api` call on the live site goes through it): branches without a test | Added tests: POST body and cookie pass through, Set-Cookie comes back, redirects are passed on, a visitor's fake `X-Drakon-*` headers are dropped (also without the secret or without Cloudflare's IP), only `/api/` goes to the API. All passed |
| G | API config loading (production safety) | Already tested. No task |
| G | Shop page "Show more" | Restarts per collection (`key`); no task |
| G | Cart and checkout "unavailable" wording (noted in round 1) | Said "sold out and can no longer be ordered" also for restockable products. Now neutral, with each line's reason from the server; the server says "Sold out." for a limited run's empty option and "Out of stock." for an ordinary one. The stock-race message at ordering ("X just sold out") was also untrue when a few were still left; now "Not enough X left: someone just bought it." Seen in the cart at 390 px |

## Round 6

| Round | Check | Result |
|---|---|---|
| G | Admin texts about stock against rule 9 | The Variants panel said "all at 0 means sold out" for ordinary products too (they stay on sale as out of stock). Now depends on Limited. The product form's Limited switch text was already right |
| H | `docs/api.md` after the quote message change | `OUT_OF_STOCK` message rule added |
| G | Sentences built from the admin's option kind | The card's + button said "Choose a edition" (Edition is the default kind). Fixed with a tested a / an helper. No other such sentence |

## Round 7

| Round | Check | Result |
|---|---|---|
| F | Font weight on mobile data: the full Noto Sans Bengali loads on every page with a price, only for ৳? | No: the brand line on Home and About is in Bangla, and admin-typed names can be too. The font is needed. No task |
| E | Shop search: `%` and `_` | Escaped correctly |
| A | Shop search with real buyer words | "dragon card", "black tee", "tee black", "hoodies" all found nothing (the whole text had to be one piece of the name). Now every word must match in any order, a final s may be left out, up to 5 words. Tested (unit + API) and seen on the search page. The admin product search still matches the whole text; you know your product names, so it is left as it is |

## Round 8

| Round | Check | Result |
|---|---|---|
| C | Photo fade after a swipe with "reduce motion" | Already short (`motion-reduce:duration-fast`). No task |
| G | Sold-out archive page | Handles an empty archive (launch day). Limit noted: the "newer edition" link looks only at the shop's first page (24 products), so in a big catalogue it can be missing. Fine at launch size |
| D | Admin session ending while the owner types | A 401 goes to the login page, which returns to the same page after login, but unsaved typing is lost. Sessions last 12 hours idle and 7 days at most, so this is rare. Noted only |
| F | Product lists: one database query per product? | No: 4 queries for any number of products. No task |
| A | Admin product search | Now uses the same word rule as the shop (each word in the name or a SKU) |
| B | `go test -race ./...` | Clean. (A first try overlapped with another test run on the same test database and hung; both were stopped and run one at a time.) |

## Round 9

| Round | Check | Result |
|---|---|---|
| C | Checkout autofill hints | Name, phone, email and address have the right hints. The gift receiver's boxes had none, so autofill could put the buyer's own name and phone there. Now their own autofill section. Attributes seen in a browser |
| E | Track phone box `autocomplete="tel"` may fill "+880 1712-345678" | The check accepts every such format (tested). No task |
| H | Summary rewritten for the owner; deploy notes and next steps | Done |

## Round 10

| Round | Check | Result |
|---|---|---|
| A | Admin order search with two words ("nusrat 01712") | Found nothing. Now every word must be in the number, name or phone; a phone typed with spaces or +880 is still one phone search (tested, so that did not break). The shared word helper was split into `searchWords` + `searchPatterns` instead of escaping twice. sqlc could not read a two-list `unnest`, so the query walks the list by position (`generate_subscripts`) |

## Round 11

| Round | Check | Result |
|---|---|---|
| D | First visit while the free API server is asleep (30 to 60 seconds) | Already handled: after 6 seconds the page says the shop "was resting, so this can take up to a minute". No task |
| A | An archived product's own page at 390 px (where old Facebook links land) | Correct notes and structured data (SoldOut), but no link to the newer edition on sale, although the archive page had one. Added ("See Ember Night Hoodie · Edition 02, on sale now", only while it is on sale). The archive page now uses the same component, which also removes its 24-product limit noted in round 8. Both seen in a browser, the link opens Edition 02 |

## Round 12

| Round | Check | Result |
|---|---|---|
| B | Every internal link on 11 shop pages (23 links) and every in-page `#` link (32) | None broken; no link to the admin anywhere in the shop. No task |
| A | Admin Dashboard read (the owner's daily page) | If left open, new orders never appeared and "Cancels in 2 hours" was computed once. Now the Dashboard, the Orders list and the waiting-orders badge refresh quietly every minute while the tab is on screen (paused while hidden, so a forgotten tab does not keep the free API awake). Proved the mechanism on the Shop page with a temporary edit (since undone): a refresh every interval, no loading flash, a failed refresh keeps what is shown, 0 requests while hidden, 1 at once when the tab comes back |

## Round 13

| Round | Check | Result |
|---|---|---|
| F | Cost of the new admin refresh on the free plans | Each admin list call also runs the sweep (a few small queries): fine. But a dashboard left visible on a desk all day would keep Render awake and stop Neon from pausing, using free hours. Now the refresh pauses after 10 minutes without any tap, key, scroll or mouse move, and the first touch refreshes at once. Proved with a faked clock on the Shop page (temporary edit, undone): active 2 refreshes, idle 0, first move 1 at once, then regular again |

## Round 14

| Round | Check | Result |
|---|---|---|
| G | Dashboard "Running low" list | Showed a size as just "L". The API now sends the name the orders use ("Size L"); tested; `docs/api.md` example updated |

## Round 15

| Round | Check | Result |
|---|---|---|
| D | Admin Orders list after my auto-refresh | A later page can empty out (its orders confirmed meanwhile) and then had no way back; now "Back to the newest". The call banner was a live region whose time-left text now changes every minute (a screen reader would read it out each time); now plain text |
| G | Admin order page: items, totals, payment, phone history | Correct. No task |
| G | Leftover TODO / FIXME / console.log | None |

## Round 16

| Round | Check | Result |
|---|---|---|
| G | Admin return form money logic | Refund capped at what is left; the server checks again. No task |
| C | New UI at 320 px (cart reasons, archived page link, photo row, search, order page) | No sideways scroll. No task |
| H | CLAUDE.md lessons from this run | Added: never run two `go test` at once (shared `drakon_test`); admin lists use the quiet `refresh` with `useAutoRefresh` |

## Round 17

| Round | Check | Result |
|---|---|---|
| B | `/api/health` with the database gone (Render's health check) | Untested branch. Test added (a pool aimed at a closed local port): 503 `DATABASE_DOWN` in the usual JSON. Passed |
| B | District spelling aliases ("Chittagong" for Chattogram) against the 64 district names in the database | All 5 keys match. No task |

## Round 18

| Round | Check | Result |
|---|---|---|
| G | Product page when no more can be added | With all 3 left of the desk drone in the cart (limit 5), the button said "Limit reached in your cart". Now "All 3 left are in your cart" (or "The last one…"); the limit wording stays when the limit is the reason. Same in the card's + label. Wording only: the purchase limit rule itself is untouched (waiting for you). Seen in a browser |

## Round 19

| Round | Check | Result |
|---|---|---|
| C | Cart quantity hints | Already say "Limit 2 per customer" or "Only 3 left" at the maximum. No task |
| C | Buttons with the same name on one page (8 shop pages, a cart with two options of one product) | Cart: "Remove …" and "Quantity for …" were the same for two options of one product, and the unavailable list's buttons were just "Remove". Now they name the option. The two "Place order" buttons are never shown at the same time (one per screen width), and the steppers' +/- sit in a group named after their line. Seen in a browser |

## Round 20

| Round | Check | Result |
|---|---|---|
| C | Links with the same name but different destinations (8 pages, header and footer included) | None. No task |
| E | Admin > Settings: lowering a value that acts on what already exists | No warning. Lowering "hours to confirm" (48 -> 24) cancels every order waiting longer, with its stock put back, within moments (the admin pages run the sweep on every load). Now a red note under the box says so before Save; also for archive days and return days. Tested helper; not seen in a browser (admin login) |

## Round 21

| Round | Check | Result |
|---|---|---|
| E | Other admin switches that act on the shop at once | A zone with areas cannot be turned off (server refuses); an area's switch reads "We deliver here". Clear. No task |
| H | Admin guide after the later admin changes | Added: lists update by themselves, order search by words, the Settings warning |

## Round 22

| Round | Check | Result |
|---|---|---|
| E | Photo addresses the admin can type | Only `/img/...` files or `https://` links (no `http://`, no `..`). No task |
| G | Admin cookie | HttpOnly, Secure, SameSite=Lax, only sent to `/api/admin`. No task |
| G | Security headers on the website | Frames refused, no MIME guessing, strict Referer. No Content-Security-Policy: needs a live test, so it is a question (above), not a change |
| G | Track: timeline and cancel | Two steps with an optional reason, no pop-ups. No task |

## Round 23

| Round | Check | Result |
|---|---|---|
| A | Rule 6 (free delivery over an amount) in the shop | The setting and each zone's amount reached the browser but no page showed them; buyers would only see "Free" in the checkout total. Now "Free delivery from ৳3,000" on the product page and in the cart, only while it is on (off at launch, so no visible change today). Seen in a browser with the answer changed in flight (your settings untouched) |

## Round 24

| Round | Check | Result |
|---|---|---|
| A | Rule 6 at checkout | With free delivery on, the summary now says "Add ৳2,310 more for free delivery" once the district is chosen. Seen in a browser with the answer changed in flight. Main download now 109.0 kB gzip (107.7 at the start of the run) |

## Round 25

| Round | Check | Result |
|---|---|---|
| A | Home facts tiles and free delivery | The tiles are a fixed 4-column design; product page, cart and checkout now carry the free-delivery words. No task |
| F | Plan of the new word search on orders (read-only `EXPLAIN` on the dev database) | Sequential scan, as the old one-piece search had (a `%…%` match cannot use a normal index). Up to 5 short words: milliseconds at thousands of orders, and it runs only while a search is active. No task |

## Round 26

| Round | Check | Result |
|---|---|---|
| H | Day-log question 3 (courier and the cash amount for a gift with hidden prices) | "Copy for courier" may answer it; added as question 2 above |
| C | Keyboard only, product page at 390 px (30 Tab presses) | Order: skip link, header, breadcrumbs, photos (one stop), option, Add to cart, related cards, footer. Every stop shows the focus ring; buttons 44 px or more. No task |

## Round 27

| Round | Check | Result |
|---|---|---|
| H | `make smoke` after deploying this branch | Added a GET of a two-word search (200 with a products list), so the new query is proven on the live database. Tried against the local servers: OK |

## Round 28

| Round | Check | Result |
|---|---|---|
| G | Self-review of this branch's code diff (66 files): `useApi` refresh, `useAutoRefresh`, Track race guard, the Go word search | Read line by line: old answers are ignored, quiet refresh keeps data on failure, listeners and timers are removed on leave, `%`/`_` stay literal, words are capped. No problem found |

## Round 29

| Round | Check | Result |
|---|---|---|
| D | Page not found after a broken product link (cut short in Messenger) | Offered only "Back to the shop". Now also "Search for "dragon flame card"" from the address's words (other 404s: "Search the shop"). Seen in a browser: 2 results. Same for a mistyped collection (`/shop/play-cards` -> 2 results) |

## Round 30

| Round | Check | Result |
|---|---|---|
| A | Rule 7: "status changes: email if given, otherwise on the website" | The website showed "Updated" only inside Track. Now "Track order" in the header (and the phone's Menu button) gets a small bone dot when an order saved in this browser has a status the buyer has not seen; screen readers hear "updates". One request per visit, only for buyers with saved orders (none otherwise, checked). Gone on Track. Seen in a browser at 1440 and 390 px with a made-up saved order and the answer changed in flight. Privacy page: one sentence added (please read). Then: the check shares Track's per-IP limit (30 in 10 minutes) and many phones share one IP, so it now runs at most every 10 minutes per browser (3 page loads: requests only on the first) |

## Round 31 and 32

| Round | Check | Result |
|---|---|---|
| G | Admin login and change-password boxes for password managers | `username`, `current-password`, `new-password` set. No task |
| G | Contact page code (details waiting for you) | External link opens safely (`noreferrer`). No task |
| B | Regression sweep after all of today's changes: 19 shop pages at 390 px on the dev server | No console errors (other than expected 404s), no sideways scroll |
| B | The same on the production build (`vite preview`, 13 pages incl. admin login) | Every page opens with its title, structured data present; only message: the expected 401 on the admin login page |

## Round 33

| Round | Check | Result |
|---|---|---|
| C | Screen readers in the district and area pickers | Only "no match" was spoken. Now the number of matches while typing ("14 matches", "3 matches"). Heard in a browser: b -> 14, bari -> 3, barizzz -> "No district matches", closed -> silent |

## Round 34

| Round | Check | Result |
|---|---|---|
| H | README progress line and `docs/api.md` (statuses endpoint) after this run | Both updated |

## Round 35

| Round | Check | Result |
|---|---|---|
| G | Admin Categories: new category form | Limits and "cannot change later" hint present. No task |
| - | Pause | The usage limit paused the run after round 34; at 22:31 it continued. Meanwhile Claude Code stopped the local Vite and Go dev servers because the computer ran low on memory (6.6 GB, 1.6 GB free). They were not restarted (by rule); later checks use builds and tests only, no browser |
| B | Archive / reactivate reason over 300 characters | No test. Added: refused on the reason box, status unchanged. Passed |

## Round 36

| Round | Check | Result |
|---|---|---|
| F | Search engines and Facebook links (`?fbclid=…` on every shared link) | No canonical address, so one product could be kept under many addresses. Indexable pages now carry `<link rel="canonical">` without query or #part. Tested helper; React 19 checked to move the link into `<head>` (its own server renderer on a tiny page). **Not seen in the app in a browser** (dev servers stopped). Please check one product page's `<head>` after merging |

## Round 37

| Round | Check | Result |
|---|---|---|
| C | Change password and password managers | The form had no username, so a manager may not know which login to update. Added a hidden read-only one (your email), never sent. Type-checked only |

## Round 38

| Round | Check | Result |
|---|---|---|
| A | Search plurals ending in -es | "boxes", "watches", "glasses" missed "Box", "Watch", "Glass". Now handled (only endings that keep the shorter word inside the longer one) |

## Round 39

| Round | Check | Result |
|---|---|---|
| G | Sales report handler (Bangladesh calendar days, at most a year, sales = cash collected, refunds in the same period) | Correct. No task |

## Round 40

| Round | Check | Result |
|---|---|---|
| B | Return window edge (rule 3, 3 days) | Only "4 days later" was tested. Added: 1 hour before the end is accepted, 1 hour after is refused. Passed |
| B | Auto-cancel edge (rule 4, 48 hours) | Already tested (47 h kept, 49 h cancelled, and a 24-hour setting). No task |

## Round 41

| Round | Check | Result |
|---|---|---|
| H | `docs/deploy.md` and the new smoke check | It only shows the `make smoke` command. No change needed |
| G | Rule 3 (no business numbers in code) over this branch's additions | Only technical numbers (word length, swipe ratio, paisa to taka, refresh timing). Every business value (delivery charges, free-delivery amounts, limits, days, hours) comes from the API. No task |

## Round 42

| Round | Check | Result |
|---|---|---|
| G | Admin Blocked phones form | The phone box could be autofilled with the owner's own number (blocking it by mistake). Autofill off there. Type-checked |

## Round 43

| Round | Check | Result |
|---|---|---|
| D | Unsaved product or settings edits when the tab is reloaded or closed | Lost silently. Now the browser asks "Leave site?" while there are unsaved changes (also for an unsaved internal order note and a return being filled in). Clicking another admin link still leaves without asking (that needs react-router's data mode, a bigger change; not done). Type-checked |

## Round 44 and 45

| Round | Check | Result |
|---|---|---|
| D | Return form unsaved | Leave warning added (with the order note) |
| F | API caching of the public catalogue | Everything is `no-store`. A short edge cache would be faster but shows stock up to a minute old: question 3 above. Not changed |

## Round 46

| Round | Check | Result |
|---|---|---|
| G | Loose types in the web code (`any`, non-null `!`) | None, except the standard `getElementById('root')!` at start-up. No task |

## Log

| Time | Task | Result | Commit |
|---|---|---|---|
| 18:02 | Task list | Written | ed1b8f5 |
| 18:02 | 1: ignore `.playwright-mcp/` | Done | 38cb312 |
| 18:02 | 2: admin search boxes follow the URL | Done, web checks pass. Same pattern as the shop search page (`key` + read on submit) | bbb03f3 |
| 18:03 | 3: swipe product photos | Done, 5 new tests (102). In a browser at 390 px with touch events: left = next, right = previous, a 30 px move, a downward scroll and a mouse drag do nothing, stops at the last photo | 5867375 |
| 18:04 | 4: arrow keys on the photo row | Done. In a browser: Right, Right, End move and focus; Tab leaves the row to the option picker | 18c8b34 |
| 18:05 | 5: product structured data | Done, 6 new tests (108). In a browser: one script tag, prices and stock match the page | a94d288 |
| 18:07 | Round 1 B: stock line wording for restockable products | Done, 2 new tests (110). Seen in a browser: "Out of stock in size S" on the logo tee | b4fb4ca |
| 18:08 | Round 1 B: screen-reader label of empty options | Done. In a browser: tee "S, out of stock", card "Plastic key-ring, sold out" | d8e2433 |
| 18:08 | Round 1 E: admin photo address and successor limits | Done, web checks pass | 1cf1ea0 |
| 18:08 | Round 1 A, C, D, F, G, H | Checked, no task (round table above) | |
| 18:13 | Round 2 B: Go tests for business-rule refusals | Done, 7 tests, all pass | 3396e41 |
| 18:13 | Round 2 B: Go unit tests for every checkout box | Done, 3 tests | a64ad5a |
| 18:14 | Round 2 B: Go tests for the option, photo and stock forms | Done, 1 table test (19 cases) | 7fbc970 |
| 18:15 | Round 2 E: delivery area form tests | Done | deb9c31 |
| 18:17 | Round 2 G: refund message money text | Done, test pins the message | 7aed829 |
| 18:17 | Round 2 G: zero amounts in admin money boxes | Done, 1 new web test (111) | 0599f08 |
| 18:19 | Round 3 A: Copy for courier | Done, 4 new web tests (115) | a668aa5 |
| 18:19 | Round 3 H, B, G, C, E | Checked, no task | |
| 18:21 | Round 4 G: Track lookup race | Done; browser check before / after | 417dab4 |
| 18:22 | Round 4 A: Track prefilled from an unsaved order page | Done; browser: valid number filled in, a broken link starts empty | 4247ac3 |
| 18:23 | Round 4 H: admin guide | Done | 22dfdea |
| 18:24 | Round 5 B: Worker tests | Done, 3 new tests (118) | 4e858a3 |
| 18:27 | Round 5 G: cart unavailable wording, quote words | Done, 1 new Go test; seen in the cart | 096d914 |
| 18:28 | Round 5 G: stock race message | Done | 2d81d93 |
| 18:28 | Round 6 G: variants panel note | Done | 5f93c1f |
| 18:28 | Round 6 H: api.md | Done | cc9d393 |
| 18:29 | Round 6 G: a / an on the + button | Done, 1 new web test (119) | 12e0ca7 |
| 18:32 | Round 7 A: search every word, plurals | Done, 2 new Go tests; seen on the search page | 8dcbfae |
| 18:32 | Round 7: no-results hint | Done | bd61cc0 |
| 18:47 | Round 8 A: admin product search by words | Done, 1 new Go test; race detector clean | 7d4a1a5 |
| 18:47 | Round 9 C: gift autofill section | Done; attributes seen in a browser | a8b4de1 |
| 18:50 | Round 10 A: admin order search by words | Done, 2 new Go tests | 649a64c |
| 18:51 | Round 11 A: newer edition link on an archived product page | Done; browser | bbbf60e |
| 18:52 | Round 11 G: one NewerEdition component (archive page too) | Done; browser | 30ab8b8 |
| 18:54 | Round 12 A: dashboard auto-refresh, quiet refresh in useApi | Done; mechanism proved on the Shop page (temporary edit, undone) | 8ee54d3 |
| 18:55 | Round 12 A: orders list and badge auto-refresh | Done | ef688b6 |
| 18:57 | Round 13 F: auto-refresh pauses when idle | Done, 1 new web test (120); proved with a faked clock | 8f0a271 |
| 18:58 | Round 14 G: running-low option names | Done, 1 new Go test | d792e97 |
| 18:58 | Round 14 H: api.md example | Done | f9ff409 |
| 18:58 | Round 15 D: emptied orders page, quiet banner | Done | 6593d55 |
| 18:59 | Round 16 H: CLAUDE.md notes | Done | 0b0c0ec |
| 19:00 | Round 17 B: health test without a database | Done | f4b4938 |
| 19:01 | Round 18 G: full-cart reason | Done, 1 new web test (121); browser | 4b6350f |
| 19:02 | Round 19 C: cart control names | Done; browser | 8343123 |
| 19:04 | Round 20 E: settings warnings | Done, 3 new web tests (124) | 224f204 |
| 19:04 | Round 21 H: admin guide updates | Done | 30e3e03 |
| 19:04 | Round 21 H: admin guide wording | Done | 9d60f79 |
| 19:06 | Round 23 A: free delivery words | Done, 2 new web tests (126); browser with a changed answer | fb92c93 |
| 19:08 | Round 24 A: more-for-free-delivery hint | Done, 1 new web test (127); browser | a9dddb9 |
| 19:10 | Round 27 H: smoke check for search | Done; tried locally | e94788c |
| 19:11 | Round 29 D: search from a broken product link | Done, 1 new web test (128); browser | d638cb5 |
| 19:11 | Round 29 D: search from a mistyped collection link | Done; browser | 6fdae02 |
| 19:13 | Round 30 A: order news dot in the header | Done, 1 new web test (129); browser | 4fb8b44 |
| 19:15 | Round 30 F: news check at most every 10 minutes | Done, 1 new web test (130); browser | 4225e8b |
| 19:17 | Round 33 C: picker match count | Done, 1 new web test (131); browser | 760c055 |
| 19:17 | Round 34 H: README | Done | 3b1719d |
| 19:17 | Round 34 H: api.md statuses | Done | a8606bf |
| 22:32 | Round 35 B: reason limit test | Done | 5aae160 |
| 22:32 | Round 36 F: canonical link | Done, 1 new web test (132); not seen in a browser | efa4b7b |
| 22:33 | Round 37 C: username for password managers | Done | c1bf827 |
| 22:34 | Round 38 A: -es plurals in search | Done, tests extended | 3b9d583 |
| 22:35 | Round 40 B: return window edge test | Done | 28f00de |
| 22:36 | Round 42 G: no autofill on block phone | Done | bb8de7d |
| 22:37 | Round 43 D: leave warning on unsaved forms | Done | cbc3ba1 |

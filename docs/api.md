# DRAKON API

The Go server in `api/`. Every path starts with `/api` and every answer is JSON.
Run it with `cd api && make run` (http://localhost:8080). Through the website in dev, the same paths work on http://localhost:5173 (Vite forwards them).

Money is always **integer paisa** (৳1,250 = `125000`). Prices are never accepted from the browser.

## Errors

Every error has the same shape:

```json
{"error": {"code": "UPPER_SNAKE", "message": "A sentence you can show to the buyer."}}
```

Some errors add more:
- `fields`: one message per form field (`422` answers), e.g. `{"phone": "Enter an 11-digit mobile number…"}`
- `problems`: the cart items that stop an order (`409` answers), e.g. `[{"variantId": 10, "code": "NOT_ENOUGH_STOCK", "message": "Only 3 left."}]`

| Status | Codes |
|---|---|
| 400 | `BAD_JSON`, `UNKNOWN_FIELD`, `BAD_QUERY`, `EMPTY_CART`, `BAD_CART`, `CART_TOO_LARGE`, `BAD_TEXT` (a NUL character `\u0000` in any text: the database cannot store it) |
| 401 | `UNAUTHORIZED`, `INVALID_LOGIN` (admin) |
| 403 | `PHONE_BLOCKED`, `BAD_ORIGIN` (admin) |
| 404 | `NOT_FOUND`, `ORDER_NOT_FOUND` |
| 409 | `OUT_OF_STOCK`, `PURCHASE_LIMIT`, `UNAVAILABLE`, `CANNOT_CANCEL` |
| 413 | `BODY_TOO_LARGE` (bodies are limited to 1 MB) |
| 415 | `UNSUPPORTED_MEDIA_TYPE` (send `Content-Type: application/json`) |
| 422 | `VALIDATION`, `UNKNOWN_AREA`, `BAD_LOOKUP` |
| 429 | `TOO_MANY_TRIES` (per-IP rate limit, see below), with a `Retry-After: <seconds>` header |
| 500 | `INTERNAL` (details only in the server log, never in the answer) |
| 503 | `DATABASE_DOWN` |

Unknown JSON fields are refused (`UNKNOWN_FIELD`). That is how a `pricePaisa` sent by a browser is stopped.

### Rate limits (per IP address)

`POST /api/admin/login`, `POST /api/orders`, `POST /api/orders/track`, `POST /api/orders/statuses` and `POST /api/orders/cancel` count tries per IP address in a fixed window. The numbers are settings (Admin > Settings > "Too many tries"): `rate_<login|order|track|cancel>_tries` per `rate_<…>_minutes`. Defaults: login 4 per 15 min, orders 30 per 10 min, track 30 per 10 min, cancel 10 per 10 min. Over the limit:

```zsh
# HTTP/1.1 429 Too Many Requests
# Retry-After: 540
# {"error":{"code":"TOO_MANY_TRIES","message":"Too many tries. Please wait 9 minutes and try again."}}
```

A refused try never reaches the handler (a refused login does not count towards the account lockout). The IP is the direct connection address; `X-Forwarded-For` and friends are ignored unless `TRUSTED_PROXY=cloudflare` and the request carries the Worker's `PROXY_SECRET` (`docs/deploy.md`).

---

## Health

### `GET /api/health`
```zsh
curl -s localhost:8080/api/health
# {"database":"ok","status":"ok"}
```

### `POST /api/e` (visitor counter, answered by the Cloudflare Worker)

Never reaches the Go API. The shop pages send `{"t":"view","path","ref","src","s","nd","rv"}` when a page opens and
`{"t":"time","path","s","ms","sc"}` when it is left or hidden (`web/src/lib/analytics.ts`). The Worker
(`web/worker/events.ts`) checks the shape, drops bots and other sites, adds country, city and phone/tablet/desktop,
and writes one row to Workers Analytics Engine (dataset `drakon_events`). No IP, cookie or user agent is stored.
Always `204` with no body (`405` for anything but POST).

## Catalog

### `GET /api/categories`
```zsh
curl -s localhost:8080/api/categories
# {"categories":[{"slug":"playcards","name":"Playcards","image":"/img/cat-playcard.webp"}, ...]}
```

### `GET /api/products?category=&q=&limit=&offset=`
Products on sale (ACTIVE only). `category` = category slug. `q` searches the name and kind (any case, max 100 characters): every word must match, in any order ("dragon card"), plurals find the singular ("hoodies", "boxes"), at most 5 words count. `limit` 1–100 (default 24), `offset` 0–10000.
```zsh
curl -s 'localhost:8080/api/products?category=clothes'
curl -s 'localhost:8080/api/products?q=hoodie&limit=10&offset=0'
# {"products":[ Product, ... ], "total":1, "limit":10, "offset":0}
```

A **Product** looks like this:
```json
{
  "id": 2, "slug": "ember-night-hoodie-edition-02", "name": "Ember Night Hoodie · Edition 02",
  "categorySlug": "clothes", "kind": "Clothes", "variantKind": "Size",
  "isLimited": true, "editionSize": null, "status": "ACTIVE", "purchaseLimit": 2,
  "summary": "...", "story": ["paragraph", "paragraph"],
  "details": [{"term": "Material", "text": "..."}],
  "images": [{"src": "/img/p-hoodie02-front.webp", "thumb": "/img/t-p-hoodie02-front.webp", "name": "Front", "alt": "..."}],
  "variants": [{"id": 6, "sku": "HD02-S", "label": "S", "note": "", "pricePaisa": 245000, "currency": "BDT", "stock": 3, "imageIndex": null}],
  "soldOutAt": null, "successorSlug": null
}
```

A `COMING_SOON` product answers `pricePaisa: 0`: its planned price is only the owner's guess and shows in the admin alone.
`purchaseLimit: null` means "use `defaultPurchaseLimit` from the settings".

### `GET /api/products/featured`
"The current drop" (in `featured_order`) and the product under the home page hero (`hero`, from the setting `home_hero_product_slug`).
```zsh
curl -s localhost:8080/api/products/featured
# {"products":[ ... ], "hero": Product or null}
```

### `GET /api/products/{slug}`
Everything the product page shows, plus up to 4 `related` products on sale. A DRAFT product answers `404` like an unknown slug.
```zsh
curl -s localhost:8080/api/products/dragon-flame-card-edition-01
# {"product": Product, "related": [ Product, ... ]}
curl -s localhost:8080/api/products/nope
# {"error":{"code":"NOT_FOUND","message":"There is no product with this address."}}
```

### `GET /api/sold-out`
SOLD_OUT and ARCHIVED runs, the most recent first.
```zsh
curl -s localhost:8080/api/sold-out
# {"products":[ ... ]}
```

## Delivery and settings

### `GET /api/delivery/areas`
```zsh
curl -s localhost:8080/api/delivery/areas
```
```json
{
  "zones": [
    {"code": "INSIDE_DHAKA", "name": "Inside Dhaka", "chargePaisa": 6000, "freeOverPaisa": null, "currency": "BDT"},
    {"code": "OUTSIDE_DHAKA", "name": "Outside Dhaka", "chargePaisa": 10000, "freeOverPaisa": null, "currency": "BDT"}
  ],
  "districts": [
    {"name": "Bagerhat", "areas": [{"id": 65, "label": "Bagerhat", "hint": "", "zoneCode": "OUTSIDE_DHAKA",
      "suggestions": ["Bagerhat Sadar", "Chitalmari", "Fakirhat", "…"]}]},
    {"name": "Dhaka", "areas": [
      {"id": 1, "label": "Dhaka city", "hint": "Inside Dhaka zone", "zoneCode": "INSIDE_DHAKA",
       "suggestions": ["Adabor", "Airport", "Badda", "…"]},
      {"id": 52, "label": "Outside Dhaka city", "hint": "Savar, Keraniganj and others", "zoneCode": "OUTSIDE_DHAKA",
       "suggestions": ["Dhamrai", "Dohar", "Keraniganj", "Nawabganj", "Savar"]}
    ]}
  ],
  "freeDeliveryEnabled": false
}
```
A district with more than one area asks the buyer to choose. The `id` of the chosen area is the `deliveryAreaId` for the quote and the order. Ids are just numbers given by the database (on your PC Dhaka city happens to be `1`); always read them from this endpoint.

`suggestions` (A to Z) are the Area / Thana names the checkout offers for that area, from the `area_suggestions` table (migration 00010; sources in `docs/data-sources.md`): the district's upazilas, and for Dhaka the 50 DMP thanas (Dhaka city) or the 5 upazilas (Outside Dhaka city). They only help: the order's `area` stays free text. A row with `is_active = false` is not sent. Change them in Admin > Delivery.

### `GET /api/settings/public`
Only the numbers the website shows.
```zsh
curl -s localhost:8080/api/settings/public
# {"codConfirmHours":48,"courierNoteMaxChars":200,"currency":"BDT","defaultPurchaseLimit":5,
#  "giftNoteMaxChars":150,"lowStockThreshold":5,"returnDays":3}
```

## Customer accounts (Google sign-in)

Customers sign in with Google only (no passwords). The session is an
HttpOnly cookie `drakon_customer` (Path `/api`, `customer_session_days`).

### `GET /api/auth/google/start?next=/product/x`
A page visit, not a fetch: answers `303` to Google's sign-in page and sets a
10-minute `drakon_signin` cookie (state, PKCE verifier, nonce). `next` must be
a page of this site; anything else becomes `/`. Rate limited
(`rate_signin_*`). Sign-in off (no `GOOGLE_*` settings): `303 /signin?error=off`.

### `GET /api/auth/google/callback?code=&state=`
Google sends the browser here. Success: sets `drakon_customer` and answers
`303` to `next`. Failure: `303 /signin?error=<reason>`, reason one of
`off`, `cancelled`, `expired` (no or wrong flow cookie), `google`, `email`
(Google has not checked the email), `closed`, `taken` (the email belongs to
another Google account).

### `GET /api/me`
```
# {"customer":{"email":"rahim@example.com","name":"Rahim Uddin"},"signinOn":true}
# {"customer":null,"signinOn":false}     (a guest; signinOn = show the Google button)
```

### `POST /api/me/signout`
Needs an `Origin` from `ALLOWED_ORIGINS`. `204`, the cookie is cleared.

### `POST /api/me/hearts`
The website calls it once per page load while a customer is signed in. Body
`{"visitorKey":"<this browser's key>"}` (may be empty). The hearts this browser
gave as a guest move to the account; a guest heart for a product the account
already has is dropped, so a person counts once. Answers every heart of the
account, newest first (drafts and archived products left out):
```
# {"hearts":[{"slug":"dragon-flame-deck","name":"Dragon Flame Playcard Deck","status":"COMING_SOON","thumb":"/img/..."}]}
```
Needs an `Origin` from `ALLOWED_ORIGINS`. `401 SIGNED_OUT` for a guest.

While signed in, `POST /api/products/{slug}/interest` also marks the heart as
the account's (one per product, on any device), and `DELETE` takes it back on
every device.

## Checkout and orders (Cash on Delivery only)

### `POST /api/checkout/quote`
Prices a cart from the database. `deliveryAreaId` is optional (no area = no delivery and no total yet). Repeated variants are added together.
```zsh
curl -s -X POST localhost:8080/api/checkout/quote -H 'Content-Type: application/json' \
  -d '{"items":[{"variantId":1,"qty":2},{"variantId":10,"qty":1}],"deliveryAreaId":1}'
```
```json
{
  "items": [{"variantId": 1, "productId": 1, "productSlug": "dragon-flame-card-edition-01",
             "productName": "Dragon Flame Card · Edition 01", "variantName": "Hard paper",
             "thumb": "/img/t-c-df-paper.webp", "unitPricePaisa": 45000, "qty": 2,
             "lineTotalPaisa": 90000, "stock": 22, "maxQty": 2, "problem": null, "currency": "BDT"}],
  "problems": [],
  "subtotalPaisa": 430000,
  "delivery": {"areaId": 1, "district": "Dhaka", "areaLabel": "Dhaka city", "zoneCode": "INSIDE_DHAKA",
               "chargePaisa": 6000, "freeDelivery": false},
  "totalPaisa": 436000,
  "currency": "BDT"
}
```
Problem codes per item: `UNKNOWN_VARIANT` (not for sale; the website drops it quietly), `UNAVAILABLE` (sold out run), `OUT_OF_STOCK` (message "Sold out." for a limited run, "Out of stock." for one that restocks), `NOT_ENOUGH_STOCK`, `OVER_LIMIT` (more than the purchase limit for that product, all variants together).

### `POST /api/orders`
Places an order. Same rules as the website form. Phone may be typed as `+880 1712-345678`; it is stored as `01712345678`.
```zsh
curl -s -X POST localhost:8080/api/orders -H 'Content-Type: application/json' -d '{
  "items": [{"variantId": 13, "qty": 1}],
  "deliveryAreaId": 1,
  "name": "Test Buyer", "phone": "01700000001", "email": "",
  "area": "Mirpur 10", "address": "House 1, Road 2, Block C, near the mosque",
  "courierNote": "", "isGift": false, "giftName": "", "giftPhone": "", "giftNote": "", "hidePrices": false
}'
```
`201`:
```json
{"orderNumber": "DRK-7K3Q9P", "trackToken": "<secret, shown only now>", "order": OrderView}
```
The website also sends `Idempotency-Key: <32 random characters>`, one for each checkout page. The same key with the same details never makes a second order: the answer is the first order again, with a new `trackToken` (the old one stops working). A changed detail is a new order. Without the header it works as before; a key that is not 16 to 64 letters, digits, `-` or `_` gets `400 BAD_REQUEST_KEY`.

Refusals: `422 VALIDATION` (with `fields`), `422 UNKNOWN_AREA`, `403 PHONE_BLOCKED`, `409 OUT_OF_STOCK` / `PURCHASE_LIMIT` / `UNAVAILABLE` (with `problems`). On any refusal nothing is saved and no stock is taken.

An **OrderView** (no name, phone, email or address on purpose):
```json
{
  "orderNumber": "DRK-7K3Q9P", "status": "PENDING", "placedAt": "2026-10-16T02:25:08+06:00",
  "items": [{"productName": "Card Sleeves · Ember 100", "variantName": "Box of 100", "qty": 1,
             "unitPricePaisa": 35000, "lineTotalPaisa": 35000}],
  "subtotalPaisa": 35000, "deliveryPaisa": 6000, "totalPaisa": 41000, "currency": "BDT",
  "paymentMethod": "COD", "zoneCode": "INSIDE_DHAKA", "isGift": false,
  "timeline": [{"status": "PENDING", "at": "2026-10-16T02:25:08+06:00", "by": "CUSTOMER", "note": "Order placed"}],
  "canCancel": true, "cancelReason": null, "codConfirmHours": 48, "confirmBy": "2026-10-18T02:25:08+06:00",
  "courier": null, "returnUntil": null, "refundedPaisa": 0
}
```
`courier` is `{"name": "Steadfast", "trackingCode": "SF-4471029"}` once the order has shipped. `returnUntil` is set on a DELIVERED order: delivery time plus `return_days`. `refundedPaisa` is the sum of the refunds the admin recorded; the bKash / Nagad reference is never shown.

### `POST /api/orders/track`
Order number + phone, **or** order number + the saved token. Wrong number, wrong phone and wrong token all give the same `404 ORDER_NOT_FOUND`.
```zsh
curl -s -X POST localhost:8080/api/orders/track -H 'Content-Type: application/json' \
  -d '{"orderNumber":"DRK-7K3Q9P","phone":"01700000001"}'
curl -s -X POST localhost:8080/api/orders/track -H 'Content-Type: application/json' \
  -d '{"orderNumber":"DRK-7K3Q9P","token":"<trackToken>"}'
# {"order": OrderView}
```


### `POST /api/orders/statuses`

The status of the orders a browser remembers (at most 10), for the recent orders on the track page and for the "Track order" marker in the header (the website asks for that at most every 10 minutes per browser, because many phones share one IP). Only the secret token opens an order here, never a phone; an order that does not match is left out with no error. Counts in the same rate limit as track.

```zsh
curl -s -X POST localhost:8080/api/orders/statuses -H 'Content-Type: application/json' \
  -d '{"orders":[{"orderNumber":"DRK-7K3Q9P","token":"..."}]}'
```

Answer: `{"statuses":[{"orderNumber":"DRK-7K3Q9P","status":"SHIPPED"}]}`.

### `POST /api/orders/cancel`
Same lookup, plus an optional `reason` (max 200 letters). Only while PENDING or CONFIRMED (otherwise `409 CANNOT_CANCEL`). The stock goes back, and a SOLD_OUT product with stock again becomes ACTIVE.
```zsh
curl -s -X POST localhost:8080/api/orders/cancel -H 'Content-Type: application/json' \
  -d '{"orderNumber":"DRK-7K3Q9P","phone":"01700000001","reason":"Ordered the wrong size"}'
# {"order": OrderView with "status":"CANCELLED", "cancelReason":"Cancelled by the buyer: Ordered the wrong size"}
```

## Problems on the site (migration 00019)

### `POST /api/reports` ("Report a problem", rate limited: `rate_report_*`, default 5 per 60 min)
`topic` is one of `order`, `delivery`, `product`, `website`, `other`; `message` 5–1000 letters; `page` (a path like `/track`, optional) and `contact` (email or phone, optional, max 120).
```zsh
curl -s -X POST localhost:8080/api/reports -H 'Content-Type: application/json' \
  -d '{"topic":"delivery","message":"My parcel did not come","page":"/track"}'
# 201 {"ok":true}     422 VALIDATION with "fields" for a bad form
```

### `POST /api/errors` (browser crash, rate limited: `rate_error_*`, default 30 per 10 min)
Sent by `web/src/lib/errorReport.ts`. `{"message":"TypeError: …","page":"/cart"}` → `204`. The server counts each (day, page, message) once and raises `hits`; `/admin/...` pages are stored as `/admin`; emails and 6+ digit numbers become `[email]` / `[number]`. API 500s and panics are counted the same way with `source = 'api'` and the route pattern as the place.

### `GET /api/admin/problems?status=NEW|SEEN|DONE` (admin; empty = every report not DONE)
`{"days":7,"health":{"databaseMs":12,...},"errors":[{"source","place","message","hits","days","firstSeen","lastSeen"}],"errorDays":[{"date","web","api"}],"reports":[CustomerReport],"reportCounts":{"NEW":2,"SEEN":0,"DONE":1},"topicCounts":{"order":1}}`

### `PUT /api/admin/reports/{id}` (admin) `{"status":"DONE","adminNote":"Sent the right size"}` → `{"report": CustomerReport}`

## Comments and reviews (migration 00024)

Anyone can write one on a product page, without an account. It is saved as `PENDING` and stays invisible until the owner makes it `PUBLISHED` in Admin > Reviews. `HIDDEN` takes it away again. Nothing is deleted, and the text cannot be edited. No email, phone or IP address is stored.

### `GET /api/products/{slug}/reviews` (public, only `PUBLISHED`, newest 100)
`{"reviews":[{"id","name","rating","message","createdAt"}],"total":2,"rated":1,"average":5}`. `rating` is `null` for a comment without stars; `average` counts only the ones with stars. A draft product is a 404.

### `POST /api/products/{slug}/reviews` (rate limited: `rate_review_*`, default 5 per 60 min)
`name` 1–60 letters, `message` 3–1000, `rating` 1–5 or `null`. Stars on a `COMING_SOON` product are refused (nobody has it yet).
```zsh
curl -s -X POST localhost:8080/api/products/dragon-flame-card-edition-01/reviews -H 'Content-Type: application/json' \
  -d '{"name":"Rahim","message":"Love the back design","rating":5}'
# 201 {"ok":true}     422 VALIDATION with "fields" for a bad form     429 TOO_MANY_TRIES
```

### `GET /api/admin/reviews?status=PENDING|PUBLISHED|HIDDEN` (admin; empty = `PENDING`)
`{"reviews":[{"id","name","rating","message","status","createdAt","productName","productSlug"}],"counts":{"PENDING":1,"PUBLISHED":4,"HIDDEN":0}}`. `GET /api/admin/today` also has `reviewsWaiting`.

### `PUT /api/admin/reviews/{id}` (admin) `{"status":"PUBLISHED"}` or `"HIDDEN"` → `{"ok":true}`

## AI Advisor (admin, `internal/httpapi/agent.go`, migration 00020)

The Advisor only reads. Go builds a short "site snapshot" (visits, coming-soon race, orders, problems, plus plain-English findings) and sends it with the question to an OpenAI-compatible model (default: Cloudflare Workers AI free tier, env `AI_API_TOKEN` + `AI_ACCOUNT_ID`, see `docs/deploy.md`). The model may call read-only tools: `get_visits`, `get_sales`, `get_problems`, `get_low_stock`, `get_shop_rules`. Customer contacts are never sent. Settings: `agent_enabled`, `agent_model`, `agent_deep_model`, `agent_daily_runs`.

### `GET /api/admin/agent`
`{"configured":true,"enabled":true,"model":"@cf/zai-org/glm-4.7-flash","deepModel":"@cf/openai/gpt-oss-120b","usedToday":3,"dailyLimit":20,"tokensToday":9000,"chats":[{"conversationId","question","kind","createdAt"}]}` (`configured` = the server has an AI key.)

### `GET /api/admin/agent/chats/{id}` → `{"runs":[AgentRun]}` (oldest first)

### `POST /api/admin/agent/ask` `{"conversationId":"<uuid>","question":"How is the shop doing?","deep":false}` → `{"run": AgentRun}`
`AgentRun = {"id","conversationId","kind","deep","model","question","answer","toolsUsed":["get_sales"],"status":"OK|FAILED|LIMIT","error","promptTokens","completionTokens","ms","createdAt"}`. Can take up to about 90 s. Refusals: `422 VALIDATION` (question 1–2000 chars, conversationId 8–64 of `A-Za-z0-9-`), `409 AGENT_NOT_SET_UP` (no key on the server), `409 AGENT_OFF`, `409 AGENT_NO_MODEL`. When today's `agent_daily_runs` are used, or the free AI allowance is used up, the answer is `200` with `status: "LIMIT"` and a reason in `error` (LIMIT runs do not count toward the daily number).

### Daily brief (migration 00021)
Step 7 of the background sweep: once a Bangladesh day, after `agent_brief_hour` (default 8), when the Advisor is set up and on and today's questions are not used up, it writes a brief (`agent_runs.kind = 'brief'`, chat id `brief-YYYY-MM-DD`). Its numbered "What to do next" lines become `agent_suggestions`. A failed brief is tried once more in a later sweep. The next brief is told which suggestions were done or ignored.

### `GET /api/admin/agent/brief`
`{"brief": AgentRun|null, "suggestions": [AgentSuggestion], "briefHour": 8, "blocked": ""}` (`brief` = today's newest OK brief; `suggestions` = open ones, newest first; `blocked` = why no brief can be written now).

### `POST /api/admin/agent/brief` → same as GET plus `"status"`, `"error"` of the new run. Writes a brief now (counts as one question). `409 AGENT_BLOCKED` with the reason.

### `PUT /api/admin/agent/suggestions/{id}` `{"status":"DONE"|"IGNORED"|"NEW"}` → `{"suggestion": AgentSuggestion}`
`AgentSuggestion = {"id","runId","position","text","status","decidedAt","createdAt","action","actionRanAt"}`. With `"ran": true` the status becomes DONE and `actionRanAt` is set (the web sends this right after running the action).

### One-tap actions (migration 00022)
While writing a brief the model may call `propose_action` (step, kind + arguments). The server checks it and stores `action = {"kind","label","method","path","body"}` on that step's suggestion. Kinds: `set_interest_goal` (Coming soon product, 1–100000) → `PUT /products/{id}/interest-goal`; `update_report` (SEEN/DONE, keeps the note) → `PUT /reports/{id}`; `change_setting` (any rule except `login_*`, `rate_*`, `agent_*`, value checked by its rule) → `PUT /settings` (asks for the password again); `open_page` (a fixed list of admin pages) → `method: "GO"`, a link. The web shows the label as a button, asks "Yes, do it", sends the stored request through that normal admin route (`web/src/admin/core/actionPath.ts` allows only these paths), then `PUT /agent/suggestions/{id}` with `ran: true`. Nothing runs by itself.

## Background sweep (no endpoint)

Runs when the server starts and every 10 minutes:
- PENDING orders older than `cod_confirm_hours` → CANCELLED by SYSTEM, stock back.
- SOLD_OUT products older than `archive_after_days` → ARCHIVED.

## Admin API (`/api/admin/...`)

Only for the Owner. Never linked from the shop.

**Rules for every admin request**
- A **session cookie** (`drakon_admin`, HttpOnly, Secure, SameSite=Lax, Path=/api/admin) is needed for everything except login. No cookie, a wrong one or an expired one → `401 UNAUTHORIZED`. A session ends after 12 hours without use, and 7 days after login at the latest.
- Every change (POST, PUT, PATCH, DELETE) needs an **`Origin`** header from `ALLOWED_ORIGINS` (dev: `http://localhost:5173`). Otherwise → `403 BAD_ORIGIN`. Browsers send it by themselves; curl needs `-H 'Origin: …'`.
- Answers carry `Cache-Control: no-store` and `X-Robots-Tag: noindex`.
- These answers contain personal data (name, phone, address). The server never writes them to its log.

**Admin error codes** (same shape as above): `401 UNAUTHORIZED`, `401 INVALID_LOGIN`, `403 BAD_ORIGIN`, `404 ORDER_NOT_FOUND`, `404 NOT_FOUND`, `409 BAD_TRANSITION`, `409 NOT_DRAFT`, `409 CANNOT_PUBLISH`, `409 PRICES_CHANGED`, `409 PRICE_LOCKED`, `409 LOCKED`, `409 NOT_LIVE`, `409 STOCK_BELOW_ZERO`, `409 LIMITED_NO_RESTOCK`, `409 NOT_SOLD_OUT`, `409 NOT_ARCHIVED`, `409 ARCHIVED`, `409 LAST_PHOTO`, `409 ZONE_IN_USE`, `409 NOT_DELIVERED`, `409 RETURN_WINDOW_OVER`, `409 TOO_MANY_PIECES`, `409 REFUND_TOO_HIGH`, `409 NOT_PAID`, `422 VALIDATION` (with `fields`).

Set these once in your terminal for the examples (`-c` saves the cookie into the jar file, `-b` sends it):
```zsh
J=/tmp/drakon-jar                       # cookie jar file
O='Origin: http://localhost:5173'       # the allowed origin in dev
H='Content-Type: application/json'
A=localhost:8080/api/admin
```

### Login

#### `POST /api/admin/login`
```zsh
PW=$(grep '^DEV_ADMIN_PASSWORD=' ../.env | cut -d= -f2-)    # run from api/
curl -s -c $J -H "$O" -H "$H" -d "{\"email\":\"owner@drakon.local\",\"password\":\"$PW\"}" $A/login
unset PW
# {"admin":{"id":1,"email":"owner@drakon.local","role":"OWNER"}}   + Set-Cookie: drakon_admin=...
```
A wrong email, a wrong password and a paused account all answer the same `401 INVALID_LOGIN` ("Wrong email or password. After 5 wrong tries in a row, login pauses for 15 minutes."). The numbers are the settings `login_max_failures` and `login_lockout_minutes`. Before the password is checked, the per-IP limit counts the try (`rate_login_tries` per `rate_login_minutes`, see Rate limits): over it, `429 TOO_MANY_TRIES`, and the try does not count towards the lockout.

#### `GET /api/admin/me` · `POST /api/admin/logout`
```zsh
curl -s $A/me                            # {"error":{"code":"UNAUTHORIZED","message":"Please log in."}}
curl -s -b $J $A/me                      # {"admin":{"id":1,"email":"owner@drakon.local","role":"OWNER"}}
curl -s -b $J -c $J -X POST -H "$O" $A/logout   # {"ok":true}  (the session row is deleted)
curl -s -b $J -X POST -H 'Origin: https://evil.example' $A/logout   # 403 BAD_ORIGIN
```

#### `POST /api/admin/password`
The Owner changes their own password. `newPassword` follows the same rules as `make reset-password` (at least 12 characters, at most 72 bytes, not the email, no spaces at the ends) and must differ from the current one. A wrong `currentPassword` is a `422` with `fields.currentPassword`, and tries count per IP with the login numbers (`429 TOO_MANY_TRIES`). This browser stays logged in; every other one is logged out. Forgotten the password? Use `make reset-password` in a terminal.
```zsh
curl -s -b $J -H "$O" -H "$H" -d '{"currentPassword":"…","newPassword":"…"}' $A/password   # {"ok":true}
```

#### Security: `GET /api/admin/security` · `GET|POST /api/admin/confirm` · `POST /api/admin/sessions/logout-others`
```zsh
curl -s -b $J $A/security
# {"sessions":[{"id":3,"current":true,"createdAt":"…","lastSeenAt":"…","expiresAt":"…","ip":"203.0.113.4","userAgent":"Mozilla/5.0 …"}],
#  "logins":[{"at":"…","kind":"LOGIN","emailTried":"","ip":"…","userAgent":"…"}],"confirmedUntil":"…"}
curl -s -b $J $A/confirm                                                 # {"confirmedUntil":null}
curl -s -b $J -H "$O" -H "$H" -d '{"password":"…"}' $A/confirm           # {"confirmedUntil":"…"} (10 minutes)
curl -s -b $J -X POST -H "$O" $A/sessions/logout-others                  # the security answer again, one session left
```
- Every login try is written to `admin_login_events` (migration 00017): `LOGIN`, `WRONG_PASSWORD`, `LOCKED`, `UNKNOWN_EMAIL` (with the email typed), `CONFIRM_FAILED`, `LOGOUT_OTHERS`, with the IP and the browser. The page shows the newest 100; the sweep deletes rows older than 90 days.
- **Risky routes** (`needsConfirm` in `admin_routes.go`): the interest CSV, price fix, reactivate, `PUT /settings`, unblock a phone, log out other devices, the 2-step login changes. They answer `403 CONFIRM_PASSWORD` unless the password was typed in this session within 10 minutes (a login counts). The web shows a password box, posts `/confirm`, and sends the request again. A wrong password: `422` with `fields.password`, counted per IP like the login.

#### 2-step login: `POST /api/admin/login/code` · `GET /api/admin/two-step` · `POST /api/admin/two-step/{setup,enable,disable,backup-codes}`
```zsh
# With 2-step on, the password step answers {"needsCode":true} and a cookie that opens nothing yet (5 minutes).
curl -s -c $J -b $J -H "$O" -H "$H" -d '{"email":"…","password":"…"}' $A/login       # {"needsCode":true}
curl -s -c $J -b $J -H "$O" -H "$H" -d '{"code":"123456"}' $A/login/code             # {"admin":{…}} (a new session cookie)
curl -s -b $J $A/two-step                         # {"twoStep":{"on":true,"onSince":"…","backupLeft":10},"available":true}
curl -s -b $J -X POST -H "$O" $A/two-step/setup   # {"secret":"ABCD EFGH …","uri":"otpauth://totp/DRAKON:…","qr":"data:image/png;base64,…"}
curl -s -b $J -H "$O" -H "$H" -d '{"code":"123456"}' $A/two-step/enable    # {"backupCodes":["abcde-12345", …10]}
curl -s -b $J -H "$O" -H "$H" -d '{"code":"123456"}' $A/two-step/disable   # the GET answer again, on:false
curl -s -b $J -X POST -H "$O" $A/two-step/backup-codes                     # 10 new codes; the old ones stop working
```
- `/login/code` takes the app code (30-second steps, one step early or late is fine, the same code never twice) or a backup code (`abcde-12345`, once each). A wrong code: `422` with `fields.code`, counted with wrong passwords for the lockout. No half-login cookie, or older than 5 minutes: `401 LOGIN_AGAIN`.
- The four POSTs are risky routes (password again within 10 minutes). Without `TOTP_KEY` on the server: `available:false`, and setup/enable/disable answer `503 TWO_STEP_KEY`.
- Turning it on logs out the other browsers. New login kinds: `CODE_WRONG`, `BACKUP_CODE_USED`, `TWO_STEP_ON`, `TWO_STEP_OFF`.
- Lost phone and codes: `make reset-2fa EMAIL=…` (in `api/`, against the database).

### Orders

The auto-cancel sweep runs before every order read or change, so an order past `cod_confirm_hours` is already CANCELLED when you see it.

#### `GET /api/admin/dashboard`
```zsh
curl -s -b $J $A/dashboard
# {"counts":{"CANCELLED":1,"CONFIRMED":0,"DELIVERED":0,"PENDING":2,"SHIPPED":0},
#  "placedToday":{"orders":2,"totalPaisa":82000},"deliveredToday":{"orders":0,"totalPaisa":0},
#  "deliveredLast7Days":{"orders":0,"totalPaisa":0},"currency":"BDT"}
```
"Today" starts at midnight Bangladesh time. Sales = DELIVERED orders, by their delivery time.
The admin menu badge uses it.

#### `GET /api/admin/today` (the Today inbox)
```zsh
curl -s -b $J $A/today
# {"numbers":{...the dashboard above...},"firstCancelsAt":"2026-12-13T19:00:00Z","codConfirmHours":48,
#  "goalsReached":[{"id":3,"name":"Metal keyring","interested":104,"goal":100}],"comingSoon":3,
#  "lowStock":{"variants":[...as /products/low-stock...],"threshold":5},
#  "milestones":[{"productId":3,"name":"Flame keyring","slug":"flame-keyring","goal":100,
#                 "percent":50,"interested":51,"reachedAt":"2026-12-13T04:00:00Z"}]}
```
One request for the admin home page. `firstCancelsAt` is when the oldest PENDING order cancels itself (`null` when none). The web turns these facts into the inbox lines (`web/src/admin/modules/today/inbox.ts`).

`milestones`: Coming soon products that passed 25/50/75/100 % of their interest goal in the last 14 days, newest
first; one line per product and sweep run (the highest percent). The hourly sweep writes them to
`interest_milestones` (migration 00015), once per product, goal and percent.

#### `GET /api/admin/insights?days=7|30|90`
The Business page. Visits come from `daily_stats` (copied hourly from Cloudflare Analytics Engine by the sweep,
`api/internal/visits`); the interest board comes from `product_interests`. The period ends today (Bangladesh day).
`configured` is false when `ANALYTICS_*` is not set on the API. `ratePct` is null under 30 product page views.
Other `days`: `400 BAD_QUERY`.
```zsh
curl -s -b $J "$A/insights?days=7"
# {"configured":true,"updatedAt":"2026-12-12T13:05:00Z","from":"2026-12-06","to":"2026-12-12",
#  "days":[{"date":"2026-12-06","views":40,"visitors":18,"avgTimeMs":90000}, ...],
#  "totals":{"views":497,"visitors":215,"avgTimeMs":83000,"avgScroll":57},"previous":{...},
#  "pages":[{"key":"/","views":210,"visitors":0,"avgTimeMs":40000}],"sources":[{"key":"whatsapp",...}],
#  "devices":[...],"cities":[...],
#  "board":[{"id":3,"name":"…","slug":"…","status":"COMING_SOON","goal":100,"interested":65,"last7":35,
#            "perDay":5,"daysToGoal":7,"views":140,"ratePct":10}]}
```

#### `GET /api/admin/speed`
How fast the first page of a visit showed on visitors' own devices, last 7 days, asked live from Cloudflare
Analytics Engine (`speed` events from `web/src/features/analytics/tracker.ts`, stored by the Worker). `lcpMs` and
`shift` (layout shift x 1000) are what 3 of 4 visits got at most; `goodPct` = visits with LCP within 2.5 s.
`configured` false: no `ANALYTICS_*` on the API. Cloudflare failing gives `error`, not a 500.
```zsh
curl -s -b $J "$A/speed"
# {"configured":true,"days":7,"error":"","devices":[{"device":"phone","visits":40,"lcpMs":3120,"shift":80,"goodPct":55}]}
```

#### `GET /api/admin/funnel?days=7|30|90`
From a visit to a heart to a friend's heart (Business page, "From visit to heart"). `visitors` and `productViews`
come from `daily_stats`, `hearts` (steps and per product) from `product_interests` (the real list). `shares`,
`friendVisits`, `friendHearts` and hearts per source are asked live from Cloudflare (same events as `/shares`; a heart
belongs to the last site or `?src=` tag of its visit): `null` when Analytics is not set up or Cloudflare failed
(then `error` says so). `ratePct` is null under 30 views / visitors. Other `days`: `400 BAD_QUERY`.
```zsh
curl -s -b $J "$A/funnel?days=30"
# {"configured":true,"from":"2026-11-27","to":"2026-12-26","error":"",
#  "steps":{"visitors":215,"productViews":140,"hearts":12,"shares":6,"friendVisits":9,"friendHearts":2},
#  "products":[{"slug":"glow-panda","name":"Glow Panda","views":90,"hearts":8,"ratePct":8.9,"shares":5,"friendHearts":2}],
#  "sources":[{"key":"whatsapp","visitors":80,"hearts":5,"ratePct":6.3}]}
```

#### `GET /api/admin/shares`
The share loop, last 30 days, asked live from Cloudflare Analytics Engine. Product pages share links with
`?src=share-wa|share-apps|share-copy` (never who shared). Per product: `shares` (buttons tapped, split in `by`),
`visits` (opened from a shared link), `hearts` (filled by those visitors, any page of their visit) and `heartsAll`
(all hearts on the website). Same `configured` / `error` rules as `/speed`.
```zsh
curl -s -b $J "$A/shares"
# {"configured":true,"days":30,"error":"","totals":{...},
#  "products":[{"slug":"glow-panda","name":"Glow Panda","shares":6,"by":{"whatsapp":5,"apps":0,"copy":1},
#               "visits":4,"hearts":2,"heartsAll":5}]}
```

#### `GET /api/admin/reports/summary?from=&to=`
The simple sales numbers. `from` and `to` are Bangladesh calendar days like `2026-11-01`, both included, at most 366 days; no dates = the last 30 days. Bad dates: `400 BAD_QUERY`.
```zsh
curl -s -b $J "$A/reports/summary?from=2026-11-01&to=2026-11-30"
# {"from":"2026-11-01","to":"2026-11-30","delivered":{"orders":2,"totalPaisa":82000},"deliveryPaisa":12000,
#  "goodsPaisa":70000,"refunds":{"orders":1,"totalPaisa":5000},"netPaisa":77000,
#  "placed":{"orders":3,"totalPaisa":123000},"cancelled":{"orders":1,"totalPaisa":41000},
#  "days":[{"date":"2026-11-02","orders":1,"totalPaisa":41000}],
#  "topProducts":[{"productId":3,"name":"…","qty":3,"totalPaisa":70000}],"currency":"BDT"}
```
Sales = DELIVERED orders, by delivery time. Refunds count on the day they were recorded, so `netPaisa` can include a refund of an older sale. `placed` counts every order placed in the period, also ones cancelled later. `topProducts` has at most 10 rows, without delivery, and does not take returned pieces away.

#### `GET /api/admin/orders?status=&q=&limit=&offset=`
Newest first. `status` = PENDING / CONFIRMED / SHIPPED / DELIVERED / CANCELLED. `q` finds the order number, the buyer's name or the phone (any format). A phone typed with spaces is one search; other text is split into words that must all match ("nusrat 01712"). `limit` 1–100 (default 50).
```zsh
curl -s -b $J "$A/orders?status=PENDING"
curl -s -b $J "$A/orders?q=01712"
# {"orders":[{"orderNumber":"DRK-7K3Q9P","status":"PENDING","name":"…","phone":"01712345678","district":"Dhaka",
#   "districtArea":"Dhaka city","zoneCode":"INSIDE_DHAKA","itemCount":1,"totalPaisa":41000,"currency":"BDT",
#   "placedAt":"…","cancelsAt":"…"}], "total":1, "limit":50, "offset":0}
```

#### `GET /api/admin/orders/call-list`
PENDING orders, the oldest first, with the time left before the automatic cancel.
```zsh
curl -s -b $J $A/orders/call-list
# {"orders":[{"orderNumber":"DRK-7K3Q9P","name":"…","phone":"…","totalPaisa":41000,"placedAt":"…",
#   "cancelsAt":"…","minutesLeft":2861, …}], "codConfirmHours":48}
```

#### `GET /api/admin/orders/{number}`
Everything: `customer` (name, phone, email), `delivery` (district, area, address, courier note, zone), `gift`, `courier`, `items` (with `id`, SKU, photo, `returnedQty`), totals, `payments`, `timeline` (who: CUSTOMER / ADMIN with `adminEmail` / SYSTEM), `nextMoves`, `cancelsAt`, `adminNote`, `phoneHistory` (the phone's other orders by status), `phoneBlocked`, `returnUntil`, `refundedPaisa`; plus `returns`.
```zsh
curl -s -b $J $A/orders/DRK-7K3Q9P
# {"order":{…}, "returns":[]}
```

#### `POST /api/admin/orders/{number}/status`
`{to, reason, courierName, trackingCode}`. Allowed moves only:

| From | To |
|---|---|
| PENDING | CONFIRMED, CANCELLED |
| CONFIRMED | SHIPPED (`courierName` + `trackingCode` required), CANCELLED |
| SHIPPED | DELIVERED (the COD payment becomes COLLECTED), CANCELLED |

Every cancel needs a `reason`, puts the stock back (`inventory_movements` CANCEL), makes a SOLD_OUT product with stock again ACTIVE, and turns a PENDING COD payment into `VOID` (nothing to collect; COLLECTED and REFUNDED never change). The buyer's cancel and the auto-cancel sweep do the same. Each move is one transaction with a history row that keeps the admin id. Anything else → `409 BAD_TRANSITION`. Answers like `GET /orders/{number}`.
```zsh
curl -s -b $J -H "$O" -H "$H" -d '{"to":"CONFIRMED"}' $A/orders/DRK-7K3Q9P/status
curl -s -b $J -H "$O" -H "$H" -d '{"to":"SHIPPED","courierName":"Steadfast","trackingCode":"SF-4471029"}' $A/orders/DRK-7K3Q9P/status
curl -s -b $J -H "$O" -H "$H" -d '{"to":"DELIVERED"}' $A/orders/DRK-7K3Q9P/status
curl -s -b $J -H "$O" -H "$H" -d '{"to":"CANCELLED","reason":"Customer did not answer 3 calls"}' $A/orders/DRK-AB23CD/status
```

#### `PUT /api/admin/orders/{number}/note`
The internal note (max 2,000 letters). The buyer never sees it.
```zsh
curl -s -b $J -X PUT -H "$O" -H "$H" -d '{"note":"Wants evening delivery"}' $A/orders/DRK-7K3Q9P/note
```

#### `POST /api/admin/orders/{number}/returns`
Only DELIVERED orders, within `return_days` after delivery.
```zsh
curl -s -b $J -H "$O" -H "$H" -d '{
  "reasonType":"COMPANY_FAULT", "note":"Arrived with a torn seam", "deliveryPaidBy":"COMPANY",
  "conditionChecked":false, "refundPaisa":245000, "refundMethod":"BKASH", "refundRef":"BK8XQ2P1",
  "items":[{"orderItemId":12,"qty":1,"resellable":false}]
}' $A/orders/DRK-7K3Q9P/returns
```
- `reasonType`: `COMPANY_FAULT` (then `deliveryPaidBy` must be `COMPANY`) or `OTHER` (then `conditionChecked` must be true: unused, tags on, seal not opened).
- `items`: order line ids from `GET /orders/{number}` (`items[].id`); never more than bought minus earlier returns (`409 TOO_MANY_PIECES`).
- `refundPaisa`: all refunds together never more than the money collected (`409 REFUND_TOO_HIGH`). With a refund, `refundMethod` is `BKASH`, `NAGAD` or `CASH`; bKash and Nagad need `refundRef`.
- `resellable: true` → the pieces go back to stock (`inventory_movements` RETURN). Fully refunded → the payment becomes REFUNDED.

### Blocked phones

```zsh
curl -s -b $J $A/blocked-phones
# {"phones":[{"phone":"01712345678","reason":"Refused 3 orders","blockedAt":"…","blockedBy":"owner@drakon.local"}]}
curl -s -b $J -H "$O" -H "$H" -d '{"phone":"01712345678","reason":"Refused 3 orders"}' $A/blocked-phones
curl -s -b $J -H "$O" -H "$H" -d '{"phone":"01712345678"}' $A/blocked-phones/unblock
```
Unblocking is a POST with the phone in the body (not in the URL), so the phone never lands in a log.

### Customers (read only)

```zsh
curl -s -b $J $A/customers
# {"total":1,"recent":1,"recentDays":30,"customers":[{"email":"rahim@example.com","name":"Rahim Uddin",
#   "createdAt":"…","lastSigninAt":"…","closed":false,"hearts":2}]}
```
Customer accounts (Sign in with Google), newest first, at most 200. `total` and `recent` (signed in within `recentDays`) count open accounts only. Nothing here changes an account.

### Products

There is **no DELETE** for products or variants. New products are always DRAFT.

#### `GET /api/admin/products?status=&category=&q=`
Any status. `status` = DRAFT / ACTIVE / SOLD_OUT / ARCHIVED, `category` = category slug, `q` = name or SKU; every word must match one of them, in any order ("flame df01-metal").
```zsh
curl -s -b $J "$A/products?status=ACTIVE&category=clothes"
# {"products":[{"id":2,"slug":"…","name":"…","status":"ACTIVE","isLimited":true,"categoryName":"Clothes",
#   "thumb":"/img/…","variantCount":4,"emptyVariants":1,"totalStock":13,"minPricePaisa":245000,
#   "maxPricePaisa":245000, …}], "counts":{"ACTIVE":7,"ARCHIVED":3,"DRAFT":0,"SOLD_OUT":0}}
```

#### `GET /api/admin/products/{id}/stock-book?offset=`
Older rows of the stock book, 30 at a time, newest first. The product itself holds the newest 30, so the first call uses `offset=30`. Fewer rows than `pageSize` means this was the last page. `offset` out of range: 400. Unknown product: 404.
```zsh
curl -s -b $J "$A/products/1/stock-book?offset=30"
# {"movements":[{"variantId":1,"sku":"DF01-PAPER","change":-1,"reason":"ORDER", …}],"pageSize":30}
```

#### `GET /api/admin/products/low-stock`
Options on sale with `low_stock_threshold` or fewer pieces, the emptiest first, at most 20. An empty option of a limited run is left out: it is never restocked.
```zsh
curl -s -b $J $A/products/low-stock
# {"threshold":5,"variants":[{"variantId":14,"productId":7,"productName":"…","label":"M","name":"Size M","sku":"TEE-M","stock":0,"isLimited":false}]}
```

#### `POST /api/admin/products` · `GET /api/admin/products/{id}` · `PUT /api/admin/products/{id}`
The product form (prices are in the variants):
```zsh
curl -s -b $J -H "$O" -H "$H" -d '{
  "name":"Founders Playcard Deck · II", "slug":"", "categorySlug":"playcards", "kind":"Collectible card",
  "variantKind":"Finish", "isLimited":true, "editionSize":200, "purchaseLimit":2,
  "summary":"The second Founders deck.", "story":["First paragraph.","Second paragraph."],
  "details":[{"term":"Cards","text":"54 cards, 330 gsm"}], "successorSlug":null, "featuredOrder":null
}' $A/products
# 201 {"product":{"id":11,"slug":"founders-playcard-deck-ii","status":"DRAFT", …, "images":[], "variants":[],
#      "events":[], "movements":[], "publishProblems":["Add at least one photo.","Add at least one active variant with a price."]}}
curl -s -b $J $A/products/11
curl -s -b $J -X PUT -H "$O" -H "$H" -d '{ …the same fields… }' $A/products/11
```
Empty `slug` = made from the name. `purchaseLimit` 1–50 or null (the default setting). Once a product has left DRAFT, `slug`, `isLimited` and `editionSize` are locked (`409 LOCKED`).

#### Variants: `POST /api/admin/products/{id}/variants` · `PUT /api/admin/variants/{id}`
```zsh
curl -s -b $J -H "$O" -H "$H" -d '{"sku":"FPD2-STD","label":"Standard","note":"","pricePaisa":160000,"imageIndex":null,"sortOrder":0}' $A/products/11/variants
curl -s -b $J -X PUT -H "$O" -H "$H" -d '{"sku":"FPD2-STD","label":"Standard","note":"","pricePaisa":160000,"imageIndex":0,"sortOrder":0,"isActive":false}' $A/variants/31
```
A new variant has stock 0. `pricePaisa` and `sku` change only while the product is a DRAFT (`409 PRICE_LOCKED` / `LOCKED`). `isActive: false` hides it from the shop (left out = unchanged).
- A new variant on a product that is no longer a DRAFT needs a `reason` (5–300 letters, else `422` with `fields.reason`) and leaves a `PRICE_FIX` record with no old price and the new price:
  `-d '{"sku":"SLV-50","label":"Box of 50","note":"","pricePaisa":20000,"imageIndex":null,"sortOrder":1,"reason":"A smaller box for new players"}'`
- Turning a variant off or on re-checks the product: a limited ACTIVE product with nothing left on sale becomes SOLD_OUT, and a SOLD_OUT product with stock on sale again becomes ACTIVE (both recorded with the admin id).

#### Stock: `POST /api/admin/variants/{id}/stock`
```zsh
curl -s -b $J -H "$O" -H "$H" -d '{"change":150,"reason":"RESTOCK","note":"150 decks from the printer"}' $A/variants/31/stock
curl -s -b $J -H "$O" -H "$H" -d '{"change":-2,"reason":"ADJUST","note":"Two arrived broken"}' $A/variants/31/stock
```
A note is required; RESTOCK must add. Never below 0 (`409 STOCK_BELOW_ZERO`). A limited product that is SOLD_OUT or ARCHIVED never gets new pieces (`409 LIMITED_NO_RESTOCK`). Every change writes `inventory_movements` with the admin id.

#### Owner price fix: `POST /api/admin/variants/{id}/price-fix`
Only on an ACTIVE product, with a reason. Records PRICE_FIX with the old and new price. Placed orders keep their price.
```zsh
curl -s -b $J -H "$O" -H "$H" -d '{"pricePaisa":165000,"reason":"The printer raised the paper price"}' $A/variants/31/price-fix
```

#### Photos
```zsh
curl -s -b $J -H "$O" -H "$H" -d '{"url":"/img/p-my-deck.webp","thumbUrl":"/img/t-p-my-deck.webp","shortName":"Front","alt":"The deck box, front"}' $A/products/11/images
curl -s -b $J -X PUT -H "$O" -H "$H" -d '{"url":"/img/p-my-deck.webp","thumbUrl":"","shortName":"Front","alt":"New words"}' $A/images/40
curl -s -b $J -X PUT -H "$O" -H "$H" -d '{"ids":[41,40]}' $A/products/11/images/order
curl -s -b $J -X DELETE -H "$O" $A/images/41
```
`url` is a file in `web/public/img` (`/img/name.webp|jpg|png|avif`) or an `https://` link. `alt` is required. The first photo is the cover. Moving or removing photos keeps each variant's `imageIndex` on the same photo. A published product keeps at least one photo (`409 LAST_PHOTO`).

#### Lifecycle
```zsh
# DRAFT -> ACTIVE: send exactly the prices you checked
curl -s -b $J -H "$O" -H "$H" -d '{"prices":[{"variantId":31,"pricePaisa":160000}]}' $A/products/11/publish
# SOLD_OUT -> ARCHIVED
curl -s -b $J -H "$O" -H "$H" -d '{"reason":"Done with this run"}' $A/products/7/archive
# ARCHIVED -> ACTIVE (Owner, reason of at least 10 letters, recorded)
curl -s -b $J -H "$O" -H "$H" -d '{"reason":"Collectors asked for a second batch"}' $A/products/7/reactivate
```
Publish needs a photo and an active priced variant (and stock for a limited run): `409 CANNOT_PUBLISH`; the confirmed prices must match: `409 PRICES_CHANGED`.

### Launch (coming-soon race, interest list, first batch)
Public side (the shop's heart button, rate limited per IP): `POST /api/products/{slug}/interest` with `{visitorKey, name?, district?, email?}` → `{added}`; `DELETE /api/products/{slug}/interest` with `{visitorKey}` → `{removed}` (the heart tapped again: the row goes, with its details). The shop never gets a count or goal (decided 2026-12-14): only these admin routes show how many.
```zsh
# Every COMING_SOON product, closest to its goal first, with sign-ups of the last 7 days
curl -s -b $J $A/launch
# Who signed up; ?district=Dhaka filters, ?district=- = people who gave no district
curl -s -b $J "$A/products/11/interests?district=Dhaka"
# The same list as a CSV file (UTF-8 with BOM for Excel; never cached)
curl -s -b $J -o interested.csv "$A/products/11/interests.csv?district=Dhaka"
# COMING_SOON -> ACTIVE: final price and pieces made for every active variant
curl -s -b $J -H "$O" -H "$H" -d '{"lines":[{"variantId":31,"pricePaisa":170000,"pieces":30}]}' $A/products/11/start-batch
```
- `GET /launch` → `{products:[{id,slug,name,thumb,isLimited,interested,recent,goal,ownGoal,minPricePaisa,maxPricePaisa}], paceDays, defaultGoal}`. Order: share of the goal (a reached goal counts as 100 %), then most sign-ups.
- Each interest has `signedIn` (tapped while signed in to a customer account); the CSV has a `Signed in` column (yes/no).
- `GET /products/{id}/interests` also returns `districts:[{district,interested}]` (most first, `""` = not given) and `district` (the filter in use, or `null`).
- CSV cells that start with `= + - @` get a leading `'`, so a typed formula never runs in a spreadsheet.
- `start-batch` runs in one transaction: sets each price, adds the pieces to the stock book (`RESTOCK`, note "First batch"), then the Publish checks and a `PUBLISH` record ending "(first batch: N pieces)". Every active variant must be listed once (`409 BATCH_CHANGED`), at least one piece in total and prices above ৳0 (`422`), and only from COMING_SOON (`409 NOT_COMING_SOON`).

### Categories

```zsh
curl -s -b $J $A/categories          # all, also the ones turned off, with productCount
curl -s -b $J -H "$O" -H "$H" -d '{"name":"Board games","slug":"","image":"/img/cat-tech.webp"}' $A/categories
curl -s -b $J -X PUT -H "$O" -H "$H" -d '{"name":"Apparel","image":"/img/cat-clothes.webp","isActive":false}' $A/categories/4
curl -s -b $J -X PUT -H "$O" -H "$H" -d '{"ids":[5,1,2,3,4]}' $A/categories/order
```
Never deleted. The slug cannot change. Turned off, a category leaves the shop's menu; its products stay.

### Settings

```zsh
curl -s -b $J $A/settings
# {"settings":[{"key":"cod_confirm_hours","label":"…","kind":"int","min":1,"max":168,"unit":"hours","value":48,
#   "description":"…","updatedAt":"…"}, …]}
curl -s -b $J -X PUT -H "$O" -H "$H" -d '{"values":{"cod_confirm_hours":36,"home_hero_product_slug":"night-striker-football"}}' $A/settings
```
All or nothing (`422` with one message per bad key). Limits: `cod_confirm_hours` 1–168, `default_purchase_limit` 1–50, `return_days` 0–30, `archive_after_days` 0–90, `low_stock_threshold` 0–100, note limits 20–500, `login_max_failures` 3–20, `login_lockout_minutes` 1–1440, `rate_login_tries` 1–100, `rate_order_tries` / `rate_track_tries` / `rate_cancel_tries` 1–1000, every `rate_*_minutes` 1–1440, `free_delivery_enabled` true/false, `home_hero_product_slug` a published product or `""`.

### Delivery

```zsh
curl -s -b $J $A/delivery            # {"zones":[…], "areas":[…65 rows…], "freeDeliveryEnabled":false}
curl -s -b $J -X PUT -H "$O" -H "$H" -d '{"name":"Inside Dhaka","chargePaisa":7000,"freeOverPaisa":300000,"isActive":true}' $A/delivery/zones/1
curl -s -b $J -H "$O" -H "$H" -d '{"code":"CTG_CITY","name":"Chattogram city","chargePaisa":8000,"freeOverPaisa":null}' $A/delivery/zones
curl -s -b $J -H "$O" -H "$H" -d '{"district":"Chattogram","label":"Chattogram city","hint":"Inside the city corporation","zoneId":3}' $A/delivery/areas
curl -s -b $J -X PUT -H "$O" -H "$H" -d '{"label":"Outside Chattogram city","hint":"","zoneId":2,"isActive":true}' $A/delivery/areas/10
```
Area / Thana suggestions (turned off, never deleted). `cityAreaId` null = for the whole district; set = only for that area of the district. `name` 2–60 letters; the same name twice is a `422`.
```zsh
curl -s -b $J "$A/delivery/suggestions?district=Dhaka"   # {"district":"Dhaka","suggestions":[{"id":3,"name":"Adabor","cityAreaId":1,"cityAreaLabel":"Dhaka city","isActive":true}, …]}
curl -s -b $J -H "$O" -H "$H" -d '{"district":"Dhaka","cityAreaId":1,"name":"Nikunja"}' $A/delivery/suggestions
curl -s -b $J -X PUT -H "$O" -H "$H" -d '{"isActive":false}' $A/delivery/suggestions/3
```

A zone that still has areas cannot be turned off (`409 ZONE_IN_USE`). A district with two or more areas asks the buyer to choose. The shop uses new values on its next request; placed orders keep their charge.

### Activity (audit log)

Every change the Owner makes is saved by a database trigger (migration 00013) with the route, the old and the new values. Nothing writes it by hand and nothing can change or delete it. Every admin answer carries `X-Request-Id`; the rows of one action share it.
```zsh
curl -s -b $J "$A/activity"                         # newest 50: {"entries":[…], "nextBefore":1234}
curl -s -b $J "$A/activity?before=1234"             # the next 50 (nextBefore 0 = no more)
curl -s -b $J "$A/activity?product=12"              # one product with its variants, photos, details
curl -s -b $J "$A/activity?order=DRK-AB2CDE"        # one order (number or id) with its items, payment, returns
curl -s -b $J "$A/activity?table=settings&id=cod_confirm_hours"
# entry: {"id":9,"at":"…","requestId":"3f…","action":"PUT /api/admin/settings","targetTable":"settings",
#         "targetId":"cod_confirm_hours","targetLabel":"cod_confirm_hours","op":"UPDATE",
#         "before":{"value":48},"after":{"value":36}}
```
`before`/`after` hold only the changed columns (the whole row for INSERT / DELETE). Errors: `400 BAD_TABLE`, `BAD_TARGET`, `BAD_PAGE`. The sweep's automatic cancels and the shop's own changes are not in it (orders keep their own history).

## Not built yet (on purpose)

Customer accounts, email, online payments, photo uploads (Cloudflare R2), a Turnstile check. See `docs/open-questions.md`.

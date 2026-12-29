# DRAKON web

The website: the shop and the admin panel. Vite + React + TypeScript + Tailwind CSS.

## Run it

Start the API first (`cd api && make db-up && make run`), then:

```
cd web
npm install      # first time only
npm run dev      # http://localhost:5173 (admin: /admin)
```

| Command | What it checks |
| --- | --- |
| `npm run build` | types (tsc), then makes the real site in `dist/` |
| `npm run lint` | common mistakes |
| `npm test` | the tests, `*.test.ts` next to the file they test |
| `npm run size` | the first download stays small (run after a build) |

## How a request travels

```
browser  ->  worker/ (Cloudflare)  ->  api/ (Go)  ->  PostgreSQL
             in dev: Vite's proxy
```

The browser only talks to its own address, `/api/...`. In the code, a page asks through these files:

```
pages/Product.tsx  ->  lib/useApi.ts  ->  lib/apiCache.ts  ->  lib/api.ts  ->  /api/products/...
                       loading, error     remembers           every shop
                       and retry          answers             API call
```

The admin has its own list of calls in `src/admin/core/adminApi.ts`. **The server decides every price, stock count and limit.** The browser only shows them.

## Where things are

| Folder | What is in it |
| --- | --- |
| `src/main.tsx`, `App.tsx` | The start, and the list of pages with their addresses |
| `src/pages/` | One file for each shop page. `pages/checkout/` holds the parts of the checkout |
| `src/components/` | Pieces that draw something: `ui/` (buttons, fields, loading), `layout/` (header, footer), `home/`, `product/`, `order/`, `interest/` (hearts), `review/` |
| `src/features/` | What the shop remembers and decides: `cart/`, `checkout/` (form rules), `orders/`, `account/`, `site/` (settings and delivery), `analytics/` |
| `src/lib/` | Small helpers without a page: the API, money, dates, text, search |
| `src/dream/` | The 3D walk on the home page ([README](src/dream/README.md)) |
| `src/admin/` | The admin panel ([README](src/admin/README.md)). Downloaded only on `/admin` |
| `src/mocks/contact.ts` | Contact details, still waiting for the real ones |
| `worker/` | Runs at Cloudflare: passes `/api` on, link previews, sitemap, visitor counter |
| `public/` | Files served as they are: photos, fonts, `_headers` (security headers) |

Where does new code go? Draws something: `components/`. Has an address: `pages/`. Rules or memory: `features/`. A helper anyone can use: `lib/`.

## Good to know

- Rules are kept in plain `.ts` files without React, so they can be tested. The `.tsx` file next to them draws the result.
- Money is a whole number of paisa. Show it with `formatTaka` (`lib/money.ts`), and a count with `countOf` (`lib/text.ts`).
- `public/_headers` lists what the browser may load (CSP). If you change the small script in `index.html`, `npm test` prints the new hash to put there. A script, font or picture service from another site must be added there too, or the browser blocks it. The Vite dev server does not use this file, so a block shows only on the real site.
- `src/lib/launch.ts` holds the launch switches (is the shop open, is the 3D walk on).

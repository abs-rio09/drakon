# Night log 2026-11-01

Local work only: nothing pushed, nothing deployed, the live site and Neon not touched.
Tests use the local `drakon_test` database (both URLs in `.env` checked to be localhost, values not printed).

Branches are stacked, so the last one holds everything:
`main` -> `night/order-safety` -> `night/web-resilience` -> `night/phone-and-tests`

Starting point: `main` at 2684bc3, every check green (go build, vet, test; npm build, lint, test: 34).

Note: the repo is public, so details of any open security problem go in the private
`../reports/` folder, not here. Commits use `git add <files>`, not `git add -A`, so
the owner's untracked `web/src/components/_preview/` stays out of them.

## Plan

1. api: cancelling puts stock back in variant id order (same lock order as checkout).
2. api: the sweep keeps going when one order fails (its comment promises this; the code stops).
3. web: `apiFetch` refuses a 200 answer that is not JSON (today: null data, then a blank page).
4. web: an error boundary, so a crash or a stale download after a deploy is not a blank page.
5. web: checkout shows an error and a retry when the price check fails (today: the button stays off with no reason).
6. worker: a JSON 502 when the API cannot be reached, with a test.
7. web: a "waking up" line during a long cold start.
8. api + web: accept Bengali digits in phone numbers.
9. web: long cache for hashed files in `/assets/`.
10. Full Cash on Delivery run in a browser at phone width, on a throwaway local database.
11. Tests for untested web helpers.
12. Docs.

## Log

| Time (Dhaka) | Task | Result | Commit |
|---|---|---|---|

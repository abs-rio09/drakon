# Launch module

Admin plan phase A3: run the "100 interested → make a batch" rule from one place.

- `AdminLaunch.tsx` (`/admin/launch`): the coming-soon race. Every COMING_SOON
  product against its goal, the closest first, with the pace of the last 7 days.
  API: `GET /api/admin/launch`.
- `AdminLaunchProduct.tsx` (`/admin/launch/:id`): who signed up, a district
  filter (`?district=`, `-` = not given), Download CSV
  (`GET /api/admin/products/{id}/interests.csv`) and Copy emails; then
  "Start a batch" (`POST /api/admin/products/{id}/start-batch`): final prices
  and pieces made, COMING_SOON → ACTIVE in one transaction.
- `race.ts`: the pure logic (progress, pace, batch form), tested by `race.test.ts`.

The goal itself is still set on the product page (`modules/catalog/product/InterestPanel.tsx`).

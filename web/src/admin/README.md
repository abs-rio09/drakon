# Admin web (`/admin`)

One admin only: the Owner. There is no sign-up page; the Owner account is
made with `make create-owner` on your own computer.

```
admin/
  AdminApp.tsx      routes; each module is loaded the first time you open it
  core/             shared by every page
    nav.ts          THE menu: groups, labels, phone bottom bar (nav.test.ts)
    AdminLayout.tsx sidebar (desktop), bottom bar + More (phone)
    adminApi.ts     every /api/admin call (adminFetch / adminPost)
    adminUi.tsx, format.ts, useAction.ts, useAutoRefresh.ts ...
  modules/
    today/          Dashboard (becomes the Today inbox, plan phase A4)
    launch/         Coming soon race and interest list (phase A3)
    sell/           orders, packing slip, returns, blocked phones
    catalog/        products, categories
    insights/       reports (Business and Health pages come later)
    setup/          settings, delivery, password
```

Adding a page: put it in its module, export it from the module's `index.ts`,
add a `lazy(...)` line and a `<Route>` in `AdminApp.tsx`, and a menu row in
`core/nav.ts` if it needs one. A new `/api/admin` route also follows the
`drakon-admin-route` skill (Go route table + its session test).

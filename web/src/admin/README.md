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
    CopyEmailsButton.tsx  "Copy 12 emails", for one email with BCC
    adminUi.tsx, format.ts, useAction.ts, useAutoRefresh.ts ...
  modules/
    today/          Today: what needs you now, low stock, the AI brief
    launch/         Coming soon race and interest list
    sell/           orders, packing slip, returns, customers, reviews,
                    blocked phones
    catalog/        products, categories
    insights/       AI Advisor, Business, Reports, Problems
    setup/          settings, delivery, activity log, security
```

Adding a page: put it in its module, export it from the module's `index.ts`,
add a `lazy(...)` line and a `<Route>` in `AdminApp.tsx`, and a menu row in
`core/nav.ts` if it needs one. A new `/api/admin` route also follows the
`drakon-admin-route` skill (Go route table + its session test).

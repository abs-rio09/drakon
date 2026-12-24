// The launch stage of the shop. While nothing is on sale yet (Coming soon
// stage), the "Shop" links are hidden from the header and footer and only
// "Coming soon" shows (he decided 2026-12-14). The /shop page still works
// for anyone who has the link. Set to true when real products go on sale.
export const shopOpen = false

// Where "look at the products" buttons lead, and what the big ones say.
export const browse = shopOpen
  ? { href: '/shop', label: 'Shop the drop' }
  : { href: '/coming-soon', label: 'See what’s coming' }

// The dream world on the home page: one night through four worlds in 3D
// (web/src/dream). Set to false to bring back the old, quiet hero.
export const dreamWorld = true

// Night 1 of the dream world's 30 nights, as a date in Bangladesh. The dream
// grows a little at every midnight after it. Set it to the go-live day.
export const dreamFirstNight = '2026-12-24'

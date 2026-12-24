// The admin menu, grouped by job (the approved admin plan, 2026-12-11).
// One table for the desktop sidebar, the phone menu and the phone bottom bar.
// Pure data + logic (no React), so nav.test.ts can check it with node --test.

export type NavIcon = 'user' | 'dashboard' | 'clock' | 'clipboard' | 'ban' | 'tag' | 'layers' | 'chart' | 'sliders' | 'truck' | 'history' | 'lock' | 'alert' | 'spark' | 'star'

export type NavItem = {
  to: string // may carry a query, e.g. /admin/products?status=COMING_SOON
  label: string
  icon: NavIcon
  end?: boolean // only active on exactly this path (the admin home)
  short?: string // label in the phone bottom bar, when it has a place there
}

export type NavGroup = { label: string; items: NavItem[] }

export const navGroups: NavGroup[] = [
  { label: 'Today', items: [{ to: '/admin', label: 'Today', icon: 'dashboard', end: true, short: 'Today' }] },
  {
    label: 'Launch',
    items: [{ to: '/admin/launch', label: 'Coming soon race', icon: 'clock', short: 'Launch' }],
  },
  {
    label: 'Sell',
    items: [
      { to: '/admin/orders', label: 'Orders', icon: 'clipboard', short: 'Orders' },
      { to: '/admin/customers', label: 'Customers', icon: 'user' },
      { to: '/admin/reviews', label: 'Reviews', icon: 'star' },
      { to: '/admin/blocked-phones', label: 'Blocked phones', icon: 'ban' },
    ],
  },
  {
    label: 'Catalog',
    items: [
      { to: '/admin/products', label: 'Products', icon: 'tag', short: 'Products' },
      { to: '/admin/categories', label: 'Categories', icon: 'layers' },
    ],
  },
  {
    label: 'Insights',
    items: [
      { to: '/admin/advisor', label: 'AI Advisor', icon: 'spark' },
      { to: '/admin/insights', label: 'Business', icon: 'chart' },
      { to: '/admin/reports', label: 'Reports', icon: 'chart' },
      { to: '/admin/problems', label: 'Problems', icon: 'alert' },
    ],
  },
  {
    label: 'Setup',
    items: [
      { to: '/admin/settings', label: 'Settings', icon: 'sliders' },
      { to: '/admin/delivery', label: 'Delivery', icon: 'truck' },
      { to: '/admin/activity', label: 'Activity', icon: 'history' },
      { to: '/admin/security', label: 'Security', icon: 'lock' },
    ],
  },
]

export const navItems: NavItem[] = navGroups.flatMap((g) => g.items)

// The phone bottom bar: the items with a short label, in menu order.
// A fifth "More" button opens the full menu.
export const bottomBarItems: NavItem[] = navItems.filter((i) => i.short)

function split(to: string): { path: string; query: URLSearchParams } {
  const [path, query = ''] = to.split('?')
  return { path, query: new URLSearchParams(query) }
}

// Which menu item is lit for the page you are on. Exactly one at most, so
// "Coming soon" (products with a status filter) and "Products" never light
// up together: the item whose query matches wins, then the longest path.
export function activeItem(pathname: string, search: string): NavItem | undefined {
  const here = new URLSearchParams(search)
  let best: NavItem | undefined
  let bestScore = -1
  for (const item of navItems) {
    const { path, query } = split(item.to)
    const pathMatches = item.end ? pathname === path : pathname === path || pathname.startsWith(path + '/')
    if (!pathMatches) continue
    const keys = [...query.keys()]
    if (keys.some((k) => here.get(k) !== query.get(k))) continue
    const score = path.length * 10 + keys.length
    if (score > bestScore) {
      best = item
      bestScore = score
    }
  }
  return best
}

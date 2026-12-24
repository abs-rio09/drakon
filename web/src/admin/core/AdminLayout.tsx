import { Suspense, useState, type ComponentType, type ReactNode } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router'
import { useApi } from '../../lib/useApi'
import {
  BanIcon,
  ChartIcon,
  ClipboardIcon,
  ClockIcon,
  CloseIcon,
  DashboardIcon,
  HistoryIcon,
  AlertIcon,
  SparkIcon,
  StarIcon,
  LockIcon,
  LayersIcon,
  LogOutIcon,
  MenuIcon,
  SlidersIcon,
  TagIcon,
  TruckIcon,
  UserIcon,
} from '../../components/icons'
import { ScrollManager } from '../../components/layout/ScrollManager'
import { Loading } from '../../components/ui/LoadState'
import { useAdmin } from './AdminContext'
import { getDashboard } from './adminApi'
import { activeItem, bottomBarItems, navGroups, type NavIcon, type NavItem } from './nav'
import { useAutoRefresh } from './useAutoRefresh'

// The menu itself (groups, labels, which item is lit) is in nav.ts.
const icons: Record<NavIcon, ComponentType<{ size?: number }>> = {
  user: UserIcon,
  dashboard: DashboardIcon,
  clock: ClockIcon,
  clipboard: ClipboardIcon,
  ban: BanIcon,
  tag: TagIcon,
  layers: LayersIcon,
  chart: ChartIcon,
  sliders: SlidersIcon,
  truck: TruckIcon,
  history: HistoryIcon,
  lock: LockIcon,
  alert: AlertIcon,
  spark: SparkIcon,
  star: StarIcon,
}

// The orange bubble on Orders: how many wait for the confirmation call.
function PendingBubble({ count }: { count: number }) {
  if (count === 0) return null
  return (
    <span
      aria-label={`${count} ${count === 1 ? 'order' : 'orders'} waiting for phone confirmation`}
      className="grid h-5.5 min-w-5.5 place-items-center rounded-full bg-accent px-2 text-micro font-semibold text-on-accent tabular-nums"
    >
      {count}
    </span>
  )
}

// The small admin logo: ember "D" + "Drakon Admin".
function AdminLogo() {
  return (
    <Link to="/admin" className="inline-flex min-h-11 items-center gap-2 px-2 text-title font-semibold tracking-[-0.02em] text-ink-strong">
      <span aria-hidden="true" className="grid size-8 place-items-center rounded-xl bg-accent text-body font-bold text-on-accent">
        D
      </span>
      Drakon <span className="font-normal text-ink-subtle">Admin</span>
    </Link>
  )
}

function NavLinks({ badges, lit, onNavigate }: { badges: Record<string, ReactNode>; lit?: NavItem; onNavigate?: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      {navGroups.map((group) => (
        <div key={group.label} className="flex flex-col gap-1">
          <h2 className="px-3 text-micro font-semibold text-ink-subtle">{group.label}</h2>
          <ul className="flex flex-col gap-1">
            {group.items.map((item) => {
              const Icon = icons[item.icon]
              const isActive = item === lit
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={onNavigate}
                    className={
                      'flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-label transition-colors duration-fast ease-out-drakon ' +
                      (isActive ? 'bg-field text-ink-strong' : 'text-ink-muted hover:bg-field hover:text-ink-strong')
                    }
                  >
                    <Icon size={20} />
                    <span className="grow">{item.label}</span>
                    {badges[item.to]}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}

// Phone only: the 4 jobs you do most, plus More for the full menu.
function BottomBar({ badges, lit, menuOpen, onMore }: { badges: Record<string, ReactNode>; lit?: NavItem; menuOpen: boolean; onMore: () => void }) {
  const tab = 'flex min-h-14 flex-col items-center justify-center gap-1 text-micro transition-colors duration-fast ease-out-drakon '
  return (
    <nav
      aria-label="Admin shortcuts"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface-raised pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {bottomBarItems.map((item) => {
        const Icon = icons[item.icon]
        const isActive = item === lit && !menuOpen
        return (
          <Link
            key={item.to}
            to={item.to}
            aria-current={isActive ? 'page' : undefined}
            className={tab + (isActive ? 'text-ink-strong' : 'text-ink-muted hover:text-ink-strong')}
          >
            <span className="relative">
              <Icon size={20} />
              {badges[item.to] && <span className="absolute -top-2 left-3">{badges[item.to]}</span>}
            </span>
            {item.short}
          </Link>
        )
      })}
      <button
        type="button"
        aria-expanded={menuOpen}
        aria-controls="admin-menu"
        onClick={onMore}
        className={tab + (menuOpen ? 'text-ink-strong' : 'text-ink-muted hover:text-ink-strong')}
      >
        {menuOpen ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
        More
      </button>
    </nav>
  )
}

function AccountBox() {
  const { admin, logOut } = useAdmin()
  const navigate = useNavigate()
  return (
    <div className="flex flex-col gap-3 border-t border-line px-2 pt-4">
      <div className="flex flex-col gap-1">
        <span className="text-label font-semibold text-ink-strong">Owner</span>
        <span className="text-micro font-normal break-all text-ink-subtle">{admin?.email}</span>
      </div>
      <button
        type="button"
        onClick={async () => {
          await logOut()
          navigate('/admin/login', { replace: true })
        }}
        className="inline-flex min-h-11 items-center gap-2 self-start rounded-xl px-3 text-label text-ink-muted transition-colors duration-fast ease-out-drakon hover:text-ink-strong"
      >
        <LogOutIcon size={16} />
        Log out
      </button>
    </div>
  )
}

// The frame around every admin page. Desktop: the grouped menu on the left.
// Phone: the logo on top and a bottom bar with the 4 most used pages + More
// (you run the shop from your phone).
export function AdminLayout() {
  const [menuOpen, setMenuOpen] = useState(false)
  const { pathname, search } = useLocation()
  const lit = activeItem(pathname, search)
  // Counted again on every page change, so the bubble follows your work.
  const counts = useApi(`admin:nav:${pathname}`, getDashboard)
  // The waiting-orders badge stays true while a page is left open.
  useAutoRefresh(counts.refresh, 60_000)
  const pending = counts.data?.counts.PENDING ?? 0
  const badges: Record<string, ReactNode> = { '/admin/orders': <PendingBubble count={pending} /> }
  // Close the phone menu whenever the page changes (also Products -> Coming soon,
  // which is the same path with another ?status).
  const here = pathname + search
  const [menuPath, setMenuPath] = useState(here)
  if (menuPath !== here) {
    setMenuPath(here)
    setMenuOpen(false)
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <ScrollManager />

      {/* Desktop menu */}
      <nav
        aria-label="Admin"
        className="sticky top-0 hidden h-screen flex-col gap-6 overflow-y-auto border-r border-line bg-surface-raised px-4 py-6 lg:flex"
      >
        <AdminLogo />
        <NavLinks badges={badges} lit={lit} />
        <div className="mt-auto">
          <AccountBox />
        </div>
      </nav>

      {/* Phone: logo on top */}
      <div className="sticky top-0 z-30 border-b border-line bg-surface-raised lg:hidden">
        <div className="flex min-h-16 items-center px-2 sm:px-4">
          <AdminLogo />
        </div>
      </div>

      {/* Phone: the full menu, opened by More, between the top and bottom bars */}
      {menuOpen && (
        <nav
          id="admin-menu"
          aria-label="Admin"
          className="fixed inset-x-0 top-16 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 flex flex-col gap-6 overflow-y-auto bg-surface-raised px-2 pt-4 pb-6 sm:px-4 lg:hidden"
        >
          <NavLinks badges={badges} lit={lit} onNavigate={() => setMenuOpen(false)} />
          <AccountBox />
        </nav>
      )}

      <main id="main" className="min-w-0 px-4 pt-8 pb-28 sm:px-6 lg:px-10 lg:py-10">
        {/* A module opened for the first time loads here; the menu stays put */}
        <Suspense fallback={<Loading label="Opening the page" />}>
          <Outlet />
        </Suspense>
      </main>

      <BottomBar badges={badges} lit={lit} menuOpen={menuOpen} onMore={() => setMenuOpen((open) => !open)} />
    </div>
  )
}

// The top of every admin page: title, optional intro and buttons.
export function AdminPageHeader({ title, intro, actions }: { title: string; intro?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <title>{`${title} · DRAKON Admin`}</title>
      <div className="flex flex-col gap-2">
        <h1 className="text-heading-3 text-ink-strong sm:text-heading-2">{title}</h1>
        {intro && <div className="max-w-text text-body text-ink-muted">{intro}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  )
}

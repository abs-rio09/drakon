import { useEffect, useId, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { shopOpen } from '../../lib/launch'
import { LogoContent } from '../Logo'
import { HeartSync } from '../../features/account/useHearts'
import { useMe } from '../../features/account/useMe'
import { BagIcon, MenuIcon, SearchIcon, UserIcon } from '../icons'
import { Sheet } from '../ui/Sheet'
import { pressable } from '../ui/styles'

// The four main links. Keep it to four (NavBar README). "Coming soon"
// took the place of Collections (2026-12-11, the site is the showcase);
// Collections stays in the footer and on the home page.
// "Shop" is hidden until the first real products go on sale (lib/launch.ts).
const NAV_LINKS = [
  { label: 'Shop', href: '/shop' },
  { label: 'Coming soon', href: '/coming-soon' },
  { label: 'Sold out', href: '/sold-out' },
  { label: 'Track order', href: '/track' },
].filter((link) => shopOpen || link.href !== '/shop')

type SiteHeaderProps = {
  // Total quantity in the cart. The bubble only shows when it is above 0.
  cartCount?: number
  // On the home hero the bar starts transparent over the photo (NavBar
  // README); elsewhere it starts solid midnight. Both turn glass on scroll.
  overPhoto?: boolean
  // An order saved in this browser has a status the buyer has not seen
  // (rule 7): a small dot on "Track order" (and on the phone's Menu button).
  trackNews?: boolean
}

// Which nav link belongs to the page we are on, so it gets the underline.
function currentLink(pathname: string): string | undefined {
  if (pathname.startsWith('/coming-soon')) return '/coming-soon'
  if (pathname.startsWith('/shop') || pathname.startsWith('/product')) return shopOpen ? '/shop' : '/coming-soon'
  if (pathname.startsWith('/sold-out')) return '/sold-out'
  if (pathname.startsWith('/track')) return '/track'
  if (pathname.startsWith('/search')) return '/search'
  return undefined
}

const iconButton =
  'relative grid size-11 place-items-center rounded-full text-ink-muted hover:bg-field hover:text-ink-strong ' + pressable

export function SiteHeader({ cartCount = 0, overPhoto = false, trackNews = false }: SiteHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const { pathname } = useLocation()
  const current = currentLink(pathname)
  const menuId = useId()
  // The count pops once each time it grows (not on page load, not when it
  // goes down): a new key replays the animation.
  const [pops, setPops] = useState(0)
  const [lastCount, setLastCount] = useState(cartCount)
  if (cartCount !== lastCount) {
    setLastCount(cartCount)
    if (cartCount > lastCount) setPops((n) => n + 1)
  }

  // Remember whether the page has scrolled, so the bar can turn glass.
  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 8)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // The phone menu is for phones: if the window grows to the desktop
  // layout while it is open, close it (an open sheet makes the page inert).
  useEffect(() => {
    if (!menuOpen) return
    const desktop = window.matchMedia('(min-width: 768px)')
    function onChange() {
      if (desktop.matches) setMenuOpen(false)
    }
    onChange()
    desktop.addEventListener('change', onChange)
    return () => desktop.removeEventListener('change', onChange)
  }, [menuOpen])

  // The account button shows once the server says sign-in is on (or the
  // visitor is already signed in). Signed out, it opens the sign-in page
  // and comes back to this page afterwards.
  const me = useMe().data
  const account =
    me && (me.signinOn || me.customer)
      ? me.customer
        ? { href: '/account', label: 'Your account' }
        : { href: '/signin?next=' + encodeURIComponent(pathname), label: 'Sign in' }
      : null
  const onAccountPage = pathname === '/account' || pathname === '/signin'

  const cartLabel = cartCount > 0 ? `Cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}` : 'Cart, empty'

  return (
    // Glass = semi-transparent midnight + blur. The blur is always set (0px
    // at the top) so it can fade in; the border is always there
    // (transparent at the top), so the bar never changes height.
    <header
      className={
        'sticky top-0 z-30 border-b transition-[background-color,border-color,backdrop-filter] duration-base ease-out-drakon motion-reduce:duration-fast ' +
        (scrolled || menuOpen
          ? 'border-line bg-surface-glass backdrop-blur-xl'
          : overPhoto
            ? 'border-transparent bg-transparent backdrop-blur-[0px]'
            : 'border-transparent bg-surface backdrop-blur-[0px]')
      }
    >
      {/* Signed in: the account's hearts, once per page load. */}
      {me?.customer && <HeartSync />}
      <div className="relative mx-auto max-w-page px-4 sm:px-6 lg:px-8">
        <nav aria-label="Main" className="flex min-h-18 items-center justify-between gap-4">
          <Link to="/" className="inline-flex min-h-11 items-center gap-2">
            <LogoContent />
          </Link>

          {/* Desktop links: hidden below 768px */}
          <div className="hidden items-center gap-8 md:flex">
            {NAV_LINKS.map((link) => {
              const isCurrent = current === link.href
              return (
                <Link
                  key={link.href}
                  to={link.href}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={
                    'py-2 text-label transition-colors duration-fast ease-out-drakon hover:text-ink-strong ' +
                    (isCurrent ? 'text-ink-strong shadow-[inset_0_-2px_0_var(--color-ink-strong)]' : 'text-ink-muted')
                  }
                >
                  {link.label}
                  {trackNews && link.href === '/track' && <NewsDot />}
                </Link>
              )
            })}
          </div>

          <div className="flex items-center gap-1">
            <Link
              to="/search"
              aria-label="Search"
              aria-current={current === '/search' ? 'page' : undefined}
              className={iconButton + ' hidden md:grid'}
            >
              <SearchIcon />
            </Link>
            {account && (
              <Link
                to={account.href}
                aria-label={account.label}
                aria-current={onAccountPage ? 'page' : undefined}
                className={iconButton + ' hidden md:grid'}
              >
                <UserIcon />
              </Link>
            )}
            <Link
              to="/cart"
              aria-label={cartLabel}
              aria-current={pathname === '/cart' ? 'page' : undefined}
              className={iconButton}
            >
              <BagIcon />
              {cartCount > 0 && (
                <span
                  key={pops}
                  aria-hidden="true"
                  className={
                    'absolute top-1 right-0.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-ink-strong px-1 text-micro font-semibold text-on-accent tabular-nums ' +
                    (pops > 0 ? 'motion-safe:animate-pop' : '')
                  }
                >
                  {/* Keeps the badge on the icon; the label above says the full number. */}
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              )}
            </Link>
            <button
              type="button"
              aria-label={trackNews ? 'Menu, order updates' : 'Menu'}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              aria-controls={menuId}
              onClick={() => setMenuOpen(true)}
              className={iconButton + ' md:hidden'}
            >
              <MenuIcon />
              {trackNews && <span aria-hidden="true" className="absolute top-2 right-2 size-2 rounded-full bg-ink-strong" />}
            </button>
          </div>
        </nav>

        {/* Phone menu: a sheet from the right (Esc, tap outside or the
            close button close it; focus stays inside while open). */}
        <Sheet id={menuId} title="Menu" open={menuOpen} onClose={() => setMenuOpen(false)}>
          <ul className="flex flex-col">
            {[...NAV_LINKS, { label: 'Search', href: '/search' }, ...(account ? [account] : [])].map((link) => {
              const isCurrent = current === link.href || (link === account && onAccountPage)
              return (
                <li key={link.href}>
                  <Link
                    to={link.href}
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={
                      'flex min-h-12 items-center rounded-xl px-4 text-body-lg transition-colors duration-fast ease-out-drakon hover:bg-field hover:text-ink-strong ' +
                      (isCurrent ? 'bg-field text-ink-strong' : 'text-ink')
                    }
                  >
                    {link.label}
                    {trackNews && link.href === '/track' && <NewsDot />}
                  </Link>
                </li>
              )
            })}
          </ul>
        </Sheet>
      </div>
    </header>
  )
}

// The "something changed" mark next to Track order: bone, not ember (ember
// is only for the logo and the one main action).
function NewsDot() {
  return (
    <>
      <span aria-hidden="true" className="ml-1.5 inline-block size-1.5 rounded-full bg-ink-strong align-middle" />
      <span className="sr-only">, updates</span>
    </>
  )
}

import { useRef } from 'react'
import { Outlet, useLocation } from 'react-router'
import { useCart } from '../../features/cart/useCart'
import { useOrderNews } from '../../features/orders/useOrderNews'
import { useTilt } from '../../lib/tilt'
import { PageTransition } from './PageTransition'
import { ScrollManager } from './ScrollManager'
import { SiteFooter } from './SiteFooter'
import { SlowSky } from './SlowSky'
import { SiteHeader } from './SiteHeader'

// Pages where people pay, sign in or check an order stay calm: their buttons
// only sink when pressed (src/depth.css).
const calmPages = /^\/(cart|order|track|signin|account)(\/|$)/

// The frame around every customer page: header on top, footer at the bottom.
// <Outlet /> is where react-router puts the page that matches the URL.
export function RootLayout() {
  const { count } = useCart()
  const { pathname } = useLocation()
  const orderNews = useOrderNews()
  const page = useRef<HTMLDivElement>(null)
  const calm = calmPages.test(pathname)
  useTilt(page, !calm)
  return (
    <div ref={page} data-depth={calm ? 'press' : 'full'} className="relative isolate flex min-h-screen flex-col">
      {!calm && <SlowSky />}
      <ScrollManager />
      <a
        href="#main"
        className="fixed top-4 left-4 z-50 -translate-y-24 rounded-xl border border-line-strong bg-surface-raised px-4 py-3 text-label text-ink-strong focus:translate-y-0"
      >
        Skip to content
      </a>
      <SiteHeader cartCount={count} overPhoto={pathname === '/'} trackNews={orderNews && !pathname.startsWith('/track')} />
      {/* tabIndex -1 lets the skip link move keyboard focus here */}
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        <PageTransition>
          <Outlet />
        </PageTransition>
      </main>
      <SiteFooter />
    </div>
  )
}

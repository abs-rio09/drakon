import { lazy, Suspense, type ReactNode } from 'react'
import { Outlet, Route, Routes } from 'react-router'
import { CheckoutLayout } from './components/layout/CheckoutLayout'
import { RootLayout } from './components/layout/RootLayout'
import { Loading } from './components/ui/LoadState'
import { CartProvider } from './features/cart/CartProvider'
import { SiteProvider } from './features/site/SiteProvider'
import { loadCheckout } from './pages/loadCheckout'
import Cart from './pages/Cart'
import ComingSoon from './pages/ComingSoon'
import Home from './pages/Home'
import NotFound from './pages/NotFound'
// Not lazy: the checkout clears the cart and opens it in the same moment,
// so it must be ready at once (a download would flash "Your cart is empty").
import OrderConfirmation from './pages/OrderConfirmation'
import Product from './pages/Product'
import Shop from './pages/Shop'

// The admin is a separate download: shoppers never load its code.
const AdminApp = lazy(() => import('./admin/AdminApp'))

// Pages a buyer reaches later (checkout, track) are separate downloads too, so the first
// page opens faster. The cart page fetches the checkout code ahead
// (pages/loadCheckout.ts), so "Checkout" opens without a wait.
const Checkout = lazy(loadCheckout)
const Track = lazy(() => import('./pages/Track'))
const SignIn = lazy(() => import('./pages/SignIn'))
const Account = lazy(() => import('./pages/Account'))
// Pages few visitors open from the first screen: not part of the first
// download, so the front page and the product pages open sooner.
const About = lazy(() => import('./pages/About'))
const Contact = lazy(() => import('./pages/Contact'))
const ReportProblem = lazy(() => import('./pages/ReportProblem'))
const Search = lazy(() => import('./pages/Search'))
const SoldOut = lazy(() => import('./pages/SoldOut'))
const ReturnsPolicy = lazy(() => import('./pages/Policy').then((m) => ({ default: m.ReturnsPolicy })))
const TermsPolicy = lazy(() => import('./pages/Policy').then((m) => ({ default: m.TermsPolicy })))
const PrivacyPolicy = lazy(() => import('./pages/Policy').then((m) => ({ default: m.PrivacyPolicy })))

function Later({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Loading label="Opening the page" />}>{children}</Suspense>
}

// The shop needs the settings, delivery charges and the cart; the admin does not.
function ShopProviders() {
  return (
    <SiteProvider>
      <CartProvider>
        <Outlet />
      </CartProvider>
    </SiteProvider>
  )
}

// Every URL, from docs/blueprint.md (part 6, sitemap).
// Routes inside <RootLayout> get the site header and footer.
function App() {
  return (
    <Routes>
      {/* Admin: never linked from the shop (blueprint rule 8) */}
      <Route
        path="admin/*"
        element={
          <Suspense fallback={<Loading label="Opening the admin" />}>
            <AdminApp />
          </Suspense>
        }
      />

      <Route element={<ShopProviders />}>
        <Route element={<RootLayout />}>
          <Route index element={<Home />} />
          <Route path="shop" element={<Shop />} />
          <Route path="shop/:category" element={<Shop />} />
          <Route path="product/:slug" element={<Product />} />
          <Route path="search" element={<Later><Search /></Later>} />
          <Route path="sold-out" element={<Later><SoldOut /></Later>} />
          <Route path="coming-soon" element={<ComingSoon />} />
          <Route path="cart" element={<Cart />} />
          <Route path="order/:number" element={<OrderConfirmation />} />
          <Route path="track" element={<Later><Track /></Later>} />
          <Route path="signin" element={<Later><SignIn /></Later>} />
          <Route path="account" element={<Later><Account /></Later>} />
          <Route path="about" element={<Later><About /></Later>} />
          <Route path="contact" element={<Later><Contact /></Later>} />
          <Route path="report" element={<Later><ReportProblem /></Later>} />
          <Route path="policies/returns" element={<Later><ReturnsPolicy /></Later>} />
          <Route path="policies/terms" element={<Later><TermsPolicy /></Later>} />
          <Route path="policies/privacy" element={<Later><PrivacyPolicy /></Later>} />
          <Route path="*" element={<NotFound />} />
        </Route>

        {/* Checkout has its own quiet header */}
        <Route element={<CheckoutLayout />}>
          <Route path="checkout" element={<Later><Checkout /></Later>} />
        </Route>
      </Route>
    </Routes>
  )
}

export default App

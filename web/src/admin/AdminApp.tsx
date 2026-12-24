import { lazy, Suspense } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router'
import { Loading } from '../components/ui/LoadState'
import { useAdmin } from './core/AdminContext'
import { AdminLayout } from './core/AdminLayout'
import AdminLogin from './core/AdminLogin'
import { AdminProvider } from './core/AdminProvider'

// Each module is its own download, fetched the first time you open one of its
// pages, so the phone loads only what it shows.
const today = () => import('./modules/today')
const sell = () => import('./modules/sell')
const catalog = () => import('./modules/catalog')
const launch = () => import('./modules/launch')
const insights = () => import('./modules/insights')
const setup = () => import('./modules/setup')

const AdminToday = lazy(() => today().then((m) => ({ default: m.AdminToday })))
const AdminLaunch = lazy(() => launch().then((m) => ({ default: m.AdminLaunch })))
const AdminLaunchProduct = lazy(() => launch().then((m) => ({ default: m.AdminLaunchProduct })))
const AdminOrders = lazy(() => sell().then((m) => ({ default: m.AdminOrders })))
const AdminOrder = lazy(() => sell().then((m) => ({ default: m.AdminOrder })))
const AdminPackingSlip = lazy(() => sell().then((m) => ({ default: m.AdminPackingSlip })))
const AdminBlockedPhones = lazy(() => sell().then((m) => ({ default: m.AdminBlockedPhones })))
const AdminCustomers = lazy(() => sell().then((m) => ({ default: m.AdminCustomers })))
const AdminReviews = lazy(() => sell().then((m) => ({ default: m.AdminReviews })))
const AdminProducts = lazy(() => catalog().then((m) => ({ default: m.AdminProducts })))
const AdminProductEdit = lazy(() => catalog().then((m) => ({ default: m.AdminProductEdit })))
const AdminCategories = lazy(() => catalog().then((m) => ({ default: m.AdminCategories })))
const AdminReports = lazy(() => insights().then((m) => ({ default: m.AdminReports })))
const AdminInsights = lazy(() => insights().then((m) => ({ default: m.AdminInsights })))
const AdminProblems = lazy(() => insights().then((m) => ({ default: m.AdminProblems })))
const AdminAdvisor = lazy(() => insights().then((m) => ({ default: m.AdminAdvisor })))
const AdminSettings = lazy(() => setup().then((m) => ({ default: m.AdminSettings })))
const AdminDelivery = lazy(() => setup().then((m) => ({ default: m.AdminDelivery })))
const AdminActivity = lazy(() => setup().then((m) => ({ default: m.AdminActivity })))
const AdminSecurity = lazy(() => setup().then((m) => ({ default: m.AdminSecurity })))

// Everything under /admin. Loaded only when someone opens /admin (a separate
// file in the build), and never linked from the shop.
export default function AdminApp() {
  return (
    <AdminProvider>
      {/* Search engines must never list admin pages */}
      <meta name="robots" content="noindex, nofollow" />
      <Routes>
        <Route path="login" element={<AdminLogin />} />
        <Route element={<RequireAdmin />}>
          <Route path="orders/:number/slip" element={<AdminPackingSlip />} />
          <Route element={<AdminLayout />}>
            <Route index element={<AdminToday />} />
            <Route path="launch" element={<AdminLaunch />} />
            <Route path="launch/:id" element={<AdminLaunchProduct />} />
            <Route path="orders" element={<AdminOrders />} />
            <Route path="orders/:number" element={<AdminOrder />} />
            <Route path="products" element={<AdminProducts />} />
            <Route path="products/new" element={<AdminProductEdit />} />
            <Route path="products/:id" element={<AdminProductEdit />} />
            <Route path="categories" element={<AdminCategories />} />
            <Route path="insights" element={<AdminInsights />} />
            <Route path="reports" element={<AdminReports />} />
            <Route path="problems" element={<AdminProblems />} />
            <Route path="advisor" element={<AdminAdvisor />} />
            <Route path="delivery" element={<AdminDelivery />} />
            <Route path="settings" element={<AdminSettings />} />
            <Route path="activity" element={<AdminActivity />} />
            <Route path="security" element={<AdminSecurity />} />
            <Route path="blocked-phones" element={<AdminBlockedPhones />} />
            <Route path="customers" element={<AdminCustomers />} />
            <Route path="reviews" element={<AdminReviews />} />
            <Route path="*" element={<AdminNotFound />} />
          </Route>
        </Route>
      </Routes>
    </AdminProvider>
  )
}

// The auth guard: not logged in -> the login page, which comes back here after.
function RequireAdmin() {
  const { admin } = useAdmin()
  const location = useLocation()
  if (admin === undefined) return <Loading label="Checking your login" />
  if (admin === null) return <Navigate to="/admin/login" replace state={{ from: location.pathname + location.search }} />
  return (
    <Suspense fallback={<Loading label="Opening the page" />}>
      <Outlet />
    </Suspense>
  )
}

function AdminNotFound() {
  return <p className="py-24 text-center text-body-lg text-ink-muted">There is no admin page at this address.</p>
}

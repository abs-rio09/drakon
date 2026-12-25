// Calls to the admin API (/api/admin/...). The browser sends the session
// cookie by itself (it is HttpOnly: this code can never read it), and it
// adds the Origin header to every change, which the server checks.
import { ApiError, apiFetch, type ApiInit } from '../../lib/api'
import { isActionPath } from './actionPath'
import type {
  ActivityPage,
  AgentRun,
  AgentStatus,
  AgentSuggestion,
  BriefState,
  SuggestionStatus,
  CustomerReport,
  Problems,
  ReportStatus,
  ReviewList,
  ReviewStatus,
  Admin,
  AdminCategory,
  AdminDelivery,
  AdminOrder,
  AdminProduct,
  AdminProductRow,
  ImageInput,
  InterestList,
  LaunchRace,
  BatchLine,
  ProductInput,
  ProductStatus,
  ReturnInput,
  SettingRow,
  VariantInput,
  BlockedPhone,
  CustomerList,
  Funnel,
  Shares,
  Speed,
  CallListRow,
  Dashboard,
  Today,
  SecurityInfo,
  TwoStepInfo,
  TwoStepSetup,
  OrderPage,
  OrderReturn,
  OrderStatus,
  LowStock,
  Report,
  Insights,
  SuggestionList,
  StockMovement,
} from './types'

// Called when any admin request answers 401 (session ended), so the app
// can go back to the login page. AdminProvider sets it.
let onUnauthorized: () => void = () => {}

export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler
}

// Called when a risky action answers 403 CONFIRM_PASSWORD (the password
// was not typed in the last 10 minutes). It shows the password box and
// resolves true once the password is confirmed, false on Cancel.
// AdminProvider sets it.
let askPassword: () => Promise<boolean> = async () => false

export function setConfirmHandler(handler: () => Promise<boolean>) {
  askPassword = handler
}

export async function adminFetch<T>(path: string, init?: ApiInit): Promise<T> {
  try {
    return await apiFetch<T>('/api/admin' + path, init)
  } catch (err) {
    if (err instanceof ApiError && err.status === 401 && path !== '/login' && path !== '/login/code') onUnauthorized()
    // A risky action: ask for the password once, then send it again.
    if (err instanceof ApiError && err.status === 403 && err.code === 'CONFIRM_PASSWORD' && (await askPassword())) {
      return apiFetch<T>('/api/admin' + path, init)
    }
    throw err
  }
}

// For a plain link (the CSV download), which cannot answer a 403 with the
// password box: ask the server first, and show the box when needed.
// A confirmation that ends in under 30 seconds is asked again now.
export async function ensureConfirmed(): Promise<boolean> {
  const { confirmedUntil } = await adminFetch<{ confirmedUntil: string | null }>('/confirm')
  if (confirmedUntil && Date.parse(confirmedUntil) - Date.now() > 30_000) return true
  return askPassword()
}

export const adminPost = <T>(path: string, body: unknown = {}) => adminFetch<T>(path, { method: 'POST', body })

// ---------- Login ----------

export const getMe = () => adminFetch<{ admin: Admin }>('/me').then((d) => d.admin)

// With 2-step login on, the password alone answers needsCode, and the
// login ends with loginCode.
export const login = (email: string, password: string) =>
  adminPost<{ admin?: Admin; needsCode?: boolean }>('/login', { email, password })

export const loginCode = (code: string) => adminPost<{ admin: Admin }>('/login/code', { code }).then((d) => d.admin)

export const logout = () => adminPost<{ ok: boolean }>('/logout')

// ---------- Security ----------

export const confirmPassword = (password: string) => adminPost<{ confirmedUntil: string }>('/confirm', { password })
export const getSecurity = () => adminFetch<SecurityInfo>('/security')
export const logoutOtherDevices = () => adminPost<SecurityInfo>('/sessions/logout-others')
export const getTwoStep = () => adminFetch<TwoStepInfo>('/two-step')
export const startTwoStep = () => adminPost<TwoStepSetup>('/two-step/setup')
export const enableTwoStep = (code: string) => adminPost<{ backupCodes: string[] }>('/two-step/enable', { code })
export const disableTwoStep = (code: string) => adminPost<TwoStepInfo>('/two-step/disable', { code })
export const renewBackupCodes = () => adminPost<{ backupCodes: string[] }>('/two-step/backup-codes')

// ---------- Orders ----------

export const getDashboard = () => adminFetch<Dashboard>('/dashboard')
export const getToday = () => adminFetch<Today>('/today')

export const getStockBook = (id: number, offset: number) =>
  adminFetch<{ movements: StockMovement[]; pageSize: number }>(`/products/${id}/stock-book?offset=${offset}`)
export const getLowStock = () => adminFetch<LowStock>('/products/low-stock')

export const getReport = (from: string, to: string) =>
  adminFetch<Report>(`/reports/summary?${new URLSearchParams({ from, to })}`)

export const getInsights = (days: number) => adminFetch<Insights>(`/insights?days=${days}`)

export function getOrders(params: { status?: string; q?: string; limit?: number; offset?: number }) {
  const query = new URLSearchParams()
  if (params.status) query.set('status', params.status)
  if (params.q) query.set('q', params.q)
  if (params.limit !== undefined) query.set('limit', String(params.limit))
  if (params.offset !== undefined) query.set('offset', String(params.offset))
  const qs = query.toString()
  return adminFetch<OrderPage>('/orders' + (qs ? `?${qs}` : ''))
}

export const getCallList = () =>
  adminFetch<{ orders: CallListRow[]; codConfirmHours: number }>('/orders/call-list')

export type AdminOrderAnswer = { order: AdminOrder; returns: OrderReturn[] }

export const getAdminOrder = (number: string) => adminFetch<AdminOrderAnswer>(`/orders/${encodeURIComponent(number)}`)

export type MoveRequest = { to: OrderStatus; reason?: string; courierName?: string; trackingCode?: string }

export const moveOrder = (number: string, body: MoveRequest) =>
  adminPost<AdminOrderAnswer>(`/orders/${encodeURIComponent(number)}/status`, body)

export const recordReturn = (number: string, body: ReturnInput) =>
  adminPost<AdminOrderAnswer>(`/orders/${encodeURIComponent(number)}/returns`, body)

export const saveOrderNote = (number: string, note: string) =>
  adminFetch<AdminOrderAnswer>(`/orders/${encodeURIComponent(number)}/note`, { method: 'PUT', body: { note } })

// ---------- Comments and reviews ----------

export const getReviews = (status: ReviewStatus) => adminFetch<ReviewList>(`/reviews?status=${status}`)
export const setReviewStatus = (id: number, status: 'PUBLISHED' | 'HIDDEN') =>
  adminFetch<{ ok: true }>(`/reviews/${id}`, { method: 'PUT', body: { status } })

// ---------- Blocked phones ----------

export const getSpeed = () => adminFetch<Speed>('/speed')
export const getShares = () => adminFetch<Shares>('/shares')
export const getFunnel = (days: number) => adminFetch<Funnel>(`/funnel?days=${days}`)
export const getCustomers = () => adminFetch<CustomerList>('/customers')
export const getBlockedPhones = () => adminFetch<{ phones: BlockedPhone[] }>('/blocked-phones').then((d) => d.phones)

export const blockPhone = (phone: string, reason: string) =>
  adminPost<{ phones: BlockedPhone[] }>('/blocked-phones', { phone, reason }).then((d) => d.phones)

export const unblockPhone = (phone: string) =>
  adminPost<{ phones: BlockedPhone[] }>('/blocked-phones/unblock', { phone }).then((d) => d.phones)

// ---------- Products ----------

type ProductAnswer = { product: AdminProduct }
const product = (p: Promise<ProductAnswer>) => p.then((d) => d.product)

export function getAdminProducts(params: { status?: string; category?: string; q?: string }) {
  const query = new URLSearchParams()
  if (params.status) query.set('status', params.status)
  if (params.category) query.set('category', params.category)
  if (params.q) query.set('q', params.q)
  const qs = query.toString()
  return adminFetch<{ products: AdminProductRow[]; counts: Record<ProductStatus, number> }>('/products' + (qs ? `?${qs}` : ''))
}

export const getAdminProduct = (id: number) => product(adminFetch(`/products/${id}`))
export const createProduct = (body: ProductInput) => product(adminPost('/products', body))
export const updateProduct = (id: number, body: ProductInput) => product(adminFetch(`/products/${id}`, { method: 'PUT', body }))

export const publishProduct = (id: number, prices: { variantId: number; pricePaisa: number }[]) =>
  product(adminPost(`/products/${id}/publish`, { prices }))
export const showComingSoon = (id: number) => product(adminPost(`/products/${id}/coming-soon`))
export const hideComingSoon = (id: number) => product(adminPost(`/products/${id}/hide`))
export const getInterests = (id: number, district: string | null = null) =>
  adminFetch<InterestList>(`/products/${id}/interests` + districtQuery(district))
// The interest list as a CSV file: a plain link (the browser downloads it
// with the session cookie), so it is a URL, not a fetch.
export const interestsCsvUrl = (id: number, district: string | null = null) =>
  `/api/admin/products/${id}/interests.csv` + districtQuery(district)
// null = every district; '' (people who left it empty) travels as "-".
function districtQuery(district: string | null) {
  return district === null ? '' : `?district=${encodeURIComponent(district === '' ? '-' : district)}`
}
export const getLaunch = () => adminFetch<LaunchRace>('/launch')
export const startBatch = (id: number, lines: BatchLine[]) => product(adminPost(`/products/${id}/start-batch`, { lines }))
export const setInterestGoal = (id: number, goal: number | null) =>
  adminFetch<InterestList>(`/products/${id}/interest-goal`, { method: 'PUT', body: { goal } })
export const archiveProduct = (id: number, reason: string) => product(adminPost(`/products/${id}/archive`, { reason }))
export const reactivateProduct = (id: number, reason: string) => product(adminPost(`/products/${id}/reactivate`, { reason }))

export const addVariant = (productId: number, body: VariantInput) => product(adminPost(`/products/${productId}/variants`, body))
export const updateVariant = (id: number, body: VariantInput) => product(adminFetch(`/variants/${id}`, { method: 'PUT', body }))
export const changeStock = (id: number, body: { change: number; reason: 'RESTOCK' | 'ADJUST'; note: string }) =>
  product(adminPost(`/variants/${id}/stock`, body))
export const priceFix = (id: number, body: { pricePaisa: number; reason: string }) => product(adminPost(`/variants/${id}/price-fix`, body))

export const addImage = (productId: number, body: ImageInput) => product(adminPost(`/products/${productId}/images`, body))
export const updateImage = (id: number, body: ImageInput) => product(adminFetch(`/images/${id}`, { method: 'PUT', body }))
export const reorderImages = (productId: number, ids: number[]) =>
  product(adminFetch(`/products/${productId}/images/order`, { method: 'PUT', body: { ids } }))
export const removeImage = (id: number) => product(adminFetch(`/images/${id}`, { method: 'DELETE' }))

// ---------- Categories ----------

export const getAdminCategories = () => adminFetch<{ categories: AdminCategory[] }>('/categories').then((d) => d.categories)

type CategoriesAnswer = { categories: AdminCategory[] }
const categories = (p: Promise<CategoriesAnswer>) => p.then((d) => d.categories)

export const createCategory = (body: { slug?: string; name: string; image: string; isActive: boolean }) =>
  categories(adminPost('/categories', body))
export const updateCategory = (id: number, body: { name: string; image: string; isActive: boolean }) =>
  categories(adminFetch(`/categories/${id}`, { method: 'PUT', body }))
export const reorderCategories = (ids: number[]) => categories(adminFetch('/categories/order', { method: 'PUT', body: { ids } }))

// ---------- Settings ----------

export const getAdminSettings = () => adminFetch<{ settings: SettingRow[] }>('/settings').then((d) => d.settings)
export const saveSettings = (values: Record<string, number | boolean | string>) =>
  adminFetch<{ settings: SettingRow[] }>('/settings', { method: 'PUT', body: { values } }).then((d) => d.settings)

export const changePassword = (currentPassword: string, newPassword: string) =>
  adminPost<{ ok: boolean }>('/password', { currentPassword, newPassword })

// ---------- Delivery ----------

export const getAdminDelivery = () => adminFetch<AdminDelivery>('/delivery')

export const getSuggestions = (district: string) =>
  adminFetch<SuggestionList>(`/delivery/suggestions?${new URLSearchParams({ district })}`)
export const addSuggestion = (body: { district: string; cityAreaId: number | null; name: string }) =>
  adminPost<SuggestionList>('/delivery/suggestions', body)
export const setSuggestionActive = (id: number, isActive: boolean) =>
  adminFetch<SuggestionList>(`/delivery/suggestions/${id}`, { method: 'PUT', body: { isActive } })

export type ZoneInput = { name: string; chargePaisa: number; freeOverPaisa: number | null; isActive: boolean }
export const createZone = (body: { code: string; name: string; chargePaisa: number; freeOverPaisa: number | null }) =>
  adminPost<AdminDelivery>('/delivery/zones', body)
export const updateZone = (id: number, body: ZoneInput) => adminFetch<AdminDelivery>(`/delivery/zones/${id}`, { method: 'PUT', body })

export type AreaInput = { label: string; hint: string; zoneId: number; isActive: boolean }
export const createArea = (body: { district: string; label: string; hint: string; zoneId: number }) =>
  adminPost<AdminDelivery>('/delivery/areas', body)
export const updateArea = (id: number, body: AreaInput) => adminFetch<AdminDelivery>(`/delivery/areas/${id}`, { method: 'PUT', body })

// ---------- Activity (audit log) ----------

// One of: everything, one product (with its variants, photos), one order
// (by number), or one table. before = nextBefore of the last page.
export type ActivityFilter = { product?: number; order?: string; table?: string; before?: number }

export function getActivity(filter: ActivityFilter) {
  const q = new URLSearchParams()
  if (filter.product) q.set('product', String(filter.product))
  if (filter.order) q.set('order', filter.order)
  if (filter.table) q.set('table', filter.table)
  if (filter.before) q.set('before', String(filter.before))
  const qs = q.toString()
  return adminFetch<ActivityPage>('/activity' + (qs ? '?' + qs : ''))
}

// ---------- Problems (site errors + customer reports) ----------

export const getProblems = (status?: ReportStatus) =>
  adminFetch<Problems>('/problems' + (status ? `?status=${status}` : ''))

export const updateReport = (id: number, status: ReportStatus, adminNote: string) =>
  adminFetch<{ report: CustomerReport }>(`/reports/${id}`, { method: 'PUT', body: { status, adminNote } }).then((d) => d.report)

// ---------- AI Advisor ----------

export const getAgent = () => adminFetch<AgentStatus>('/agent')
export const getAgentChat = (id: string) => adminFetch<{ runs: AgentRun[] }>(`/agent/chats/${encodeURIComponent(id)}`).then((d) => d.runs)
// Can take up to about a minute and a half on the free model.
export const askAgent = (conversationId: string, question: string, deep: boolean) =>
  adminPost<{ run: AgentRun }>('/agent/ask', { conversationId, question, deep }).then((d) => d.run)
export const getBrief = () => adminFetch<BriefState>('/agent/brief')
export const writeBrief = () => adminPost<BriefState>('/agent/brief')
export const decideSuggestion = (id: number, status: SuggestionStatus) =>
  adminFetch<{ suggestion: AgentSuggestion }>(`/agent/suggestions/${id}`, { method: 'PUT', body: { status } }).then((d) => d.suggestion)

// Sends a suggestion's action through its normal admin route (that route's
// own checks, password step and audit log), then marks the suggestion done.
export async function runSuggestionAction(s: AgentSuggestion) {
  const a = s.action
  if (!a || a.method !== 'PUT' || !isActionPath(a.path)) throw new Error('This action cannot run here.')
  await adminFetch<unknown>(a.path, { method: 'PUT', body: a.body ?? {} })
  return adminFetch<{ suggestion: AgentSuggestion }>(`/agent/suggestions/${s.id}`, { method: 'PUT', body: { ran: true } }).then((d) => d.suggestion)
}

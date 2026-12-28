// Small typed helpers for calling the Go API. Every call goes to /api/...
// on the same site (Vite forwards it to Go in dev, the Worker in production).
import type { Category, DeliveryInfo, OrderStatus, OrderView, PlacedOrder, Product, PublicSettings, Quote } from './types'

// The API's error shape: {"error":{"code":"UPPER_SNAKE","message":"...","fields":{...}}}
export class ApiError extends Error {
  status: number
  code: string
  fields: Record<string, string>

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}

type ErrorBody = { error?: { code?: string; message?: string; fields?: Record<string, string> } }

export type ApiInit = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal }

// Sends one request and returns the JSON answer. Throws ApiError for an
// error answer, and for network problems (code NETWORK).
export async function apiFetch<T>(path: string, init?: ApiInit): Promise<T> {
  let res: Response
  let text: string
  try {
    res = await fetch(path, {
      method: init?.method ?? 'GET',
      headers: init?.body !== undefined ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: init?.signal,
    })
    // Inside the try: the connection can also drop in the middle of an answer.
    text = await res.text()
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError(0, 'NETWORK', 'We could not reach the shop. Check your internet connection and try again.')
  }

  let data: unknown = null
  let isJson = true
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    // Not JSON: for example the Go server is down and the proxy answered,
    // or the host sent its own "waking up" page with a 200.
    isJson = false
  }
  if (!res.ok || !isJson) {
    const e = (data as ErrorBody | null)?.error
    if (e?.code && e.message) throw new ApiError(res.status, e.code, e.message, e.fields ?? {})
    throw new ApiError(res.status, 'UNAVAILABLE', 'The shop is not answering right now. Please try again in a moment.')
  }
  return data as T
}

// ---------- Catalog ----------

// Coming-soon demos (status COMING_SOON). No interest count: only the
// owner sees how many, in admin.
export const getComingSoon = () => apiFetch<{ products: Product[] }>('/api/products/coming-soon').then((d) => d.products)

export type InterestForm = { visitorKey: string; name?: string; district?: string; email?: string }

// "I'm interested" in a coming-soon product (the heart). added = false:
// this browser (or this email) was already counted; not an error.
export const addInterest = (slug: string, form: InterestForm) =>
  apiFetch<{ added: boolean }>(`/api/products/${encodeURIComponent(slug)}/interest`, {
    method: 'POST',
    body: form,
  })

// The heart tapped again: this browser is no longer interested.
export const removeInterest = (slug: string, visitorKey: string) =>
  apiFetch<{ removed: boolean }>(`/api/products/${encodeURIComponent(slug)}/interest`, {
    method: 'DELETE',
    body: { visitorKey },
  })

export const getCategories = () => apiFetch<{ categories: Category[] }>('/api/categories').then((d) => d.categories)

export type ProductPage = { products: Product[]; total: number; limit: number; offset: number }

export function getProducts(params: { category?: string; q?: string; limit?: number; offset?: number } = {}) {
  const query = new URLSearchParams()
  if (params.category) query.set('category', params.category)
  if (params.q) query.set('q', params.q)
  if (params.limit !== undefined) query.set('limit', String(params.limit))
  if (params.offset !== undefined) query.set('offset', String(params.offset))
  const qs = query.toString()
  return apiFetch<ProductPage>('/api/products' + (qs ? `?${qs}` : ''))
}

// The first page of products on sale, all or one collection. The shop
// page, the home page's collection counts and the archive's "next run" links
// share it through one cache key (shopKey), so it is loaded once. The shop
// has under 100 pieces, so this page holds all of them.
export const shopPageSize = 100
export const shopKey = (category?: string) => `shop:${category ?? 'all'}`
export const getShopFirstPage = (category?: string) => getProducts({ category, limit: shopPageSize })

export const getFeatured = () => apiFetch<{ products: Product[]; hero: Product | null }>('/api/products/featured')

export const getProduct = (slug: string) =>
  apiFetch<{ product: Product; related: Product[] }>(`/api/products/${encodeURIComponent(slug)}`)

export const getSoldOut = () => apiFetch<{ products: Product[] }>('/api/sold-out').then((d) => d.products)

// ---------- Delivery, settings, checkout ----------

export const getDeliveryInfo = () => apiFetch<DeliveryInfo>('/api/delivery/areas')

export const getPublicSettings = () => apiFetch<PublicSettings>('/api/settings/public')

export type QuoteRequest = {
  items: { variantId: number; qty: number }[]
  deliveryAreaId?: number
}

export const postQuote = (body: QuoteRequest, signal?: AbortSignal) =>
  apiFetch<Quote>('/api/checkout/quote', { method: 'POST', body, signal })

// ---------- Orders (Cash on Delivery) ----------

export type OrderRequest = {
  items: { variantId: number; qty: number }[]
  deliveryAreaId: number
  name: string
  phone: string
  email: string
  area: string
  address: string
  courierNote: string
  isGift: boolean
  giftName: string
  giftPhone: string
  giftNote: string
  hidePrices: boolean
}

// One random key for each checkout. The server answers the same key and the
// same details with the same order, so pressing Place order again after a
// lost connection never makes a second one.
export function newRequestKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export const placeOrder = (body: OrderRequest, requestKey: string) =>
  apiFetch<PlacedOrder>('/api/orders', { method: 'POST', body, headers: { 'Idempotency-Key': requestKey } })

// Find an order with its number and the phone it was placed with, or with
// the secret token this browser saved when the order was placed.
export type OrderLookup = { orderNumber: string; phone?: string; token?: string }

export const trackOrder = (lookup: OrderLookup) =>
  apiFetch<{ order: OrderView }>('/api/orders/track', { method: 'POST', body: lookup }).then((d) => d.order)

export type OrderStatusRow = { orderNumber: string; status: OrderStatus }

export const orderStatuses = (orders: { orderNumber: string; token: string }[]) =>
  apiFetch<{ statuses: OrderStatusRow[] }>('/api/orders/statuses', { method: 'POST', body: { orders } }).then((d) => d.statuses)

export const cancelOrder = (lookup: OrderLookup & { reason?: string }) =>
  apiFetch<{ order: OrderView }>('/api/orders/cancel', { method: 'POST', body: lookup }).then((d) => d.order)

// ---------- Problems ----------

export type ReportTopic = 'order' | 'delivery' | 'product' | 'website' | 'other'
export type ReportForm = { topic: ReportTopic | ''; message: string; page?: string; contact?: string }

// "Something wrong? Tell us" (POST /api/reports, rate limited per IP).
export const sendReport = (form: ReportForm) => apiFetch<{ ok: true }>('/api/reports', { method: 'POST', body: form })

// ---------- Comments and reviews ----------

// rating null = a comment without stars. The list holds only what the owner
// made public (newest first, at most 100); total and average count them all.
export type Review = { id: number; name: string; rating: number | null; message: string; createdAt: string }
export type ReviewPage = { reviews: Review[]; total: number; rated: number; average: number }

export const getReviews = (slug: string) => apiFetch<ReviewPage>(`/api/products/${encodeURIComponent(slug)}/reviews`)

// No account needed; saved as waiting until the owner approves it.
export const addReview = (slug: string, form: { name: string; message: string; rating: number | null }) =>
  apiFetch<{ ok: true }>(`/api/products/${encodeURIComponent(slug)}/reviews`, { method: 'POST', body: form })

// ---------- Customer accounts (Sign in with Google) ----------

export type Customer = { email: string; name: string }
// customer: null = a guest. signinOn: show the sign-in at all (false until
// the Google settings are on the server).
export type Me = { customer: Customer | null; signinOn: boolean }

export const getMe = () => apiFetch<Me>('/api/me')

// A heart of the signed-in customer (status: COMING_SOON, ACTIVE, SOLD_OUT).
export type Heart = { slug: string; name: string; status: string; thumb: string }

// Moves this browser's guest hearts to the account and answers all of the
// account's hearts, newest first (POST /api/me/hearts).
export const syncHearts = (visitorKey: string) =>
  apiFetch<{ hearts: Heart[] }>('/api/me/hearts', { method: 'POST', body: { visitorKey } }).then((d) => d.hearts)

export async function signOut(): Promise<void> {
  const res = await fetch('/api/me/signout', { method: 'POST' }).catch(() => null)
  if (!res || (!res.ok && res.status !== 204)) {
    throw new ApiError(res?.status ?? 0, 'SIGNOUT_FAILED', 'We could not sign you out. Please try again.')
  }
}

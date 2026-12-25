// The shapes the admin API sends (api/internal/httpapi/admin_*.go).
// Money is whole paisa; format it only with formatTaka().

export type Admin = {
  id: number
  email: string
  role: 'OWNER'
}

export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED'

export type MoneyCount = { orders: number; totalPaisa: number }

// GET /api/admin/dashboard
export type Dashboard = {
  counts: Record<OrderStatus, number>
  placedToday: MoneyCount
  deliveredToday: MoneyCount
  deliveredLast7Days: MoneyCount
  currency: string
}

// A Coming soon product passed 25/50/75/100 % of its interest goal (found by the hourly sweep).
export type Milestone = {
  productId: number
  name: string
  slug: string
  goal: number
  percent: number
  interested: number
  reachedAt: string
}

// GET /api/admin/today: the facts behind the Today inbox (modules/today/inbox.ts).
export type Today = {
  numbers: Dashboard
  firstCancelsAt: string | null // when the oldest unconfirmed order cancels itself
  codConfirmHours: number
  goalsReached: { id: number; name: string; interested: number; goal: number }[]
  comingSoon: number
  lowStock: LowStock
  milestones?: Milestone[] // last 14 days, newest first (optional: the web can deploy before the API)
  reviewsWaiting?: number // comments and reviews to approve (optional: same reason)
}

// GET /api/admin/products/low-stock
export type LowStock = {
  threshold: number
  variants: { variantId: number; productId: number; productName: string; label: string; name: string; sku: string; stock: number; isLimited: boolean }[]
}

// GET /api/admin/reports/summary
export type Report = {
  from: string
  to: string
  delivered: MoneyCount
  deliveryPaisa: number
  goodsPaisa: number
  refunds: MoneyCount
  netPaisa: number
  placed: MoneyCount
  cancelled: MoneyCount
  days: { date: string; orders: number; totalPaisa: number }[]
  topProducts: { productId: number; name: string; qty: number; totalPaisa: number }[]
  currency: string
}

// One row of GET /api/admin/orders
export type AdminOrderRow = {
  orderNumber: string
  status: OrderStatus
  name: string
  phone: string
  district: string
  districtArea: string | null
  zoneCode: string
  itemCount: number
  totalPaisa: number
  currency: string
  placedAt: string
  confirmedAt?: string
  shippedAt?: string
  deliveredAt?: string
  cancelledAt?: string
  cancelReason?: string
  courierName?: string
  cancelsAt?: string // PENDING only
}

export type OrderPage = { orders: AdminOrderRow[]; total: number; limit: number; offset: number }

// One row of GET /api/admin/orders/call-list
export type CallListRow = {
  orderNumber: string
  name: string
  phone: string
  district: string
  districtArea: string | null
  zoneCode: string
  itemCount: number
  totalPaisa: number
  currency: string
  placedAt: string
  cancelsAt: string
  minutesLeft: number
}

export type AdminOrderItem = {
  id: number // the order line (returns point to it)
  variantId: number
  productId: number
  productSlug: string
  productName: string
  variantLabel: string
  sku: string
  thumb: string
  qty: number
  unitPricePaisa: number
  lineTotalPaisa: number
  returnedQty: number
}

export type AdminStep = {
  from: OrderStatus | null
  to: OrderStatus
  at: string
  by: 'CUSTOMER' | 'ADMIN' | 'SYSTEM'
  adminEmail: string | null
  note: string
}

// GET /api/admin/orders/{number}: everything, including personal data.
export type AdminOrder = {
  orderNumber: string
  status: OrderStatus
  placedAt: string
  confirmedAt: string | null
  shippedAt: string | null
  deliveredAt: string | null
  cancelledAt: string | null
  cancelReason: string | null
  cancelsAt: string | null
  nextMoves: OrderStatus[]
  customer: { name: string; phone: string; email: string | null }
  delivery: {
    district: string
    districtArea: string | null
    area: string
    address: string
    courierNote: string
    zoneCode: string
  }
  gift: { isGift: boolean; receiverName: string | null; receiverPhone: string | null; note: string; hidePrices: boolean }
  courier: { name: string | null; tracking: string | null }
  items: AdminOrderItem[]
  subtotalPaisa: number
  deliveryPaisa: number
  totalPaisa: number
  currency: string
  paymentMethod: string
  payments: {
    method: string
    amountPaisa: number
    currency: string
    status: 'PENDING' | 'COLLECTED' | 'REFUNDED' | 'VOID'
    collectedAt: string | null
    ref: string | null
  }[]
  timeline: AdminStep[]
  adminNote: string
  phoneHistory: Partial<Record<OrderStatus, number>>
  phoneBlocked: boolean
  returnUntil: string | null // DELIVERED only: the last moment for a return
  refundedPaisa: number
}

export type BlockedPhone = { phone: string; reason: string; blockedAt: string; blockedBy: string | null }

export type RefundMethod = 'BKASH' | 'NAGAD' | 'CASH'

// A return recorded on a delivered order (blueprint rule 3).
export type OrderReturn = {
  id: number
  reasonType: 'COMPANY_FAULT' | 'OTHER'
  note: string
  deliveryPaidBy: 'COMPANY' | 'CUSTOMER'
  refundPaisa: number
  currency: string
  refundMethod: RefundMethod | null
  refundRef: string
  status: 'COMPLETED'
  at: string
  adminEmail: string
  items: { orderItemId: number; productName: string; variantLabel: string; qty: number; resellable: boolean }[]
}

export type ReturnInput = {
  reasonType: 'COMPANY_FAULT' | 'OTHER'
  note: string
  deliveryPaidBy: 'COMPANY' | 'CUSTOMER'
  conditionChecked: boolean
  refundPaisa: number
  refundMethod: RefundMethod | ''
  refundRef: string
  items: { orderItemId: number; qty: number; resellable: boolean }[]
}

export type ProductStatus = 'DRAFT' | 'COMING_SOON' | 'ACTIVE' | 'SOLD_OUT' | 'ARCHIVED'

// GET /api/admin/products/{id}/interests: "I'm interested" sign-ups.
export type InterestList = {
  // signedIn: tapped while signed in to a customer account (Google).
  interests: { name: string; district: string; email: string; at: string; signedIn: boolean }[]
  count: number
  goal: number
  ownGoal: number | null // null = the default from Settings
  defaultGoal: number
  districts: { district: string; interested: number }[] // most first; '' = not given
  district: string | null // the filter in use (null = every district)
}

// GET /api/admin/launch: every coming-soon product, closest to its goal first.
export type LaunchRow = {
  id: number
  slug: string
  name: string
  thumb: string
  isLimited: boolean
  interested: number
  recent: number // sign-ups in the last `paceDays` days
  goal: number
  ownGoal: number | null
  minPricePaisa: number
  maxPricePaisa: number
}

export type LaunchRace = { products: LaunchRow[]; paceDays: number; defaultGoal: number }

// POST /api/admin/products/{id}/start-batch
export type BatchLine = { variantId: number; pricePaisa: number; pieces: number }

// One row of GET /api/admin/products
export type AdminProductRow = {
  id: number
  slug: string
  name: string
  status: ProductStatus
  isLimited: boolean
  categorySlug: string
  categoryName: string
  thumb: string
  variantCount: number
  emptyVariants: number
  totalStock: number
  minPricePaisa: number
  maxPricePaisa: number
  featuredOrder: number | null
  soldOutAt: string | null
  archivedAt: string | null
}

export type AdminImage = { id: number; url: string; thumbUrl: string; shortName: string; alt: string; sortOrder: number }

export type AdminVariant = {
  id: number
  sku: string
  label: string
  note: string
  pricePaisa: number
  currency: string
  stock: number
  imageIndex: number | null
  sortOrder: number
  isActive: boolean
}

export type ProductEvent = {
  type: 'PUBLISH' | 'COMING_SOON' | 'HIDE' | 'SOLD_OUT' | 'ARCHIVE' | 'REACTIVATE' | 'PRICE_FIX'
  actor: 'CUSTOMER' | 'ADMIN' | 'SYSTEM'
  reason: string
  oldValue: string | null
  newValue: string | null
  adminEmail: string | null
  at: string
}

export type StockMovement = {
  variantId: number
  sku: string
  change: number
  reason: 'ORDER' | 'CANCEL' | 'RETURN' | 'RESTOCK' | 'ADJUST'
  note: string
  orderNumber: string | null
  adminEmail: string | null
  at: string
}

// The form part of a product (POST / PUT /api/admin/products).
export type ProductInput = {
  name: string
  slug: string
  categorySlug: string
  kind: string
  variantKind: string
  isLimited: boolean
  editionSize: number | null
  purchaseLimit: number | null
  summary: string
  story: string[]
  details: { term: string; text: string }[]
  successorSlug: string | null
  featuredOrder: number | null
}

// GET /api/admin/products/{id}
export type AdminProduct = ProductInput & {
  id: number
  categoryName: string
  status: ProductStatus
  soldOutAt: string | null
  archivedAt: string | null
  createdAt: string
  updatedAt: string
  images: AdminImage[]
  variants: AdminVariant[]
  totalStock: number
  events: ProductEvent[]
  movements: StockMovement[]
  publishProblems: string[]
}

export type AdminCategory = {
  id: number
  slug: string
  name: string
  image: string
  sortOrder: number
  isActive: boolean
  productCount: number
}

export type VariantInput = {
  sku: string
  label: string
  note: string
  pricePaisa: number
  imageIndex: number | null
  sortOrder: number
  isActive?: boolean
  reason?: string // a new variant on a live product (saved in the record)
}

export type ImageInput = { url: string; thumbUrl: string; shortName: string; alt: string }

// GET /api/admin/settings
export type SettingRow = {
  key: string
  label: string
  kind: 'int' | 'bool' | 'text'
  min?: number
  max?: number
  unit?: string
  value: number | boolean | string
  description: string
  updatedAt: string
}

export type AdminZone = {
  id: number
  code: string
  name: string
  chargePaisa: number
  freeOverPaisa: number | null
  currency: string
  isActive: boolean
  activeAreas: number
}

export type AdminArea = {
  id: number
  district: string
  label: string
  hint: string
  zoneId: number
  sortOrder: number
  isActive: boolean
}

// GET /api/admin/delivery/suggestions
export type AreaSuggestion = { id: number; name: string; cityAreaId: number | null; cityAreaLabel: string | null; isActive: boolean }
export type SuggestionList = { district: string; suggestions: AreaSuggestion[] }

export type AdminDelivery = { zones: AdminZone[]; areas: AdminArea[]; freeDeliveryEnabled: boolean }

// GET /api/admin/insights (api/internal/httpapi/admin_insights.go)
export type InsightsTotals = { views: number; visitors: number; avgTimeMs: number; avgScroll: number }
export type InsightsKey = { key: string; views: number; visitors: number; avgTimeMs: number }
export type BoardRow = {
  id: number
  name: string
  slug: string
  status: string
  goal: number
  interested: number
  last7: number
  perDay: number
  daysToGoal: number | null
  views: number
  ratePct: number | null
}
export type Insights = {
  configured: boolean
  updatedAt: string | null
  from: string
  to: string
  days: { date: string; views: number; visitors: number; avgTimeMs: number }[]
  totals: InsightsTotals
  previous: InsightsTotals
  pages: InsightsKey[]
  sources: InsightsKey[]
  devices: InsightsKey[]
  cities: InsightsKey[]
  board: BoardRow[]
}

// GET /api/admin/activity: the audit log (migration 00013), newest first.
export type ActivityEntry = {
  id: number
  at: string
  requestId: string // the rows of one admin action share it
  action: string // the route, e.g. "PUT /api/admin/settings"
  targetTable: string
  targetId: string
  targetLabel: string
  op: 'INSERT' | 'UPDATE' | 'DELETE'
  before: Record<string, unknown> | null // only the changed columns (whole row for DELETE)
  after: Record<string, unknown> | null // only the changed columns (whole row for INSERT)
}

export type ActivityPage = { entries: ActivityEntry[]; nextBefore: number }

// GET /api/admin/security
export type LoginKind =
  | 'LOGIN'
  | 'WRONG_PASSWORD'
  | 'LOCKED'
  | 'UNKNOWN_EMAIL'
  | 'CONFIRM_FAILED'
  | 'LOGOUT_OTHERS'
  | 'CODE_WRONG'
  | 'BACKUP_CODE_USED'
  | 'TWO_STEP_ON'
  | 'TWO_STEP_OFF'
export type SecurityInfo = {
  sessions: { id: number; current: boolean; createdAt: string; lastSeenAt: string; expiresAt: string; ip: string; userAgent: string }[]
  logins: { at: string; kind: LoginKind; emailTried: string; ip: string; userAgent: string }[]
  confirmedUntil: string | null
}

// 2-step login (admin plan A6). available is false while the server has no
// TOTP_KEY setting.
export type TwoStepInfo = {
  twoStep: { on: boolean; onSince: string | null; backupLeft: number }
  available: boolean
}
export type TwoStepSetup = { secret: string; uri: string; qr: string }

// GET /api/admin/problems (migration 00019)
export type ReportStatus = 'NEW' | 'SEEN' | 'DONE'
export type CustomerReport = {
  id: number
  topic: 'order' | 'delivery' | 'product' | 'website' | 'other'
  message: string
  page: string
  contact: string
  device: '' | 'phone' | 'tablet' | 'desktop'
  status: ReportStatus
  adminNote: string
  createdAt: string
  updatedAt: string
}
// GET /api/admin/reviews: comments and reviews from product pages.
export type ReviewStatus = 'PENDING' | 'PUBLISHED' | 'HIDDEN'
export type AdminReview = {
  id: number
  name: string
  rating: number | null
  message: string
  status: ReviewStatus
  createdAt: string
  productName: string
  productSlug: string
}
export type ReviewList = { reviews: AdminReview[]; counts: Record<ReviewStatus, number> }

export type SiteError = {
  source: 'web' | 'api'
  place: string
  message: string
  hits: number
  days: number
  firstSeen: string
  lastSeen: string
}
export type Problems = {
  days: number
  health: { databaseMs: number; checkedAt: string }
  errors: SiteError[]
  errorDays: { date: string; web: number; api: number }[]
  reports: CustomerReport[]
  reportCounts: Record<ReportStatus, number>
  topicCounts: Record<string, number>
}

// ---------- AI Advisor (agent.go, migration 00020) ----------
export type AgentRunStatus = 'OK' | 'FAILED' | 'LIMIT'
export type AgentRun = {
  id: number
  conversationId: string
  kind: 'chat' | 'brief'
  deep: boolean
  model: string
  question: string
  answer: string
  toolsUsed: string[]
  status: AgentRunStatus
  error: string
  promptTokens: number
  completionTokens: number
  ms: number
  createdAt: string
}
export type AgentChat = { conversationId: string; question: string; kind: string; createdAt: string }
export type AgentStatus = {
  configured: boolean
  enabled: boolean
  model: string
  deepModel: string
  usedToday: number
  dailyLimit: number
  tokensToday: number
  chats: AgentChat[]
}

// The daily brief (migration 00021).
export type SuggestionStatus = 'NEW' | 'DONE' | 'IGNORED'
export type AgentSuggestion = {
  id: number
  runId: number
  position: number
  text: string
  status: SuggestionStatus
  decidedAt: string | null
  createdAt: string
  action: SuggestionAction | null // a one-tap action (B5)
  actionRanAt: string | null
}
// The exact admin request the server built for a suggestion. GO = a link.
export type SuggestionAction = {
  kind: 'set_interest_goal' | 'update_report' | 'change_setting' | 'open_page'
  label: string
  method: 'PUT' | 'GO'
  path: string
  body?: unknown
}
export type BriefState = {
  brief: AgentRun | null
  suggestions: AgentSuggestion[]
  briefHour: number
  blocked: string // why no brief can be written now; '' = it can
  status?: AgentRunStatus // after "Write it now"
  error?: string
}

// GET /api/admin/speed: how fast the shop opened on visitors' own devices (last `days` days).
export type SpeedDevice = { device: string; visits: number; lcpMs: number; shift: number; goodPct: number }
export type Speed = { configured: boolean; days: number; devices: SpeedDevice[]; error: string }

// GET /api/admin/shares: the share loop per product, last 30 days.
export type ShareProduct = {
  slug: string
  name: string
  shares: number
  by: { whatsapp: number; apps: number; copy: number }
  visits: number // visits that came from a shared link
  hearts: number // hearts filled by those visitors
  heartsAll: number // all hearts filled on the website
}
export type Shares = { configured: boolean; days: number; products: ShareProduct[]; totals: ShareProduct; error: string }

// GET /api/admin/funnel?days=: from a visit to a heart to a friend's heart.
// Live parts (shares, friends) are null when Cloudflare was not asked or failed.
export type Funnel = {
  configured: boolean
  from: string
  to: string
  steps: {
    visitors: number
    productViews: number
    hearts: number
    shares: number | null
    friendVisits: number | null
    friendHearts: number | null
  }
  products: {
    slug: string
    name: string
    views: number
    hearts: number
    ratePct: number | null
    shares: number
    friendHearts: number
  }[]
  sources: { key: string; visitors: number; hearts: number; ratePct: number | null }[]
  error: string
}

// GET /api/admin/customers: customer accounts (Sign in with Google), newest first.
export type AdminCustomer = {
  email: string
  name: string
  createdAt: string
  lastSigninAt: string | null
  closed: boolean
  hearts: number
}
export type CustomerList = { total: number; recent: number; recentDays: number; customers: AdminCustomer[] }

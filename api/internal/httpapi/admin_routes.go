package httpapi

// adminRoutes is every admin endpoint that needs a session (all of them
// except POST /api/admin/login). Routes are registered from this table, and
// admin_test.go checks each one answers 401 without a session.
// A new admin route goes here AND into that test.
func (s *Server) adminRoutes() []adminRoute {
	return []adminRoute{
		{"GET", "/api/admin/me", s.handleAdminMe},
		{"POST", "/api/admin/logout", s.handleAdminLogout},
		{"POST", "/api/admin/password", s.handleAdminPassword},
		// Security (admin_security.go)
		{"GET", "/api/admin/security", s.handleAdminSecurity},
		{"GET", "/api/admin/confirm", s.handleAdminConfirmStatus},
		{"POST", "/api/admin/confirm", s.handleAdminConfirm},
		{"POST", "/api/admin/sessions/logout-others", s.handleAdminLogoutOthers},
		// 2-step login (admin_twostep.go)
		{"GET", "/api/admin/two-step", s.handleAdminTwoStep},
		{"POST", "/api/admin/two-step/setup", s.handleAdminTwoStepSetup},
		{"POST", "/api/admin/two-step/enable", s.handleAdminTwoStepEnable},
		{"POST", "/api/admin/two-step/disable", s.handleAdminTwoStepDisable},
		{"POST", "/api/admin/two-step/backup-codes", s.handleAdminBackupCodes},

		// Orders (admin_orders.go)
		{"GET", "/api/admin/dashboard", s.handleAdminDashboard},
		{"GET", "/api/admin/today", s.handleAdminToday},
		{"GET", "/api/admin/orders", s.handleAdminOrders},
		{"GET", "/api/admin/orders/call-list", s.handleAdminCallList},
		{"GET", "/api/admin/orders/{number}", s.handleAdminOrder},
		{"POST", "/api/admin/orders/{number}/status", s.handleAdminOrderStatus},
		{"PUT", "/api/admin/orders/{number}/note", s.handleAdminOrderNote},
		{"POST", "/api/admin/orders/{number}/returns", s.handleAdminReturn},
		{"GET", "/api/admin/reports/summary", s.handleAdminReportSummary},
		{"GET", "/api/admin/insights", s.handleAdminInsights}, // admin_insights.go
		{"GET", "/api/admin/blocked-phones", s.handleBlockedPhones},
		{"POST", "/api/admin/blocked-phones", s.handleBlockPhone},
		{"POST", "/api/admin/blocked-phones/unblock", s.handleUnblockPhone},
		// Speed and the share loop, read live from Cloudflare (admin_speed.go, admin_shares.go)
		{"GET", "/api/admin/speed", s.handleAdminSpeed},
		{"GET", "/api/admin/shares", s.handleAdminShares},
		{"GET", "/api/admin/funnel", s.handleAdminFunnel},
		// Customer accounts, read only (admin_customers.go)
		{"GET", "/api/admin/customers", s.handleAdminCustomers},
		// Comments and reviews: approve or hide (reviews.go, migration 00024)
		{"GET", "/api/admin/reviews", s.handleAdminReviews},
		{"PUT", "/api/admin/reviews/{id}", s.handleAdminUpdateReview},

		// Products (admin_products.go). No DELETE for products or variants.
		{"GET", "/api/admin/products", s.handleAdminProducts},
		{"POST", "/api/admin/products", s.handleAdminCreateProduct},
		{"GET", "/api/admin/products/low-stock", s.handleAdminLowStock},
		{"GET", "/api/admin/products/{id}", s.handleAdminProduct},
		{"GET", "/api/admin/products/{id}/stock-book", s.handleAdminStockBook},
		{"PUT", "/api/admin/products/{id}", s.handleAdminUpdateProduct},
		{"POST", "/api/admin/products/{id}/publish", s.handleAdminPublish},
		{"POST", "/api/admin/products/{id}/coming-soon", s.handleAdminShowComingSoon},
		{"POST", "/api/admin/products/{id}/hide", s.handleAdminHideComingSoon},
		{"GET", "/api/admin/products/{id}/interests", s.handleAdminInterests},
		{"PUT", "/api/admin/products/{id}/interest-goal", s.handleAdminInterestGoal},
		// Launch module (admin_launch.go): race, CSV export, start a batch.
		{"GET", "/api/admin/launch", s.handleAdminLaunch},
		{"GET", "/api/admin/products/{id}/interests.csv", s.handleAdminInterestsCSV},
		{"POST", "/api/admin/products/{id}/start-batch", s.handleAdminStartBatch},
		{"POST", "/api/admin/products/{id}/archive", s.handleAdminArchive},
		{"POST", "/api/admin/products/{id}/reactivate", s.handleAdminReactivate},
		{"POST", "/api/admin/products/{id}/variants", s.handleAdminAddVariant},
		{"PUT", "/api/admin/variants/{id}", s.handleAdminUpdateVariant},
		{"POST", "/api/admin/variants/{id}/stock", s.handleAdminStock},
		{"POST", "/api/admin/variants/{id}/price-fix", s.handleAdminPriceFix},
		{"POST", "/api/admin/products/{id}/images", s.handleAdminAddImage},
		{"PUT", "/api/admin/products/{id}/images/order", s.handleAdminImageOrder},
		{"PUT", "/api/admin/images/{id}", s.handleAdminUpdateImage},
		{"DELETE", "/api/admin/images/{id}", s.handleAdminRemoveImage},

		// Categories, settings, delivery (admin_catalog.go)
		{"GET", "/api/admin/categories", s.handleAdminCategories},
		{"POST", "/api/admin/categories", s.handleAdminCreateCategory},
		{"PUT", "/api/admin/categories/order", s.handleAdminCategoryOrder},
		{"PUT", "/api/admin/categories/{id}", s.handleAdminUpdateCategory},
		{"GET", "/api/admin/settings", s.handleAdminSettings},
		{"PUT", "/api/admin/settings", s.handleAdminUpdateSettings},
		{"GET", "/api/admin/delivery", s.handleAdminDelivery},
		{"POST", "/api/admin/delivery/zones", s.handleAdminCreateZone},
		{"PUT", "/api/admin/delivery/zones/{id}", s.handleAdminUpdateZone},
		{"POST", "/api/admin/delivery/areas", s.handleAdminCreateArea},
		{"PUT", "/api/admin/delivery/areas/{id}", s.handleAdminUpdateArea},
		{"GET", "/api/admin/delivery/suggestions", s.handleAdminSuggestions},
		{"POST", "/api/admin/delivery/suggestions", s.handleAdminCreateSuggestion},
		{"PUT", "/api/admin/delivery/suggestions/{id}", s.handleAdminUpdateSuggestion},

		// Audit log (admin_activity.go). Read only: rows are written by a
		// database trigger, never by a route.
		{"GET", "/api/admin/activity", s.handleAdminActivity},
		// Problems on the site (problems.go, migration 00019)
		{"GET", "/api/admin/problems", s.handleAdminProblems},
		{"PUT", "/api/admin/reports/{id}", s.handleAdminUpdateReport},

		// AI Advisor (agent.go, migration 00020)
		{"GET", "/api/admin/agent", s.handleAdminAgent},
		{"GET", "/api/admin/agent/chats/{id}", s.handleAdminAgentChat},
		{"POST", "/api/admin/agent/ask", s.handleAdminAgentAsk},
		{"GET", "/api/admin/agent/brief", s.handleAdminBrief},
		{"POST", "/api/admin/agent/brief", s.handleAdminWriteBrief},
		{"PUT", "/api/admin/agent/suggestions/{id}", s.handleAdminDecideSuggestion},
	}
}

// needsConfirm: the risky routes. They work only when the password was typed
// in this session within the last 10 minutes (auth.ConfirmWindow): at login,
// or again through POST /api/admin/confirm. Otherwise 403 CONFIRM_PASSWORD,
// and the web shows a password box and sends the request again.
// TestRiskyRoutesNeedThePasswordAgain lists the same routes.
var needsConfirm = map[string]bool{
	"GET /api/admin/products/{id}/interests.csv": true, // people's emails leave the site
	"POST /api/admin/variants/{id}/price-fix":    true, // a live price changes
	"POST /api/admin/products/{id}/reactivate":   true, // a limited run comes back
	"PUT /api/admin/settings":                    true, // the shop's rules (delivery, limits, lockout)
	"POST /api/admin/blocked-phones/unblock":     true, // a blocked buyer may order again
	"POST /api/admin/sessions/logout-others":     true, // a stolen session could lock the owner out
	"POST /api/admin/two-step/setup":             true, // 2-step login changes
	"POST /api/admin/two-step/enable":            true,
	"POST /api/admin/two-step/disable":           true,
	"POST /api/admin/two-step/backup-codes":      true,
}

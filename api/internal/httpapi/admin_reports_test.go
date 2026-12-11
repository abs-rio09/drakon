package httpapi

import (
	"net/http"
	"testing"
)

func setDeliveredAt(t *testing.T, number, at string) {
	t.Helper()
	exec(t, "UPDATE orders SET delivered_at = $2::timestamptz WHERE order_number = $1", number, at)
}

func TestAdminReportSummary(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	ball := variantID(t, "BALL-5")
	price := int64(queryInt(t, "SELECT price_paisa FROM product_variants WHERE id = $1", ball))

	a, itemsA := deliveredOrder(t, s, c, "01712345671", line(ball, 2))
	b, _ := deliveredOrder(t, s, c, "01712345672", line(ball, 1))
	deliveryCharge := int64(queryInt(t, "SELECT delivery_paisa FROM orders WHERE order_number = $1", a))
	outside, _ := deliveredOrder(t, s, c, "01712345673", line(ball, 1))
	cancelled, _ := placeTestOrder(t, s, "01712345674", line(ball, 1))
	if status, body := move(c, cancelled, "CANCELLED"); status != 200 {
		t.Fatalf("cancel: %d %v", status, body)
	}

	// Record the return while the order is still freshly delivered: after the
	// dates below are moved into the past, the return window would be over.
	if status, body := c.do("POST", "/api/admin/orders/"+a+"/returns",
		returnBody([]map[string]any{back(itemsA[0], 1, true)}, 5000)); status >= 300 {
		t.Fatalf("return: %d %v", status, body)
	}

	// Just inside the last moment of 2 Nov and the first of 1 Nov, Dhaka time;
	// the third one is a second after the period ends.
	setDeliveredAt(t, a, "2026-11-01T00:00:00+06:00")
	setDeliveredAt(t, b, "2026-11-02T23:59:59+06:00")
	setDeliveredAt(t, outside, "2026-11-03T00:00:00+06:00")

	exec(t, "UPDATE returns SET created_at = '2026-11-02T10:00:00+06:00'")

	status, r := c.do("GET", "/api/admin/reports/summary?from=2026-11-01&to=2026-11-02", nil)
	if status != 200 {
		t.Fatalf("%d %v", status, r)
	}
	delivered := r["delivered"].(map[string]any)
	wantTotal := 3*price + 2*deliveryCharge
	if int64(num(delivered["orders"])) != 2 || int64(num(delivered["totalPaisa"])) != wantTotal {
		t.Fatalf("delivered = %v, want 2 orders, %d", delivered, wantTotal)
	}
	if int64(num(r["goodsPaisa"])) != 3*price || int64(num(r["deliveryPaisa"])) != 2*deliveryCharge {
		t.Fatalf("goods %v, delivery %v", r["goodsPaisa"], r["deliveryPaisa"])
	}
	if int64(num(r["netPaisa"])) != wantTotal-5000 {
		t.Fatalf("net = %v", r["netPaisa"])
	}
	if refunds := r["refunds"].(map[string]any); num(refunds["orders"]) != 1 || int64(num(refunds["totalPaisa"])) != 5000 {
		t.Fatalf("refunds = %v", refunds)
	}
	days := r["days"].([]any)
	if len(days) != 2 || days[0].(map[string]any)["date"] != "2026-11-02" || days[1].(map[string]any)["date"] != "2026-11-01" {
		t.Fatalf("Bangladesh days, the newest first: %v", days)
	}
	top := r["topProducts"].([]any)
	if len(top) != 1 || num(top[0].(map[string]any)["qty"]) != 3 {
		t.Fatalf("top products = %v", top)
	}
	if r["from"] != "2026-11-01" || r["to"] != "2026-11-02" {
		t.Fatalf("period = %v %v", r["from"], r["to"])
	}
}

func TestAdminReportEmptyPeriodAndDefault(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	status, r := c.do("GET", "/api/admin/reports/summary", nil)
	if status != 200 || int64(num(r["netPaisa"])) != 0 {
		t.Fatalf("%d %v", status, r)
	}
	// Empty lists are [], never null: the web page maps over them.
	if days, ok := r["days"].([]any); !ok || len(days) != 0 {
		t.Fatalf("days = %v", r["days"])
	}
	if top, ok := r["topProducts"].([]any); !ok || len(top) != 0 {
		t.Fatalf("topProducts = %v", r["topProducts"])
	}
	want := startOfDay(s.now())
	if r["to"] != want.Format(reportDateLayout) || r["from"] != want.AddDate(0, 0, -29).Format(reportDateLayout) {
		t.Fatalf("default period: %v to %v", r["from"], r["to"])
	}
}

func TestAdminReportRefusesBadPeriods(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	for _, q := range []string{
		"from=nonsense", "to=2026-13-01", "from=2026-02-30&to=2026-03-01",
		"from=2026-11-02&to=2026-11-01", "from=2020-01-01&to=2026-11-01",
		"from=2026-11-01T00:00:00Z", "from='%20OR%201=1--",
	} {
		status, body := c.do("GET", "/api/admin/reports/summary?"+q, nil)
		if status != http.StatusBadRequest || errorCode(body) != "BAD_QUERY" {
			t.Fatalf("%s: %d %v", q, status, body)
		}
	}
	// Exactly 366 days is allowed.
	if status, body := c.do("GET", "/api/admin/reports/summary?from=2025-01-01&to=2026-01-01", nil); status != 200 {
		t.Fatalf("a full year: %d %v", status, body)
	}
}

package httpapi

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCustomerReportIsSaved(t *testing.T) {
	s := newTestServer(t, false)
	status, body := do(t, s, http.MethodPost, "/api/reports", map[string]any{
		"topic": "delivery", "message": "  My parcel did not come after 5 days.  ",
		"page": "/track", "contact": "01700000000",
	})
	if status != 201 {
		t.Fatalf("report: %d %v", status, body)
	}
	var topic, message, page, contact, st string
	if err := testDB.Pool.QueryRow(t.Context(),
		`SELECT topic, message, page, contact, status FROM customer_reports`).Scan(&topic, &message, &page, &contact, &st); err != nil {
		t.Fatal(err)
	}
	if topic != "delivery" || message != "My parcel did not come after 5 days." || page != "/track" || contact != "01700000000" || st != "NEW" {
		t.Fatalf("saved = %q %q %q %q %q", topic, message, page, contact, st)
	}

	// A page that is not a path on our site is dropped, not refused.
	do(t, s, http.MethodPost, "/api/reports", map[string]any{"topic": "other", "message": "hello there", "page": "https://evil.example"})
	if n := queryInt(t, "SELECT count(*) FROM customer_reports WHERE page = ''"); n != 1 {
		t.Fatalf("reports with an empty page = %d", n)
	}
}

func TestCustomerReportFormChecks(t *testing.T) {
	s := newTestServer(t, false)
	cases := []struct {
		body  map[string]any
		field string
	}{
		{map[string]any{"topic": "money", "message": "hello there"}, "topic"},
		{map[string]any{"topic": "order", "message": " hi "}, "message"},
		{map[string]any{"topic": "order", "message": strings.Repeat("x", 1001)}, "message"},
		{map[string]any{"topic": "order", "message": "hello there", "contact": strings.Repeat("x", 121)}, "contact"},
	}
	for _, c := range cases {
		status, body := do(t, s, http.MethodPost, "/api/reports", c.body)
		fields, _ := body["error"].(map[string]any)["fields"].(map[string]any)
		if status != 422 || fields[c.field] == nil {
			t.Errorf("%v: %d %v", c.body, status, body)
		}
	}
	if n := queryInt(t, "SELECT count(*) FROM customer_reports"); n != 0 {
		t.Fatalf("bad reports were saved: %d", n)
	}
}

func TestCustomerReportIsRateLimited(t *testing.T) {
	s := newTestServer(t, false)
	exec(t, "UPDATE settings SET value = '2' WHERE key = 'rate_report_tries'")
	for i := range 3 {
		status, body := do(t, s, http.MethodPost, "/api/reports", map[string]any{"topic": "other", "message": "hello there"})
		if want := map[bool]int{true: 201, false: 429}[i < 2]; status != want {
			t.Fatalf("try %d: %d %v", i+1, status, body)
		}
	}
}

// browserError sends one error the way web/src/lib/errorReport.ts does.
func browserError(t *testing.T, s *Server, message, page string) int {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/api/errors",
		strings.NewReader(fmt.Sprintf(`{"message":%q,"page":%q}`, message, page)))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	s.Handler().ServeHTTP(rec, req)
	return rec.Code
}

func TestBrowserErrorsAreCountedOncePerDay(t *testing.T) {
	s := newTestServer(t, false)
	for range 3 {
		if code := browserError(t, s, "TypeError: x is undefined", "/product/demo"); code != 204 {
			t.Fatalf("error report: %d", code)
		}
	}
	browserError(t, s, "Other bug", "/admin/orders/DRK-ABC123") // admin URLs stay private
	browserError(t, s, strings.Repeat("é", 400), "not a path")
	browserError(t, s, "   ", "/") // empty: dropped

	if n := queryInt(t, "SELECT hits FROM site_errors WHERE place = '/product/demo'"); n != 3 {
		t.Fatalf("hits = %d", n)
	}
	if n := queryInt(t, "SELECT count(*) FROM site_errors WHERE place = '/admin' AND source = 'web'"); n != 1 {
		t.Fatalf("admin page rows = %d", n)
	}
	if n := queryInt(t, "SELECT char_length(message) FROM site_errors WHERE place = '?'"); n != maxErrorMessageRunes {
		t.Fatalf("long message kept %d characters", n)
	}
	if n := queryInt(t, "SELECT count(*) FROM site_errors"); n != 3 {
		t.Fatalf("rows = %d", n)
	}
}

func TestAPIErrorsAreRecorded(t *testing.T) {
	s := newTestServer(t, false)
	req := httptest.NewRequest(http.MethodGet, "/api/orders/DRK-1", nil)
	req.Pattern = "GET /api/orders/{number}"
	s.recordAPIError(req, errors.New("database is down"))
	s.recordAPIError(req, errors.New("database is down"))
	s.recordAPIError(req, "nil map")
	s.recordAPIError(req, errors.New("no order for 01711111111 / a@b.com"))
	if n := queryInt(t, "SELECT count(*) FROM site_errors WHERE message = 'no order for [number] / [email]'"); n != 1 {
		t.Fatalf("phone or email kept in an error text")
	}
	if n := queryInt(t, "SELECT hits FROM site_errors WHERE source = 'api' AND place = 'GET /api/orders/{number}' AND message = 'database is down'"); n != 2 {
		t.Fatalf("hits = %d", n)
	}
	if n := queryInt(t, "SELECT count(*) FROM site_errors WHERE message = 'panic: nil map'"); n != 1 {
		t.Fatalf("panic rows = %d", n)
	}
}

func TestAdminProblemsAndReportStatus(t *testing.T) {
	s := newTestServer(t, false)
	c := loginOwner(t, s)
	do(t, s, http.MethodPost, "/api/reports", map[string]any{"topic": "website", "message": "The cart button does nothing"})
	do(t, s, http.MethodPost, "/api/reports", map[string]any{"topic": "order", "message": "Wrong size came"})
	browserError(t, s, "TypeError: boom", "/cart")

	status, body := c.do("GET", "/api/admin/problems", nil)
	if status != 200 {
		t.Fatalf("problems: %d %v", status, body)
	}
	reports := body["reports"].([]any)
	errs := body["errors"].([]any)
	days := body["errorDays"].([]any)
	if len(reports) != 2 || len(errs) != 1 || len(days) != problemDays {
		t.Fatalf("reports %d, errors %d, days %d", len(reports), len(errs), len(days))
	}
	if last := days[len(days)-1].(map[string]any); num(last["web"]) != 1 {
		t.Fatalf("today = %v", last)
	}
	if counts := body["reportCounts"].(map[string]any); num(counts["NEW"]) != 2 {
		t.Fatalf("counts = %v", counts)
	}
	newest := reports[0].(map[string]any)
	if newest["topic"] != "order" {
		t.Fatalf("newest first: %v", newest)
	}

	// Mark it done with a note: it leaves the open list, stays in DONE.
	id := int64(num(newest["id"]))
	status, body = c.do("PUT", fmt.Sprintf("/api/admin/reports/%d", id), map[string]any{"status": "DONE", "adminNote": "Sent the right size"})
	if status != 200 || body["report"].(map[string]any)["status"] != "DONE" {
		t.Fatalf("update: %d %v", status, body)
	}
	if n := queryInt(t, "SELECT count(*) FROM admin_audit_log WHERE target_table = 'customer_reports'"); n != 1 {
		t.Fatalf("audit rows = %d", n)
	}
	_, body = c.do("GET", "/api/admin/problems", nil)
	if n := len(body["reports"].([]any)); n != 1 {
		t.Fatalf("open reports after done = %d", n)
	}
	_, body = c.do("GET", "/api/admin/problems?status=DONE", nil)
	if n := len(body["reports"].([]any)); n != 1 {
		t.Fatalf("done reports = %d", n)
	}

	if status, _ := c.do("GET", "/api/admin/problems?status=OPEN", nil); status != 400 {
		t.Fatalf("bad status filter: %d", status)
	}
	if status, _ := c.do("PUT", fmt.Sprintf("/api/admin/reports/%d", id), map[string]any{"status": "GONE"}); status != 422 {
		t.Fatalf("bad status: %d", status)
	}
	if status, _ := c.do("PUT", "/api/admin/reports/99999", map[string]any{"status": "SEEN"}); status != 404 {
		t.Fatalf("missing report: %d", status)
	}
}

func TestDeviceOf(t *testing.T) {
	cases := map[string]string{
		"": "",
		"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)": "phone",
		"Mozilla/5.0 (Linux; Android 14) Mobile":                 "phone",
		"Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)":          "tablet",
		"Mozilla/5.0 (X11; Ubuntu; Linux x86_64)":                "desktop",
	}
	for ua, want := range cases {
		if got := deviceOf(ua); got != want {
			t.Errorf("deviceOf(%q) = %q, want %q", ua, got, want)
		}
	}
}

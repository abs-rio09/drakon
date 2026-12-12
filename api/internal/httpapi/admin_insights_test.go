package httpapi

import (
	"testing"
	"time"

	"github.com/abs-rio09/drakon/api/internal/db"
)

func TestInsightsPace(t *testing.T) {
	row := db.InterestBoardRow{Goal: 100, Interested: 65, Last7: 35, InPeriod: 20}
	b := pace(row, 200)
	if b.PerDay != 5 || b.DaysToGoal == nil || *b.DaysToGoal != 7 {
		t.Fatalf("pace: perDay %v daysToGoal %v", b.PerDay, b.DaysToGoal)
	}
	if b.RatePct == nil || *b.RatePct != 10 {
		t.Fatalf("rate: %v", b.RatePct)
	}
	// Too few views: no rate. No taps this week: no pace.
	b = pace(db.InterestBoardRow{Goal: 100, Interested: 3}, minViewsForRate-1)
	if b.RatePct != nil || b.DaysToGoal != nil {
		t.Fatalf("quiet product: %+v", b)
	}
	// Goal reached.
	b = pace(db.InterestBoardRow{Goal: 10, Interested: 12, Last7: 1}, 0)
	if b.DaysToGoal == nil || *b.DaysToGoal != 0 {
		t.Fatalf("reached: %v", b.DaysToGoal)
	}
}

func TestAdminInsights(t *testing.T) {
	s := newTestServer(t, true)
	now := time.Date(2026, 12, 12, 15, 0, 0, 0, dhaka)
	s.now = func() time.Time { return now }
	c := loginOwner(t, s)

	if status, body := c.do("GET", "/api/admin/insights?days=12", nil); status != 400 || errorCode(body) != "BAD_QUERY" {
		t.Fatalf("bad days: %d %v", status, body)
	}

	// Nothing rolled up yet: zeros, not an error.
	status, body := c.do("GET", "/api/admin/insights", nil)
	if status != 200 || body["updatedAt"] != nil || len(list(body, "days")) != 7 || body["configured"] != false {
		t.Fatalf("empty: %d %v", status, body)
	}

	id, _ := comingSoon(t, c, "Demo keyring")
	stat := func(day, kind, key string, views, visitors, ms, reports, scroll int64) {
		exec(t, `INSERT INTO daily_stats (day, kind, key, views, visitors, visible_ms, time_reports, scroll_sum, updated_at)
		         VALUES ($1::date, $2, $3, $4, $5, $6, $7, $8, $9)`, day, kind, key, views, visitors, ms, reports, scroll, now)
	}
	stat("2026-12-12", "total", "", 120, 40, 4_000_000, 100, 6000)
	stat("2026-12-10", "total", "", 80, 20, 1_000_000, 50, 2500)
	stat("2026-12-01", "total", "", 999, 999, 0, 0, 0) // before the 7 days: only in "previous"
	stat("2026-12-12", "page", "/product/demo-keyring", 50, 0, 1_500_000, 40, 0)
	stat("2026-12-12", "page", "/", 70, 0, 2_500_000, 60, 0)
	stat("2026-12-12", "source", "whatsapp", 90, 30, 0, 0, 0)
	stat("2026-12-12", "source", "direct", 30, 10, 0, 0, 0)
	stat("2026-12-12", "device", "phone", 100, 35, 0, 0, 0)
	stat("2026-12-12", "city", "Dhaka", 100, 35, 0, 0, 0)
	for i, at := range []time.Time{now.Add(-time.Hour), now.Add(-48 * time.Hour), now.AddDate(0, 0, -20)} {
		exec(t, `INSERT INTO product_interests (product_id, visitor_key, created_at) VALUES ($1, $2, $3)`,
			id, "visitor-key-number-"+string(rune('a'+i))+"-0000", at)
	}

	status, body = c.do("GET", "/api/admin/insights?days=7", nil)
	if status != 200 || body["from"] != "2026-12-06" || body["to"] != "2026-12-12" || body["updatedAt"] == nil {
		t.Fatalf("insights: %d %v", status, body)
	}
	totals, _ := body["totals"].(map[string]any)
	if num(totals["views"]) != 200 || num(totals["visitors"]) != 60 || num(totals["avgTimeMs"]) != 83333 || num(totals["avgScroll"]) != 57 {
		t.Fatalf("totals: %v", totals)
	}
	prev, _ := body["previous"].(map[string]any)
	if num(prev["views"]) != 999 {
		t.Fatalf("previous: %v", prev)
	}
	days := list(body, "days")
	last, _ := days[6].(map[string]any)
	if len(days) != 7 || last["date"] != "2026-12-12" || num(last["views"]) != 120 || num(last["avgTimeMs"]) != 100000 {
		t.Fatalf("days: %v", days)
	}
	pages := list(body, "pages")
	first, _ := pages[0].(map[string]any)
	if first["key"] != "/" || num(first["avgTimeMs"]) != 35714 {
		t.Fatalf("pages: %v", pages)
	}
	src, _ := list(body, "sources")[0].(map[string]any)
	if src["key"] != "whatsapp" {
		t.Fatalf("sources: %v", list(body, "sources"))
	}
	board := list(body, "board")
	b, _ := board[0].(map[string]any)
	if len(board) != 1 || b["slug"] != "demo-keyring" || num(b["interested"]) != 3 || num(b["last7"]) != 2 ||
		num(b["views"]) != 50 || num(b["ratePct"]) != 4 || num(b["daysToGoal"]) != 340 {
		t.Fatalf("board: %v", board)
	}
}

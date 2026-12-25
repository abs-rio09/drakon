package httpapi

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/abs-rio09/drakon/api/internal/visits"
)

func TestAdminFunnel(t *testing.T) {
	s := newTestServer(t, true)
	now := time.Date(2026, 12, 12, 15, 0, 0, 0, dhaka)
	s.now = func() time.Time { return now }
	c := loginOwner(t, s)

	if status, body := c.do("GET", "/api/admin/funnel?days=12", nil); status != 400 || errorCode(body) != "BAD_QUERY" {
		t.Fatalf("bad days: %d %v", status, body)
	}

	id, _ := comingSoon(t, c, "Demo keyring")
	var slug string
	if err := testDB.Pool.QueryRow(context.Background(), "SELECT slug FROM products WHERE id = $1", id).Scan(&slug); err != nil {
		t.Fatal(err)
	}
	stat := func(day, kind, key string, views, visitors int64) {
		exec(t, `INSERT INTO daily_stats (day, kind, key, views, visitors, visible_ms, time_reports, scroll_sum, updated_at)
		         VALUES ($1::date, $2, $3, $4, $5, 0, 0, 0, $6)`, day, kind, key, views, visitors, now)
	}
	stat("2026-12-12", "total", "", 120, 40)
	stat("2026-12-12", "page", "/product/"+slug, 50, 0)
	stat("2026-12-12", "page", "/", 70, 0)
	stat("2026-12-12", "source", "tag:share-wa", 40, 30)
	stat("2026-12-12", "source", "direct", 10, 10)
	for i, key := range []string{keyA, keyB, "0f8e2a8c-3333-4a5b-9c1d-cccccccccccc"} {
		if status, body := interest(t, s, slug, map[string]any{"visitorKey": key}); status != 201 && status != 200 {
			t.Fatalf("heart %d: %d %v", i, status, body)
		}
	}

	exec(t, `UPDATE product_interests SET created_at = $1`, now.Add(-time.Hour)) // inside the period

	// Without Cloudflare: the database part only, live parts nil.
	status, body := c.do("GET", "/api/admin/funnel", nil)
	steps := body["steps"].(map[string]any)
	if status != 200 || steps["visitors"] != 40.0 || steps["productViews"] != 50.0 || steps["hearts"] != 3.0 || steps["shares"] != nil {
		t.Fatalf("no cloudflare: %d %v", status, body)
	}
	products := list(body, "products")
	if len(products) != 1 {
		t.Fatalf("products: %v", products)
	}
	p := products[0].(map[string]any)
	if p["name"] != "Demo keyring" || p["views"] != 50.0 || p["hearts"] != 3.0 || p["ratePct"] != 6.0 {
		t.Fatalf("product: %v", p)
	}

	path := "/product/" + slug
	fake := &fakeAnalytics{shares: []visits.ShareRow{
		{Kind: "share", Path: path, Tag: "wa", N: 4},
		{Kind: "view", Path: path, Tag: "share-wa", N: 30},
		{Kind: "heart", Path: path, Tag: "share-wa", N: 2},
		{Kind: "heart", Path: path, Ref: "", Tag: "", N: 1},
	}}
	s.opts.Analytics = fake
	_, body = c.do("GET", "/api/admin/funnel?days=30", nil)
	steps = body["steps"].(map[string]any)
	if fake.days != 30 || steps["shares"] != 4.0 || steps["friendVisits"] != 30.0 || steps["friendHearts"] != 2.0 {
		t.Fatalf("live steps: %v", steps)
	}
	if p := list(body, "products")[0].(map[string]any); p["shares"] != 4.0 || p["friendHearts"] != 2.0 {
		t.Fatalf("live product: %v", p)
	}
	sources := map[string]map[string]any{}
	for _, x := range list(body, "sources") {
		m := x.(map[string]any)
		sources[m["key"].(string)] = m
	}
	if sources["tag:share-wa"]["hearts"] != 2.0 || sources["tag:share-wa"]["ratePct"] != 6.7 ||
		sources["direct"]["hearts"] != 1.0 || sources["direct"]["ratePct"] != nil {
		t.Fatalf("sources: %v", sources)
	}

	// Cloudflare down: still 200, the database part, and a message.
	fake.err = errors.New("timeout")
	status, body = c.do("GET", "/api/admin/funnel", nil)
	if status != 200 || body["error"] == "" || body["steps"].(map[string]any)["hearts"] != 3.0 {
		t.Fatalf("cloudflare down: %d %v", status, body)
	}
}

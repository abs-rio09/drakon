package httpapi

import (
	"context"
	"errors"
	"testing"

	"github.com/abs-rio09/drakon/api/internal/visits"
)

// fakeAnalytics stands in for Cloudflare Analytics Engine.
type fakeAnalytics struct {
	rows   []visits.SpeedRow
	shares []visits.ShareRow
	err    error
	days   int
}

func (f *fakeAnalytics) Speed(_ context.Context, days int) ([]visits.SpeedRow, error) {
	f.days = days
	return f.rows, f.err
}

func (f *fakeAnalytics) Shares(_ context.Context, days int) ([]visits.ShareRow, error) {
	f.days = days
	return f.shares, f.err
}

func TestAdminSpeed(t *testing.T) {
	s := newTestServer(t, false)
	c := loginOwner(t, s)

	// Not set up: configured false, empty list, no error.
	status, body := c.do("GET", "/api/admin/speed", nil)
	if status != 200 || body["configured"] != false || len(list(body, "devices")) != 0 || body["error"] != "" {
		t.Fatalf("not set up: %d %v", status, body)
	}

	fake := &fakeAnalytics{rows: []visits.SpeedRow{
		{Device: "phone", Visits: 40, LcpP75: 3120.4, ClsP75: 80, Good: 22},
		{Device: "computer", Visits: 0.2, LcpP75: 900, ClsP75: 0, Good: 0.2}, // a sampled crumb: dropped
	}}
	s.opts.Analytics = fake
	status, body = c.do("GET", "/api/admin/speed", nil)
	devices := list(body, "devices")
	if status != 200 || body["configured"] != true || fake.days != speedDays || len(devices) != 1 {
		t.Fatalf("speed: %d %v (days asked %d)", status, body, fake.days)
	}
	phone := devices[0].(map[string]any)
	if phone["device"] != "phone" || phone["visits"] != 40.0 || phone["lcpMs"] != 3120.0 || phone["shift"] != 80.0 || phone["goodPct"] != 55.0 {
		t.Fatalf("phone row: %v", phone)
	}

	// Cloudflare down: still 200, with a message for the page.
	fake.err = errors.New("timeout")
	status, body = c.do("GET", "/api/admin/speed", nil)
	if status != 200 || body["error"] == "" || len(list(body, "devices")) != 0 {
		t.Fatalf("cloudflare down: %d %v", status, body)
	}
}

func TestAdminShares(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)

	status, body := c.do("GET", "/api/admin/shares", nil)
	if status != 200 || body["configured"] != false || len(list(body, "products")) != 0 {
		t.Fatalf("not set up: %d %v", status, body)
	}

	id, _ := comingSoon(t, c, "Demo keyring")
	var slug string
	if err := testDB.Pool.QueryRow(context.Background(), "SELECT slug FROM products WHERE id = $1", id).Scan(&slug); err != nil {
		t.Fatal(err)
	}
	path := "/product/" + slug
	fake := &fakeAnalytics{shares: []visits.ShareRow{
		{Kind: "share", Path: path, Tag: "wa", N: 5},
		{Kind: "share", Path: path, Tag: "copy", N: 1},
		{Kind: "view", Path: path, Tag: "share-wa", N: 4},
		{Kind: "heart", Path: path, Tag: "share-wa", N: 2},
		{Kind: "heart", Path: path, Tag: "", N: 2},
		{Kind: "heart", Path: path, Ref: "google.com", Tag: "family", N: 1}, // the owner's own tag, not a share
		{Kind: "share", Path: "/product/gone-product", Tag: "apps", N: 1},
		{Kind: "view", Path: "/", Tag: "share-wa", N: 9}, // not a product page: left out
	}}
	s.opts.Analytics = fake
	status, body = c.do("GET", "/api/admin/shares", nil)
	products := list(body, "products")
	if status != 200 || fake.days != sharesDays || len(products) != 2 {
		t.Fatalf("shares: %d %v", status, body)
	}
	first := products[0].(map[string]any)
	by := first["by"].(map[string]any)
	if first["name"] != "Demo keyring" || first["shares"] != 6.0 || by["whatsapp"] != 5.0 || by["copy"] != 1.0 ||
		first["visits"] != 4.0 || first["hearts"] != 2.0 || first["heartsAll"] != 5.0 {
		t.Fatalf("first: %v", first)
	}
	if second := products[1].(map[string]any); second["name"] != "gone-product" {
		t.Fatalf("an unknown slug keeps its slug as the name: %v", second)
	}
	if totals := body["totals"].(map[string]any); totals["shares"] != 7.0 || totals["visits"] != 4.0 || totals["hearts"] != 2.0 {
		t.Fatalf("totals: %v", totals)
	}
}

package httpapi

import (
	"context"
	"errors"
	"testing"

	"github.com/abs-rio09/drakon/api/internal/visits"
)

// fakeAnalytics stands in for Cloudflare Analytics Engine.
type fakeAnalytics struct {
	rows []visits.SpeedRow
	err  error
	days int
}

func (f *fakeAnalytics) Speed(_ context.Context, days int) ([]visits.SpeedRow, error) {
	f.days = days
	return f.rows, f.err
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

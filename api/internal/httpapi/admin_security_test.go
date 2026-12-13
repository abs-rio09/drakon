package httpapi

import (
	"fmt"
	"maps"
	"net/http"
	"slices"
	"testing"
	"time"
)

func kinds(body map[string]any) []string {
	out := []string{}
	for _, e := range list(body, "logins") {
		m := e.(map[string]any)
		out = append(out, fmt.Sprint(m["kind"], " ", m["emailTried"]))
	}
	return out
}

func TestLoginHistoryAndSessions(t *testing.T) {
	s := newTestServer(t, false)
	clock := useClock(s, adminStart)
	createTestOwner(t)
	try := func(email, password string) int {
		c := newAdminClient(t, s)
		status, _ := c.do("POST", "/api/admin/login", map[string]any{"email": email, "password": password})
		clock.Add(time.Minute)
		return status
	}
	if try("Stranger@Example.com", "whatever-password") != 401 || try(ownerEmail, "wrong-password-1") != 401 {
		t.Fatal("a wrong login worked")
	}
	c := newAdminClient(t, s)
	if status, body := c.do("POST", "/api/admin/login", map[string]any{"email": ownerEmail, "password": ownerPassword}); status != 200 {
		t.Fatalf("login: %d %v", status, body)
	}

	status, body := c.do("GET", "/api/admin/security", nil)
	if status != 200 {
		t.Fatalf("security: %d %v", status, body)
	}
	// Newest first; only an unknown email is kept as typed (lower case).
	want := []string{"LOGIN ", "WRONG_PASSWORD ", "UNKNOWN_EMAIL stranger@example.com"}
	if got := kinds(body); fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("logins = %v, want %v", got, want)
	}
	sessions := list(body, "sessions")
	if len(sessions) != 1 || sessions[0].(map[string]any)["current"] != true || body["confirmedUntil"] == nil {
		t.Fatalf("sessions: %v", body)
	}
	// The token hash never leaves the server.
	if _, ok := sessions[0].(map[string]any)["idHash"]; ok {
		t.Fatal("session hash sent to the browser")
	}

	// A second browser shows up as a second session; "log out other devices"
	// ends it.
	other := newAdminClient(t, s)
	other.do("POST", "/api/admin/login", map[string]any{"email": ownerEmail, "password": ownerPassword})
	_, body = c.do("GET", "/api/admin/security", nil)
	if len(list(body, "sessions")) != 2 {
		t.Fatalf("two browsers: %v", body["sessions"])
	}
	status, body = c.do("POST", "/api/admin/sessions/logout-others", nil)
	if status != 200 || len(list(body, "sessions")) != 1 || kinds(body)[0] != "LOGOUT_OTHERS " {
		t.Fatalf("logout others: %d %v", status, body)
	}
	if status, _ := other.do("GET", "/api/admin/me", nil); status != http.StatusUnauthorized {
		t.Fatalf("the other browser still works: %d", status)
	}
	if status, _ := c.do("GET", "/api/admin/me", nil); status != 200 {
		t.Fatalf("this browser was logged out: %d", status)
	}

	// The sweep keeps 90 days of history.
	exec(t, `INSERT INTO admin_login_events (at, kind) VALUES ($1, 'LOGIN')`, clock.Now().AddDate(0, 0, -91))
	c.do("GET", "/api/admin/today", nil) // runs the sweep
	if n := queryInt(t, "SELECT count(*) FROM admin_login_events WHERE at < $1", clock.Now().AddDate(0, 0, -90)); n != 0 {
		t.Fatalf("old login events left: %d", n)
	}
}

func TestRiskyRoutesNeedThePasswordAgain(t *testing.T) {
	// The list is spelled out here on purpose: taking a route off it is a
	// security decision, so it must change this test too.
	want := []string{
		"GET /api/admin/products/{id}/interests.csv",
		"POST /api/admin/blocked-phones/unblock",
		"POST /api/admin/products/{id}/reactivate",
		"POST /api/admin/sessions/logout-others",
		"POST /api/admin/two-step/backup-codes",
		"POST /api/admin/two-step/disable",
		"POST /api/admin/two-step/enable",
		"POST /api/admin/two-step/setup",
		"POST /api/admin/variants/{id}/price-fix",
		"PUT /api/admin/settings",
	}
	if got := slices.Sorted(maps.Keys(needsConfirm)); fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("needsConfirm = %v\nwant %v", got, want)
	}
	s := newTestServer(t, true)
	table := map[string]bool{}
	for _, rt := range s.adminRoutes() {
		table[rt.Method+" "+rt.Path] = true
	}
	for route := range needsConfirm {
		if !table[route] {
			t.Errorf("needsConfirm has %s, which is not in admin_routes.go", route)
		}
	}

	clock := useClock(s, adminStart)
	c := loginOwner(t, s)
	id, _ := comingSoon(t, c, "Risky demo")
	csv := fmt.Sprintf("/api/admin/products/%d/interests.csv", id)

	// Just logged in: the password was typed, so it works.
	if res, _ := c.raw("GET", csv); res.StatusCode != 200 {
		t.Fatalf("csv right after login: %d", res.StatusCode)
	}
	// 10 minutes later it asks again; other routes still work.
	clock.Add(10 * time.Minute)
	if status, body := c.do("PUT", "/api/admin/settings", map[string]any{"values": map[string]any{}}); status != 403 || errorCode(body) != "CONFIRM_PASSWORD" {
		t.Fatalf("settings after 10 min: %d %v", status, body)
	}
	if res, _ := c.raw("GET", csv); res.StatusCode != 403 {
		t.Fatalf("csv after 10 min: %d", res.StatusCode)
	}
	if status, _ := c.do("GET", "/api/admin/products", nil); status != 200 {
		t.Fatalf("a normal route asked for the password: %d", status)
	}
	if _, body := c.do("GET", "/api/admin/confirm", nil); body["confirmedUntil"] != nil {
		t.Fatalf("confirm status: %v", body)
	}

	// A wrong password: refused and in the login history.
	if status, body := c.do("POST", "/api/admin/confirm", map[string]any{"password": "not-the-password"}); status != 422 || errorCode(body) == "" {
		t.Fatalf("wrong confirm: %d %v", status, body)
	}
	if n := queryInt(t, "SELECT count(*) FROM admin_login_events WHERE kind = 'CONFIRM_FAILED'"); n != 1 {
		t.Fatalf("CONFIRM_FAILED events = %d", n)
	}
	// The right one: works for 10 minutes.
	status, body := c.do("POST", "/api/admin/confirm", map[string]any{"password": ownerPassword})
	if status != 200 || body["confirmedUntil"] == nil {
		t.Fatalf("confirm: %d %v", status, body)
	}
	if res, _ := c.raw("GET", csv); res.StatusCode != 200 {
		t.Fatalf("csv after confirm: %d", res.StatusCode)
	}
	clock.Add(9 * time.Minute)
	if res, _ := c.raw("GET", csv); res.StatusCode != 200 {
		t.Fatalf("csv 9 min after confirm: %d", res.StatusCode)
	}
	clock.Add(2 * time.Minute)
	if res, _ := c.raw("GET", csv); res.StatusCode != 403 {
		t.Fatalf("csv 11 min after confirm: %d", res.StatusCode)
	}
}

package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"
)

const briefAnswer = `Sign-ups are slow; the cart bug may be costing you.

What I see:
- 2 new customer reports about the cart.

What to do next:
1. **Fix the cart button** on phones (Insights > Problems).
2) Share the Dark Deck link in WhatsApp groups.
Thanks!`

func TestParseActions(t *testing.T) {
	got := parseActions(briefAnswer)
	want := []string{"Fix the cart button on phones (Insights > Problems).", "Share the Dark Deck link in WhatsApp groups."}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %q", got)
	}
	// Numbered lines above the heading are not actions.
	if got := parseActions("1. a fact\nWhat to do next:\n1. act"); !reflect.DeepEqual(got, []string{"act"}) {
		t.Fatalf("got %q", got)
	}
	// No heading: every numbered line, at most 5.
	if got := parseActions("1. a\n2. b\n3. c\n4. d\n5. e\n6. f"); len(got) != 5 {
		t.Fatalf("got %q", got)
	}
	if got := parseActions("All quiet today."); len(got) != 0 {
		t.Fatalf("got %q", got)
	}
}

// at returns a time on 14 Dec 2026, Bangladesh clock.
func at(hour int) time.Time {
	return time.Date(2026, 12, 14, hour, 30, 0, 0, dhaka)
}

func TestDailyBriefOncePerDayAfterItsHour(t *testing.T) {
	f := &fakeAI{answer: briefAnswer}
	s, _ := advisorServer(t, f)
	ctx := context.Background()

	if ok, err := s.WriteDailyBrief(ctx, at(7)); ok || err != nil || len(f.bodies) != 0 {
		t.Fatalf("before 8:00: %v %v, %d calls", ok, err, len(f.bodies))
	}
	if ok, err := s.WriteDailyBrief(ctx, at(9)); !ok || err != nil {
		t.Fatalf("9:30: %v %v", ok, err)
	}
	calls := len(f.bodies)
	if !strings.Contains(f.bodies[0], "THIS IS THE DAILY BRIEF") {
		t.Error("brief instructions not sent")
	}
	if ok, _ := s.WriteDailyBrief(ctx, at(10)); ok || len(f.bodies) != calls {
		t.Fatal("a second brief on the same day")
	}
	if n := queryInt(t, "SELECT count(*) FROM agent_suggestions WHERE status = 'NEW'"); n != 2 {
		t.Fatalf("suggestions = %d", n)
	}
	if n := queryInt(t, "SELECT count(*) FROM agent_runs WHERE kind = 'brief' AND conversation_id = 'brief-2026-12-14'"); n != 1 {
		t.Fatalf("brief runs = %d", n)
	}

	// The owner ignores one; the next day's brief is told so.
	exec(t, "UPDATE agent_suggestions SET status = 'IGNORED', decided_at = '2026-12-14 12:00+06' WHERE position = 2")
	if ok, err := s.WriteDailyBrief(ctx, at(9).AddDate(0, 0, 1)); !ok || err != nil {
		t.Fatalf("next day: %v %v", ok, err)
	}
	next := f.bodies[calls]
	if !strings.Contains(next, "IGNORED lately") || !strings.Contains(next, "Share the Dark Deck link") || !strings.Contains(next, "not answered yet") {
		t.Errorf("next brief misses the earlier answers: %s", next)
	}
}

func TestDailyBriefStopsWhenOffOrFailing(t *testing.T) {
	f := &fakeAI{status: http.StatusInternalServerError}
	s, _ := advisorServer(t, f)
	ctx := context.Background()
	// Two tries a day, then it waits for tomorrow.
	for range 3 {
		if ok, err := s.WriteDailyBrief(ctx, at(9)); ok || err != nil {
			t.Fatalf("failing model: %v %v", ok, err)
		}
	}
	if n := queryInt(t, "SELECT count(*) FROM agent_runs WHERE kind = 'brief' AND status = 'FAILED'"); n != briefTriesPerDay {
		t.Fatalf("tries = %d", n)
	}
	before := len(f.bodies)
	exec(t, "UPDATE settings SET value = 'false' WHERE key = 'agent_enabled'")
	if ok, err := s.WriteDailyBrief(ctx, at(9).AddDate(0, 0, 1)); ok || err != nil || len(f.bodies) != before {
		t.Fatalf("off: %v %v", ok, err)
	}
	s.opts.AI = nil
	exec(t, "UPDATE settings SET value = 'true' WHERE key = 'agent_enabled'")
	if ok, err := s.WriteDailyBrief(ctx, at(9).AddDate(0, 0, 2)); ok || err != nil {
		t.Fatalf("not set up: %v %v", ok, err)
	}
}

func TestBriefRoutes(t *testing.T) {
	f := &fakeAI{answer: briefAnswer}
	_, c := advisorServer(t, f)

	status, body := c.do("GET", "/api/admin/agent/brief", nil)
	if status != 200 || body["brief"] != nil || len(body["suggestions"].([]any)) != 0 || body["blocked"] != "" {
		t.Fatalf("empty: %d %v", status, body)
	}
	status, body = c.do("POST", "/api/admin/agent/brief", nil)
	if status != 200 || body["status"] != "OK" || body["brief"] == nil {
		t.Fatalf("write now: %d %v", status, body)
	}
	sugg := body["suggestions"].([]any)
	if len(sugg) != 2 {
		t.Fatalf("suggestions: %v", sugg)
	}
	id := int64(num(sugg[0].(map[string]any)["id"]))
	status, body = c.do("PUT", fmt.Sprintf("/api/admin/agent/suggestions/%d", id), map[string]any{"status": "DONE"})
	if status != 200 || body["suggestion"].(map[string]any)["status"] != "DONE" || body["suggestion"].(map[string]any)["decidedAt"] == nil {
		t.Fatalf("done: %d %v", status, body)
	}
	if n := queryInt(t, "SELECT count(*) FROM admin_audit_log WHERE target_table = 'agent_suggestions' AND op = 'UPDATE'"); n != 1 {
		t.Fatalf("audit rows = %d", n)
	}
	_, body = c.do("GET", "/api/admin/agent/brief", nil)
	if n := len(body["suggestions"].([]any)); n != 1 {
		t.Fatalf("open after done = %d", n)
	}
	if status, _ := c.do("PUT", fmt.Sprintf("/api/admin/agent/suggestions/%d", id), map[string]any{"status": "MAYBE"}); status != 422 {
		t.Fatalf("bad status: %d", status)
	}
	if status, _ := c.do("PUT", "/api/admin/agent/suggestions/99999", map[string]any{"status": "DONE"}); status != 404 {
		t.Fatalf("missing: %d", status)
	}

	exec(t, "UPDATE settings SET value = 'false' WHERE key = 'agent_enabled'")
	if status, body := c.do("POST", "/api/admin/agent/brief", nil); status != 409 || body["error"].(map[string]any)["code"] != "AGENT_BLOCKED" {
		t.Fatalf("off: %d %v", status, body)
	}
}

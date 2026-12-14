package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"
)

// comingSoonProduct turns the first seeded product into a Coming soon demo.
func comingSoonProduct(t *testing.T) int64 {
	t.Helper()
	id := int64(queryInt(t, "SELECT min(id) FROM products"))
	exec(t, fmt.Sprintf("UPDATE products SET status = 'COMING_SOON' WHERE id = %d", id))
	return id
}

func TestCheckAction(t *testing.T) {
	s, _ := advisorServer(t, &fakeAI{})
	ctx := context.Background()
	pid := comingSoonProduct(t)
	other := int64(queryInt(t, "SELECT max(id) FROM products"))

	a, err := s.checkAction(ctx, proposeArgs{Kind: "set_interest_goal", ProductID: pid, Goal: 60})
	if err != nil || a.Method != "PUT" || a.Path != fmt.Sprintf("/products/%d/interest-goal", pid) || string(a.Body) != `{"goal":60}` || !strings.Contains(a.Label, "60 people") {
		t.Fatalf("goal: %+v %v", a, err)
	}
	a, err = s.checkAction(ctx, proposeArgs{Kind: "change_setting", Key: "low_stock_threshold", Value: json.RawMessage(`5`)})
	if err != nil || a.Path != "/settings" || string(a.Body) != `{"values":{"low_stock_threshold":5}}` || !strings.Contains(a.Label, "5 pieces") {
		t.Fatalf("setting: %+v %v", a, err)
	}
	a, err = s.checkAction(ctx, proposeArgs{Kind: "open_page", Page: "/admin/launch"})
	if err != nil || a.Method != "GO" || a.Label != "Open Coming soon race" {
		t.Fatalf("page: %+v %v", a, err)
	}

	bad := []proposeArgs{
		{Kind: "set_interest_goal", ProductID: other, Goal: 60},  // not Coming soon
		{Kind: "set_interest_goal", ProductID: pid, Goal: 0},     // goal out of range
		{Kind: "set_interest_goal", ProductID: 99999, Goal: 60},  // no product
		{Kind: "update_report", ReportID: 99999, Status: "DONE"}, // no report
		{Kind: "change_setting", Key: "login_max_failures", Value: json.RawMessage(`10`)},
		{Kind: "change_setting", Key: "agent_enabled", Value: json.RawMessage(`false`)},
		{Kind: "change_setting", Key: "low_stock_threshold", Value: json.RawMessage(`5000`)},
		{Kind: "change_setting", Key: "nope", Value: json.RawMessage(`1`)},
		{Kind: "open_page", Page: "https://evil.example"},
		{Kind: "delete_everything"},
	}
	for _, in := range bad {
		if a, err := s.checkAction(ctx, in); err == nil {
			t.Errorf("%+v was accepted: %+v", in, a)
		}
	}
}

func TestBriefActionRunsThroughTheNormalRoute(t *testing.T) {
	f := &fakeAI{answer: briefAnswer}
	s, c := advisorServer(t, f)
	pid := comingSoonProduct(t)
	f.propose = []string{
		fmt.Sprintf(`{"step":2,"kind":"set_interest_goal","productId":%d,"goal":60}`, pid),
		`{"step":1,"kind":"open_page","page":"/admin/problems"}`,
		`{"step":3,"kind":"open_page","page":"/etc/passwd"}`, // refused: stays advice only
	}
	if ok, err := s.WriteDailyBrief(context.Background(), at(9)); !ok || err != nil {
		t.Fatalf("brief: %v %v", ok, err)
	}
	if !strings.Contains(f.bodies[1], "page must be one of") {
		t.Error("the refusal was not sent back to the model")
	}

	_, body := c.do("GET", "/api/admin/agent/brief", nil)
	byPos := map[int]map[string]any{}
	for _, x := range body["suggestions"].([]any) {
		m := x.(map[string]any)
		byPos[int(num(m["position"]))] = m
	}
	if a := byPos[1]["action"].(map[string]any); a["method"] != "GO" || a["path"] != "/admin/problems" {
		t.Fatalf("step 1 action = %v", a)
	}
	act := byPos[2]["action"].(map[string]any)
	if act["method"] != "PUT" {
		t.Fatalf("step 2 action = %v", act)
	}

	// The web sends the stored request through the normal admin route ...
	status, res := c.do(act["method"].(string), "/api/admin"+act["path"].(string), act["body"])
	if status != 200 {
		t.Fatalf("running the action: %d %v", status, res)
	}
	if n := queryInt(t, fmt.Sprintf("SELECT interest_goal FROM products WHERE id = %d", pid)); n != 60 {
		t.Fatalf("goal = %d", n)
	}
	// ... then marks the suggestion done.
	id := int64(num(byPos[2]["id"]))
	status, res = c.do("PUT", fmt.Sprintf("/api/admin/agent/suggestions/%d", id), map[string]any{"ran": true})
	sugg := res["suggestion"].(map[string]any)
	if status != 200 || sugg["status"] != "DONE" || sugg["actionRanAt"] == nil {
		t.Fatalf("ran: %d %v", status, res)
	}
}

func TestErrorsStoppedSinceRestartAreMarked(t *testing.T) {
	started := time.Date(2026, 12, 14, 13, 20, 0, 0, dhaka)
	p := problems{
		Errors: []siteErrorView{
			{Source: "api", Place: "GET /api/admin/me", Message: "column s.needs_code does not exist", Hits: 5, LastSeen: started.Add(-time.Minute)},
			{Source: "web", Place: "/cart", Message: "TypeError", Hits: 2, LastSeen: started.Add(time.Hour)},
		},
		ErrorDays: []errorDayView{{Date: "2026-12-13"}, {Date: "2026-12-14", Web: 2, API: 5}},
	}
	got := problemsForAdvisor(p, 5, 5, started)
	if got.TopErrors[0].SinceRestart || !got.TopErrors[1].SinceRestart {
		t.Fatalf("since restart = %+v", got.TopErrors)
	}
	f := strings.Join(findings(siteSnapshot{}, p, started), "\n")
	if !strings.Contains(f, "1 of the error kinds have not happened since the server last restarted") {
		t.Errorf("findings = %s", f)
	}
	if !strings.Contains(f, "ANALYTICS_ACCOUNT_ID") {
		t.Errorf("visit counting hint missing: %s", f)
	}
}

func TestAdvisorKnowsTheLaunchStage(t *testing.T) {
	f := &fakeAI{answer: "**Sign-ups** are slow."}
	_, c := advisorServer(t, f)
	exec(t, "UPDATE products SET status = 'COMING_SOON' WHERE status = 'ACTIVE'")
	_, body := c.do("POST", "/api/admin/agent/ask", map[string]any{"conversationId": chatID, "question": "How is it going?"})
	if run := body["run"].(map[string]any); run["answer"] != "Sign-ups are slow." {
		t.Fatalf("markdown not removed: %v", run)
	}
	first := f.bodies[0]
	for _, want := range []string{`Coming soon stage: nothing can be ordered yet`, `\"canOrder\":false`, `COMING SOON stage`, `defaultInterestGoal`} {
		if !strings.Contains(first, want) {
			t.Errorf("request misses %q", want)
		}
	}
}

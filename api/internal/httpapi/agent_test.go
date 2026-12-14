package httpapi

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/abs-rio09/drakon/api/internal/agent"
)

// fakeAI answers like a Chat Completions endpoint. On the first call of a
// question it asks for get_sales; after the tool result it answers. It keeps
// every request body so tests can look at what was sent.
type fakeAI struct {
	mu      sync.Mutex
	bodies  []string
	status  int      // when set, every call fails with this status
	answer  string   // the final answer; empty = a fixed one
	propose []string // arguments of propose_action calls made with the first answer
}

func (f *fakeAI) server(t *testing.T) *httptest.Server {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		f.mu.Lock()
		f.bodies = append(f.bodies, string(b))
		f.mu.Unlock()
		if f.status != 0 {
			w.WriteHeader(f.status)
			return
		}
		var req struct {
			Messages []struct {
				Role string `json:"role"`
			} `json:"messages"`
		}
		_ = json.Unmarshal(b, &req)
		if req.Messages[len(req.Messages)-1].Role != "tool" {
			calls := `{"id":"c1","type":"function","function":{"name":"get_sales","arguments":"{\"days\":30}"}}`
			for i, args := range f.propose {
				quoted, _ := json.Marshal(args)
				calls += fmt.Sprintf(`,{"id":"p%d","type":"function","function":{"name":"propose_action","arguments":%s}}`, i, quoted)
			}
			io.WriteString(w, `{"choices":[{"message":{"role":"assistant","content":null,"tool_calls":[`+calls+`]},
				"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":900,"completion_tokens":20}}`)
			return
		}
		answer := f.answer
		if answer == "" {
			answer = "Fix the cart button first."
		}
		content, _ := json.Marshal(answer)
		io.WriteString(w, `{"choices":[{"message":{"role":"assistant","content":`+string(content)+`},
			"finish_reason":"stop"}],"usage":{"prompt_tokens":1000,"completion_tokens":40}}`)
	}))
	t.Cleanup(srv.Close)
	return srv
}

func advisorServer(t *testing.T, f *fakeAI) (*Server, *adminClient) {
	t.Helper()
	s := newTestServer(t, true)
	s.opts.AI = agent.NewClient(f.server(t).URL, "test-token")
	exec(t, "UPDATE settings SET value = 'true' WHERE key = 'agent_enabled'")
	return s, loginOwner(t, s)
}

const chatID = "chat-0001-test"

func TestAdvisorAnswersWithSnapshotAndTools(t *testing.T) {
	f := &fakeAI{}
	s, c := advisorServer(t, f)
	do(t, s, http.MethodPost, "/api/reports", map[string]any{
		"topic": "website", "message": "The cart button does nothing", "contact": "01712345678"})

	status, body := c.do("POST", "/api/admin/agent/ask", map[string]any{"conversationId": chatID, "question": "What should I fix first?"})
	if status != 200 {
		t.Fatalf("ask: %d %v", status, body)
	}
	run := body["run"].(map[string]any)
	if run["status"] != "OK" || run["answer"] != "Fix the cart button first." || num(run["promptTokens"]) != 1900 {
		t.Fatalf("run = %v", run)
	}
	if tools := run["toolsUsed"].([]any); len(tools) != 1 || tools[0] != "get_sales" {
		t.Fatalf("tools = %v", tools)
	}

	first := f.bodies[0]
	for _, want := range []string{"SITE SNAPSHOT", "The cart button does nothing", "What should I fix first?", "1 new customer reports", "get_visits"} {
		if !strings.Contains(first, want) {
			t.Errorf("first request misses %q", want)
		}
	}
	// The contact a customer left never goes to the AI.
	for _, body := range f.bodies {
		if strings.Contains(body, "01712345678") {
			t.Fatal("a customer's phone number was sent to the AI")
		}
	}
	if !strings.Contains(f.bodies[1], `deliveredCashCollected`) {
		t.Errorf("tool result not sent back: %s", f.bodies[1])
	}

	// The second question of the same chat carries the first one along.
	c.do("POST", "/api/admin/agent/ask", map[string]any{"conversationId": chatID, "question": "And then?"})
	if third := f.bodies[2]; !strings.Contains(third, "Fix the cart button first.") {
		t.Errorf("history missing: %s", third)
	}

	status, body = c.do("GET", "/api/admin/agent/chats/"+chatID, nil)
	if runs := body["runs"].([]any); status != 200 || len(runs) != 2 {
		t.Fatalf("chat: %d %v", status, body)
	}
	status, body = c.do("GET", "/api/admin/agent", nil)
	if status != 200 || body["enabled"] != true || body["configured"] != true || num(body["usedToday"]) != 2 || len(body["chats"].([]any)) != 1 {
		t.Fatalf("status: %d %v", status, body)
	}
}

func TestAdvisorRefusesWhenOffOrUsedUp(t *testing.T) {
	f := &fakeAI{}
	s, c := advisorServer(t, f)
	ask := map[string]any{"conversationId": chatID, "question": "How is the shop?"}

	exec(t, "UPDATE settings SET value = 'false' WHERE key = 'agent_enabled'")
	if status, body := c.do("POST", "/api/admin/agent/ask", ask); status != 409 || body["error"].(map[string]any)["code"] != "AGENT_OFF" {
		t.Fatalf("off: %d %v", status, body)
	}

	exec(t, "UPDATE settings SET value = 'true' WHERE key = 'agent_enabled'")
	exec(t, "UPDATE settings SET value = '1' WHERE key = 'agent_daily_runs'")
	if status, body := c.do("POST", "/api/admin/agent/ask", ask); status != 200 || body["run"].(map[string]any)["status"] != "OK" {
		t.Fatalf("first: %d %v", status, body)
	}
	status, body := c.do("POST", "/api/admin/agent/ask", ask)
	if run := body["run"].(map[string]any); status != 200 || run["status"] != "LIMIT" {
		t.Fatalf("over the limit: %d %v", status, body)
	}
	if n := len(f.bodies); n != 2 {
		t.Fatalf("the AI was called %d times, want 2 (none for the refused question)", n)
	}

	s.opts.AI = nil
	if status, body := c.do("POST", "/api/admin/agent/ask", ask); status != 409 || body["error"].(map[string]any)["code"] != "AGENT_NOT_SET_UP" {
		t.Fatalf("not set up: %d %v", status, body)
	}
}

func TestAdvisorFreeAllowanceUsedUp(t *testing.T) {
	f := &fakeAI{status: http.StatusTooManyRequests}
	_, c := advisorServer(t, f)
	status, body := c.do("POST", "/api/admin/agent/ask", map[string]any{"conversationId": chatID, "question": "Hi"})
	run := body["run"].(map[string]any)
	if status != 200 || run["status"] != "LIMIT" || !strings.Contains(run["error"].(string), "free AI allowance") {
		t.Fatalf("quota: %d %v", status, body)
	}
	// A LIMIT run does not count toward the owner's daily questions.
	if n := queryInt(t, "SELECT count(*) FROM agent_runs WHERE status = 'LIMIT'"); n != 1 {
		t.Fatalf("limit rows = %d", n)
	}
}

func TestAdvisorQuestionChecks(t *testing.T) {
	f := &fakeAI{}
	_, c := advisorServer(t, f)
	cases := []struct {
		body  map[string]any
		field string
	}{
		{map[string]any{"conversationId": chatID, "question": "   "}, "question"},
		{map[string]any{"conversationId": chatID, "question": strings.Repeat("x", 2001)}, "question"},
		{map[string]any{"conversationId": "short", "question": "hi"}, "conversationId"},
		{map[string]any{"conversationId": "../../etc", "question": "hi"}, "conversationId"},
	}
	for _, tc := range cases {
		status, body := c.do("POST", "/api/admin/agent/ask", tc.body)
		fields, _ := body["error"].(map[string]any)["fields"].(map[string]any)
		if status != 422 || fields[tc.field] == nil {
			t.Errorf("%v: %d %v", tc.body, status, body)
		}
	}
	if status, _ := c.do("GET", "/api/admin/agent/chats/bad!", nil); status != 400 {
		t.Fatalf("bad chat id: %d", status)
	}
	if len(f.bodies) != 0 {
		t.Fatal("the AI was called for a bad question")
	}
}

package agent

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

// fakeModel answers like a Chat Completions endpoint: first it asks for the
// "count" tool, then it answers with the tool's result in the text.
func fakeModel(t *testing.T, seen *[]request) *httptest.Server {
	t.Helper()
	var calls atomic.Int32
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer secret" {
			t.Errorf("auth header = %q", r.Header.Get("Authorization"))
		}
		var req request
		b, _ := io.ReadAll(r.Body)
		if err := json.Unmarshal(b, &req); err != nil {
			t.Fatal(err)
		}
		*seen = append(*seen, req)
		if calls.Add(1) == 1 {
			io.WriteString(w, `{"choices":[{"message":{"role":"assistant","content":null,"tool_calls":[
				{"id":"c1","type":"function","function":{"name":"count","arguments":"{\"what\":\"visitors\"}"}}]},
				"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":100,"completion_tokens":10}}`)
			return
		}
		last := req.Messages[len(req.Messages)-1]
		io.WriteString(w, `{"choices":[{"message":{"role":"assistant","content":"You had `+strings.Trim(last.Content, `"`)+` visitors."},
			"finish_reason":"stop"}],"usage":{"prompt_tokens":150,"completion_tokens":20}}`)
	}))
}

func TestAskRunsToolsThenAnswers(t *testing.T) {
	var seen []request
	srv := fakeModel(t, &seen)
	defer srv.Close()
	c := NewClient(srv.URL, "secret")
	var gotArgs string
	res, err := c.Ask(context.Background(), Run{
		Model: "m", System: "sys", Question: "How many visitors?",
		History: []Message{{Role: "user", Content: "hi"}, {Role: "assistant", Content: "hello"}},
		Tools: []Tool{{Name: "count", Description: "count things", Parameters: NoArgs,
			Run: func(_ context.Context, args json.RawMessage) (string, error) {
				gotArgs = string(args)
				return "42", nil
			}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if res.Answer != "You had 42 visitors." || res.Steps != 2 || len(res.ToolsUsed) != 1 || res.PromptTokens != 250 || res.CompletionTokens != 30 {
		t.Fatalf("result = %+v", res)
	}
	if gotArgs != `{"what":"visitors"}` {
		t.Fatalf("args = %s", gotArgs)
	}
	first := seen[0]
	if first.Messages[0].Role != "system" || first.Messages[1].Content != "hi" || first.Messages[3].Content != "How many visitors?" || len(first.Tools) != 1 {
		t.Fatalf("first request = %+v", first)
	}
	second := seen[1].Messages
	if tm := second[len(second)-1]; tm.Role != "tool" || tm.ToolCallID != "c1" || tm.Content != "42" {
		t.Fatalf("tool message = %+v", tm)
	}
}

func TestToolErrorsGoBackToTheModel(t *testing.T) {
	byName := map[string]Tool{"x": {Name: "x", Run: func(context.Context, json.RawMessage) (string, error) {
		return "", errors.New("no data")
	}}}
	var tc ToolCall
	tc.Function.Name = "x"
	if got := runTool(context.Background(), byName, tc); got != `{"error":"no data"}` {
		t.Fatalf("got %s", got)
	}
	tc.Function.Name = "nope"
	if got := runTool(context.Background(), byName, tc); !strings.Contains(got, "no tool") {
		t.Fatalf("got %s", got)
	}
	tc.Function.Name, tc.Function.Arguments = "x", "{bad"
	if got := runTool(context.Background(), byName, tc); !strings.Contains(got, "not valid JSON") {
		t.Fatalf("got %s", got)
	}
}

func TestQuotaIsItsOwnError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer srv.Close()
	_, err := NewClient(srv.URL, "secret").Ask(context.Background(), Run{Model: "m", Question: "q"})
	if !errors.Is(err, ErrQuota) {
		t.Fatalf("err = %v", err)
	}
	srv2 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusForbidden)
		io.WriteString(w, `{"errors":[{"message":"you have used up your daily free allocation of 10,000 neurons"}]}`)
	}))
	defer srv2.Close()
	if _, err := NewClient(srv2.URL, "secret").Ask(context.Background(), Run{Model: "m", Question: "q"}); !errors.Is(err, ErrQuota) {
		t.Fatalf("err = %v", err)
	}
}

func TestLastStepHasNoTools(t *testing.T) {
	var seen []request
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req request
		_ = json.NewDecoder(r.Body).Decode(&req)
		seen = append(seen, req)
		if len(req.Tools) > 0 {
			io.WriteString(w, `{"choices":[{"message":{"role":"assistant","content":"","tool_calls":[{"id":"a","type":"function","function":{"name":"t","arguments":"{}"}}]}}]}`)
			return
		}
		io.WriteString(w, `{"choices":[{"message":{"role":"assistant","content":"done"}}]}`)
	}))
	defer srv.Close()
	res, err := NewClient(srv.URL, "k").Ask(context.Background(), Run{Model: "m", Question: "q", MaxSteps: 3,
		Tools: []Tool{{Name: "t", Parameters: NoArgs, Run: func(context.Context, json.RawMessage) (string, error) { return "{}", nil }}}})
	if err != nil || res.Answer != "done" || res.Steps != 3 || len(seen[2].Tools) != 0 {
		t.Fatalf("res %+v err %v", res, err)
	}
}

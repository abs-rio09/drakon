// Package agent runs the AI Advisor's loop (plan B2): it sends the owner's
// question to a language model with a list of tools, runs the tools the
// model asks for, sends the results back, and repeats until the model
// answers in words.
//
// It speaks the OpenAI "Chat Completions" format, which most providers
// accept. DRAKON uses Cloudflare Workers AI's free allowance (decided
// 2026-12-13): no card, no training on our data. Another provider (Gemini,
// Groq, OpenRouter) is only a different URL, key and model name.
//
// The tools are given by the caller (internal/httpapi/agent.go). They only
// read: the Advisor suggests, the owner acts.
package agent

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// ErrQuota: the provider refused because the free allowance (or a rate
// limit) is used up. The caller tells the owner to try again later.
var ErrQuota = errors.New("the AI provider's free limit is used up for now")

// Client talks to one Chat Completions endpoint.
type Client struct {
	URL   string // e.g. https://api.cloudflare.com/client/v4/accounts/<id>/ai/v1/chat/completions
	Token string // sent as "Authorization: Bearer <token>"
	HTTP  *http.Client
}

// NewClient with a 90 s timeout per model call (free models can be slow).
func NewClient(url, token string) *Client {
	return &Client{URL: url, Token: token, HTTP: &http.Client{Timeout: 90 * time.Second}}
}

// ---- wire format (OpenAI Chat Completions) ----

type Message struct {
	Role       string     `json:"role"` // system, user, assistant, tool
	Content    string     `json:"content"`
	ToolCalls  []ToolCall `json:"tool_calls,omitempty"`
	ToolCallID string     `json:"tool_call_id,omitempty"`
}

type ToolCall struct {
	ID       string `json:"id"`
	Type     string `json:"type"` // "function"
	Function struct {
		Name      string `json:"name"`
		Arguments string `json:"arguments"` // JSON text
	} `json:"function"`
}

type toolSpec struct {
	Type     string `json:"type"` // "function"
	Function struct {
		Name        string         `json:"name"`
		Description string         `json:"description"`
		Parameters  map[string]any `json:"parameters"`
	} `json:"function"`
}

type request struct {
	Model     string     `json:"model"`
	Messages  []Message  `json:"messages"`
	Tools     []toolSpec `json:"tools,omitempty"`
	MaxTokens int        `json:"max_tokens"`
}

type response struct {
	Choices []struct {
		Message      Message `json:"message"`
		FinishReason string  `json:"finish_reason"`
	} `json:"choices"`
	Usage struct {
		PromptTokens     int `json:"prompt_tokens"`
		CompletionTokens int `json:"completion_tokens"`
	} `json:"usage"`
}

// ---- tools ----

// Tool is one thing the model may ask for. Run gets the model's arguments
// (JSON) and returns text (usually JSON) for the model to read.
type Tool struct {
	Name        string
	Description string
	Parameters  map[string]any // JSON Schema of the arguments
	Run         func(ctx context.Context, args json.RawMessage) (string, error)
}

// NoArgs is the schema of a tool without arguments.
var NoArgs = map[string]any{"type": "object", "properties": map[string]any{}}

// ---- the loop ----

type Run struct {
	Model    string
	System   string
	History  []Message // earlier questions and answers of this conversation
	Question string
	Tools    []Tool
	MaxSteps int // model calls at most (each tool round is one); 0 = 6
}

type Result struct {
	Answer           string
	ToolsUsed        []string // in the order they ran
	Steps            int      // model calls made
	PromptTokens     int
	CompletionTokens int
}

// maxToolResult: a tool answer longer than this is cut, so one big result
// cannot use up the free allowance.
const maxToolResult = 12_000

// Ask runs the loop until the model answers in words or MaxSteps is reached.
func (c *Client) Ask(ctx context.Context, run Run) (Result, error) {
	if run.MaxSteps <= 0 {
		run.MaxSteps = 6
	}
	byName := map[string]Tool{}
	var specs []toolSpec
	for _, t := range run.Tools {
		byName[t.Name] = t
		var s toolSpec
		s.Type = "function"
		s.Function.Name, s.Function.Description, s.Function.Parameters = t.Name, t.Description, t.Parameters
		specs = append(specs, s)
	}
	msgs := []Message{{Role: "system", Content: run.System}}
	msgs = append(msgs, run.History...)
	msgs = append(msgs, Message{Role: "user", Content: run.Question})

	var res Result
	for res.Steps < run.MaxSteps {
		tools := specs
		if res.Steps == run.MaxSteps-1 {
			tools = nil // the last call must answer in words
		}
		out, err := c.call(ctx, request{Model: run.Model, Messages: msgs, Tools: tools, MaxTokens: 2500})
		res.Steps++
		if err != nil {
			return res, err
		}
		res.PromptTokens += out.Usage.PromptTokens
		res.CompletionTokens += out.Usage.CompletionTokens
		if len(out.Choices) == 0 {
			return res, errors.New("the model sent no answer")
		}
		m := out.Choices[0].Message
		if len(m.ToolCalls) == 0 {
			res.Answer = strings.TrimSpace(m.Content)
			if res.Answer == "" {
				return res, errors.New("the model sent an empty answer")
			}
			return res, nil
		}
		msgs = append(msgs, Message{Role: "assistant", Content: m.Content, ToolCalls: m.ToolCalls})
		for _, tc := range m.ToolCalls {
			text := runTool(ctx, byName, tc)
			res.ToolsUsed = append(res.ToolsUsed, tc.Function.Name)
			msgs = append(msgs, Message{Role: "tool", ToolCallID: tc.ID, Content: text})
		}
	}
	return res, errors.New("the model did not finish its answer")
}

// runTool never fails the loop: a problem goes back to the model as text,
// so it can try another way or say what it could not see.
func runTool(ctx context.Context, byName map[string]Tool, tc ToolCall) string {
	t, ok := byName[tc.Function.Name]
	if !ok {
		return `{"error":"there is no tool with this name"}`
	}
	args := json.RawMessage(tc.Function.Arguments)
	if len(bytes.TrimSpace(args)) == 0 {
		args = json.RawMessage("{}")
	}
	if !json.Valid(args) {
		return `{"error":"the arguments are not valid JSON"}`
	}
	text, err := t.Run(ctx, args)
	if err != nil {
		b, _ := json.Marshal(map[string]string{"error": err.Error()})
		return string(b)
	}
	if len(text) > maxToolResult {
		text = text[:maxToolResult] + "\n[cut: too long]"
	}
	return text
}

func (c *Client) call(ctx context.Context, body request) (response, error) {
	var out response
	b, err := json.Marshal(body)
	if err != nil {
		return out, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.URL, bytes.NewReader(b))
	if err != nil {
		return out, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+c.Token)
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return out, fmt.Errorf("could not reach the AI provider: %w", err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return out, err
	}
	if resp.StatusCode == http.StatusTooManyRequests || (resp.StatusCode >= 400 && isQuotaText(raw)) {
		return out, ErrQuota
	}
	if resp.StatusCode != http.StatusOK {
		return out, fmt.Errorf("the AI provider answered %d: %s", resp.StatusCode, short(raw))
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return out, fmt.Errorf("the AI provider sent something unreadable: %w", err)
	}
	return out, nil
}

// isQuotaText: Cloudflare says "daily free allocation" / "neurons" when the
// free Workers AI allowance is used up; others say "quota" or "rate limit".
func isQuotaText(raw []byte) bool {
	t := strings.ToLower(string(raw))
	for _, w := range []string{"free allocation", "neurons", "quota", "rate limit", "capacity"} {
		if strings.Contains(t, w) {
			return true
		}
	}
	return false
}

func short(raw []byte) string {
	s := strings.TrimSpace(string(raw))
	if len(s) > 300 {
		s = s[:300] + "…"
	}
	return s
}

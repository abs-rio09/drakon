package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/abs-rio09/drakon/api/internal/agent"
	"github.com/abs-rio09/drakon/api/internal/settings"
)

// One-tap actions for the daily brief's suggestions (plan B5, migration
// 00022). The model may attach an action to a numbered step with the
// propose_action tool. The server checks it against a short fixed list and
// turns it into the exact admin request to send. The owner taps it and
// confirms on the Today page, and the web sends that request through the
// normal admin route (same checks, password step and audit log as by hand).
// Nothing runs by itself, and the model never chooses a URL.

type suggestionAction struct {
	Kind   string          `json:"kind"`   // set_interest_goal, update_report, change_setting, open_page
	Label  string          `json:"label"`  // the button text, e.g. "Set Dark Deck's goal to 60 people"
	Method string          `json:"method"` // PUT, or GO for open_page (a link, not a change)
	Path   string          `json:"path"`   // after /api/admin (a change) or the /admin page (GO)
	Body   json.RawMessage `json:"body,omitempty"`
}

// actionPages: the admin pages open_page may point at.
var actionPages = map[string]string{
	"/admin/launch":   "Coming soon race",
	"/admin/products": "Products",
	"/admin/orders":   "Orders",
	"/admin/problems": "Problems",
	"/admin/insights": "Business",
	"/admin/reports":  "Reports",
	"/admin/settings": "Settings",
	"/admin/delivery": "Delivery",
}

type proposeArgs struct {
	Step      int             `json:"step"`
	Kind      string          `json:"kind"`
	ProductID int64           `json:"productId"`
	Goal      int32           `json:"goal"`
	ReportID  int64           `json:"reportId"`
	Status    string          `json:"status"`
	Key       string          `json:"key"`
	Value     json.RawMessage `json:"value"`
	Page      string          `json:"page"`
}

// checkAction turns a proposal into a stored action, or says in words what
// is wrong (the model reads it and may try again).
func (s *Server) checkAction(ctx context.Context, in proposeArgs) (suggestionAction, error) {
	switch in.Kind {
	case "set_interest_goal":
		p, err := s.q.GetAdminProduct(ctx, in.ProductID)
		if errors.Is(err, pgx.ErrNoRows) {
			return suggestionAction{}, errors.New("no product with this productId; use an id from the snapshot")
		} else if err != nil {
			return suggestionAction{}, err
		}
		if p.Status != "COMING_SOON" {
			return suggestionAction{}, errors.New("this product is not Coming soon, so it has no interest goal")
		}
		if in.Goal < 1 || in.Goal > 100000 {
			return suggestionAction{}, errors.New("goal must be 1 to 100000 people")
		}
		body, _ := json.Marshal(map[string]int32{"goal": in.Goal})
		return suggestionAction{Kind: in.Kind, Method: "PUT", Path: fmt.Sprintf("/products/%d/interest-goal", p.ID), Body: body,
			Label: fmt.Sprintf("Set the goal of %s to %d people", clip(p.Name, 60), in.Goal)}, nil

	case "update_report":
		r, err := s.q.GetCustomerReport(ctx, in.ReportID)
		if errors.Is(err, pgx.ErrNoRows) {
			return suggestionAction{}, errors.New("no customer report with this reportId; use an id from the snapshot")
		} else if err != nil {
			return suggestionAction{}, err
		}
		if in.Status != "SEEN" && in.Status != "DONE" {
			return suggestionAction{}, errors.New(`status must be "SEEN" or "DONE"`)
		}
		body, _ := json.Marshal(map[string]string{"status": in.Status, "adminNote": r.AdminNote})
		word := map[string]string{"SEEN": "seen", "DONE": "done"}[in.Status]
		return suggestionAction{Kind: in.Kind, Method: "PUT", Path: fmt.Sprintf("/reports/%d", r.ID), Body: body,
			Label: fmt.Sprintf("Mark the %s report #%d as %s", r.Topic, r.ID, word)}, nil

	case "change_setting":
		rule, ok := settings.RuleFor(in.Key)
		if !ok {
			return suggestionAction{}, errors.New("no setting with this key; call get_shop_rules to see the keys")
		}
		for _, p := range []string{"login_", "rate_", "agent_"} {
			if strings.HasPrefix(in.Key, p) {
				return suggestionAction{}, errors.New("security and Advisor settings cannot be suggested as actions")
			}
		}
		if len(in.Value) == 0 {
			return suggestionAction{}, errors.New("value is missing")
		}
		value, problem := rule.Check(in.Value)
		if problem != "" {
			return suggestionAction{}, errors.New(problem)
		}
		body, _ := json.Marshal(map[string]map[string]json.RawMessage{"values": {in.Key: value}})
		return suggestionAction{Kind: in.Kind, Method: "PUT", Path: "/settings", Body: body,
			Label: fmt.Sprintf("Change “%s” to %s", rule.Label, settingValueText(rule, value))}, nil

	case "open_page":
		name, ok := actionPages[in.Page]
		if !ok {
			return suggestionAction{}, errors.New("page must be one of /admin/launch, /admin/products, /admin/orders, /admin/problems, /admin/insights, /admin/reports, /admin/settings, /admin/delivery")
		}
		return suggestionAction{Kind: in.Kind, Method: "GO", Path: in.Page, Label: "Open " + name}, nil
	}
	return suggestionAction{}, errors.New("kind must be set_interest_goal, update_report, change_setting or open_page")
}

func settingValueText(rule settings.Rule, value json.RawMessage) string {
	switch rule.Kind {
	case "bool":
		if string(value) == "true" {
			return "on"
		}
		return "off"
	case "int":
		if rule.Unit != "" {
			return string(value) + " " + rule.Unit
		}
	}
	return string(value)
}

const proposeActionDescription = `Attach ONE one-tap action to one of your numbered "What to do next" steps, when that step is exactly one of these. The owner sees a button and confirms before anything happens. Kinds:
- set_interest_goal: productId (a Coming soon product id from the snapshot), goal (1-100000 people)
- update_report: reportId (an open customer report id from the snapshot), status "SEEN" or "DONE"
- change_setting: key (a key from get_shop_rules, not login_/rate_/agent_), value (the new value)
- open_page: page, one of /admin/launch, /admin/products, /admin/orders, /admin/problems, /admin/insights, /admin/reports, /admin/settings, /admin/delivery
Only call it for steps that match; most steps need no action.`

// proposeActionTool collects checked actions by step number into props.
func (s *Server) proposeActionTool(props map[int]suggestionAction) agent.Tool {
	return agent.Tool{
		Name:        "propose_action",
		Description: proposeActionDescription,
		Parameters: map[string]any{
			"type":     "object",
			"required": []string{"step", "kind"},
			"properties": map[string]any{
				"step":      map[string]any{"type": "integer", "minimum": 1, "maximum": maxSuggestions, "description": "The number of your step"},
				"kind":      map[string]any{"type": "string", "enum": []string{"set_interest_goal", "update_report", "change_setting", "open_page"}},
				"productId": map[string]any{"type": "integer"},
				"goal":      map[string]any{"type": "integer"},
				"reportId":  map[string]any{"type": "integer"},
				"status":    map[string]any{"type": "string", "enum": []string{"SEEN", "DONE"}},
				"key":       map[string]any{"type": "string"},
				"value":     map[string]any{"description": "New setting value (number, true/false or text)"},
				"page":      map[string]any{"type": "string"},
			},
		},
		Run: func(ctx context.Context, raw json.RawMessage) (string, error) {
			var in proposeArgs
			if err := json.Unmarshal(raw, &in); err != nil {
				return "", errors.New("arguments are not valid")
			}
			if in.Step < 1 || in.Step > maxSuggestions {
				return "", fmt.Errorf("step must be 1 to %d", maxSuggestions)
			}
			a, err := s.checkAction(ctx, in)
			if err != nil {
				return "", err
			}
			props[in.Step] = a
			return fmt.Sprintf("OK: step %d gets the button %q.", in.Step, a.Label), nil
		},
	}
}

// actionOf reads a stored action (nil when there is none or it is broken).
func actionOf(raw []byte) *suggestionAction {
	if len(raw) == 0 {
		return nil
	}
	var a suggestionAction
	if json.Unmarshal(raw, &a) != nil || a.Kind == "" {
		return nil
	}
	return &a
}

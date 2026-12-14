package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/db"
	"github.com/abs-rio09/drakon/api/internal/settings"
)

// The AI Advisor's daily brief (plan B4, migration 00021). Once a
// Bangladesh day, after agent_brief_hour, the background sweep asks the
// Advisor how the shop is doing. Its numbered "What to do next" lines become
// suggestions the owner marks Done or Ignore on the Today page; the next
// brief is told about those answers, so it does not nag.

const (
	briefQuestion    = "Write today's brief: how is DRAKON doing, and what should I do next?"
	briefTriesPerDay = 2 // a failed brief is tried once more in a later sweep
	maxSuggestions   = 5
)

func briefChatID(now time.Time) string {
	return "brief-" + now.In(dhaka).Format("2006-01-02")
}

// briefInstructions go with the brief's question (they are not saved).
func (s *Server) briefInstructions(ctx context.Context, now time.Time) (string, error) {
	open, err := s.q.ListOpenSuggestions(ctx)
	if err != nil {
		return "", err
	}
	since := now.AddDate(0, 0, -14)
	decided, err := s.q.ListRecentlyDecidedSuggestions(ctx, &since)
	if err != nil {
		return "", err
	}
	var b strings.Builder
	b.WriteString(`THIS IS THE DAILY BRIEF, written by itself each morning; the owner reads it on his admin Today page.
Use the usual format. Under "What to do next:" write 1 to 3 numbered lines ("1. ..."), each ONE concrete action on ONE line, so he can mark it Done or Ignore.
If nothing important changed since yesterday, say so in one line and suggest at most one action.
When a step is exactly a change the admin can make in one tap (a coming-soon goal, marking a customer report done, one shop setting) or is "go to this admin page", call propose_action for that step. Use only ids from the snapshot. Write the step in words too.`)
	list := func(title string, rows []db.AgentSuggestion, status string) {
		var lines []string
		for _, r := range rows {
			if status == "" || r.Status == status {
				lines = append(lines, "- "+r.Text)
			}
		}
		if len(lines) > 0 {
			b.WriteString("\n" + title + "\n" + strings.Join(lines, "\n"))
		}
	}
	list("Earlier suggestions he has not answered yet (repeat one only if it is still the most important):", open, "")
	list("Suggestions he marked DONE lately (check in the numbers whether they helped):", decided, "DONE")
	list("Suggestions he IGNORED lately (do not suggest them again unless the numbers changed a lot):", decided, "IGNORED")
	return b.String(), nil
}

var (
	nextHeaderRe = regexp.MustCompile(`(?i)what\s+to\s+do\s+next`)
	numberedRe   = regexp.MustCompile(`^\s*(?:\*\*)?([1-9])[.)](?:\*\*)?\s+(.+?)\s*$`)
)

// parseActions picks the numbered lines under "What to do next" (or, when
// the model left the heading out, every numbered line).
func parseActions(answer string) []string {
	lines := strings.Split(answer, "\n")
	start := 0
	for i, l := range lines {
		if nextHeaderRe.MatchString(l) {
			start = i + 1
			break
		}
	}
	var out []string
	for _, l := range lines[start:] {
		m := numberedRe.FindStringSubmatch(l)
		if m == nil {
			continue
		}
		text := strings.TrimSpace(strings.ReplaceAll(m[2], "**", ""))
		if text == "" {
			continue
		}
		out = append(out, clip(text, 600))
		if len(out) == maxSuggestions {
			break
		}
	}
	return out
}

// writeBrief asks for a brief now and saves it with its suggestions in one
// transaction. It does not check the on/off switch or the limits.
func (s *Server) writeBrief(ctx context.Context, set settings.Settings, now time.Time, adminID *int64) (db.InsertAgentRunParams, error) {
	run := db.InsertAgentRunParams{ConversationID: briefChatID(now), Kind: "brief", Model: set.AgentModel,
		Question: briefQuestion, ToolsUsed: []string{}, AdminID: adminID, CreatedAt: now}
	extra, err := s.briefInstructions(ctx, now)
	if err != nil {
		return run, err
	}
	runCtx, cancel := context.WithTimeout(ctx, agentRunTimeout)
	defer cancel()
	props := map[int]suggestionAction{}
	if err := s.runAdvisor(runCtx, &run, nil, extra, s.proposeActionTool(props)); err != nil {
		return run, err
	}
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		qtx := s.q.WithTx(tx)
		saved, err := qtx.InsertAgentRun(ctx, run)
		if err != nil {
			return err
		}
		if run.Status != "OK" {
			return nil
		}
		for i, text := range parseActions(run.Answer) {
			var action []byte
			if a, ok := props[i+1]; ok {
				action, _ = json.Marshal(a)
			}
			if err := qtx.InsertAgentSuggestion(ctx, db.InsertAgentSuggestionParams{
				RunID: saved.ID, Position: int16(i + 1), Text: text, Action: action, CreatedAt: now,
			}); err != nil {
				return err
			}
		}
		return nil
	})
	return run, err
}

// briefBlocked says why no brief can be written now, or "".
func (s *Server) briefBlocked(ctx context.Context, set settings.Settings, now time.Time) (string, error) {
	switch {
	case s.opts.AI == nil:
		return "The AI Advisor is not set up yet (AI_API_TOKEN on Render).", nil
	case !set.AgentEnabled:
		return "The AI Advisor is turned off (Setup > Settings).", nil
	case set.AgentModel == "":
		return "Choose a model for the AI Advisor in Setup > Settings.", nil
	}
	used, err := s.q.CountAgentRunsSince(ctx, startOfDay(now))
	if err != nil {
		return "", err
	}
	if int(used) >= set.AgentDailyRuns {
		return "Today's AI Advisor questions are used up. The next brief comes tomorrow.", nil
	}
	return "", nil
}

// WriteDailyBrief is step 7 of the background sweep (jobs.Sweeper.Brief).
// It writes at most one brief a day, after agent_brief_hour, and only while
// the Advisor is on and today's questions are not used up. true = a brief
// came back OK.
func (s *Server) WriteDailyBrief(ctx context.Context, now time.Time) (bool, error) {
	set, err := settings.Load(ctx, s.q)
	if err != nil {
		return false, err
	}
	if now.In(dhaka).Hour() < set.AgentBriefHour {
		return false, nil
	}
	today := startOfDay(now)
	if _, err := s.q.LatestBriefSince(ctx, today); err == nil {
		return false, nil // today's brief is there
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return false, err
	}
	tries, err := s.q.CountBriefTriesSince(ctx, today)
	if err != nil || tries >= briefTriesPerDay {
		return false, err
	}
	if why, err := s.briefBlocked(ctx, set, now); why != "" || err != nil {
		return false, err
	}
	run, err := s.writeBrief(ctx, set, now, nil)
	if err != nil {
		return false, fmt.Errorf("daily brief: %w", err)
	}
	if run.Status != "OK" {
		s.log.Warn("daily brief failed", "status", run.Status, "error", run.Error)
	}
	return run.Status == "OK", nil
}

// ---- routes ----

type suggestionView struct {
	ID        int64      `json:"id"`
	RunID     int64      `json:"runId"`
	Position  int16      `json:"position"`
	Text      string     `json:"text"`
	Status    string     `json:"status"`
	DecidedAt *time.Time `json:"decidedAt"`
	CreatedAt time.Time  `json:"createdAt"`
	// A one-tap action (B5), or null; actionRanAt = when the owner ran it.
	Action      *suggestionAction `json:"action"`
	ActionRanAt *time.Time        `json:"actionRanAt"`
}

func suggestionOf(r db.AgentSuggestion) suggestionView {
	return suggestionView{ID: r.ID, RunID: r.RunID, Position: r.Position, Text: r.Text, Status: r.Status, DecidedAt: r.DecidedAt, CreatedAt: r.CreatedAt,
		Action: actionOf(r.Action), ActionRanAt: r.ActionRanAt}
}

// briefState: today's brief (or null), the open suggestions, and whether
// "Write it now" can work.
func (s *Server) briefState(ctx context.Context) (map[string]any, error) {
	now := s.now()
	set, err := settings.Load(ctx, s.q)
	if err != nil {
		return nil, err
	}
	var brief *agentRunView
	if row, err := s.q.LatestBriefSince(ctx, startOfDay(now)); err == nil {
		v := runView(db.ListConversationRunsRow(row))
		brief = &v
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	open, err := s.q.ListOpenSuggestions(ctx)
	if err != nil {
		return nil, err
	}
	suggestions := make([]suggestionView, 0, len(open))
	for _, x := range open {
		suggestions = append(suggestions, suggestionOf(x))
	}
	blocked, err := s.briefBlocked(ctx, set, now)
	if err != nil {
		return nil, err
	}
	return map[string]any{"brief": brief, "suggestions": suggestions, "briefHour": set.AgentBriefHour, "blocked": blocked}, nil
}

// GET /api/admin/agent/brief
func (s *Server) handleAdminBrief(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	st, err := s.briefState(r.Context())
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, st)
	return nil
}

// POST /api/admin/agent/brief: write today's brief now (it counts as one of
// today's questions). Answers like GET, plus "run" with what happened.
func (s *Server) handleAdminWriteBrief(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	ctx := r.Context()
	set, err := settings.Load(ctx, s.q)
	if err != nil {
		return err
	}
	why, err := s.briefBlocked(ctx, set, s.now())
	if err != nil {
		return err
	}
	if why != "" {
		return errorf(http.StatusConflict, "AGENT_BLOCKED", "%s", why)
	}
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(agentRunTimeout + 10*time.Second))
	// Kept even if the owner leaves the page: the brief still lands.
	run, err := s.writeBrief(context.WithoutCancel(ctx), set, s.now(), &admin.ID)
	if err != nil {
		return err
	}
	st, err := s.briefState(ctx)
	if err != nil {
		return err
	}
	st["status"], st["error"] = run.Status, run.Error
	writeJSON(w, http.StatusOK, st)
	return nil
}

// PUT /api/admin/agent/suggestions/{id}  {"status":"DONE"|"IGNORED"|"NEW", "ran":false}
// "ran": the web has just sent the suggestion's action; it is marked DONE.
func (s *Server) handleAdminDecideSuggestion(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		return notFound("This suggestion does not exist.")
	}
	var in struct {
		Status string `json:"status"`
		Ran    bool   `json:"ran"`
	}
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	if in.Ran {
		in.Status = "DONE"
	}
	if in.Status != "DONE" && in.Status != "IGNORED" && in.Status != "NEW" {
		return formError(map[string]string{"status": "Choose Done, Ignore or Open again."})
	}
	row, err := s.q.DecideSuggestion(r.Context(), db.DecideSuggestionParams{ID: id, Status: in.Status, Ran: in.Ran, At: s.now()})
	if errors.Is(err, pgx.ErrNoRows) {
		return notFound("This suggestion does not exist.")
	}
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"suggestion": suggestionOf(row)})
	return nil
}

package httpapi

import (
	"errors"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/settings"
)

// The Today inbox (admin plan A4): everything that needs the owner now, in
// one answer, so the admin home page costs one request (free Render/Neon
// hours). The web side turns these facts into the inbox lines
// (web/src/admin/modules/today/inbox.ts).

type goalReached struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	Interested int32  `json:"interested"`
	Goal       int32  `json:"goal"`
}

// GET /api/admin/today
func (s *Server) handleAdminToday(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	s.runSweep(r)
	ctx := r.Context()
	set, err := settings.Load(ctx, s.q)
	if err != nil {
		return err
	}
	numbers, err := s.dashboard(ctx)
	if err != nil {
		return err
	}
	low, err := s.lowStock(ctx, set)
	if err != nil {
		return err
	}

	// The oldest unconfirmed order cancels first.
	var firstCancelsAt *time.Time
	oldest, err := s.q.OldestPendingOrderAt(ctx)
	switch {
	case err == nil:
		t := oldest.Add(time.Duration(set.CodConfirmHours) * time.Hour)
		firstCancelsAt = &t
	case !errors.Is(err, pgx.ErrNoRows):
		return err
	}

	race, err := s.q.ListLaunchRace(ctx, s.now().AddDate(0, 0, -paceDays))
	if err != nil {
		return err
	}
	goals := []goalReached{}
	for _, x := range race {
		goal := int32(set.DefaultInterestGoal)
		if x.InterestGoal != nil {
			goal = *x.InterestGoal
		}
		if x.Interested >= goal {
			goals = append(goals, goalReached{x.ID, x.Name, x.Interested, goal})
		}
	}

	milestones, err := s.recentMilestones(ctx)
	if err != nil {
		return err
	}

	reviewCounts, err := s.q.CountReviewsByStatus(ctx)
	if err != nil {
		return err
	}
	var reviewsWaiting int32
	for _, c := range reviewCounts {
		if c.Status == "PENDING" {
			reviewsWaiting = c.Reviews
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"milestones":      milestones,
		"numbers":         numbers,
		"firstCancelsAt":  firstCancelsAt,
		"codConfirmHours": set.CodConfirmHours,
		"goalsReached":    goals,
		"comingSoon":      len(race),
		"lowStock":        low,
		"reviewsWaiting":  reviewsWaiting,
	})
	return nil
}

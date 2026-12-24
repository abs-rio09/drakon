// Package settings reads the business numbers from the settings table.
// There are no fallback values in code: if a setting is missing, Load fails,
// so a wrong number can never be used silently (CLAUDE.md hard rule 3).
package settings

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/abs-rio09/drakon/api/internal/db"
)

type Settings struct {
	CodConfirmHours      int
	DefaultPurchaseLimit int
	ReturnDays           int
	ArchiveAfterDays     int
	FreeDeliveryEnabled  bool
	LowStockThreshold    int
	GiftNoteMaxChars     int
	CourierNoteMaxChars  int
	HomeHeroProductSlug  string
	LoginMaxFailures     int
	LoginLockoutMinutes  int
	// Per-IP rate limits: tries per window of N minutes (httpapi/ratelimit.go).
	RateLoginTries    int
	RateLoginMinutes  int
	RateOrderTries    int
	RateOrderMinutes  int
	RateTrackTries    int
	RateTrackMinutes  int
	RateCancelTries   int
	RateCancelMinutes int
	// Coming soon (migration 00012).
	DefaultInterestGoal int
	RateInterestTries   int
	RateInterestMinutes int
	CustomerSessionDays int
	RateSigninTries     int
	RateSigninMinutes   int
	// Problems on the site (migration 00019).
	RateReportTries   int
	RateReportMinutes int
	RateErrorTries    int
	RateErrorMinutes  int
	// Comments and reviews (migration 00024).
	RateReviewTries   int
	RateReviewMinutes int
	// The AI Advisor (migration 00020).
	AgentEnabled   bool
	AgentModel     string
	AgentDeepModel string
	AgentDailyRuns int
	AgentBriefHour int
}

// Querier is the one sqlc method Load needs. *db.Queries has it, inside or
// outside a transaction.
type Querier interface {
	ListSettings(ctx context.Context) ([]db.ListSettingsRow, error)
}

func Load(ctx context.Context, q Querier) (Settings, error) {
	rows, err := q.ListSettings(ctx)
	if err != nil {
		return Settings{}, err
	}
	raw := make(map[string][]byte, len(rows))
	for _, r := range rows {
		raw[r.Key] = r.Value
	}

	var s Settings
	fields := []struct {
		key string
		dst any
	}{
		{"cod_confirm_hours", &s.CodConfirmHours},
		{"default_purchase_limit", &s.DefaultPurchaseLimit},
		{"return_days", &s.ReturnDays},
		{"archive_after_days", &s.ArchiveAfterDays},
		{"free_delivery_enabled", &s.FreeDeliveryEnabled},
		{"low_stock_threshold", &s.LowStockThreshold},
		{"gift_note_max_chars", &s.GiftNoteMaxChars},
		{"courier_note_max_chars", &s.CourierNoteMaxChars},
		{"home_hero_product_slug", &s.HomeHeroProductSlug},
		{"login_max_failures", &s.LoginMaxFailures},
		{"login_lockout_minutes", &s.LoginLockoutMinutes},
		{"rate_login_tries", &s.RateLoginTries},
		{"rate_login_minutes", &s.RateLoginMinutes},
		{"rate_order_tries", &s.RateOrderTries},
		{"rate_order_minutes", &s.RateOrderMinutes},
		{"rate_track_tries", &s.RateTrackTries},
		{"rate_track_minutes", &s.RateTrackMinutes},
		{"rate_cancel_tries", &s.RateCancelTries},
		{"rate_cancel_minutes", &s.RateCancelMinutes},
		{"default_interest_goal", &s.DefaultInterestGoal},
		{"rate_interest_tries", &s.RateInterestTries},
		{"rate_interest_minutes", &s.RateInterestMinutes},
		{"customer_session_days", &s.CustomerSessionDays},
		{"rate_signin_tries", &s.RateSigninTries},
		{"rate_signin_minutes", &s.RateSigninMinutes},
		{"rate_report_tries", &s.RateReportTries},
		{"rate_report_minutes", &s.RateReportMinutes},
		{"rate_error_tries", &s.RateErrorTries},
		{"rate_error_minutes", &s.RateErrorMinutes},
		{"rate_review_tries", &s.RateReviewTries},
		{"rate_review_minutes", &s.RateReviewMinutes},
		{"agent_enabled", &s.AgentEnabled},
		{"agent_model", &s.AgentModel},
		{"agent_deep_model", &s.AgentDeepModel},
		{"agent_daily_runs", &s.AgentDailyRuns},
		{"agent_brief_hour", &s.AgentBriefHour},
	}
	for _, f := range fields {
		value, ok := raw[f.key]
		if !ok {
			return Settings{}, fmt.Errorf("setting %q is missing from the settings table", f.key)
		}
		if err := json.Unmarshal(value, f.dst); err != nil {
			return Settings{}, fmt.Errorf("setting %q has the wrong type: %w", f.key, err)
		}
	}
	return s, nil
}

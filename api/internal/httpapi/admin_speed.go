package httpapi

import (
	"context"
	"math"
	"net/http"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/visits"
)

// AnalyticsReader asks Cloudflare Analytics Engine questions while the
// admin waits (visits.Client). Tests use a fake.
type AnalyticsReader interface {
	Speed(ctx context.Context, days int) ([]visits.SpeedRow, error)
	Shares(ctx context.Context, days int) ([]visits.ShareRow, error)
}

// The speed panel looks at the last week.
const speedDays = 7

type speedRow struct {
	Device  string `json:"device"`
	Visits  int64  `json:"visits"`
	LcpMs   int64  `json:"lcpMs"`   // 3 of 4 visits saw the main picture within this
	Shift   int64  `json:"shift"`   // layout shift x 1000 (100 = 0.1, Google's "good" line)
	GoodPct int64  `json:"goodPct"` // visits with the main picture within 2.5 s, in %
}

// GET /api/admin/speed -> {configured, days, devices: [...], error}
// How fast the shop really opened on visitors' own phones and computers in
// the last week (the website measures it; nothing personal is kept).
// configured false: ANALYTICS_* not set on the server. A Cloudflare
// failure is not a 500: the page shows `error` and the rest still works.
func (s *Server) handleAdminSpeed(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	w.Header().Set("Cache-Control", "no-store")
	out := map[string]any{"configured": s.opts.Analytics != nil, "days": speedDays, "devices": []speedRow{}, "error": ""}
	if s.opts.Analytics == nil {
		writeJSON(w, http.StatusOK, out)
		return nil
	}
	rows, err := s.opts.Analytics.Speed(r.Context(), speedDays)
	if err != nil {
		s.log.Warn("speed from Cloudflare failed", "err", err)
		out["error"] = "Cloudflare did not answer. Try again in a minute."
		writeJSON(w, http.StatusOK, out)
		return nil
	}
	list := make([]speedRow, 0, len(rows))
	for _, x := range rows {
		if x.Visits < 0.5 {
			continue
		}
		list = append(list, speedRow{
			Device: x.Device, Visits: int64(math.Round(x.Visits)), LcpMs: int64(math.Round(x.LcpP75)),
			Shift: int64(math.Round(x.ClsP75)), GoodPct: int64(math.Round(100 * x.Good / x.Visits)),
		})
	}
	out["devices"] = list
	writeJSON(w, http.StatusOK, out)
	return nil
}

package httpapi

import (
	"math"
	"net/http"
	"time"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/db"
)

// GET /api/admin/insights?days=7|30|90: the admin Insights "Business" page.
// Visits come from daily_stats (filled by the sweep from Cloudflare,
// internal/visits); interests come straight from product_interests.
// Days are Bangladesh calendar days; the period ends today.

// minViewsForRate: a product page needs this many views in the period
// before its "interested per view" rate is shown, so one quiet day does
// not look like a trend (automation plan, "The rules behind each suggestion").
const minViewsForRate = 30

type insightsDay struct {
	Date      string `json:"date"`
	Views     int64  `json:"views"`
	Visitors  int64  `json:"visitors"`
	AvgTimeMs int64  `json:"avgTimeMs"` // visible time per visitor
}

type insightsTotals struct {
	Views     int64 `json:"views"`
	Visitors  int64 `json:"visitors"`
	AvgTimeMs int64 `json:"avgTimeMs"` // visible time per visitor
	AvgScroll int64 `json:"avgScroll"` // deepest scroll %, average per page left
}

type insightsKey struct {
	Key       string `json:"key"`
	Views     int64  `json:"views"`
	Visitors  int64  `json:"visitors"`
	AvgTimeMs int64  `json:"avgTimeMs"` // visible time per view
}

type boardRow struct {
	ID         int64    `json:"id"`
	Name       string   `json:"name"`
	Slug       string   `json:"slug"`
	Status     string   `json:"status"`
	Goal       int32    `json:"goal"`
	Interested int32    `json:"interested"`
	Last7      int32    `json:"last7"`
	PerDay     float64  `json:"perDay"`     // average of the last 7 days
	DaysToGoal *int     `json:"daysToGoal"` // nil = no pace yet; 0 = reached
	Views      int64    `json:"views"`      // product page views in the period
	RatePct    *float64 `json:"ratePct"`    // interested in the period per 100 views; nil below minViewsForRate
}

type insightsResponse struct {
	Configured bool           `json:"configured"`
	UpdatedAt  *time.Time     `json:"updatedAt"`
	From       string         `json:"from"`
	To         string         `json:"to"`
	Days       []insightsDay  `json:"days"`
	Totals     insightsTotals `json:"totals"`
	Previous   insightsTotals `json:"previous"` // the same number of days just before
	Pages      []insightsKey  `json:"pages"`
	Sources    []insightsKey  `json:"sources"`
	Devices    []insightsKey  `json:"devices"`
	Cities     []insightsKey  `json:"cities"`
	Board      []boardRow     `json:"board"`
}

func perOrZero(total, n int64) int64 {
	if n <= 0 {
		return 0
	}
	return int64(math.Round(float64(total) / float64(n)))
}

// pace works out the board numbers that are pure arithmetic.
func pace(r db.InterestBoardRow, views int64) boardRow {
	b := boardRow{ID: r.ID, Name: r.Name, Slug: r.Slug, Status: r.Status, Goal: r.Goal,
		Interested: r.Interested, Last7: r.Last7, Views: views}
	b.PerDay = math.Round(float64(r.Last7)/7*10) / 10
	switch {
	case r.Interested >= r.Goal:
		zero := 0
		b.DaysToGoal = &zero
	case r.Last7 > 0:
		d := int(math.Ceil(float64(r.Goal-r.Interested) / (float64(r.Last7) / 7)))
		b.DaysToGoal = &d
	}
	if views >= minViewsForRate {
		rate := math.Round(float64(r.InPeriod)/float64(views)*1000) / 10
		b.RatePct = &rate
	}
	return b
}

func sumTotals(rows []db.DailyTotalsRow) insightsTotals {
	var views, visitors, ms, reports, scroll int64
	for _, r := range rows {
		views += r.Views
		visitors += r.Visitors
		ms += r.VisibleMs
		reports += r.TimeReports
		scroll += r.ScrollSum
	}
	return insightsTotals{Views: views, Visitors: visitors, AvgTimeMs: perOrZero(ms, visitors), AvgScroll: perOrZero(scroll, reports)}
}

// periodDays reads ?days= of the Business pages: 7 (default), 30 or 90.
func periodDays(r *http.Request) (int, error) {
	switch r.URL.Query().Get("days") {
	case "", "7":
		return 7, nil
	case "30":
		return 30, nil
	case "90":
		return 90, nil
	}
	return 0, badRequest("BAD_QUERY", "days must be 7, 30 or 90.")
}

func (s *Server) handleAdminInsights(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	days, err := periodDays(r)
	if err != nil {
		return err
	}
	ctx := r.Context()
	today := startOfDay(s.now())
	first := today.AddDate(0, 0, 1-days)
	prevFirst := first.AddDate(0, 0, -days)
	from, to := first.Format(reportDateLayout), today.Format(reportDateLayout)

	res := insightsResponse{Configured: s.opts.VisitsOn, From: from, To: to,
		Pages: []insightsKey{}, Sources: []insightsKey{}, Devices: []insightsKey{}, Cities: []insightsKey{}, Board: []boardRow{}}

	updated, err := s.q.LastDailyStatsUpdate(ctx)
	if err != nil {
		return err
	}
	if updated.Year() > 1970 {
		res.UpdatedAt = &updated
	}

	totals, err := s.q.DailyTotals(ctx, db.DailyTotalsParams{FromDay: from, ToDay: to})
	if err != nil {
		return err
	}
	byDay := map[string]db.DailyTotalsRow{}
	for _, t := range totals {
		byDay[t.Day] = t
	}
	res.Days = make([]insightsDay, 0, days)
	for d := first; !d.After(today); d = d.AddDate(0, 0, 1) {
		t := byDay[d.Format(reportDateLayout)]
		res.Days = append(res.Days, insightsDay{Date: d.Format(reportDateLayout), Views: t.Views, Visitors: t.Visitors,
			AvgTimeMs: perOrZero(t.VisibleMs, t.Visitors)})
	}
	res.Totals = sumTotals(totals)
	prev, err := s.q.DailyTotals(ctx, db.DailyTotalsParams{
		FromDay: prevFirst.Format(reportDateLayout), ToDay: first.AddDate(0, 0, -1).Format(reportDateLayout)})
	if err != nil {
		return err
	}
	res.Previous = sumTotals(prev)

	top := func(kind string, limit int32) ([]insightsKey, error) {
		rows, err := s.q.DailyTop(ctx, db.DailyTopParams{Kind: kind, FromDay: from, ToDay: to, Limit: limit})
		out := make([]insightsKey, 0, len(rows))
		for _, r := range rows {
			out = append(out, insightsKey{Key: r.Key, Views: r.Views, Visitors: r.Visitors, AvgTimeMs: perOrZero(r.VisibleMs, r.Views)})
		}
		return out, err
	}
	if res.Pages, err = top("page", 10); err != nil {
		return err
	}
	if res.Sources, err = top("source", 8); err != nil {
		return err
	}
	if res.Devices, err = top("device", 3); err != nil {
		return err
	}
	if res.Cities, err = top("city", 8); err != nil {
		return err
	}

	end := today.AddDate(0, 0, 1)
	board, err := s.q.InterestBoard(ctx, db.InterestBoardParams{WeekFrom: end.AddDate(0, 0, -7), FromAt: first, ToAt: end})
	if err != nil {
		return err
	}
	paths := make([]string, 0, len(board))
	for _, b := range board {
		paths = append(paths, "/product/"+b.Slug)
	}
	views := map[string]int64{}
	if len(paths) > 0 {
		pv, err := s.q.PageViewsFor(ctx, db.PageViewsForParams{Paths: paths, FromDay: from, ToDay: to})
		if err != nil {
			return err
		}
		for _, p := range pv {
			views[p.Key] = p.Views
		}
	}
	for _, b := range board {
		res.Board = append(res.Board, pace(b, views["/product/"+b.Slug]))
	}
	writeJSON(w, http.StatusOK, res)
	return nil
}

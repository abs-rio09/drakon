package httpapi

import (
	"math"
	"net/http"
	"sort"
	"strings"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/db"
	"github.com/abs-rio09/drakon/api/internal/visits"
)

// The funnel: from a visit to a heart to a friend's heart. Visitors and
// product views come from daily_stats (hourly copy of the visit counter),
// hearts from product_interests (the real list), shares and the source of
// each heart live from Cloudflare (admin_shares.go explains the events).

type funnelSteps struct {
	Visitors     int64  `json:"visitors"`     // browsers that opened the shop (first page of their day)
	ProductViews int64  `json:"productViews"` // product page views
	Hearts       int64  `json:"hearts"`       // new hearts in the period (product_interests)
	Shares       *int64 `json:"shares"`       // share buttons tapped; nil = Cloudflare not asked or failed
	FriendVisits *int64 `json:"friendVisits"` // visits from a shared link
	FriendHearts *int64 `json:"friendHearts"` // hearts filled by those visitors
}

type funnelProduct struct {
	Slug         string   `json:"slug"`
	Name         string   `json:"name"`
	Views        int64    `json:"views"`
	Hearts       int32    `json:"hearts"`
	RatePct      *float64 `json:"ratePct"` // hearts per 100 views; nil below minViewsForRate
	Shares       int64    `json:"shares"`
	FriendHearts int64    `json:"friendHearts"`
}

type funnelSource struct {
	Key      string   `json:"key"` // same keys as the insights sources ("whatsapp", "tag:share-wa", ...)
	Visitors int64    `json:"visitors"`
	Hearts   int64    `json:"hearts"`  // hearts tapped by visitors from this source (Cloudflare)
	RatePct  *float64 `json:"ratePct"` // hearts per 100 visitors; nil below minViewsForRate visitors
}

type funnelResponse struct {
	Configured bool            `json:"configured"` // visit counting set up (ANALYTICS_*)
	From       string          `json:"from"`
	To         string          `json:"to"`
	Steps      funnelSteps     `json:"steps"`
	Products   []funnelProduct `json:"products"`
	Sources    []funnelSource  `json:"sources"`
	Error      string          `json:"error"` // Cloudflare failed: the live parts are missing
}

func ratePer100(n, of int64) *float64 {
	if of < minViewsForRate {
		return nil
	}
	r := math.Round(float64(n)/float64(of)*1000) / 10
	return &r
}

// GET /api/admin/funnel?days=7|30|90
func (s *Server) handleAdminFunnel(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	days, err := periodDays(r)
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "no-store")
	ctx := r.Context()
	today := startOfDay(s.now())
	first := today.AddDate(0, 0, 1-days)
	end := today.AddDate(0, 0, 1)
	from, to := first.Format(reportDateLayout), today.Format(reportDateLayout)
	res := funnelResponse{Configured: s.opts.VisitsOn, From: from, To: to, Products: []funnelProduct{}, Sources: []funnelSource{}}

	totals, err := s.q.DailyTotals(ctx, db.DailyTotalsParams{FromDay: from, ToDay: to})
	if err != nil {
		return err
	}
	res.Steps.Visitors = sumTotals(totals).Visitors
	pages, err := s.q.DailyTop(ctx, db.DailyTopParams{Kind: "page", FromDay: from, ToDay: to, Limit: 1000})
	if err != nil {
		return err
	}
	views := map[string]int64{}
	for _, p := range pages {
		if slug, ok := strings.CutPrefix(p.Key, "/product/"); ok {
			views[slug] = p.Views
			res.Steps.ProductViews += p.Views
		}
	}
	board, err := s.q.InterestBoard(ctx, db.InterestBoardParams{WeekFrom: end.AddDate(0, 0, -7), FromAt: first, ToAt: end})
	if err != nil {
		return err
	}
	bySlug := map[string]*funnelProduct{}
	for _, b := range board {
		res.Steps.Hearts += int64(b.InPeriod)
		res.Products = append(res.Products, funnelProduct{Slug: b.Slug, Name: b.Name, Views: views[b.Slug], Hearts: b.InPeriod,
			RatePct: ratePer100(int64(b.InPeriod), views[b.Slug])})
	}
	for i := range res.Products {
		bySlug[res.Products[i].Slug] = &res.Products[i]
	}

	sources, err := s.q.DailyTop(ctx, db.DailyTopParams{Kind: "source", FromDay: from, ToDay: to, Limit: 12})
	if err != nil {
		return err
	}
	hearts := map[string]int64{}
	if s.opts.Analytics != nil {
		rows, err := s.opts.Analytics.Shares(ctx, days)
		if err != nil {
			s.log.Warn("funnel from Cloudflare failed", "err", err)
			res.Error = "Cloudflare did not answer, so shares and hearts per source are missing. Try again in a minute."
		} else {
			var shares, friendVisits, friendHearts int64
			for _, x := range rows {
				n := int64(math.Round(x.N))
				slug, _ := strings.CutPrefix(x.Path, "/product/")
				p := bySlug[slug]
				switch x.Kind {
				case "share":
					shares += n
					if p != nil {
						p.Shares += n
					}
				case "view":
					friendVisits += n
				case "heart":
					hearts[visits.SourceOf(x.Ref, x.Tag)] += n
					if strings.HasPrefix(x.Tag, "share-") {
						friendHearts += n
						if p != nil {
							p.FriendHearts += n
						}
					}
				}
			}
			res.Steps.Shares, res.Steps.FriendVisits, res.Steps.FriendHearts = &shares, &friendVisits, &friendHearts
		}
	}
	for _, src := range sources {
		res.Sources = append(res.Sources, funnelSource{Key: src.Key, Visitors: src.Visitors, Hearts: hearts[src.Key],
			RatePct: ratePer100(hearts[src.Key], src.Visitors)})
	}

	// Products: most viewed first, then most hearts; only ones with something to show.
	shown := res.Products[:0]
	for _, p := range res.Products {
		if p.Views+int64(p.Hearts)+p.Shares > 0 {
			shown = append(shown, p)
		}
	}
	sort.SliceStable(shown, func(i, j int) bool {
		if shown[i].Views != shown[j].Views {
			return shown[i].Views > shown[j].Views
		}
		return shown[i].Hearts > shown[j].Hearts
	})
	res.Products = shown
	writeJSON(w, http.StatusOK, res)
	return nil
}

package httpapi

import (
	"math"
	"net/http"
	"sort"
	"strings"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/db"
)

// The share panel looks at the last 30 days: shares come in slowly.
const sharesDays = 30

type shareVia struct {
	WhatsApp int64 `json:"whatsapp"`
	Apps     int64 `json:"apps"` // the phone's share menu (Messenger, Telegram, SMS...)
	Copy     int64 `json:"copy"`
}

type shareProduct struct {
	Slug      string   `json:"slug"`
	Name      string   `json:"name"`
	Shares    int64    `json:"shares"`    // share buttons tapped
	By        shareVia `json:"by"`        // ... split by how
	Visits    int64    `json:"visits"`    // visits that came from a shared link
	Hearts    int64    `json:"hearts"`    // hearts filled by those visitors (any page of their visit)
	HeartsAll int64    `json:"heartsAll"` // all hearts filled on the website (with or without a share)
}

// GET /api/admin/shares -> {configured, days, products: [...], totals, error}
// The share loop of the last 30 days, per product: how often it was shared,
// how many friends opened the link, and how many of them filled the heart.
// Counted without knowing who shared (no names, no ids in the links).
func (s *Server) handleAdminShares(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	w.Header().Set("Cache-Control", "no-store")
	out := map[string]any{"configured": s.opts.Analytics != nil, "days": sharesDays, "products": []shareProduct{}, "totals": shareProduct{}, "error": ""}
	if s.opts.Analytics == nil {
		writeJSON(w, http.StatusOK, out)
		return nil
	}
	rows, err := s.opts.Analytics.Shares(r.Context(), sharesDays)
	if err != nil {
		s.log.Warn("shares from Cloudflare failed", "err", err)
		out["error"] = "Cloudflare did not answer. Try again in a minute."
		writeJSON(w, http.StatusOK, out)
		return nil
	}

	// Product names for the slugs (Coming soon products and any with hearts).
	end := s.now()
	board, err := s.q.InterestBoard(r.Context(), db.InterestBoardParams{WeekFrom: end.AddDate(0, 0, -7), FromAt: end, ToAt: end})
	if err != nil {
		return err
	}
	names := make(map[string]string, len(board))
	for _, b := range board {
		names[b.Slug] = b.Name
	}

	bySlug := map[string]*shareProduct{}
	var total shareProduct
	for _, x := range rows {
		slug, ok := strings.CutPrefix(x.Path, "/product/")
		if !ok || slug == "" {
			continue
		}
		p := bySlug[slug]
		if p == nil {
			p = &shareProduct{Slug: slug, Name: names[slug]}
			if p.Name == "" {
				p.Name = slug
			}
			bySlug[slug] = p
		}
		n := int64(math.Round(x.N))
		switch x.Kind {
		case "share":
			p.Shares += n
			total.Shares += n
			switch x.Tag {
			case "wa":
				p.By.WhatsApp += n
				total.By.WhatsApp += n
			case "apps":
				p.By.Apps += n
				total.By.Apps += n
			case "copy":
				p.By.Copy += n
				total.By.Copy += n
			}
		case "view":
			p.Visits += n
			total.Visits += n
		case "heart":
			p.HeartsAll += n
			total.HeartsAll += n
			if strings.HasPrefix(x.Tag, "share-") {
				p.Hearts += n
				total.Hearts += n
			}
		}
	}
	list := make([]shareProduct, 0, len(bySlug))
	for _, p := range bySlug {
		if p.Shares+p.Visits+p.HeartsAll > 0 {
			list = append(list, *p)
		}
	}
	// Most shared first; ties by name so the order does not jump.
	sort.Slice(list, func(i, j int) bool {
		if list[i].Shares != list[j].Shares {
			return list[i].Shares > list[j].Shares
		}
		return list[i].Name < list[j].Name
	})
	out["products"] = list
	out["totals"] = total
	writeJSON(w, http.StatusOK, out)
	return nil
}

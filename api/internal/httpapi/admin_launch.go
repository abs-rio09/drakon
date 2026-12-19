package httpapi

import (
	"encoding/csv"
	"net/http"
	"sort"
	"strings"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/db"
	"github.com/abs-rio09/drakon/api/internal/products"
	"github.com/abs-rio09/drakon/api/internal/settings"
)

// The Launch module (admin plan A3): the coming-soon race, the interest
// list with a district filter and CSV export, and "start a batch".

// paceDays: the race shows sign-ups of the last 7 days, so the admin sees
// which demo is moving and can guess when it reaches its goal.
const paceDays = 7

type raceRow struct {
	ID            int64  `json:"id"`
	Slug          string `json:"slug"`
	Name          string `json:"name"`
	Thumb         string `json:"thumb"`
	IsLimited     bool   `json:"isLimited"`
	Interested    int32  `json:"interested"`
	Recent        int32  `json:"recent"` // sign-ups in the last paceDays days
	Goal          int32  `json:"goal"`
	OwnGoal       *int32 `json:"ownGoal"`
	MinPricePaisa int64  `json:"minPricePaisa"`
	MaxPricePaisa int64  `json:"maxPricePaisa"`
}

// GET /api/admin/launch: every coming-soon product, the closest to its
// goal first (goal reached on top).
func (s *Server) handleAdminLaunch(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	rows, err := s.q.ListLaunchRace(r.Context(), s.now().AddDate(0, 0, -paceDays))
	if err != nil {
		return err
	}
	set, err := settings.Load(r.Context(), s.q)
	if err != nil {
		return err
	}
	out := make([]raceRow, 0, len(rows))
	for _, x := range rows {
		goal := int32(set.DefaultInterestGoal)
		if x.InterestGoal != nil {
			goal = *x.InterestGoal
		}
		out = append(out, raceRow{
			ID: x.ID, Slug: x.Slug, Name: x.Name, Thumb: x.Thumb, IsLimited: x.IsLimited,
			Interested: x.Interested, Recent: x.Recent, Goal: goal, OwnGoal: x.InterestGoal,
			MinPricePaisa: x.MinPricePaisa, MaxPricePaisa: x.MaxPricePaisa,
		})
	}
	sortRace(out)
	writeJSON(w, http.StatusOK, map[string]any{
		"products": out, "paceDays": paceDays, "defaultGoal": set.DefaultInterestGoal,
	})
	return nil
}

// sortRace: the biggest share of the goal first (compared without
// division: a/b > c/d  <=>  a*d > c*b), then the most sign-ups, then the
// oldest product. Goals are always 1 or more.
func sortRace(rows []raceRow) {
	sort.SliceStable(rows, func(i, j int) bool {
		a, b := rows[i], rows[j]
		// A reached goal counts as exactly 100 %, so two winners are
		// ordered by how many people want them.
		ai, bi := min(a.Interested, a.Goal), min(b.Interested, b.Goal)
		l, r := int64(ai)*int64(b.Goal), int64(bi)*int64(a.Goal)
		if l != r {
			return l > r
		}
		if a.Interested != b.Interested {
			return a.Interested > b.Interested
		}
		return a.ID < b.ID
	})
}

// districtFilter reads ?district= (absent = every district; "-" = people
// who left the district empty, because an empty value cannot be told apart
// from "no filter" in a link).
func districtFilter(r *http.Request) *string {
	if !r.URL.Query().Has("district") {
		return nil
	}
	d := strings.TrimSpace(r.URL.Query().Get("district"))
	if d == "-" {
		d = ""
	}
	return &d
}

type districtCount struct {
	District   string `json:"district"` // "" = not given
	Interested int32  `json:"interested"`
}

func districtCounts(rows []db.CountInterestDistrictsRow) []districtCount {
	out := make([]districtCount, 0, len(rows))
	for _, x := range rows {
		out = append(out, districtCount{x.District, x.Interested})
	}
	return out
}

// GET /api/admin/products/{id}/interests.csv[?district=]: the interest list
// as a spreadsheet file (name, district, email, when). It holds people's
// emails, so it is never cached and only ever served to the admin.
func (s *Server) handleAdminInterestsCSV(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	p, err := s.q.GetAdminProduct(r.Context(), id)
	if err != nil {
		return asAPIError(products.NotFoundAsProduct(err))
	}
	rows, err := s.q.ListInterestsForProduct(r.Context(), db.ListInterestsForProductParams{
		ProductID: id, District: districtFilter(r), MaxRows: maxInterestsListed,
	})
	if err != nil {
		return err
	}
	name := "interested-" + p.Slug + "-" + s.now().In(dhaka).Format("2006-01-02") + ".csv"
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// The byte order mark tells Excel the file is UTF-8 (Bangla names).
	if _, err := w.Write([]byte("\xef\xbb\xbf")); err != nil {
		return nil
	}
	c := csv.NewWriter(w)
	_ = c.Write([]string{"Name", "District", "Email", "Signed up (Dhaka time)", "Signed in"})
	for _, x := range rows {
		signedIn := "no"
		if x.SignedIn {
			signedIn = "yes"
		}
		_ = c.Write([]string{
			csvCell(x.Name), csvCell(x.District), csvCell(x.Email),
			x.CreatedAt.In(dhaka).Format("2006-01-02 15:04"), signedIn,
		})
	}
	c.Flush()
	return nil
}

// csvCell stops "formula injection": a visitor who types =HYPERLINK(...)
// as their name must not get a live formula in the owner's spreadsheet.
// A leading ' makes Excel and Sheets show the text as it is.
func csvCell(s string) string {
	if s != "" && strings.ContainsRune("=+-@\t\r", rune(s[0])) {
		return "'" + s
	}
	return s
}

// POST /api/admin/products/{id}/start-batch {lines: [{variantId, pricePaisa, pieces}]}:
// COMING_SOON -> ACTIVE with final prices and the first batch in stock.
func (s *Server) handleAdminStartBatch(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in products.BatchInput
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	if err := products.StartBatch(r.Context(), s.pool, id, in, admin.ID, s.now()); err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusOK, id)
}

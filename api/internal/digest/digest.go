// Package digest builds and sends the Monday digest email: last week's
// visitors, where they came from, the interest board, milestones, orders and
// a few plain suggestions, sent to the owner only (DIGEST_EMAIL) through
// Resend. The hourly sweep (internal/jobs) calls Job.Run; the first run at or
// after Monday 09:00 Bangladesh time sends it, once per week (digest_log,
// migration 00016).
package digest

import (
	"context"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/abs-rio09/drakon/api/internal/db"
	"github.com/abs-rio09/drakon/api/internal/money"
	"github.com/abs-rio09/drakon/api/internal/visits"
	"github.com/abs-rio09/drakon/api/internal/words"
)

const dayLayout = "2006-01-02"

// SendHour: the digest goes out at the first sweep from 09:00 on Monday (Bangladesh).
const SendHour = 9

// Monday returns 00:00 of the Monday (Bangladesh time) of the week that holds t.
func Monday(t time.Time) time.Time {
	l := t.In(visits.Dhaka)
	back := (int(l.Weekday()) + 6) % 7 // Monday 0 ... Sunday 6
	return time.Date(l.Year(), l.Month(), l.Day()-back, 0, 0, 0, 0, visits.Dhaka)
}

// Totals of one week of visits.
type Totals struct {
	Views, Visitors int64
	AvgTimeMs       int64 // visible time per visitor
}

// Key is one row of a top list (a source or a page).
type Key struct {
	Label string
	Views int64
}

// Product is one row of the interest board.
type Product struct {
	Name       string
	Status     string
	Goal       int32
	Interested int32
	ThisWeek   int32
	DaysToGoal int // -1 = no pace yet, 0 = reached
}

type Money struct {
	Orders int64
	Paisa  int64
}

// Digest is everything one email shows.
type Digest struct {
	From, To   time.Time // the week: Monday 00:00 to the next Monday 00:00
	HasVisits  bool      // any daily_stats rows at all (visit counting is on)
	Week, Prev Totals
	Sources    []Key
	Pages      []Key
	Board      []Product
	Milestones []db.RecentInterestMilestonesRow
	Placed     Money
	Delivered  Money
	Tips       []string
}

// Build reads one week (from Monday 00:00 to the next Monday 00:00) from the database.
func Build(ctx context.Context, q *db.Queries, from time.Time) (Digest, error) {
	to := from.AddDate(0, 0, 7)
	d := Digest{From: from, To: to}
	lastDay := to.AddDate(0, 0, -1).Format(dayLayout)

	updated, err := q.LastDailyStatsUpdate(ctx)
	if err != nil {
		return d, err
	}
	d.HasVisits = updated.Year() > 1970

	week, err := q.DailyTotals(ctx, db.DailyTotalsParams{FromDay: from.Format(dayLayout), ToDay: lastDay})
	if err != nil {
		return d, err
	}
	prev, err := q.DailyTotals(ctx, db.DailyTotalsParams{
		FromDay: from.AddDate(0, 0, -7).Format(dayLayout), ToDay: from.AddDate(0, 0, -1).Format(dayLayout)})
	if err != nil {
		return d, err
	}
	d.Week, d.Prev = sum(week), sum(prev)

	sources, err := q.DailyTop(ctx, db.DailyTopParams{Kind: "source", FromDay: from.Format(dayLayout), ToDay: lastDay, Limit: 3})
	if err != nil {
		return d, err
	}
	for _, s := range sources {
		d.Sources = append(d.Sources, Key{Label: SourceLabel(s.Key), Views: s.Views})
	}

	board, err := q.InterestBoard(ctx, db.InterestBoardParams{WeekFrom: from, FromAt: from, ToAt: to})
	if err != nil {
		return d, err
	}
	names := map[string]string{}
	for _, b := range board {
		names["/product/"+b.Slug] = b.Name
		if b.Status != "COMING_SOON" && b.InPeriod == 0 {
			continue // a product on sale now; its old interests are history
		}
		d.Board = append(d.Board, Product{Name: b.Name, Status: b.Status, Goal: b.Goal,
			Interested: b.Interested, ThisWeek: b.InPeriod, DaysToGoal: daysToGoal(b.Goal, b.Interested, b.InPeriod)})
	}

	pages, err := q.DailyTop(ctx, db.DailyTopParams{Kind: "page", FromDay: from.Format(dayLayout), ToDay: lastDay, Limit: 3})
	if err != nil {
		return d, err
	}
	for _, p := range pages {
		d.Pages = append(d.Pages, Key{Label: PageLabel(p.Key, names), Views: p.Views})
	}

	ms, err := q.RecentInterestMilestones(ctx, from)
	if err != nil {
		return d, err
	}
	for _, m := range ms {
		if m.ReachedAt.Before(to) {
			d.Milestones = append(d.Milestones, m)
		}
	}
	sort.SliceStable(d.Milestones, func(i, j int) bool { return d.Milestones[i].ReachedAt.Before(d.Milestones[j].ReachedAt) })

	placed, err := q.OrdersPlacedBetween(ctx, db.OrdersPlacedBetweenParams{FromAt: from, ToAt: to})
	if err != nil {
		return d, err
	}
	delivered, err := q.DeliveredSalesBetween(ctx, db.DeliveredSalesBetweenParams{FromAt: &from, ToAt: &to})
	if err != nil {
		return d, err
	}
	d.Placed = Money{placed.N, placed.TotalPaisa}
	d.Delivered = Money{delivered.N, delivered.TotalPaisa}
	d.Tips = Tips(d)
	return d, nil
}

func sum(rows []db.DailyTotalsRow) Totals {
	var t Totals
	var ms int64
	for _, r := range rows {
		t.Views += r.Views
		t.Visitors += r.Visitors
		ms += r.VisibleMs
	}
	if t.Visitors > 0 {
		t.AvgTimeMs = int64(math.Round(float64(ms) / float64(t.Visitors)))
	}
	return t
}

// daysToGoal at this week's pace: 0 = reached, -1 = nobody tapped this week.
func daysToGoal(goal, interested, thisWeek int32) int {
	switch {
	case interested >= goal:
		return 0
	case thisWeek <= 0:
		return -1
	}
	return int(math.Ceil(float64(goal-interested) / (float64(thisWeek) / 7)))
}

// SourceLabel turns a source key from internal/visits into words.
func SourceLabel(key string) string {
	switch key {
	case "direct":
		return "Typed the address or a bookmark"
	case "google", "bing", "whatsapp", "facebook", "youtube", "telegram":
		return strings.ToUpper(key[:1]) + key[1:]
	case "x":
		return "X (Twitter)"
	}
	if tag, ok := strings.CutPrefix(key, "tag:"); ok {
		return "Your shared link “" + tag + "”"
	}
	return key
}

// PageLabel: "/" is Home, a product page gets the product's name.
func PageLabel(path string, names map[string]string) string {
	if path == "/" {
		return "Home"
	}
	if n, ok := names[path]; ok {
		return n
	}
	return path
}

// Change is "+18%", "-5%", "same" or "new" against the week before.
func Change(now, before int64) string {
	switch {
	case now == before:
		return "same"
	case before == 0:
		return "new"
	}
	p := int(math.Round(float64(now-before) / float64(before) * 100))
	if p == 0 {
		return "same"
	}
	return fmt.Sprintf("%+d%%", p)
}

// Duration is "1 min 23 s" style, like the admin Business page.
func Duration(ms int64) string {
	s := ms / 1000
	switch {
	case s < 60:
		return fmt.Sprintf("%d s", s)
	case s < 3600:
		if s%60 == 0 {
			return fmt.Sprintf("%d min", s/60)
		}
		return fmt.Sprintf("%d min %d s", s/60, s%60)
	}
	return fmt.Sprintf("%d h %d min", s/3600, s%3600/60)
}

// Tips are at most 3 plain suggestions from fixed rules, most useful first.
func Tips(d Digest) []string {
	var tips []string
	for _, p := range d.Board {
		if p.Status == "COMING_SOON" && p.DaysToGoal == 0 {
			tips = append(tips, p.Name+" has reached its goal. Plan the first batch and set it on sale.")
		}
	}
	// The Coming soon product closest to its goal that is still moving.
	var best *Product
	for i := range d.Board {
		p := &d.Board[i]
		if p.Status == "COMING_SOON" && p.DaysToGoal > 0 && (best == nil || p.Goal-p.Interested < best.Goal-best.Interested) {
			best = p
		}
	}
	if best != nil {
		tips = append(tips, fmt.Sprintf("%s is closest to its goal: %d more to go, about %s at this week's pace. Share its link again.",
			best.Name, best.Goal-best.Interested, words.Count(best.DaysToGoal, "day")))
	}
	for _, p := range d.Board {
		if p.Status == "COMING_SOON" && p.DaysToGoal == -1 {
			tips = append(tips, "Nobody tapped "+p.Name+" this week. A new photo or a clearer name may help.")
			break
		}
	}
	if !d.HasVisits {
		tips = append(tips, "Visit counting is off. Add ANALYTICS_ACCOUNT_ID and ANALYTICS_API_TOKEN on Render to see visitors here.")
	} else if d.Prev.Visitors >= 20 && d.Week.Visitors*10 < d.Prev.Visitors*8 {
		tips = append(tips, "Visitors fell by more than 20% from the week before. Share a product link with the people who buy from you.")
	}
	if len(tips) > 3 {
		tips = tips[:3]
	}
	return tips
}

// Subject: "DRAKON week 7–13 Dec: 412 visitors, 38 interested".
func Subject(d Digest) string {
	var taps int32
	for _, p := range d.Board {
		taps += p.ThisWeek
	}
	s := "DRAKON week " + Period(d)
	if d.HasVisits {
		return s + ": " + words.Count(int(d.Week.Visitors), "visitor") + ", " + fmt.Sprint(taps) + " interested"
	}
	return s + ": " + fmt.Sprint(taps) + " interested"
}

// Period: "7–13 Dec" or "28 Dec – 3 Jan".
func Period(d Digest) string {
	last := d.To.AddDate(0, 0, -1)
	if d.From.Month() == last.Month() {
		return fmt.Sprintf("%d–%d %s", d.From.Day(), last.Day(), last.Format("Jan"))
	}
	return d.From.Format("2 Jan") + " – " + last.Format("2 Jan")
}

// taka is money text for the email (internal/money).
func taka(paisa int64) string { return money.Taka(paisa) }

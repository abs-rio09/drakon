// Package visits copies the website's visit counts from Cloudflare Workers
// Analytics Engine into the daily_stats table (migration 00014).
//
// The Worker (web/worker/events.ts) writes one row per page view ("view")
// and per "time on page" report ("time") into the dataset drakon_events.
// Rollup asks Cloudflare for yesterday's and today's totals (Bangladesh days)
// and replaces those two days in daily_stats. The hourly sweep calls it, so
// the Insights page is at most about an hour behind, and the database gets
// one small write per sweep instead of one per visitor.
//
// Needs two environment variables on the API server (never in git):
//
//	ANALYTICS_ACCOUNT_ID  the Cloudflare account id
//	ANALYTICS_API_TOKEN   a token with only "Account Analytics: Read"
//
// Without them the rollup is off and the Insights page says so.
package visits

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/abs-rio09/drakon/api/internal/db"
)

// Dataset is the Analytics Engine dataset the Worker writes to
// (web/wrangler.jsonc "analytics_engine_datasets").
const Dataset = "drakon_events"

// Dhaka is Bangladesh time (UTC+6, no summer time).
var Dhaka = time.FixedZone("Asia/Dhaka", 6*3600)

const dayLayout = "2006-01-02"

// Row is one group of events from Analytics Engine: one day, one event type,
// one page, source, device and city.
type Row struct {
	Day     string  // Bangladesh day, 2026-12-12
	Type    string  // "view" or "time"
	Path    string  // /product/flame-set
	Ref     string  // referrer site, '' = none
	Src     string  // ?src= tag of a shared link, '' = none
	Device  string  // phone, tablet, desktop
	City    string  // '' = unknown
	N       float64 // events (sampling already counted in)
	Ms      float64 // visible ms ("time" rows)
	Scroll  float64 // sum of deepest scroll % ("time" rows)
	FirstOf float64 // first page of the day for that browser ("view" rows)
}

// Client reads Analytics Engine through Cloudflare's SQL API.
type Client struct {
	AccountID string
	Token     string
	BaseURL   string // https://api.cloudflare.com/client/v4 (tests change it)
	HTTP      *http.Client
}

func NewClient(accountID, token string) *Client {
	return &Client{
		AccountID: accountID, Token: token,
		BaseURL: "https://api.cloudflare.com/client/v4",
		HTTP:    &http.Client{Timeout: 30 * time.Second},
	}
}

var dayPattern = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

// RowsSince returns every event group from the start of fromDay (a
// Bangladesh day) until now.
func (c *Client) RowsSince(ctx context.Context, fromDay string) ([]Row, error) {
	if !dayPattern.MatchString(fromDay) {
		return nil, fmt.Errorf("visits: bad day %q", fromDay)
	}
	// _sample_interval: Cloudflare may keep only 1 of N events when there are
	// very many; multiplying by it gives back the real totals.
	query := `SELECT formatDateTime(timestamp, '%Y-%m-%d', 'Asia/Dhaka') AS day,
  blob1 AS type, blob2 AS path, blob3 AS ref, blob4 AS src, blob5 AS device, blob7 AS city,
  SUM(_sample_interval) AS n,
  SUM(_sample_interval * double1) AS ms,
  SUM(_sample_interval * double2) AS scroll,
  SUM(_sample_interval * double3) AS first_of
FROM ` + Dataset + `
WHERE timestamp >= toDateTime('` + fromDay + ` 00:00:00', 'Asia/Dhaka')
GROUP BY day, type, path, ref, src, device, city
LIMIT 50000
FORMAT JSON`
	body, err := c.query(ctx, query)
	if err != nil {
		return nil, err
	}
	return parseRows(body)
}

// query sends one SQL statement to Cloudflare's SQL API and returns the
// answer's body (FORMAT JSON).
func (c *Client) query(ctx context.Context, query string) ([]byte, error) {
	url := fmt.Sprintf("%s/accounts/%s/analytics_engine/sql", strings.TrimRight(c.BaseURL, "/"), c.AccountID)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, strings.NewReader(query))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+c.Token)
	res, err := c.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("visits: Cloudflare SQL API: %w", err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 32<<20))
	if err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		// The body is Cloudflare's error text; it never contains the token.
		return nil, fmt.Errorf("visits: Cloudflare SQL API answered %d: %s", res.StatusCode, firstLine(body))
	}
	return body, nil
}

// SpeedRow is how fast the first page of a visit showed on visitors' own
// devices, for one kind of device ("phone", "tablet", "desktop"). The
// website measures it (web/src/features/analytics/tracker.ts) and the
// Worker stores it as "speed" events.
type SpeedRow struct {
	Device string
	Visits float64 // measured page loads (sampling counted in)
	LcpP75 float64 // 3 of 4 visits saw the main picture within this many ms
	ClsP75 float64 // layout shift x 1000, 3 of 4 visits at most this
	Good   float64 // visits whose LCP was 2.5 s or less
}

// Speed returns the speed of the last `days` days, one row per device.
func (c *Client) Speed(ctx context.Context, days int) ([]SpeedRow, error) {
	if days < 1 || days > 90 {
		return nil, fmt.Errorf("visits: bad number of days %d", days)
	}
	query := `SELECT blob5 AS device,
  SUM(_sample_interval) AS n,
  quantileExactWeighted(0.75)(double1, _sample_interval) AS lcp,
  quantileExactWeighted(0.75)(double2, _sample_interval) AS cls,
  SUM(_sample_interval * double4) AS good
FROM ` + Dataset + `
WHERE blob1 = 'speed' AND timestamp > NOW() - INTERVAL '` + strconv.Itoa(days) + `' DAY
GROUP BY device
ORDER BY n DESC
FORMAT JSON`
	body, err := c.query(ctx, query)
	if err != nil {
		return nil, err
	}
	var out struct {
		Data []struct {
			Device string `json:"device"`
			N      number `json:"n"`
			Lcp    number `json:"lcp"`
			Cls    number `json:"cls"`
			Good   number `json:"good"`
		} `json:"data"`
	}
	if err := json.NewDecoder(bytes.NewReader(body)).Decode(&out); err != nil {
		return nil, fmt.Errorf("visits: reading the SQL API answer: %w", err)
	}
	rows := make([]SpeedRow, 0, len(out.Data))
	for _, d := range out.Data {
		rows = append(rows, SpeedRow{Device: d.Device, Visits: float64(d.N), LcpP75: float64(d.Lcp), ClsP75: float64(d.Cls), Good: float64(d.Good)})
	}
	return rows, nil
}

func firstLine(b []byte) string {
	s := strings.TrimSpace(string(b))
	if i := strings.IndexByte(s, '\n'); i >= 0 {
		s = s[:i]
	}
	if len(s) > 300 {
		s = s[:300]
	}
	return s
}

// number accepts 12, 12.5 and "12" (64-bit sums may come back as text).
type number float64

func (n *number) UnmarshalJSON(b []byte) error {
	s := strings.Trim(string(b), `"`)
	if s == "" || s == "null" {
		*n = 0
		return nil
	}
	f, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return fmt.Errorf("visits: not a number: %s", b)
	}
	*n = number(f)
	return nil
}

func parseRows(body []byte) ([]Row, error) {
	var out struct {
		Data []struct {
			Day     string `json:"day"`
			Type    string `json:"type"`
			Path    string `json:"path"`
			Ref     string `json:"ref"`
			Src     string `json:"src"`
			Device  string `json:"device"`
			City    string `json:"city"`
			N       number `json:"n"`
			Ms      number `json:"ms"`
			Scroll  number `json:"scroll"`
			FirstOf number `json:"first_of"`
		} `json:"data"`
	}
	if err := json.NewDecoder(bytes.NewReader(body)).Decode(&out); err != nil {
		return nil, fmt.Errorf("visits: reading the SQL API answer: %w", err)
	}
	rows := make([]Row, 0, len(out.Data))
	for _, d := range out.Data {
		rows = append(rows, Row{
			Day: d.Day, Type: d.Type, Path: d.Path, Ref: d.Ref, Src: d.Src, Device: d.Device, City: d.City,
			N: float64(d.N), Ms: float64(d.Ms), Scroll: float64(d.Scroll), FirstOf: float64(d.FirstOf),
		})
	}
	return rows, nil
}

// Stat is one daily_stats row.
type Stat struct {
	Day, Kind, Key                                     string
	Views, Visitors, VisibleMs, TimeReports, ScrollSum int64
}

// SourceOf groups where a visit came from. A shared link's ?src= tag wins
// ("tag:whatsapp-family"); otherwise the referrer site is named; no
// referrer means the address was typed, bookmarked or opened from an app
// that hides it ("direct").
func SourceOf(ref, src string) string {
	if src != "" {
		return "tag:" + src
	}
	r := strings.ToLower(ref)
	switch {
	case r == "":
		return "direct"
	case strings.Contains(r, "google."):
		return "google"
	case strings.Contains(r, "bing."):
		return "bing"
	case strings.Contains(r, "whatsapp") || r == "wa.me":
		return "whatsapp"
	case strings.Contains(r, "facebook") || strings.Contains(r, "messenger") || r == "fb.com" || r == "m.me":
		return "facebook"
	case strings.Contains(r, "youtube") || r == "youtu.be":
		return "youtube"
	case r == "t.co" || r == "x.com" || strings.Contains(r, "twitter"):
		return "x"
	case strings.Contains(r, "telegram") || r == "t.me":
		return "telegram"
	}
	if len(r) > 60 {
		r = r[:60]
	}
	return r
}

// Aggregate turns event groups into daily_stats rows for the given days.
// Rows of other days are ignored. A "view" row counts views and first-of-day
// visitors; a "time" row counts visible time and scroll. Sources come from
// views only (a time report carries no referrer).
func Aggregate(rows []Row, days []string) []Stat {
	want := map[string]bool{}
	for _, d := range days {
		want[d] = true
	}
	type k struct{ day, kind, key string }
	acc := map[k]*Stat{}
	add := func(day, kind, key string, r Row) {
		if len(key) > 120 {
			key = key[:120]
		}
		s := acc[k{day, kind, key}]
		if s == nil {
			s = &Stat{Day: day, Kind: kind, Key: key}
			acc[k{day, kind, key}] = s
		}
		switch r.Type {
		case "view":
			s.Views += round(r.N)
			s.Visitors += round(r.FirstOf)
		case "time":
			s.VisibleMs += round(r.Ms)
			s.TimeReports += round(r.N)
			s.ScrollSum += round(r.Scroll)
		}
	}
	for _, r := range rows {
		if !want[r.Day] || (r.Type != "view" && r.Type != "time") {
			continue
		}
		add(r.Day, "total", "", r)
		add(r.Day, "page", r.Path, r)
		add(r.Day, "device", r.Device, r)
		add(r.Day, "city", r.City, r)
		if r.Type == "view" {
			add(r.Day, "source", SourceOf(r.Ref, r.Src), r)
		}
	}
	// Every day gets a total row, even with no visits, so "0 visitors" and
	// the time of the last rollup are stored too.
	for _, d := range days {
		if acc[k{d, "total", ""}] == nil {
			acc[k{d, "total", ""}] = &Stat{Day: d, Kind: "total"}
		}
	}
	out := make([]Stat, 0, len(acc))
	for _, s := range acc {
		out = append(out, *s)
	}
	return out
}

func round(f float64) int64 {
	if f <= 0 {
		return 0
	}
	return int64(f + 0.5)
}

// Source is where Rollup reads events from (the Client, or a fake in tests).
type Source interface {
	RowsSince(ctx context.Context, fromDay string) ([]Row, error)
}

// Rollup replaces yesterday's and today's daily_stats with fresh totals.
// Running it twice in a row gives the same table (idempotent). It returns
// how many rows it wrote.
func Rollup(ctx context.Context, pool *pgxpool.Pool, src Source, now time.Time) (int, error) {
	if src == nil {
		return 0, errors.New("visits: no source")
	}
	today := now.In(Dhaka)
	days := []string{today.AddDate(0, 0, -1).Format(dayLayout), today.Format(dayLayout)}
	rows, err := src.RowsSince(ctx, days[0])
	if err != nil {
		return 0, err
	}
	stats := Aggregate(rows, days)
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		if err := q.DeleteDailyStats(ctx, days); err != nil {
			return err
		}
		for _, s := range stats {
			if err := q.InsertDailyStat(ctx, db.InsertDailyStatParams{
				Day: s.Day, Kind: s.Kind, Key: s.Key, Views: s.Views, Visitors: s.Visitors,
				VisibleMs: s.VisibleMs, TimeReports: s.TimeReports, ScrollSum: s.ScrollSum, UpdatedAt: now,
			}); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(stats), nil
}

// ShareRow is one count of the share loop for one product page.
type ShareRow struct {
	Kind string  // "share" (a share button tapped), "view" (a visit from a shared link), "heart" (a heart filled)
	Path string  // "/product/<slug>"
	Ref  string  // view and heart: the referrer site of the visit ('' = none)
	Tag  string  // share: how ("wa", "apps", "copy"); view and heart: the ?src= tag of the visit ("share-wa" = a friend's share)
	N    float64 // events (sampling counted in)
}

// Shares returns the share loop of the last `days` days: share taps, visits
// that came from a shared link, and hearts (with where their visit came
// from), grouped per product page, referrer and tag.
func (c *Client) Shares(ctx context.Context, days int) ([]ShareRow, error) {
	if days < 1 || days > 90 {
		return nil, fmt.Errorf("visits: bad number of days %d", days)
	}
	query := `SELECT blob1 AS kind, blob2 AS path, blob3 AS ref, blob4 AS tag, SUM(_sample_interval) AS n
FROM ` + Dataset + `
WHERE timestamp > NOW() - INTERVAL '` + strconv.Itoa(days) + `' DAY
  AND (blob1 = 'share' OR blob1 = 'heart' OR (blob1 = 'view' AND blob4 LIKE 'share-%'))
GROUP BY kind, path, ref, tag
ORDER BY n DESC
FORMAT JSON`
	body, err := c.query(ctx, query)
	if err != nil {
		return nil, err
	}
	var out struct {
		Data []struct {
			Kind string `json:"kind"`
			Path string `json:"path"`
			Ref  string `json:"ref"`
			Tag  string `json:"tag"`
			N    number `json:"n"`
		} `json:"data"`
	}
	if err := json.NewDecoder(bytes.NewReader(body)).Decode(&out); err != nil {
		return nil, fmt.Errorf("visits: reading the SQL API answer: %w", err)
	}
	rows := make([]ShareRow, 0, len(out.Data))
	for _, d := range out.Data {
		rows = append(rows, ShareRow{Kind: d.Kind, Path: d.Path, Ref: d.Ref, Tag: d.Tag, N: float64(d.N)})
	}
	return rows, nil
}

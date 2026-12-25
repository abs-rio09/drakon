package visits

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/abs-rio09/drakon/api/internal/testdb"
)

var testDB *testdb.DB

func TestMain(m *testing.M) {
	d, err := testdb.Setup(context.Background())
	if err != nil {
		fmt.Fprintln(os.Stderr, "test database:", err)
		os.Exit(1)
	}
	testDB = d
	code := m.Run()
	d.Close()
	os.Exit(code)
}

func TestSourceOf(t *testing.T) {
	cases := map[[2]string]string{
		{"", ""}:                     "direct",
		{"google.com", ""}:           "google",
		{"google.com.bd", ""}:        "google",
		{"l.facebook.com", ""}:       "facebook",
		{"web.whatsapp.com", ""}:     "whatsapp",
		{"t.co", ""}:                 "x",
		{"example.org", ""}:          "example.org",
		{"google.com", "family-grp"}: "tag:family-grp", // a shared link's tag wins
	}
	for in, want := range cases {
		if got := SourceOf(in[0], in[1]); got != want {
			t.Errorf("SourceOf(%q, %q) = %q, want %q", in[0], in[1], got, want)
		}
	}
}

func find(stats []Stat, day, kind, key string) Stat {
	for _, s := range stats {
		if s.Day == day && s.Kind == kind && s.Key == key {
			return s
		}
	}
	return Stat{}
}

func TestAggregate(t *testing.T) {
	rows := []Row{
		{Day: "2026-12-12", Type: "view", Path: "/", Ref: "google.com", Device: "phone", City: "Dhaka", N: 10, FirstOf: 6},
		{Day: "2026-12-12", Type: "view", Path: "/product/x", Src: "wa-family", Device: "phone", City: "Dhaka", N: 4, FirstOf: 1},
		{Day: "2026-12-12", Type: "time", Path: "/", Device: "phone", City: "Dhaka", N: 5, Ms: 300000, Scroll: 400},
		{Day: "2026-12-12", Type: "junk", Path: "/", N: 99},
		{Day: "2026-11-01", Type: "view", Path: "/", N: 50}, // not one of the asked days
	}
	stats := Aggregate(rows, []string{"2026-12-11", "2026-12-12"})
	total := find(stats, "2026-12-12", "total", "")
	if total.Views != 14 || total.Visitors != 7 || total.VisibleMs != 300000 || total.TimeReports != 5 || total.ScrollSum != 400 {
		t.Fatalf("total: %+v", total)
	}
	if s := find(stats, "2026-12-12", "page", "/"); s.Views != 10 || s.VisibleMs != 300000 {
		t.Fatalf("page /: %+v", s)
	}
	if s := find(stats, "2026-12-12", "source", "google"); s.Views != 10 {
		t.Fatalf("source google: %+v", s)
	}
	if s := find(stats, "2026-12-12", "source", "tag:wa-family"); s.Views != 4 {
		t.Fatalf("source tag: %+v", s)
	}
	if s := find(stats, "2026-12-12", "source", "direct"); s.Kind != "" {
		t.Fatalf("a time report must not count as a direct visit: %+v", s)
	}
	// A day with no visits still gets its total row.
	if s := find(stats, "2026-12-11", "total", ""); s.Kind != "total" || s.Views != 0 {
		t.Fatalf("empty day: %+v", s)
	}
	if s := find(stats, "2026-11-01", "total", ""); s.Kind != "" {
		t.Fatal("rows of other days must be ignored")
	}
}

func TestClientAsksCloudflare(t *testing.T) {
	var gotAuth, gotSQL, gotPath string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		gotPath = r.URL.Path
		b, _ := io.ReadAll(r.Body)
		gotSQL = string(b)
		// Sums can come back as text or as numbers: both are read.
		fmt.Fprint(w, `{"meta":[],"data":[{"day":"2026-12-12","type":"view","path":"/","ref":"","src":"","device":"phone","city":"Dhaka","n":"3","ms":0,"scroll":0,"first_of":2.0}],"rows":1}`)
	}))
	defer srv.Close()
	c := NewClient("0123456789abcdef0123456789abcdef", "the-token")
	c.BaseURL = srv.URL
	rows, err := c.RowsSince(context.Background(), "2026-12-11")
	if err != nil {
		t.Fatal(err)
	}
	if gotAuth != "Bearer the-token" || gotPath != "/accounts/0123456789abcdef0123456789abcdef/analytics_engine/sql" {
		t.Fatalf("request: %q %q", gotAuth, gotPath)
	}
	if !strings.Contains(gotSQL, "FROM drakon_events") || !strings.Contains(gotSQL, "toDateTime('2026-12-11 00:00:00', 'Asia/Dhaka')") ||
		!strings.Contains(gotSQL, "_sample_interval") {
		t.Fatalf("sql: %s", gotSQL)
	}
	if len(rows) != 1 || rows[0].N != 3 || rows[0].FirstOf != 2 || rows[0].City != "Dhaka" {
		t.Fatalf("rows: %+v", rows)
	}
	if _, err := c.RowsSince(context.Background(), "2026-12-11'; DROP"); err == nil {
		t.Fatal("a bad day must never reach the SQL")
	}
}

func TestClientAsksForSpeed(t *testing.T) {
	var gotSQL string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		gotSQL = string(b)
		fmt.Fprint(w, `{"data":[{"device":"phone","n":"40","lcp":3120.5,"cls":"80","good":"22"},{"device":"desktop","n":5,"lcp":900,"cls":0,"good":5}]}`)
	}))
	defer srv.Close()
	c := NewClient("acc", "tok")
	c.BaseURL = srv.URL
	rows, err := c.Speed(context.Background(), 7)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(gotSQL, "blob1 = 'speed'") || !strings.Contains(gotSQL, "INTERVAL '7' DAY") ||
		!strings.Contains(gotSQL, "quantileExactWeighted(0.75)(double1, _sample_interval)") {
		t.Fatalf("sql: %s", gotSQL)
	}
	if len(rows) != 2 || rows[0].Device != "phone" || rows[0].Visits != 40 || rows[0].LcpP75 != 3120.5 || rows[0].Good != 22 {
		t.Fatalf("rows: %+v", rows)
	}
	if _, err := c.Speed(context.Background(), 0); err == nil {
		t.Fatal("0 days must be refused")
	}
}

func TestClientAsksForShares(t *testing.T) {
	var gotSQL string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		gotSQL = string(b)
		fmt.Fprint(w, `{"data":[{"kind":"share","path":"/product/glow-panda","tag":"wa","n":"6"},{"kind":"heart","path":"/product/glow-panda","ref":"","tag":"share-wa","n":2},{"kind":"heart","path":"/product/glow-panda","ref":"google.com","tag":"","n":1}]}`)
	}))
	defer srv.Close()
	c := NewClient("acc", "tok")
	c.BaseURL = srv.URL
	rows, err := c.Shares(context.Background(), 30)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(gotSQL, "blob1 = 'share'") || !strings.Contains(gotSQL, "blob4 LIKE 'share-%'") || !strings.Contains(gotSQL, "INTERVAL '30' DAY") {
		t.Fatalf("sql: %s", gotSQL)
	}
	if len(rows) != 3 || rows[2].Ref != "google.com" || rows[0] != (ShareRow{Kind: "share", Path: "/product/glow-panda", Tag: "wa", N: 6}) || rows[1].Tag != "share-wa" {
		t.Fatalf("rows: %+v", rows)
	}
	if _, err := c.Shares(context.Background(), 91); err == nil {
		t.Fatal("91 days must be refused")
	}
}

func TestClientReportsCloudflareErrors(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "Authentication error", http.StatusUnauthorized)
	}))
	defer srv.Close()
	c := NewClient("0123456789abcdef0123456789abcdef", "secret-token-value")
	c.BaseURL = srv.URL
	_, err := c.RowsSince(context.Background(), "2026-12-11")
	if err == nil || !strings.Contains(err.Error(), "401") || strings.Contains(err.Error(), "secret-token-value") {
		t.Fatalf("error: %v", err)
	}
}

type fakeSource struct {
	rows []Row
	err  error
	from string
}

func (f *fakeSource) RowsSince(_ context.Context, fromDay string) ([]Row, error) {
	f.from = fromDay
	return f.rows, f.err
}

func count(t *testing.T, sql string, args ...any) int {
	t.Helper()
	var n int
	if err := testDB.Pool.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestRollupReplacesOnlyYesterdayAndToday(t *testing.T) {
	ctx := context.Background()
	if err := testDB.Reset(ctx, false); err != nil {
		t.Fatal(err)
	}
	// 00:30 on 12 Dec in Dhaka is still 11 Dec in UTC: the days follow Dhaka.
	now := time.Date(2026, 12, 11, 18, 30, 0, 0, time.UTC)
	old := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	if _, err := testDB.Pool.Exec(ctx, `INSERT INTO daily_stats (day, kind, key, views, updated_at) VALUES
		('2026-12-01', 'total', '', 5, $1), ('2026-12-12', 'total', '', 777, $1)`, old); err != nil {
		t.Fatal(err)
	}
	src := &fakeSource{rows: []Row{
		{Day: "2026-12-12", Type: "view", Path: "/", Device: "phone", N: 3, FirstOf: 2},
		{Day: "2026-12-11", Type: "view", Path: "/shop", Device: "desktop", N: 4, FirstOf: 4},
	}}
	for range 2 { // twice: the same result (idempotent)
		if _, err := Rollup(ctx, testDB.Pool, src, now); err != nil {
			t.Fatal(err)
		}
	}
	if src.from != "2026-12-11" {
		t.Fatalf("asked from %s", src.from)
	}
	if n := count(t, "SELECT views FROM daily_stats WHERE day = '2026-12-12' AND kind = 'total'"); n != 3 {
		t.Fatalf("today total = %d, want 3 (the old 777 replaced)", n)
	}
	if n := count(t, "SELECT views FROM daily_stats WHERE day = '2026-12-11' AND kind = 'total'"); n != 4 {
		t.Fatalf("yesterday total = %d", n)
	}
	if n := count(t, "SELECT views FROM daily_stats WHERE day = '2026-12-01'"); n != 5 {
		t.Fatal("an older day must never be touched")
	}

	// Cloudflare fails: the stored numbers stay as they were.
	src.err = errors.New("cloudflare down")
	if _, err := Rollup(ctx, testDB.Pool, src, now); err == nil {
		t.Fatal("want the error")
	}
	if n := count(t, "SELECT views FROM daily_stats WHERE day = '2026-12-12' AND kind = 'total'"); n != 3 {
		t.Fatalf("after a failed rollup = %d", n)
	}
}

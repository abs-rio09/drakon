package digest

import (
	"context"
	"encoding/json"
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
	"github.com/abs-rio09/drakon/api/internal/visits"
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

func dhaka(s string) time.Time {
	t, err := time.ParseInLocation("2006-01-02 15:04", s, visits.Dhaka)
	if err != nil {
		panic(err)
	}
	return t
}

func exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := testDB.Pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatal(err)
	}
}

func TestMonday(t *testing.T) {
	cases := map[string]string{
		"2026-12-14 00:00": "2026-12-14", // Monday itself
		"2026-12-13 23:59": "2026-12-07", // Sunday belongs to the week before
		"2026-12-16 12:00": "2026-12-14",
		"2027-01-01 08:00": "2026-12-28", // across a year
	}
	for in, want := range cases {
		if got := Monday(dhaka(in)).Format(dayLayout); got != want {
			t.Errorf("Monday(%s) = %s, want %s", in, got, want)
		}
	}
	// 2026-12-13 20:00 UTC is already Monday 02:00 in Bangladesh.
	if got := Monday(time.Date(2026, 12, 13, 20, 0, 0, 0, time.UTC)).Format(dayLayout); got != "2026-12-14" {
		t.Errorf("UTC evening = %s", got)
	}
}

func TestText(t *testing.T) {
	if Change(118, 100) != "+18%" || Change(95, 100) != "-5%" || Change(3, 0) != "new" || Change(0, 0) != "same" {
		t.Error("Change")
	}
	if Duration(45_000) != "45 s" || Duration(83_000) != "1 min 23 s" || Duration(120_000) != "2 min" || Duration(3_900_000) != "1 h 5 min" {
		t.Error("Duration")
	}
	if SourceLabel("google") != "Google" || SourceLabel("tag:poster") != "Your shared link “poster”" || SourceLabel("example.com") != "example.com" {
		t.Error("SourceLabel")
	}
	names := map[string]string{"/product/flame": "Flame keyring"}
	if PageLabel("/", names) != "Home" || PageLabel("/product/flame", names) != "Flame keyring" || PageLabel("/shop", names) != "/shop" {
		t.Error("PageLabel")
	}
	d := Digest{From: dhaka("2026-12-28 00:00"), To: dhaka("2027-01-04 00:00")}
	if Period(d) != "28 Dec – 3 Jan" {
		t.Errorf("Period = %q", Period(d))
	}
	d = Digest{From: dhaka("2026-12-07 00:00"), To: dhaka("2026-12-14 00:00"), HasVisits: true, Week: Totals{Visitors: 1},
		Board: []Product{{ThisWeek: 3}, {ThisWeek: 2}}}
	if got := Subject(d); got != "DRAKON week 7–13 Dec: 1 visitor, 5 interested" {
		t.Errorf("Subject = %q", got)
	}
	p := Product{Name: "Flame", Status: "COMING_SOON", Goal: 100, Interested: 64, ThisWeek: 12, DaysToGoal: 21}
	if got := ProductLine(p); got != "Flame: 64 of 100 interested (+12 this week), about 21 days to the goal" {
		t.Errorf("ProductLine = %q", got)
	}
}

func TestTips(t *testing.T) {
	d := Digest{HasVisits: true, Prev: Totals{Visitors: 100}, Week: Totals{Visitors: 70}, Board: []Product{
		{Name: "Done", Status: "COMING_SOON", Goal: 10, Interested: 12, DaysToGoal: 0},
		{Name: "Far", Status: "COMING_SOON", Goal: 100, Interested: 10, ThisWeek: 7, DaysToGoal: 90},
		{Name: "Near", Status: "COMING_SOON", Goal: 100, Interested: 80, ThisWeek: 7, DaysToGoal: 20},
		{Name: "Quiet", Status: "COMING_SOON", Goal: 100, Interested: 5, DaysToGoal: -1},
	}}
	tips := Tips(d)
	if len(tips) != 3 || !strings.HasPrefix(tips[0], "Done has reached") ||
		tips[1] != "Near is closest to its goal: 20 more to go, about 20 days at this week's pace. Share its link again." ||
		!strings.HasPrefix(tips[2], "Nobody tapped Quiet") {
		t.Fatalf("tips = %q", tips)
	}
	// Visitors down, nothing else to say.
	if tips := Tips(Digest{HasVisits: true, Prev: Totals{Visitors: 100}, Week: Totals{Visitors: 70}}); len(tips) != 1 || !strings.Contains(tips[0], "fell") {
		t.Fatalf("tips = %q", tips)
	}
	if tips := Tips(Digest{}); len(tips) != 1 || !strings.Contains(tips[0], "Visit counting is off") {
		t.Fatalf("tips = %q", tips)
	}
}

func TestHTMLEscapesNames(t *testing.T) {
	d := Digest{From: dhaka("2026-12-07 00:00"), To: dhaka("2026-12-14 00:00"),
		Board: []Product{{Name: `<b>Bad & "name"</b>`, Status: "COMING_SOON", Goal: 10, Interested: 1, DaysToGoal: -1}}}
	html, err := HTML(d, "https://shop.example/admin/insights")
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(html, "<b>Bad") || !strings.Contains(html, "&lt;b&gt;Bad &amp;") || !strings.Contains(html, `href="https://shop.example/admin/insights"`) {
		t.Fatalf("html = %s", html)
	}
	if text := Text(d, ""); !strings.Contains(text, "- <b>Bad & \"name\"</b>: 1 of 10 interested (+0 this week)") || strings.Contains(text, "Admin >") {
		t.Fatalf("text = %s", text)
	}
}

func TestResendClient(t *testing.T) {
	var got map[string]any
	var auth, idem string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		auth, idem = r.Header.Get("Authorization"), r.Header.Get("Idempotency-Key")
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &got)
		if r.URL.Path != "/emails" || r.Method != http.MethodPost {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		if strings.Contains(r.Header.Get("Authorization"), "bad-key") {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"statusCode":401,"message":"API key is invalid","name":"validation_error"}`))
			return
		}
		_, _ = w.Write([]byte(`{"id":"49a3999c-0ce1"}`))
	}))
	defer srv.Close()

	r := NewResend("re_test_key")
	r.BaseURL = srv.URL
	id, err := r.Send(context.Background(), Email{From: "DRAKON <onboarding@resend.dev>", To: "owner@example.com",
		Subject: "Hi", Text: "t", HTML: "<p>h</p>", IdempotencyKey: "drakon-digest/2026-12-14"})
	if err != nil || id != "49a3999c-0ce1" {
		t.Fatalf("send: %q %v", id, err)
	}
	to, _ := got["to"].([]any)
	if auth != "Bearer re_test_key" || idem != "drakon-digest/2026-12-14" || len(to) != 1 || to[0] != "owner@example.com" || got["html"] != "<p>h</p>" {
		t.Fatalf("request: %q %q %v", auth, idem, got)
	}

	r.Key = "bad-key-secret"
	_, err = r.Send(context.Background(), Email{To: "owner@example.com"})
	if err == nil || !strings.Contains(err.Error(), "401 API key is invalid") || strings.Contains(err.Error(), "bad-key-secret") {
		t.Fatalf("error = %v", err)
	}
}

type fakeSender struct {
	sent []Email
	err  error
}

func (f *fakeSender) Send(_ context.Context, e Email) (string, error) {
	if f.err != nil {
		return "", f.err
	}
	f.sent = append(f.sent, e)
	return fmt.Sprintf("id-%d", len(f.sent)), nil
}

func TestJobSendsOncePerWeek(t *testing.T) {
	ctx := context.Background()
	if err := testDB.Reset(ctx, true); err != nil {
		t.Fatal(err)
	}
	// One Coming soon product with 3 taps last week and one milestone.
	slug := "midnight-circuit-desk-drone"
	exec(t, "UPDATE products SET status = 'COMING_SOON', interest_goal = 4 WHERE slug = $1", slug)
	for i := range 3 {
		exec(t, "INSERT INTO product_interests (product_id, visitor_key, created_at) SELECT id, $2, $3 FROM products WHERE slug = $1",
			slug, fmt.Sprintf("visitor-key-%08d", i), dhaka("2026-12-09 10:00"))
	}
	exec(t, `INSERT INTO interest_milestones (product_id, goal, percent, interested, reached_at)
		SELECT id, 4, 75, 3, $2 FROM products WHERE slug = $1`, slug, dhaka("2026-12-09 11:00"))
	exec(t, `INSERT INTO daily_stats (day, kind, key, views, visitors, visible_ms, updated_at) VALUES
		('2026-12-08', 'total', '', 40, 10, 600000, now()), ('2026-12-08', 'source', 'google', 25, 6, 0, now()),
		('2026-12-01', 'total', '', 20, 5, 0, now())`)

	f := &fakeSender{}
	job := &Job{Sender: f, From: "DRAKON <onboarding@resend.dev>", To: "owner@example.com", AdminURL: "https://shop.example/admin/insights"}

	// Monday 08:59: not yet.
	if sent, err := job.Run(ctx, testDB.Pool, dhaka("2026-12-14 08:59")); sent || err != nil {
		t.Fatalf("too early: %v %v", sent, err)
	}
	// Resend down at 09:00: the week is given back.
	f.err = errors.New("resend: 500")
	if sent, err := job.Run(ctx, testDB.Pool, dhaka("2026-12-14 09:00")); sent || err == nil {
		t.Fatalf("failure: %v %v", sent, err)
	}
	// 10:00 works, 11:00 and Thursday send nothing more.
	f.err = nil
	for i, at := range []string{"2026-12-14 10:00", "2026-12-14 11:00", "2026-12-17 09:00"} {
		sent, err := job.Run(ctx, testDB.Pool, dhaka(at))
		if err != nil || sent != (i == 0) {
			t.Fatalf("%s: %v %v", at, sent, err)
		}
	}
	if len(f.sent) != 1 {
		t.Fatalf("sent %d emails", len(f.sent))
	}
	e := f.sent[0]
	if e.Subject != "DRAKON week 7–13 Dec: 10 visitors, 3 interested" || e.IdempotencyKey != "drakon-digest/2026-12-14" || e.To != "owner@example.com" {
		t.Fatalf("email = %+v", e)
	}
	for _, want := range []string{
		"10 visitors (+100% against the week before), 40 page views",
		"Time on the site: 1 min per visitor",
		"Google: 25 views",
		": 3 of 4 interested (+3 this week), about 3 days to the goal",
		"passed 75% of its goal (3 of 4)",
		"Placed: 0 orders, ৳0",
		"is closest to its goal: 1 more to go",
		"https://shop.example/admin/insights",
	} {
		if !strings.Contains(e.Text, want) {
			t.Errorf("text has no %q:\n%s", want, e.Text)
		}
	}
	var id string
	if err := testDB.Pool.QueryRow(ctx, "SELECT resend_id FROM digest_log WHERE week = '2026-12-14'").Scan(&id); err != nil || id != "id-1" {
		t.Fatalf("digest_log: %q %v", id, err)
	}
	// The next Monday is a new week.
	if sent, err := job.Run(ctx, testDB.Pool, dhaka("2026-12-21 09:30")); !sent || err != nil {
		t.Fatalf("next week: %v %v", sent, err)
	}
}

package jobs

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/abs-rio09/drakon/api/internal/digest"
	"github.com/abs-rio09/drakon/api/internal/orders"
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

// A fixed "now" for every test: 16 Oct 2026, 12:00 in Dhaka.
var now = time.Date(2026, 10, 16, 12, 0, 0, 0, time.FixedZone("BST", 6*3600))

func setup(t *testing.T) *Sweeper {
	t.Helper()
	if err := testDB.Reset(context.Background(), true); err != nil {
		t.Fatal(err)
	}
	s := NewSweeper(testDB.Pool, slog.New(slog.NewTextHandler(io.Discard, nil)))
	s.Now = func() time.Time { return now }
	return s
}

func exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := testDB.Pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatal(err)
	}
}

func queryInt(t *testing.T, sql string, args ...any) int {
	t.Helper()
	var n int
	if err := testDB.Pool.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
	return n
}

func queryString(t *testing.T, sql string, args ...any) string {
	t.Helper()
	var s string
	if err := testDB.Pool.QueryRow(context.Background(), sql, args...).Scan(&s); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
	return s
}

// placeOrder places an order for qty of sku and moves its created_at back
// to placedAt (orders are stamped by the database clock).
func placeOrder(t *testing.T, phone, sku string, qty int, placedAt time.Time) string {
	t.Helper()
	ctx := context.Background()
	var variantID, areaID int64
	if err := testDB.Pool.QueryRow(ctx, "SELECT id FROM product_variants WHERE sku = $1", sku).Scan(&variantID); err != nil {
		t.Fatal(err)
	}
	if err := testDB.Pool.QueryRow(ctx, "SELECT id FROM delivery_areas WHERE area_label = 'Dhaka city'").Scan(&areaID); err != nil {
		t.Fatal(err)
	}
	placed, err := orders.Place(ctx, testDB.Pool, orders.Checkout{
		Items: []orders.Line{{VariantID: variantID, Qty: qty}}, DeliveryAreaID: &areaID,
		Name: "Test Buyer", Phone: phone, Area: "Mirpur 10", Address: "House 1, Road 2, Block C",
	}, "", placedAt)
	if err != nil {
		t.Fatal(err)
	}
	exec(t, "UPDATE orders SET created_at = $1 WHERE order_number = $2", placedAt, placed.OrderNumber)
	return placed.OrderNumber
}

func status(t *testing.T, number string) string {
	return queryString(t, "SELECT status::text FROM orders WHERE order_number = $1", number)
}

func TestAutoCancelOldPendingOrders(t *testing.T) {
	s := setup(t)
	old := placeOrder(t, "01712345601", "BALL-5", 2, now.Add(-49*time.Hour))   // too old
	fresh := placeOrder(t, "01712345602", "BALL-5", 1, now.Add(-47*time.Hour)) // still inside 48 h
	confirmed := placeOrder(t, "01712345603", "BALL-5", 1, now.Add(-72*time.Hour))
	exec(t, "UPDATE orders SET status = 'CONFIRMED' WHERE order_number = $1", confirmed)
	if n := queryInt(t, "SELECT stock FROM product_variants WHERE sku = 'BALL-5'"); n != 16 {
		t.Fatalf("stock before = %d", n)
	}

	res, err := s.RunOnce(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if res.Cancelled != 1 {
		t.Fatalf("cancelled = %d, want 1", res.Cancelled)
	}
	if status(t, old) != "CANCELLED" || status(t, fresh) != "PENDING" || status(t, confirmed) != "CONFIRMED" {
		t.Fatalf("statuses: %s %s %s", status(t, old), status(t, fresh), status(t, confirmed))
	}
	if n := queryInt(t, "SELECT stock FROM product_variants WHERE sku = 'BALL-5'"); n != 18 {
		t.Errorf("stock after = %d, want 18 (2 back)", n)
	}
	pay := "SELECT p.status::text FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.order_number = $1"
	if st := queryString(t, pay, old); st != "VOID" {
		t.Errorf("payment of the auto-cancelled order = %s, want VOID", st)
	}
	if st := queryString(t, pay, fresh); st != "PENDING" {
		t.Errorf("payment of the fresh order = %s, want PENDING", st)
	}
	if r := queryString(t, "SELECT cancel_reason FROM orders WHERE order_number = $1", old); r != "Not confirmed by phone within 48 hours" {
		t.Errorf("reason = %q", r)
	}
	if n := queryInt(t, "SELECT count(*) FROM order_status_history h JOIN orders o ON o.id = h.order_id WHERE o.order_number = $1 AND h.actor = 'SYSTEM' AND h.to_status = 'CANCELLED'", old); n != 1 {
		t.Errorf("history rows = %d", n)
	}

	// Safe to run twice: nothing more happens, stock is not added again.
	res, err = s.RunOnce(context.Background())
	if err != nil || res.Cancelled != 0 {
		t.Fatalf("second run: %+v %v", res, err)
	}
	if n := queryInt(t, "SELECT stock FROM product_variants WHERE sku = 'BALL-5'"); n != 18 {
		t.Errorf("stock after second run = %d", n)
	}
}

// One order that cannot be cancelled must not stop the other orders or the
// archive step. A trigger makes the first order's cancel fail.
func TestOneBadOrderDoesNotStopTheSweep(t *testing.T) {
	s := setup(t)
	old := now.Add(-72 * time.Hour)
	bad := placeOrder(t, "01712345678", "BALL-5", 1, old)
	good := placeOrder(t, "01812345678", "BALL-5", 1, old.Add(time.Minute))
	exec(t, "UPDATE orders SET created_at = $1 WHERE order_number = $2", old, bad)
	exec(t, "UPDATE products SET status = 'SOLD_OUT', sold_out_at = $1 WHERE slug = 'midnight-circuit-desk-drone'", now.Add(-30*24*time.Hour))

	exec(t, fmt.Sprintf(`CREATE FUNCTION test_refuse() RETURNS trigger AS $$
		BEGIN
			IF NEW.order_number = '%s' THEN RAISE EXCEPTION 'this order is broken'; END IF;
			RETURN NEW;
		END $$ LANGUAGE plpgsql`, bad))
	exec(t, "CREATE TRIGGER test_refuse BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION test_refuse()")
	t.Cleanup(func() { exec(t, "DROP TRIGGER test_refuse ON orders; DROP FUNCTION test_refuse()") })

	res, err := s.RunOnce(context.Background())
	if err == nil {
		t.Error("the sweep should still report the failed order")
	}
	if status(t, bad) != "PENDING" || status(t, good) != "CANCELLED" {
		t.Errorf("bad = %s, good = %s; want PENDING and CANCELLED", status(t, bad), status(t, good))
	}
	if res.Cancelled != 1 {
		t.Errorf("cancelled = %d, want 1", res.Cancelled)
	}
	if st := queryString(t, "SELECT status::text FROM products WHERE slug = 'midnight-circuit-desk-drone'"); st != "ARCHIVED" {
		t.Errorf("drone = %s: the archive step did not run", st)
	}
}

func TestAutoCancelUsesTheSetting(t *testing.T) {
	s := setup(t)
	exec(t, "UPDATE settings SET value = '24' WHERE key = 'cod_confirm_hours'")
	number := placeOrder(t, "01712345601", "BALL-5", 1, now.Add(-25*time.Hour))
	if _, err := s.RunOnce(context.Background()); err != nil {
		t.Fatal(err)
	}
	if status(t, number) != "CANCELLED" {
		t.Fatal("a 25-hour-old order should be cancelled when the setting is 24")
	}
	if r := queryString(t, "SELECT cancel_reason FROM orders WHERE order_number = $1", number); r != "Not confirmed by phone within 24 hours" {
		t.Errorf("reason = %q", r)
	}
}

func TestAutoCancelBringsSoldOutBack(t *testing.T) {
	s := setup(t)
	number := placeOrder(t, "01712345601", "DRN-01", 3, now.Add(-50*time.Hour)) // last 3 drones
	if st := queryString(t, "SELECT status::text FROM products WHERE slug = 'midnight-circuit-desk-drone'"); st != "SOLD_OUT" {
		t.Fatalf("drone = %s", st)
	}
	if _, err := s.RunOnce(context.Background()); err != nil {
		t.Fatal(err)
	}
	if status(t, number) != "CANCELLED" {
		t.Fatal("order not cancelled")
	}
	if st := queryString(t, "SELECT status::text FROM products WHERE slug = 'midnight-circuit-desk-drone'"); st != "ACTIVE" {
		t.Fatalf("drone = %s, want ACTIVE again", st)
	}
	if n := queryInt(t, "SELECT count(*) FROM product_events WHERE type = 'REACTIVATE' AND actor = 'SYSTEM'"); n != 1 {
		t.Errorf("REACTIVATE events = %d", n)
	}
}

func TestAutoArchive(t *testing.T) {
	s := setup(t)
	// Seed: Founders Deck sold out 2026-09-21, Mini Goal 2026-09-02 (both
	// SOLD_OUT, more than 7 days before "now"). Hoodie 01 is already ARCHIVED.
	// One more that sold out 6 days ago must stay SOLD_OUT.
	exec(t, "UPDATE products SET status = 'SOLD_OUT', sold_out_at = $1 WHERE slug = 'dragon-flame-playcard-set'", now.Add(-6*24*time.Hour))

	res, err := s.RunOnce(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if res.Archived != 2 {
		t.Fatalf("archived = %d, want 2", res.Archived)
	}
	for slug, want := range map[string]string{
		"founders-playcard-deck":        "ARCHIVED",
		"glow-arena-mini-goal":          "ARCHIVED",
		"dragon-flame-playcard-set":     "SOLD_OUT",
		"ember-night-hoodie-edition-01": "ARCHIVED",
	} {
		if got := queryString(t, "SELECT status::text FROM products WHERE slug = $1", slug); got != want {
			t.Errorf("%s = %s, want %s", slug, got, want)
		}
	}
	if n := queryInt(t, "SELECT count(*) FROM products WHERE slug = 'founders-playcard-deck' AND archived_at = $1", now); n != 1 {
		t.Error("archived_at should be the sweep time")
	}
	if n := queryInt(t, "SELECT count(*) FROM product_events WHERE type = 'ARCHIVE' AND actor = 'SYSTEM'"); n != 2 {
		t.Errorf("ARCHIVE events = %d", n)
	}

	// A day later the 6-day one is past 7 days and moves too; the others do not repeat.
	s.Now = func() time.Time { return now.Add(25 * time.Hour) }
	res, err = s.RunOnce(context.Background())
	if err != nil || res.Archived != 1 {
		t.Fatalf("next day: %+v %v", res, err)
	}
	if n := queryInt(t, "SELECT count(*) FROM product_events WHERE type = 'ARCHIVE'"); n != 3 {
		t.Errorf("ARCHIVE events = %d, want 3", n)
	}
}

// Two sweeps at the same moment (two server instances): each order is
// cancelled once and its stock comes back once.
func TestConcurrentSweepsCancelOnce(t *testing.T) {
	s := setup(t)
	for i := range 5 {
		placeOrder(t, fmt.Sprintf("0171234560%d", i), "SLV-100", 2, now.Add(-49*time.Hour))
	}
	var wg sync.WaitGroup
	results := make([]Result, 2)
	errs := make([]error, 2)
	for i := range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			results[i], errs[i] = s.RunOnce(context.Background())
		}()
	}
	wg.Wait()
	for _, err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	if total := results[0].Cancelled + results[1].Cancelled; total != 5 {
		t.Fatalf("cancelled %d + %d, want 5 in total", results[0].Cancelled, results[1].Cancelled)
	}
	if n := queryInt(t, "SELECT stock FROM product_variants WHERE sku = 'SLV-100'"); n != 48 {
		t.Fatalf("stock = %d, want 48 (every piece back exactly once)", n)
	}
	if n := queryInt(t, "SELECT count(*) FROM inventory_movements WHERE reason = 'CANCEL'"); n != 5 {
		t.Fatalf("CANCEL movements = %d, want 5", n)
	}
}

func TestStartRunsImmediatelyAndStops(t *testing.T) {
	s := setup(t)
	number := placeOrder(t, "01712345601", "BALL-5", 1, now.Add(-49*time.Hour))
	ctx, cancel := context.WithCancel(context.Background())
	var wg sync.WaitGroup
	s.Start(ctx, time.Hour, &wg)
	deadline := time.Now().Add(5 * time.Second)
	for status(t, number) != "CANCELLED" {
		if time.Now().After(deadline) {
			t.Fatal("the first sweep did not run at start")
		}
		time.Sleep(20 * time.Millisecond)
	}
	cancel()
	wg.Wait() // returns: the loop stopped
}

func TestSweepRemovesDeadAdminSessions(t *testing.T) {
	s := setup(t)
	exec(t, "INSERT INTO admins (email, password_hash) VALUES ('owner@drakon.test', 'x')")
	add := func(name string, lastSeen, expires time.Time) {
		exec(t, `INSERT INTO admin_sessions (id_hash, admin_id, created_at, last_seen_at, expires_at)
		         SELECT convert_to($1, 'UTF8'), id, $2, $2, $3 FROM admins`, name, lastSeen, expires)
	}
	add("alive", now.Add(-time.Hour), now.Add(24*time.Hour))
	add("idle", now.Add(-13*time.Hour), now.Add(24*time.Hour))
	add("expired", now.Add(-time.Hour), now.Add(-time.Second))

	res, err := s.RunOnce(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if res.SessionsRemoved != 2 {
		t.Fatalf("removed = %d, want 2", res.SessionsRemoved)
	}
	if got := queryString(t, "SELECT convert_from(id_hash, 'UTF8') FROM admin_sessions"); got != "alive" {
		t.Fatalf("left = %q", got)
	}
}

// runAndLog is what the 10-minute loop calls. A failed sweep is logged as an
// error (so it shows in the Render log) and does not panic. When the server
// is shutting down (ctx cancelled), a failure is expected and stays quiet.
func TestRunAndLogReportsAFailure(t *testing.T) {
	broken, err := pgxpool.NewWithConfig(context.Background(), testDB.Pool.Config())
	if err != nil {
		t.Fatal(err)
	}
	broken.Close() // every query on it now fails

	var logs bytes.Buffer
	s := NewSweeper(broken, slog.New(slog.NewTextHandler(&logs, nil)))
	s.runAndLog(context.Background())
	if !strings.Contains(logs.String(), "level=ERROR") || !strings.Contains(logs.String(), "sweep failed") {
		t.Fatalf("want an error line, got: %q", logs.String())
	}

	logs.Reset()
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	s.runAndLog(ctx)
	if logs.Len() != 0 {
		t.Errorf("shutting down should log nothing, got: %q", logs.String())
	}
}

// A sweep that changed something says what, in one info line.
func TestRunAndLogSaysWhatChanged(t *testing.T) {
	s := setup(t)
	placeOrder(t, "01712345602", "BALL-5", 1, now.Add(-49*time.Hour))
	var logs bytes.Buffer
	s.log = slog.New(slog.NewTextHandler(&logs, nil))
	s.runAndLog(context.Background())
	if !strings.Contains(logs.String(), "auto_cancelled=1") {
		t.Errorf("want auto_cancelled=1 in the log, got: %q", logs.String())
	}

	// Nothing left to do: no line at all, so the log stays quiet every 10 minutes.
	logs.Reset()
	s.runAndLog(context.Background())
	if logs.Len() != 0 {
		t.Errorf("an empty sweep should log nothing, got: %q", logs.String())
	}
}

// With the lowest setting (1 hour) the reason the buyer reads on Track is
// still good English.
func TestAutoCancelReasonWithOneHour(t *testing.T) {
	s := setup(t)
	exec(t, "UPDATE settings SET value = '1' WHERE key = 'cod_confirm_hours'")
	number := placeOrder(t, "01712345603", "BALL-5", 1, now.Add(-2*time.Hour))
	if _, err := s.RunOnce(context.Background()); err != nil {
		t.Fatal(err)
	}
	if r := queryString(t, "SELECT cancel_reason FROM orders WHERE order_number = $1", number); r != "Not confirmed by phone within 1 hour" {
		t.Errorf("reason = %q, want \"... within 1 hour\"", r)
	}
}

type fakeVisits struct{ err error }

func (f fakeVisits) RowsSince(context.Context, string) ([]visits.Row, error) {
	if f.err != nil {
		return nil, f.err
	}
	return []visits.Row{{Day: "2026-10-16", Type: "view", Path: "/", Device: "phone", N: 7, FirstOf: 3}}, nil
}

func TestSweepCopiesVisitCounts(t *testing.T) {
	s := setup(t)
	s.Visits = fakeVisits{}
	res, err := s.RunOnce(context.Background())
	if err != nil || res.VisitRows == 0 {
		t.Fatalf("sweep: %+v %v", res, err)
	}
	var views int
	if err := testDB.Pool.QueryRow(context.Background(),
		"SELECT views FROM daily_stats WHERE day = '2026-10-16' AND kind = 'total'").Scan(&views); err != nil || views != 7 {
		t.Fatalf("views = %d, %v", views, err)
	}

	// Cloudflare down: the error is reported, the other steps still ran.
	s.Visits = fakeVisits{err: errors.New("cloudflare down")}
	if _, err := s.RunOnce(context.Background()); err == nil || !strings.Contains(err.Error(), "cloudflare down") {
		t.Fatalf("want the Cloudflare error, got %v", err)
	}
}

func TestSweepRecordsInterestMilestones(t *testing.T) {
	s := setup(t)
	ctx := context.Background()
	slug := "midnight-circuit-desk-drone"
	exec(t, "UPDATE products SET status = 'COMING_SOON', interest_goal = 8 WHERE slug = $1", slug)
	interested := 0
	tap := func(n int) {
		for range n {
			interested++
			exec(t, "INSERT INTO product_interests (product_id, visitor_key) SELECT id, $2 FROM products WHERE slug = $1",
				slug, fmt.Sprintf("visitor-key-%08d", interested))
		}
	}
	milestones := func() string {
		return queryString(t, `SELECT COALESCE(string_agg(goal || ':' || percent, ',' ORDER BY goal, percent), '')
			FROM interest_milestones`)
	}

	tap(1) // 1 of 8 = 12 %: nothing yet
	if res, err := s.RunOnce(ctx); err != nil || res.Milestones != 0 {
		t.Fatalf("1 of 8: %+v %v", res, err)
	}
	tap(3) // 4 of 8 = 50 %: 25 and 50 at once
	if res, err := s.RunOnce(ctx); err != nil || res.Milestones != 2 {
		t.Fatalf("4 of 8: %+v %v", res, err)
	}
	// Again with nothing new: written once only.
	if res, err := s.RunOnce(ctx); err != nil || res.Milestones != 0 {
		t.Fatalf("second run: %+v %v", res, err)
	}
	tap(4) // 8 of 8: 75 and 100
	if res, err := s.RunOnce(ctx); err != nil || res.Milestones != 2 {
		t.Fatalf("8 of 8: %+v %v", res, err)
	}
	if got := milestones(); got != "8:25,8:50,8:75,8:100" {
		t.Fatalf("milestones = %q", got)
	}

	// The owner raises the goal to 16: 8 of 16 = 50 % of the new goal.
	exec(t, "UPDATE products SET interest_goal = 16 WHERE slug = $1", slug)
	if res, err := s.RunOnce(ctx); err != nil || res.Milestones != 2 {
		t.Fatalf("new goal: %+v %v", res, err)
	}
	// No own goal: the default_interest_goal setting (100 in the migrations).
	exec(t, "UPDATE products SET interest_goal = NULL WHERE slug = $1", slug)
	if res, err := s.RunOnce(ctx); err != nil || res.Milestones != 0 {
		t.Fatalf("default goal: %+v %v", res, err)
	}
	// Only Coming soon products count.
	exec(t, "UPDATE products SET status = 'ACTIVE', interest_goal = 1 WHERE slug = $1", slug)
	if res, err := s.RunOnce(ctx); err != nil || res.Milestones != 0 {
		t.Fatalf("active product: %+v %v", res, err)
	}
	if got := milestones(); got != "8:25,8:50,8:75,8:100,16:25,16:50" {
		t.Fatalf("milestones = %q", got)
	}
	if n := queryInt(t, "SELECT count(*) FROM interest_milestones WHERE reached_at = $1", now); n != 6 {
		t.Fatalf("reached_at not the sweep clock: %d", n)
	}
}

type fakeMail struct{ n int }

func (f *fakeMail) Send(context.Context, digest.Email) (string, error) { f.n++; return "id", nil }

func TestSweepSendsTheMondayDigest(t *testing.T) {
	s := setup(t)
	mail := &fakeMail{}
	s.Digest = &digest.Job{Sender: mail, From: "DRAKON <onboarding@resend.dev>", To: "owner@example.com"}
	// The test clock (now) is in the middle of a week, after Monday 09:00.
	res, err := s.RunOnce(context.Background())
	if err != nil || !res.DigestSent || mail.n != 1 {
		t.Fatalf("first sweep: %+v %v (sent %d)", res, err, mail.n)
	}
	if res, err := s.RunOnce(context.Background()); err != nil || res.DigestSent || mail.n != 1 {
		t.Fatalf("second sweep: %+v %v (sent %d)", res, err, mail.n)
	}
}

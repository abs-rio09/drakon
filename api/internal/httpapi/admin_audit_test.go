package httpapi

import (
	"context"
	"flag"
	"fmt"
	"net/http"
	"slices"
	"sort"
	"strings"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/abs-rio09/drakon/api/internal/audit"
)

// ---- Coverage: every admin change route writes an audit row ----
//
// adminClient.do calls noteAudit after each answer. Across the whole test
// run it remembers which routes wrote at least one audit row. When the full
// suite runs, TestMain fails if a change route (POST/PUT/DELETE) never did:
// a new route either gets a test that changes something, or a place in
// notAudited with the reason.

var auditCovered sync.Map // route pattern -> true

// notAudited: change routes whose rows are in tables without the trigger.
var notAudited = map[string]string{
	"POST /api/admin/logout":                 "deletes a session (admin_sessions); logins have their own log (admin_login_events)",
	"POST /api/admin/confirm":                "marks the session confirmed (admin_sessions); a wrong password goes to admin_login_events",
	"POST /api/admin/sessions/logout-others": "deletes sessions; recorded in admin_login_events",
	"POST /api/admin/two-step/setup":         "changes the admins row (an encrypted secret is never copied into a log)",
	"POST /api/admin/two-step/enable":        "admins row + backup codes; recorded in admin_login_events",
	"POST /api/admin/two-step/disable":       "admins row + backup codes; recorded in admin_login_events",
	"POST /api/admin/two-step/backup-codes":  "backup code hashes are never copied into a log",
	"POST /api/admin/password":               "changes the admins row (a password hash is never copied into a log)",
	"POST /api/admin/agent/ask":              "only reads; each question is kept in its own log (agent_runs)",
}

func noteAudit(t *testing.T, method string, res *http.Response) {
	t.Helper()
	id := res.Header.Get("X-Request-Id")
	if id == "" {
		return // not a logged-in admin request
	}
	var n int
	var action string
	err := testDB.Pool.QueryRow(context.Background(),
		`SELECT count(*), COALESCE(min(action), '') FROM admin_audit_log WHERE request_id = $1`, id).Scan(&n, &action)
	if err != nil {
		t.Fatal(err)
	}
	if method == http.MethodGet && n > 0 {
		t.Errorf("a GET (%s) wrote %d audit rows: reading must not change anything", action, n)
	}
	if n > 0 {
		auditCovered.Store(action, true)
	}
}

// missingAuditCoverage lists change routes that never wrote an audit row.
// Only meaningful when every test ran (no -run filter).
func missingAuditCoverage() []string {
	if f := flag.Lookup("test.run"); f != nil && f.Value.String() != "" {
		return nil
	}
	s := &Server{}
	var missing []string
	for _, r := range s.adminRoutes() {
		if r.Method == http.MethodGet {
			continue
		}
		key := r.Method + " " + r.Path
		if _, ok := notAudited[key]; ok {
			continue
		}
		if _, ok := auditCovered.Load(key); !ok {
			missing = append(missing, key)
		}
	}
	sort.Strings(missing)
	return missing
}

// ---- The trigger is on every table an admin changes ----

func TestEveryBusinessTableIsAudited(t *testing.T) {
	newTestServer(t, false)
	rows, err := testDB.Pool.Query(context.Background(), `
		SELECT c.relname, EXISTS (SELECT 1 FROM pg_trigger g WHERE g.tgrelid = c.oid AND g.tgname = 'audit')
		FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = 'public' AND c.relkind = 'r'`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	// Tables without the trigger, on purpose. A new table must be added to
	// auditedTables (and get the trigger in a migration) or to this list.
	skip := []string{
		"admins", "admin_sessions", "admin_backup_codes", // passwords, session tokens, 2-step secrets (turning it on/off is in admin_login_events)
		"admin_login_events",                                            // the login history is its own log (migration 00017)
		"admin_audit_log",                                               // the log itself
		"order_status_history", "inventory_movements", "product_events", // already a history with by_admin_id
		"rate_limits", "goose_db_version", // counters, migration bookkeeping
		"daily_stats", "interest_milestones", "digest_log", // written by the hourly sweep, never by an admin
		"site_errors",                    // counters written by the server and visitors' browsers, never by an admin
		"agent_runs",                     // the AI Advisor's own log of questions and answers
		"customers", "customer_sessions", // written by the customer's own Google sign-in, never by an admin
	}
	for rows.Next() {
		var name string
		var has bool
		if err := rows.Scan(&name, &has); err != nil {
			t.Fatal(err)
		}
		want := slices.Contains(auditedTables, name)
		switch {
		case want && !has:
			t.Errorf("%s is in auditedTables but has no audit trigger", name)
		case !want && has:
			t.Errorf("%s has an audit trigger but is not in auditedTables", name)
		case !want && !slices.Contains(skip, name):
			t.Errorf("new table %s: add the audit trigger (and auditedTables) or explain it in skip", name)
		}
	}
}

// ---- What a row holds ----

func TestAuditLogKeepsWhoWhatBeforeAndAfter(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	if status, body := c.do("PUT", "/api/admin/settings", map[string]any{"values": map[string]any{"cod_confirm_hours": 36}}); status != 200 {
		t.Fatalf("settings: %d %v", status, body)
	}
	reqID := c.last.Header.Get("X-Request-Id")
	if len(reqID) != 16 {
		t.Fatalf("X-Request-Id = %q", reqID)
	}
	got := queryString(t, `SELECT concat_ws('|', admin_id, action, target_table, target_id, target_label, op, before::text, after::text)
	                       FROM admin_audit_log WHERE request_id = $1`, reqID)
	want := fmt.Sprintf(`%d|PUT /api/admin/settings|settings|cod_confirm_hours|cod_confirm_hours|UPDATE|{"value": 48}|{"value": 36}`, ownerID(t))
	if got != want {
		t.Fatalf("audit row\n got %s\nwant %s", got, want)
	}

	// Saving the same value again changes nothing, so it adds no row.
	c.do("PUT", "/api/admin/settings", map[string]any{"values": map[string]any{"cod_confirm_hours": 36}})
	if n := queryInt(t, "SELECT count(*) FROM admin_audit_log WHERE target_id = 'cod_confirm_hours'"); n != 1 {
		t.Fatalf("rows after a save with no change = %d", n)
	}

	// The Activity list shows it, and can narrow to one row.
	status, body := c.do("GET", "/api/admin/activity?table=settings&id=cod_confirm_hours", nil)
	entries, _ := body["entries"].([]any)
	if status != 200 || len(entries) != 1 || num(body["nextBefore"]) != 0 {
		t.Fatalf("activity: %d %v", status, body)
	}
	e := entries[0].(map[string]any)
	if e["requestId"] != reqID || e["op"] != "UPDATE" || num(e["before"].(map[string]any)["value"]) != 48 {
		t.Fatalf("entry = %v", e)
	}
	for _, bad := range []string{"?table=admins", "?id=5", "?table=settings&before=-1", "?before=x"} {
		if status, _ := c.do("GET", "/api/admin/activity"+bad, nil); status != 400 {
			t.Errorf("activity%s: %d", bad, status)
		}
	}
}

func TestActivityPages(t *testing.T) {
	s := newTestServer(t, false)
	c := loginOwner(t, s)
	for i := 1; i <= activityPageSize+5; i++ {
		c.do("PUT", "/api/admin/settings", map[string]any{"values": map[string]any{"gift_note_max_chars": 100 + i}})
	}
	_, first := c.do("GET", "/api/admin/activity", nil)
	next := int64(num(first["nextBefore"]))
	if len(first["entries"].([]any)) != activityPageSize || next == 0 {
		t.Fatalf("page 1: %d entries, next %d", len(first["entries"].([]any)), next)
	}
	_, second := c.do("GET", fmt.Sprintf("/api/admin/activity?before=%d", next), nil)
	if len(second["entries"].([]any)) != 5 || num(second["nextBefore"]) != 0 {
		t.Fatalf("page 2: %v", second)
	}
}

// ---- Only the admin's own changes ----

func TestShopAndSweepAreNotAudited(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	number, _ := placeTestOrder(t, s, "01712345678", line(variantID(t, "BALL-5"), 1))
	if n := queryInt(t, "SELECT count(*) FROM admin_audit_log"); n != 0 {
		t.Fatalf("checkout wrote %d audit rows", n)
	}
	// An admin page runs the sweep first; its auto-cancel is not the admin's change.
	exec(t, "UPDATE orders SET created_at = now() - interval '49 hours' WHERE order_number = $1", number)
	c.do("GET", "/api/admin/orders", nil)
	if got := queryString(t, "SELECT status::text FROM orders WHERE order_number = $1", number); got != "CANCELLED" {
		t.Fatalf("the sweep did not cancel: %s", got)
	}
	if n := queryInt(t, "SELECT count(*) FROM admin_audit_log"); n != 0 {
		t.Fatalf("the sweep inside an admin request wrote %d audit rows", n)
	}
}

// A change that is rolled back leaves no audit row: they share one transaction.
func TestRolledBackChangeLeavesNoAuditRow(t *testing.T) {
	newTestServer(t, false)
	createTestOwner(t)
	ctx := audit.WithActor(context.Background(), audit.Actor{AdminID: int64(ownerID(t)), Action: "TEST"})
	tx, err := testDB.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, "UPDATE settings SET value = '12' WHERE key = 'cod_confirm_hours'"); err != nil {
		t.Fatal(err)
	}
	var inside int
	if err := tx.QueryRow(ctx, "SELECT count(*) FROM admin_audit_log").Scan(&inside); err != nil || inside != 1 {
		t.Fatalf("inside the transaction: %d %v", inside, err)
	}
	if err := tx.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	if n := queryInt(t, "SELECT count(*) FROM admin_audit_log"); n != 0 {
		t.Fatalf("after rollback: %d rows", n)
	}
}

// A connection used by an admin request is cleared before the shop uses it.
func TestConnectionTagIsClearedForTheShop(t *testing.T) {
	newTestServer(t, false)
	createTestOwner(t)
	cfg, err := pgxpool.ParseConfig(testDB.URL)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1 // so the second query surely gets the same connection
	audit.Install(cfg)
	pool, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	who := func(ctx context.Context) string {
		var v string
		if err := pool.QueryRow(ctx, "SELECT COALESCE(current_setting('drakon.admin_id', true), '')").Scan(&v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	admin := audit.WithActor(context.Background(), audit.Actor{AdminID: int64(ownerID(t)), Action: "TEST"})
	if got := who(admin); got != fmt.Sprint(ownerID(t)) {
		t.Fatalf("admin request: %q", got)
	}
	if got := who(context.Background()); got != "" {
		t.Fatalf("shop request on the same connection still says admin %q", got)
	}
	if got := who(audit.WithoutActor(admin)); got != "" {
		t.Fatalf("WithoutActor: %q", got)
	}
}

// ---- Nobody can rewrite history ----

func TestAuditLogIsAppendOnly(t *testing.T) {
	s := newTestServer(t, false)
	c := loginOwner(t, s)
	c.do("PUT", "/api/admin/settings", map[string]any{"values": map[string]any{"cod_confirm_hours": 30}})
	for _, sql := range []string{
		"UPDATE admin_audit_log SET after = '{}'",
		"DELETE FROM admin_audit_log",
		"TRUNCATE admin_audit_log",
	} {
		_, err := testDB.Pool.Exec(context.Background(), sql)
		if err == nil || !strings.Contains(err.Error(), "append-only") {
			t.Errorf("%s: %v", sql, err)
		}
	}
	if n := queryInt(t, "SELECT count(*) FROM admin_audit_log"); n != 1 {
		t.Fatalf("rows = %d", n)
	}
}

// A product's History shows its own row and everything under it (variants,
// photos, details); an order's shows its items, payment and returns.
func TestActivityForOneProductOrOrder(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	id, vid := draftProduct(t, c, "History deck")
	publish(t, c, id)
	if status, body := c.do("POST", fmt.Sprintf("/api/admin/variants/%d/price-fix", vid), map[string]any{"pricePaisa": 170000, "reason": "Paper cost went up"}); status != 200 {
		t.Fatalf("price fix: %d %v", status, body)
	}
	_, body := c.do("GET", fmt.Sprintf("/api/admin/activity?product=%d", id), nil)
	tables := map[string]bool{}
	priceFix := false
	for _, e := range body["entries"].([]any) {
		e := e.(map[string]any)
		tables[e["targetTable"].(string)] = true
		if e["targetTable"] == "product_variants" && e["action"] == "POST /api/admin/variants/{id}/price-fix" {
			priceFix = num(e["before"].(map[string]any)["price_paisa"]) == 160000 && num(e["after"].(map[string]any)["price_paisa"]) == 170000
		}
	}
	for _, want := range []string{"products", "product_variants", "product_images", "product_details"} {
		if !tables[want] {
			t.Errorf("product history has no %s rows: %v", want, tables)
		}
	}
	if !priceFix {
		t.Error("product history has no price fix 1600 -> 1700")
	}

	number, _ := placeTestOrder(t, s, "01712345678", line(variantID(t, "BALL-5"), 1))
	move(c, number, "CONFIRMED")
	orderID := queryInt(t, "SELECT id FROM orders WHERE order_number = $1", number)
	_, body = c.do("GET", fmt.Sprintf("/api/admin/activity?order=%d", orderID), nil)
	entries := body["entries"].([]any)
	if len(entries) == 0 || entries[0].(map[string]any)["targetLabel"] != number {
		t.Fatalf("order history: %v", body)
	}
	_, byNumber := c.do("GET", "/api/admin/activity?order="+strings.ToLower(number), nil)
	if len(byNumber["entries"].([]any)) != len(entries) {
		t.Fatalf("by order number: %v", byNumber)
	}
	if _, none := c.do("GET", "/api/admin/activity?order=DRK-ZZZZZZ", nil); len(none["entries"].([]any)) != 0 {
		t.Fatalf("unknown order number: %v", none)
	}
	for _, bad := range []string{"?product=x", "?product=1&order=2", "?table=orders&order=2", "?order=0"} {
		if status, _ := c.do("GET", "/api/admin/activity"+bad, nil); status != 400 {
			t.Errorf("activity%s: %d", bad, status)
		}
	}
}

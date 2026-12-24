package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// The seed's product on sale (it has the variant BALL-5), and helpers to put
// it in another status.
func reviewSlug(t *testing.T) string {
	t.Helper()
	return queryString(t, `SELECT p.slug FROM products p JOIN product_variants v ON v.product_id = p.id WHERE v.sku = 'BALL-5'`)
}

func TestReviewWaitsForApproval(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	path := "/api/products/" + reviewSlug(t) + "/reviews"

	// No account, no cookie.
	if status, body := do(t, s, http.MethodPost, path, map[string]any{
		"name": "  Rahim   Uddin ", "message": " Great ball.\n\n\n\n\nLove it. ", "rating": 5,
	}); status != 201 {
		t.Fatalf("add: %d %v", status, body)
	}
	if status, body := do(t, s, http.MethodPost, path, map[string]any{"name": "করিম", "message": "সুন্দর", "rating": nil}); status != 201 {
		t.Fatalf("add a comment: %d %v", status, body)
	}
	if got := queryString(t, "SELECT name || '|' || message || '|' || status FROM product_reviews WHERE id = 1"); got != "Rahim Uddin|Great ball.\n\nLove it.|PENDING" {
		t.Fatalf("saved %q", got)
	}

	// Nobody sees them yet.
	public := func() map[string]any {
		t.Helper()
		status, body := do(t, s, http.MethodGet, path, nil)
		if status != 200 {
			t.Fatalf("list: %d %v", status, body)
		}
		return body
	}
	if b := public(); len(b["reviews"].([]any)) != 0 || num(b["total"]) != 0 {
		t.Fatalf("a waiting review is public: %v", b)
	}

	// The owner sees both, and Today counts them.
	_, body := c.do("GET", "/api/admin/reviews", nil)
	if len(body["reviews"].([]any)) != 2 || num(body["counts"].(map[string]any)["PENDING"]) != 2 {
		t.Fatalf("admin list: %v", body)
	}
	if _, body := c.do("GET", "/api/admin/today", nil); num(body["reviewsWaiting"]) != 2 {
		t.Fatalf("today: %v", body["reviewsWaiting"])
	}

	// Publish both, then hide one again.
	for id := 1; id <= 2; id++ {
		if status, body := c.do("PUT", fmt.Sprintf("/api/admin/reviews/%d", id), map[string]any{"status": "PUBLISHED"}); status != 200 {
			t.Fatalf("publish: %d %v", status, body)
		}
	}
	b := public()
	first := b["reviews"].([]any)[0].(map[string]any)
	if num(b["total"]) != 2 || num(b["rated"]) != 1 || num(b["average"]) != 5 || first["name"] != "করিম" || first["rating"] != nil {
		t.Fatalf("public list: %v", b)
	}
	if _, has := first["status"]; has {
		t.Fatalf("the public list tells the status: %v", first)
	}
	c.do("PUT", "/api/admin/reviews/1", map[string]any{"status": "HIDDEN"})
	if b := public(); num(b["total"]) != 1 || num(b["rated"]) != 0 || num(b["average"]) != 0 {
		t.Fatalf("after hiding: %v", b)
	}
	if n := queryInt(t, "SELECT count(*) FROM admin_audit_log WHERE target_table = 'product_reviews'"); n != 3 {
		t.Fatalf("audit rows = %d", n)
	}
}

func TestReviewFormChecks(t *testing.T) {
	s := newTestServer(t, true)
	exec(t, "UPDATE settings SET value = '100' WHERE key = 'rate_review_tries'")
	slug := reviewSlug(t)
	path := "/api/products/" + slug + "/reviews"
	check := func(body map[string]any, field string) {
		t.Helper()
		status, out := do(t, s, http.MethodPost, path, body)
		fields, _ := out["error"].(map[string]any)["fields"].(map[string]any)
		if status != 422 || fields[field] == nil {
			t.Errorf("%v: %d %v", body, status, out)
		}
	}
	check(map[string]any{"name": "  ", "message": "hello"}, "name")
	check(map[string]any{"name": strings.Repeat("ক", 61), "message": "hello"}, "name")
	check(map[string]any{"name": "Rahim", "message": " a "}, "message")
	check(map[string]any{"name": "Rahim", "message": strings.Repeat("ক", 1001)}, "message")
	check(map[string]any{"name": "Rahim", "message": "hello", "rating": 0}, "rating")
	check(map[string]any{"name": "Rahim", "message": "hello", "rating": 6}, "rating")

	// A visitor cannot approve their own text.
	if status, _ := do(t, s, http.MethodPost, path, map[string]any{"name": "Rahim", "message": "hello", "status": "PUBLISHED"}); status != 400 {
		t.Errorf("a status from the visitor: %d", status)
	}

	// Coming soon: a comment is fine, stars are not.
	exec(t, "UPDATE products SET status = 'COMING_SOON' WHERE slug = $1", slug)
	check(map[string]any{"name": "Rahim", "message": "hello", "rating": 5}, "rating")
	if status, body := do(t, s, http.MethodPost, path, map[string]any{"name": "Rahim", "message": "hello"}); status != 201 {
		t.Errorf("comment on coming soon: %d %v", status, body)
	}

	// A draft does not exist for visitors.
	exec(t, "UPDATE products SET status = 'DRAFT' WHERE slug = $1", slug)
	for _, m := range []string{http.MethodGet, http.MethodPost} {
		if status, _ := do(t, s, m, path, map[string]any{"name": "Rahim", "message": "hello"}); status != 404 {
			t.Errorf("%s on a draft: %d", m, status)
		}
	}
	if n := queryInt(t, "SELECT count(*) FROM product_reviews"); n != 1 {
		t.Errorf("saved %d reviews, want only the good one", n)
	}
}

func TestReviewIsRateLimited(t *testing.T) {
	s := newTestServer(t, true)
	exec(t, "UPDATE settings SET value = '2' WHERE key = 'rate_review_tries'")
	path := "/api/products/" + reviewSlug(t) + "/reviews"
	for i := range 3 {
		status, body := do(t, s, http.MethodPost, path, map[string]any{"name": "Rahim", "message": "hello"})
		if want := map[bool]int{true: 201, false: 429}[i < 2]; status != want {
			t.Fatalf("try %d: %d %v", i+1, status, body)
		}
	}
	// Reading is never limited.
	if status, _ := do(t, s, http.MethodGet, path, nil); status != 200 {
		t.Fatalf("list: %d", status)
	}
}

func TestAdminReviewErrors(t *testing.T) {
	s := newTestServer(t, false)
	c := loginOwner(t, s)
	if status, _ := c.do("GET", "/api/admin/reviews?status=OPEN", nil); status != 400 {
		t.Errorf("bad filter: %d", status)
	}
	if status, _ := c.do("PUT", "/api/admin/reviews/1", map[string]any{"status": "PENDING"}); status != 422 {
		t.Errorf("back to waiting: %d", status)
	}
	if status, _ := c.do("PUT", "/api/admin/reviews/99999", map[string]any{"status": "HIDDEN"}); status != 404 {
		t.Errorf("missing review: %d", status)
	}
}

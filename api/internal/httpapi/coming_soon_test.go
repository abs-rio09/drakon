package httpapi

import (
	"fmt"
	"net/http"
	"testing"
)

// comingSoon makes a draft (draftProduct: one photo, one variant with stock
// 10) and shows it as coming soon. It returns the product and variant ids.
func comingSoon(t *testing.T, c *adminClient, name string) (int64, int64) {
	t.Helper()
	id, vid := draftProduct(t, c, name)
	status, body := c.do("POST", fmt.Sprintf("/api/admin/products/%d/coming-soon", id), nil)
	if status != 200 || productOf(body)["status"] != "COMING_SOON" {
		t.Fatalf("coming soon: %d %v", status, body)
	}
	return id, vid
}

func interest(t *testing.T, s *Server, slug string, body map[string]any) (int, map[string]any) {
	t.Helper()
	return do(t, s, http.MethodPost, "/api/products/"+slug+"/interest", body)
}

const keyA = "0f8e2a8c-1111-4a5b-9c1d-aaaaaaaaaaaa"
const keyB = "0f8e2a8c-2222-4a5b-9c1d-bbbbbbbbbbbb"

func TestComingSoonIsShownButNeverSold(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	admin := ownerID(t)

	// A draft without a photo cannot be shown.
	_, body := c.do("POST", "/api/admin/products", newProductBody("No photo demo"))
	empty := int64(num(productOf(body)["id"]))
	if status, body := c.do("POST", fmt.Sprintf("/api/admin/products/%d/coming-soon", empty), nil); status != 409 || errorCode(body) != "CANNOT_SHOW" {
		t.Fatalf("no photo: %d %v", status, body)
	}

	id, vid := comingSoon(t, c, "Demo keyring")
	if n := queryInt(t, "SELECT count(*) FROM product_events WHERE product_id = $1 AND type = 'COMING_SOON' AND by_admin_id = $2", id, admin); n != 1 {
		t.Fatalf("COMING_SOON events = %d", n)
	}

	// Public: in the coming-soon list and on its own page, with progress.
	status, body := do(t, s, http.MethodGet, "/api/products/coming-soon", nil)
	if status != 200 || !contains(slugs(list(body, "products")), "demo-keyring") {
		t.Fatalf("coming-soon list: %d %v", status, body)
	}
	status, body = do(t, s, http.MethodGet, "/api/products/demo-keyring", nil)
	p, _ := body["product"].(map[string]any)
	if _, shown := p["interest"]; status != 200 || p["status"] != "COMING_SOON" || shown {
		t.Fatalf("product page: %d %v", status, body)
	}
	// The planned price is the owner's guess: no public answer carries it.
	for _, v := range list(p, "variants") {
		if price := num(v.(map[string]any)["pricePaisa"]); price != 0 {
			t.Fatalf("the public product page tells the planned price: %v", price)
		}
	}
	// Not in the shop list of products on sale.
	_, body = do(t, s, http.MethodGet, "/api/products?limit=100", nil)
	if contains(slugs(list(body, "products")), "demo-keyring") {
		t.Fatal("a coming-soon product is listed as on sale")
	}

	// It has stock 10, but the server still refuses to sell it.
	status, body = do(t, s, http.MethodPost, "/api/checkout/quote", map[string]any{
		"items":          []map[string]any{{"variantId": vid, "qty": 1}},
		"deliveryAreaId": areaID(t, "Dhaka", "Dhaka city"),
	})
	if status != 200 || len(problemCodes(body)) != 1 || num(body["subtotalPaisa"]) != 0 {
		t.Fatalf("quote: %d %v", status, body)
	}

	// The expected price may still change (no price lock yet).
	if status, body := c.do("PUT", fmt.Sprintf("/api/admin/variants/%d", vid),
		map[string]any{"sku": fmt.Sprintf("tst-%d", id), "label": "Standard", "pricePaisa": 90000, "note": ""}); status != 200 {
		t.Fatalf("price change on coming soon: %d %v", status, body)
	}

	// Publishing turns it into a normal product on sale.
	status, body = publish(t, c, id)
	if status != 200 || productOf(body)["status"] != "ACTIVE" {
		t.Fatalf("publish from coming soon: %d %v", status, body)
	}
	if r := queryString(t, "SELECT old_value FROM product_events WHERE product_id = $1 AND type = 'PUBLISH'", id); r != "COMING_SOON" {
		t.Fatalf("PUBLISH old value = %q", r)
	}
	// And the interest button closes.
	if status, body := interest(t, s, "demo-keyring", map[string]any{"visitorKey": keyA}); status != 404 {
		t.Fatalf("interest after publish: %d %v", status, body)
	}
}

func TestInterestCountsEachBrowserAndEmailOnce(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	id, _ := comingSoon(t, c, "Demo toy")

	status, body := interest(t, s, "demo-toy", map[string]any{"visitorKey": keyA, "name": " Rahim ", "district": "Dhaka", "email": "Rahim@Example.com"})
	if _, shown := body["interest"]; status != 200 || body["added"] != true || shown {
		t.Fatalf("first: %d %v", status, body)
	}
	// Same browser again: no error, same count.
	status, body = interest(t, s, "demo-toy", map[string]any{"visitorKey": keyA})
	if status != 200 || body["added"] != false {
		t.Fatalf("same browser: %d %v", status, body)
	}
	// Another browser, same email (other case): still one.
	status, body = interest(t, s, "demo-toy", map[string]any{"visitorKey": keyB, "email": "rahim@example.com"})
	if status != 200 || body["added"] != false {
		t.Fatalf("same email: %d %v", status, body)
	}
	// Another browser, no email: two.
	status, body = interest(t, s, "demo-toy", map[string]any{"visitorKey": keyB})
	if status != 200 || body["added"] != true {
		t.Fatalf("second browser: %d %v", status, body)
	}
	if e := queryString(t, "SELECT email FROM product_interests WHERE visitor_key = $1", keyA); e != "rahim@example.com" {
		t.Fatalf("stored email = %q", e)
	}

	if n := queryInt(t, "SELECT count(*) FROM product_interests"); n != 2 {
		t.Fatalf("sign-ups = %d, want 2", n)
	}

	// The public answer shows neither who signed up nor how many: only
	// the owner sees that, in admin.
	_, body = do(t, s, http.MethodGet, "/api/products/demo-toy", nil)
	if _, shown := body["product"].(map[string]any)["interest"]; shown {
		t.Fatalf("public product shows interest: %v", body["product"])
	}

	// Admin: the list with emails, and an own goal.
	status, body = c.do("GET", fmt.Sprintf("/api/admin/products/%d/interests", id), nil)
	if status != 200 || num(body["count"]) != 2 || num(body["goal"]) != 100 || len(list(body, "interests")) != 2 {
		t.Fatalf("admin list: %d %v", status, body)
	}
	status, body = c.do("PUT", fmt.Sprintf("/api/admin/products/%d/interest-goal", id), map[string]any{"goal": 30})
	if status != 200 || num(body["goal"]) != 30 {
		t.Fatalf("own goal: %d %v", status, body)
	}
	if status, body := c.do("PUT", fmt.Sprintf("/api/admin/products/%d/interest-goal", id), map[string]any{"goal": 0}); status != 422 || fieldError(body, "interestGoal") == "" {
		t.Fatalf("goal 0: %d %v", status, body)
	}
	if g := queryInt(t, "SELECT interest_goal FROM products WHERE id = $1", id); g != 30 {
		t.Fatalf("own goal saved = %d", g)
	}
	// Back to the default from the settings.
	exec(t, "UPDATE settings SET value = '50' WHERE key = 'default_interest_goal'")
	_, body = c.do("PUT", fmt.Sprintf("/api/admin/products/%d/interest-goal", id), map[string]any{"goal": nil})
	if num(body["goal"]) != 50 {
		t.Fatalf("default goal = %v", body["goal"])
	}
}

// The heart is a toggle: tapping it again takes this browser off the list
// (with any details it gave), and only this browser.
func TestInterestCanBeTakenBack(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	id, _ := comingSoon(t, c, "Demo deck")
	unlike := func(key string) (int, map[string]any) {
		t.Helper()
		return do(t, s, http.MethodDelete, "/api/products/demo-deck/interest", map[string]any{"visitorKey": key})
	}

	interest(t, s, "demo-deck", map[string]any{"visitorKey": keyA, "email": "rahim@example.com"})
	interest(t, s, "demo-deck", map[string]any{"visitorKey": keyB})
	if status, body := unlike(keyA); status != 200 || body["removed"] != true {
		t.Fatalf("unlike: %d %v", status, body)
	}
	if n := queryInt(t, "SELECT count(*) FROM product_interests WHERE product_id = $1", id); n != 1 {
		t.Fatalf("after unlike: %d sign-ups, want 1 (the other browser)", n)
	}
	if n := queryInt(t, "SELECT count(*) FROM product_interests WHERE email = 'rahim@example.com'"); n != 0 {
		t.Fatal("the email stayed after unlike")
	}
	// Twice is harmless.
	if status, body := unlike(keyA); status != 200 || body["removed"] != false {
		t.Fatalf("unlike again: %d %v", status, body)
	}
	// And it can be liked again.
	if status, body := interest(t, s, "demo-deck", map[string]any{"visitorKey": keyA}); status != 200 || body["added"] != true {
		t.Fatalf("like again: %d %v", status, body)
	}
	if status, body := unlike("short"); status != 400 || errorCode(body) != "BAD_VISITOR_KEY" {
		t.Fatalf("bad key: %d %v", status, body)
	}
	if status, body := do(t, s, http.MethodDelete, "/api/products/no-such/interest", map[string]any{"visitorKey": keyA}); status != 404 {
		t.Fatalf("unknown product: %d %v", status, body)
	}
}

func TestInterestFormChecks(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	comingSoon(t, c, "Demo card")

	for _, tc := range []struct {
		body  map[string]any
		code  string
		field string
	}{
		{map[string]any{}, "BAD_VISITOR_KEY", ""},
		{map[string]any{"visitorKey": "short"}, "BAD_VISITOR_KEY", ""},
		{map[string]any{"visitorKey": "0f8e2a8c 1111 4a5b 9c1d <script>"}, "BAD_VISITOR_KEY", ""},
		{map[string]any{"visitorKey": keyA, "email": "not-an-email"}, "VALIDATION", "email"},
		{map[string]any{"visitorKey": keyA, "district": "Atlantis"}, "VALIDATION", "district"},
		{map[string]any{"visitorKey": keyA, "name": string(make([]byte, 81))}, "VALIDATION", "name"},
		{map[string]any{"visitorKey": keyA, "phone": "01712345678"}, "BAD_JSON", ""},
	} {
		status, body := interest(t, s, "demo-card", tc.body)
		if status < 400 || (tc.code != "BAD_JSON" && errorCode(body) != tc.code) || (tc.field != "" && fieldError(body, tc.field) == "") {
			t.Errorf("%v: %d %v", tc.body, status, body)
		}
	}
	if n := queryInt(t, "SELECT count(*) FROM product_interests"); n != 0 {
		t.Fatalf("%d sign-ups saved from bad forms", n)
	}
	// Products that are not coming soon take no sign-ups.
	if status, _ := interest(t, s, "dragon-flame-card-edition-01", map[string]any{"visitorKey": keyA}); status != 404 {
		t.Fatalf("active product: %d", status)
	}
}

func TestInterestIsRateLimited(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	comingSoon(t, c, "Demo ball")
	exec(t, "UPDATE settings SET value = '2' WHERE key = 'rate_interest_tries'")
	for i, key := range []string{keyA, keyB, "0f8e2a8c-3333-4a5b-9c1d-cccccccccccc"} {
		status, body := interest(t, s, "demo-ball", map[string]any{"visitorKey": key})
		if want := map[bool]int{true: 200, false: 429}[i < 2]; status != want {
			t.Fatalf("try %d: %d %v", i+1, status, body)
		}
	}
}

func TestHideComingSoon(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	id, _ := comingSoon(t, c, "Demo hoodie")
	interest(t, s, "demo-hoodie", map[string]any{"visitorKey": keyA})
	status, body := c.do("POST", fmt.Sprintf("/api/admin/products/%d/hide", id), nil)
	if status != 200 || productOf(body)["status"] != "DRAFT" {
		t.Fatalf("hide: %d %v", status, body)
	}
	if status, _ := do(t, s, http.MethodGet, "/api/products/demo-hoodie", nil); status != 404 {
		t.Fatalf("hidden product still public: %d", status)
	}
	// Sign-ups are kept for a later try.
	if n := queryInt(t, "SELECT count(*) FROM product_interests WHERE product_id = $1", id); n != 1 {
		t.Fatalf("sign-ups after hide = %d", n)
	}
	if status, body := c.do("POST", fmt.Sprintf("/api/admin/products/%d/hide", id), nil); status != 409 || errorCode(body) != "NOT_COMING_SOON" {
		t.Fatalf("hide a draft: %d %v", status, body)
	}
}

func TestPingNeedsNoDatabase(t *testing.T) {
	s := newTestServer(t, false)
	s.pool = nil // a ping that touched the database would panic now
	status, body := do(t, s, http.MethodGet, "/api/ping", nil)
	if status != 200 || body["status"] != "ok" {
		t.Fatalf("ping: %d %v", status, body)
	}
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

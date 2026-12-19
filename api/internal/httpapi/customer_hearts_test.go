package httpapi

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
)

// asCustomer sends one JSON request with the customer cookie (nil = guest)
// and our own Origin, like the website does.
func asCustomer(t *testing.T, s *Server, c *http.Cookie, method, path string, body any) (int, map[string]any) {
	t.Helper()
	b, _ := json.Marshal(body)
	req := httptest.NewRequest(method, path, bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", testOrigin)
	if c != nil {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	s.Handler().ServeHTTP(rec, req)
	var out map[string]any
	if rec.Body.Len() > 0 {
		json.Unmarshal(rec.Body.Bytes(), &out)
	}
	return rec.Code, out
}

func heartSlugs(body map[string]any) []string {
	list, _ := body["hearts"].([]any)
	slugs := []string{}
	for _, h := range list {
		m, _ := h.(map[string]any)
		slug, _ := m["slug"].(string)
		slugs = append(slugs, slug)
	}
	return slugs
}

// Hearts follow the customer: a guest heart moves to the account when the
// customer signs in on that browser, a person counts once per product on
// every device, and taking a heart back on one device takes it everywhere.
func TestHeartsFollowTheSignedInCustomer(t *testing.T) {
	s, f := withGoogle(t, newTestServer(t, true))
	owner := loginOwner(t, s)
	deck, _ := comingSoon(t, owner, "Demo deck")
	toy, _ := comingSoon(t, owner, "Demo toy")
	f.person("google-sub-1", "rahim@example.com", "Rahim Uddin", adminStart)

	// Laptop (keyA), still a guest: hearts both.
	for _, slug := range []string{"demo-deck", "demo-toy"} {
		if status, body := asCustomer(t, s, nil, "POST", "/api/products/"+slug+"/interest", map[string]any{"visitorKey": keyA}); status != 200 || body["added"] != true {
			t.Fatalf("guest heart %s: %d %v", slug, status, body)
		}
	}
	// Phone (keyB), signed in: hearts the deck. That heart is the account's.
	_, phone := signIn(t, s, f, "/")
	if status, body := asCustomer(t, s, phone, "POST", "/api/products/demo-deck/interest", map[string]any{"visitorKey": keyB}); status != 200 || body["added"] != true {
		t.Fatalf("phone heart: %d %v", status, body)
	}
	if n := queryInt(t, "SELECT count(*) FROM product_interests WHERE customer_id IS NOT NULL"); n != 1 {
		t.Fatalf("%d account hearts, want 1", n)
	}

	// Now the laptop signs in and sends its key: the toy heart moves to the
	// account, the deck heart (the account has it already) goes, so the
	// person counts once.
	_, laptop := signIn(t, s, f, "/")
	status, body := asCustomer(t, s, laptop, "POST", "/api/me/hearts", map[string]any{"visitorKey": keyA})
	if status != 200 || len(heartSlugs(body)) != 2 {
		t.Fatalf("link: %d %v", status, body)
	}
	if n := queryInt(t, "SELECT count(*) FROM product_interests WHERE product_id = $1", deck); n != 1 {
		t.Fatalf("deck counts %d, want 1 (one person)", n)
	}
	if n := queryInt(t, "SELECT count(*) FROM product_interests WHERE product_id = $1 AND customer_id IS NOT NULL", toy); n != 1 {
		t.Fatal("the toy heart did not move to the account")
	}
	// Twice is harmless.
	if status, body := asCustomer(t, s, laptop, "POST", "/api/me/hearts", map[string]any{"visitorKey": keyA}); status != 200 || len(heartSlugs(body)) != 2 {
		t.Fatalf("link again: %d %v", status, body)
	}
	h, _ := body["hearts"].([]any)
	first, _ := h[0].(map[string]any)
	if first["name"] == "" || first["status"] != "COMING_SOON" {
		t.Fatalf("heart row: %v", first)
	}
	// Hearting the deck again on the laptop: still one.
	if _, body := asCustomer(t, s, laptop, "POST", "/api/products/demo-deck/interest", map[string]any{"visitorKey": keyA}); body["added"] != false {
		t.Fatalf("second heart on another device counted: %v", body)
	}

	// The phone takes the toy back: gone from the account, so from the laptop too.
	if status, body := asCustomer(t, s, phone, "DELETE", "/api/products/demo-toy/interest", map[string]any{"visitorKey": keyB}); status != 200 || body["removed"] != true {
		t.Fatalf("phone unheart: %d %v", status, body)
	}
	_, body = asCustomer(t, s, laptop, "POST", "/api/me/hearts", map[string]any{"visitorKey": ""})
	if got := heartSlugs(body); len(got) != 1 || got[0] != "demo-deck" {
		t.Fatalf("after unheart on the phone: %v", got)
	}

	// Refusals.
	if status, body := asCustomer(t, s, nil, "POST", "/api/me/hearts", map[string]any{"visitorKey": keyA}); status != 401 || errorCode(body) != "SIGNED_OUT" {
		t.Fatalf("guest: %d %v", status, body)
	}
	if status, body := asCustomer(t, s, laptop, "POST", "/api/me/hearts", map[string]any{"visitorKey": "short"}); status != 400 || errorCode(body) != "BAD_VISITOR_KEY" {
		t.Fatalf("bad key: %d %v", status, body)
	}
	if rec := raw(s, "POST", "/api/me/hearts", []*http.Cookie{laptop}, "https://evil.example"); rec.Code != http.StatusForbidden {
		t.Fatalf("from another site: %d", rec.Code)
	}
}

// Admin > Customers lists the accounts with their hearts, and the interest
// list (and its CSV) says which hearts came from a signed-in customer.
func TestAdminSeesSignedInCustomers(t *testing.T) {
	s, f := withGoogle(t, newTestServer(t, true))
	owner := loginOwner(t, s)
	deck, _ := comingSoon(t, owner, "Demo deck")

	status, body := owner.do("GET", "/api/admin/customers", nil)
	if status != 200 || body["total"] != float64(0) || len(body["customers"].([]any)) != 0 {
		t.Fatalf("no customers yet: %d %v", status, body)
	}

	f.person("google-sub-1", "rahim@example.com", "Rahim Uddin", adminStart)
	_, c := signIn(t, s, f, "/")
	asCustomer(t, s, c, "POST", "/api/products/demo-deck/interest", map[string]any{"visitorKey": keyA})
	asCustomer(t, s, nil, "POST", "/api/products/demo-deck/interest", map[string]any{"visitorKey": keyB})

	status, body = owner.do("GET", "/api/admin/customers", nil)
	list, _ := body["customers"].([]any)
	if status != 200 || body["total"] != float64(1) || body["recent"] != float64(1) || len(list) != 1 {
		t.Fatalf("customers: %d %v", status, body)
	}
	row, _ := list[0].(map[string]any)
	if row["email"] != "rahim@example.com" || row["name"] != "Rahim Uddin" || row["hearts"] != float64(1) || row["closed"] != false {
		t.Fatalf("customer row: %v", row)
	}
	if _, hasID := row["id"]; hasID {
		t.Fatal("the database id is not needed on the page")
	}

	status, body = owner.do("GET", fmt.Sprintf("/api/admin/products/%d/interests", deck), nil)
	items, _ := body["interests"].([]any)
	if status != 200 || len(items) != 2 {
		t.Fatalf("interests: %d %v", status, body)
	}
	signedIn := 0
	for _, it := range items {
		if it.(map[string]any)["signedIn"] == true {
			signedIn++
		}
	}
	if signedIn != 1 {
		t.Fatalf("%d signed-in hearts, want 1", signedIn)
	}
}

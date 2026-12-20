package httpapi

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// raw is adminClient.do for answers that are not JSON (the CSV file).
func (c *adminClient) raw(method, path string) (*http.Response, string) {
	c.t.Helper()
	req := httptest.NewRequest(method, path, nil)
	req.Header.Set("Origin", c.origin)
	if c.cookie != nil {
		req.AddCookie(c.cookie)
	}
	rec := httptest.NewRecorder()
	c.s.Handler().ServeHTTP(rec, req)
	res := rec.Result()
	noteAudit(c.t, method, res)
	b, _ := io.ReadAll(res.Body)
	return res, string(b)
}

// visitorKey makes the n-th test browser id (16 to 64 characters).
func visitorKey(n int) string { return fmt.Sprintf("0f8e2a8c-%04d-4a5b-9c1d-cccccccccccc", n) }

func TestLaunchRaceOrder(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	slow, _ := comingSoon(t, c, "Slow demo")        // 1 of 100
	near, _ := comingSoon(t, c, "Near demo")        // 3 of 4
	won, _ := comingSoon(t, c, "Won demo")          // 2 of 2 (reached)
	wonMore, _ := comingSoon(t, c, "Won more demo") // 5 of 3 (reached, more people)
	_, _ = comingSoon(t, c, "Empty demo")           // 0 of 100
	draftProduct(t, c, "Hidden draft")              // not in the race
	for id, goal := range map[int64]int{near: 4, won: 2, wonMore: 3} {
		if status, body := c.do("PUT", fmt.Sprintf("/api/admin/products/%d/interest-goal", id), map[string]any{"goal": goal}); status != 200 {
			t.Fatalf("goal: %d %v", status, body)
		}
	}
	n := 0
	for slug, count := range map[string]int{"slow-demo": 1, "near-demo": 3, "won-demo": 2, "won-more-demo": 5} {
		for range count {
			n++
			if status, body := interest(t, s, slug, map[string]any{"visitorKey": visitorKey(n)}); status != 200 {
				t.Fatalf("interest %s: %d %v", slug, status, body)
			}
		}
	}
	_ = slow

	status, body := c.do("GET", "/api/admin/launch", nil)
	if status != 200 || num(body["paceDays"]) != 7 {
		t.Fatalf("launch: %d %v", status, body)
	}
	got := []string{}
	for _, r := range list(body, "products") {
		row := r.(map[string]any)
		got = append(got, fmt.Sprintf("%s %v/%v %v", row["slug"], row["interested"], row["goal"], row["recent"]))
	}
	want := []string{"won-more-demo 5/3 5", "won-demo 2/2 2", "near-demo 3/4 3", "slow-demo 1/100 1", "empty-demo 0/100 0"}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("race =\n%v\nwant\n%v", got, want)
	}
}

func TestInterestDistrictFilterAndCSV(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	id, _ := comingSoon(t, c, "Csv demo")
	people := []map[string]any{
		{"name": "Rahim", "district": "Dhaka", "email": "rahim@example.com"},
		{"name": "Karim", "district": "Dhaka"},
		{"name": "=HYPERLINK(\"http://x\")", "district": "Sylhet"},
		{"name": "No district"},
	}
	for i, p := range people {
		p["visitorKey"] = visitorKey(i + 1)
		if status, body := interest(t, s, "csv-demo", p); status != 200 {
			t.Fatalf("interest %d: %d %v", i, status, body)
		}
	}

	_, body := c.do("GET", fmt.Sprintf("/api/admin/products/%d/interests", id), nil)
	if fmt.Sprint(body["districts"]) != "[map[district:Dhaka interested:2] map[district: interested:1] map[district:Sylhet interested:1]]" ||
		len(list(body, "interests")) != 4 || num(body["count"]) != 4 {
		t.Fatalf("all: %v", body)
	}
	_, body = c.do("GET", fmt.Sprintf("/api/admin/products/%d/interests?district=Dhaka", id), nil)
	if len(list(body, "interests")) != 2 || num(body["count"]) != 4 || body["district"] != "Dhaka" {
		t.Fatalf("Dhaka: %v", body)
	}
	_, body = c.do("GET", fmt.Sprintf("/api/admin/products/%d/interests?district=-", id), nil)
	if l := list(body, "interests"); len(l) != 1 || l[0].(map[string]any)["name"] != "No district" {
		t.Fatalf("no district: %v", body)
	}

	res, text := c.raw("GET", fmt.Sprintf("/api/admin/products/%d/interests.csv?district=Sylhet", id))
	if res.StatusCode != 200 || !strings.HasPrefix(res.Header.Get("Content-Type"), "text/csv") ||
		res.Header.Get("Cache-Control") != "no-store" ||
		!strings.Contains(res.Header.Get("Content-Disposition"), `filename="interested-csv-demo-`) {
		t.Fatalf("csv: %d %v", res.StatusCode, res.Header)
	}
	lines := strings.Split(strings.TrimSpace(strings.TrimPrefix(text, "\xef\xbb\xbf")), "\n")
	if len(lines) != 2 || lines[0] != "Name,District,Email,Signed up (Dhaka time),Signed in" ||
		!strings.HasPrefix(lines[1], `"'=HYPERLINK(""http://x"")",Sylhet,,`) {
		t.Fatalf("csv body:\n%s", text)
	}
	_, text = c.raw("GET", fmt.Sprintf("/api/admin/products/%d/interests.csv", id))
	if !strings.Contains(text, "rahim@example.com") || strings.Count(text, "\n") != 5 {
		t.Fatalf("full csv:\n%s", text)
	}

	// Only for the admin.
	res, _ = newAdminClient(t, s).raw("GET", fmt.Sprintf("/api/admin/products/%d/interests.csv", id))
	if res.StatusCode != 401 {
		t.Fatalf("csv without a session: %d", res.StatusCode)
	}
}

func TestStartBatch(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	admin := ownerID(t)
	id, vid := comingSoon(t, c, "Batch demo") // stock 10, price ৳1,600
	path := fmt.Sprintf("/api/admin/products/%d/start-batch", id)
	line := func(price, pieces int) map[string]any {
		return map[string]any{"lines": []map[string]any{{"variantId": vid, "pricePaisa": price, "pieces": pieces}}}
	}

	for _, tc := range []struct {
		body any
		code string
	}{
		{map[string]any{"lines": []any{}}, "VALIDATION"},
		{line(0, 5), "VALIDATION"},
		{line(170000, -1), "VALIDATION"},
		{line(170000, 0), "VALIDATION"},
		{map[string]any{"lines": []map[string]any{{"variantId": vid + 999, "pricePaisa": 1000, "pieces": 1}}}, "BATCH_CHANGED"},
	} {
		if status, body := c.do("POST", path, tc.body); errorCode(body) != tc.code {
			t.Errorf("%v: %d %v", tc.body, status, body)
		}
	}
	if n := queryInt(t, "SELECT stock FROM product_variants WHERE id = $1", vid); n != 10 {
		t.Fatalf("a refused batch changed the stock to %d", n)
	}

	status, body := c.do("POST", path, line(170000, 30))
	p := productOf(body)
	if status != 200 || p["status"] != "ACTIVE" {
		t.Fatalf("start batch: %d %v", status, body)
	}
	v := p["variants"].([]any)[0].(map[string]any)
	if num(v["pricePaisa"]) != 170000 || num(v["stock"]) != 40 {
		t.Fatalf("variant after batch: %v", v)
	}
	if n := queryInt(t, "SELECT count(*) FROM inventory_movements WHERE variant_id = $1 AND change = 30 AND reason = 'RESTOCK' AND note = 'First batch' AND by_admin_id = $2", vid, admin); n != 1 {
		t.Fatalf("stock book rows = %d", n)
	}
	reason := queryString(t, "SELECT reason FROM product_events WHERE product_id = $1 AND type = 'PUBLISH'", id)
	if !strings.Contains(reason, "৳1,700") || !strings.HasSuffix(reason, "(first batch: 30 pieces)") {
		t.Fatalf("PUBLISH reason = %q", reason)
	}

	// Once on sale it cannot start a batch again.
	if status, body := c.do("POST", path, line(170000, 5)); status != 409 || errorCode(body) != "NOT_COMING_SOON" {
		t.Fatalf("second batch: %d %v", status, body)
	}
	// Nor can a draft.
	draft, dvid := draftProduct(t, c, "Batch draft")
	status, body = c.do("POST", fmt.Sprintf("/api/admin/products/%d/start-batch", draft),
		map[string]any{"lines": []map[string]any{{"variantId": dvid, "pricePaisa": 1000, "pieces": 1}}})
	if status != 409 || errorCode(body) != "NOT_COMING_SOON" {
		t.Fatalf("draft: %d %v", status, body)
	}
}

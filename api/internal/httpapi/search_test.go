package httpapi

import (
	"net/http"
	"net/url"
	"slices"
	"testing"
)

func TestSearchPatterns(t *testing.T) {
	for _, tc := range []struct {
		q    string
		want []string
	}{
		{"hoodie", []string{"%hoodie%"}},
		{"dragon card", []string{"%dragon%", "%card%"}},
		{"  black   tee ", []string{"%black%", "%tee%"}},
		{"hoodies", []string{"%hoodie%"}},
		{"boxes", []string{"%box%"}},
		{"watches glasses", []string{"%watch%", "%glass%"}},
		{"BOXES", []string{"%BOX%"}}, // a final s may go
		{"tees", []string{"%tee%"}},
		{"gas", []string{"%gas%"}},                         // not on words of 3 letters or less
		{"card, (dragon)", []string{"%card%", "%dragon%"}}, // punctuation around words goes
		{"Card card CARD", []string{"%Card%"}},             // the same word once
		{"100%", []string{`%100\%%`}},                      // % stays literal
		{"_", []string{`%\_%`}},
		{"a b c d e f g", []string{"%a%", "%b%", "%c%", "%d%", "%e%"}}, // at most 5 words
		{", ;", []string{"%, ;%"}},                                     // only punctuation: as typed
		{"ড্রাগন কার্ড", []string{"%ড্রাগন%", "%কার্ড%"}},
	} {
		if got := searchPatterns(tc.q); !slices.Equal(got, tc.want) {
			t.Errorf("searchPatterns(%q) = %q, want %q", tc.q, got, tc.want)
		}
	}
}

// Buyers type several words, in any order, and plurals.
func TestSearchFindsEveryWordInAnyOrder(t *testing.T) {
	s := newTestServer(t, true)
	for _, tc := range []struct {
		path string
		want []string
	}{
		{"/api/products?q=dragon%20card", []string{"dragon-flame-card-edition-01", "dragon-flame-playcard-set"}},
		{"/api/products?q=black%20tee", []string{"ember-logo-tee-black"}},
		{"/api/products?q=tee%20black", []string{"ember-logo-tee-black"}},
		{"/api/products?q=hoodies", []string{"ember-night-hoodie-edition-02"}},
		{"/api/products?q=midnight,%20drone", []string{"midnight-circuit-desk-drone"}},
		{"/api/products?q=dragon%20tee", []string{}}, // every word must match
	} {
		_, body := do(t, s, http.MethodGet, tc.path, nil)
		got := []string{}
		for _, p := range list(body, "products") {
			got = append(got, p.(map[string]any)["slug"].(string))
		}
		if !slices.Equal(got, tc.want) {
			t.Errorf("%s: %v, want %v", tc.path, got, tc.want)
		}
		if int(num(body["total"])) != len(tc.want) {
			t.Errorf("%s: total %v, want %d", tc.path, body["total"], len(tc.want))
		}
	}
}

// The admin product list: every word in the name or one of the SKUs.
func TestAdminProductSearchByWords(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	for _, tc := range []struct {
		q    string
		want string // a slug that must be found
	}{
		{"dragon%20card", "dragon-flame-card-edition-01"},
		{"flame%20df01-metal", "dragon-flame-card-edition-01"}, // a name word and a SKU
		{"hoodies%2002", "ember-night-hoodie-edition-02"},
	} {
		_, body := c.do("GET", "/api/admin/products?status=&q="+tc.q, nil)
		found := false
		for _, p := range list(body, "products") {
			if p.(map[string]any)["slug"] == tc.want {
				found = true
			}
		}
		if !found {
			t.Errorf("q=%s: %s not in %v", tc.q, tc.want, body)
		}
	}
	_, body := c.do("GET", "/api/admin/products?status=&q=dragon%20tee", nil)
	if n := len(list(body, "products")); n != 0 {
		t.Errorf("dragon tee: %d products, want 0", n)
	}
}

func TestOrderSearchPatterns(t *testing.T) {
	for _, tc := range []struct {
		q             string
		names, phones []string
	}{
		// A phone in any format is one search, cleaned as a phone (as before).
		{"+880 1712 345678", []string{"%+880 1712 345678%"}, []string{"%01712345678%"}},
		{"0171 234", []string{"%0171 234%"}, []string{"%0171234%"}},
		// Anything else: every word, each also tried as a phone.
		{"nusrat 01712", []string{"%nusrat%", "%01712%"}, []string{"%nusrat%", "%01712%"}},
		{"DRK-7K3Q9P", []string{"%DRK-7K3Q9P%"}, []string{"%DRK7K3Q9P%"}},
	} {
		names, phones := orderSearchPatterns(tc.q)
		if !slices.Equal(names, tc.names) || !slices.Equal(phones, tc.phones) {
			t.Errorf("orderSearchPatterns(%q) = %q, %q; want %q, %q", tc.q, names, phones, tc.names, tc.phones)
		}
	}
}

// The admin order search: a name and part of a phone together, or a phone
// typed any way.
func TestAdminOrderSearchByWords(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	number, _ := placeTestOrder(t, s, "01712345678", line(variantID(t, "BALL-5"), 1)) // "Nusrat Jahan"
	placeTestOrder(t, s, "01812345678", line(variantID(t, "BALL-5"), 1))
	for _, tc := range []struct {
		q    string
		want int
	}{
		{"nusrat 01712", 1},
		{"jahan nusrat", 2},
		{"+880 1712-345678", 1},
		{"0181 234", 1},
		{number, 1},
		{"nusrat 01999", 0},
	} {
		_, body := c.do("GET", "/api/admin/orders?q="+url.QueryEscape(tc.q), nil)
		if n := len(list(body, "orders")); n != tc.want || int(num(body["total"])) != tc.want {
			t.Errorf("q=%q: %d orders (total %v), want %d", tc.q, n, body["total"], tc.want)
		}
	}
}

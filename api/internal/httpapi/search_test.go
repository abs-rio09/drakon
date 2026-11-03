package httpapi

import (
	"net/http"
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
		{"hoodies", []string{"%hoodie%"}}, // a final s may go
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

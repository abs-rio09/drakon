package products

import (
	"strings"
	"testing"
)

// No database needed: Slugify and the form check are plain functions.

func TestSlugify(t *testing.T) {
	cases := []struct{ name, want string }{
		{"Founders Playcard Deck · II", "founders-playcard-deck-ii"},
		{"  Night   Striker -- Football! ", "night-striker-football"},
		{"Edition 02", "edition-02"},
		{"ড্রাগন কার্ড", ""},
		{"ড্রাগন Card 01", "card-01"},
	}
	for _, c := range cases {
		if got := Slugify(c.name); got != c.want {
			t.Errorf("Slugify(%q) = %q, want %q", c.name, got, c.want)
		}
	}
}

func TestSlugifyLongNameStaysUnderTheLimit(t *testing.T) {
	name := strings.Repeat("Midnight Circuit ", 7) + "Drone" // 124 letters
	got := Slugify(name)
	if len(got) > maxSlugRunes || !slugRe.MatchString(got) {
		t.Fatalf("Slugify(long) = %q (%d), want a valid slug of at most %d", got, len(got), maxSlugRunes)
	}
	if strings.HasSuffix(got, "-") || !strings.HasPrefix(got, "midnight-circuit-") {
		t.Errorf("cut badly: %q", got)
	}
	// One very long word: cut at the limit, no dash to go back to.
	if got := Slugify(strings.Repeat("a", 100)); len(got) != maxSlugRunes {
		t.Errorf("one long word: %d letters, want %d", len(got), maxSlugRunes)
	}
}

func TestEmptySlugFromABanglaNameHasAClearMessage(t *testing.T) {
	in := Input{Name: "ড্রাগন কার্ড", CategorySlug: "playcards", Kind: "Card", VariantKind: "Size"}
	f := in.clean()
	if !strings.Contains(f["slug"], "English letters") {
		t.Errorf("slug message = %q, want the English letters hint", f["slug"])
	}
	// A typed address is checked as before.
	in2 := Input{Name: "ড্রাগন কার্ড", Slug: "dragon-card", CategorySlug: "playcards", Kind: "Card", VariantKind: "Size"}
	if msg, bad := in2.clean()["slug"]; bad {
		t.Errorf("a typed slug was refused: %q", msg)
	}
}

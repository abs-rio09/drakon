package words

import "testing"

func TestCount(t *testing.T) {
	cases := []struct {
		n    int
		word string
		want string
	}{
		{1, "hour", "1 hour"},
		{48, "hour", "48 hours"},
		{0, "day", "0 days"},
		{1, "minute", "1 minute"},
		{15, "minute", "15 minutes"},
	}
	for _, c := range cases {
		if got := Count(c.n, c.word); got != c.want {
			t.Errorf("Count(%d, %q) = %q, want %q", c.n, c.word, got, c.want)
		}
	}
}

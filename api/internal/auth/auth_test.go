package auth

import (
	"strings"
	"testing"
)

// These need no database: plain checks used by `make create-owner`,
// `make reset-password` and the password change in Admin > Settings.

func TestNormalizeEmail(t *testing.T) {
	if got := NormalizeEmail("  Owner@Drakon.COM \n"); got != "owner@drakon.com" {
		t.Errorf("NormalizeEmail = %q", got)
	}
}

func TestCheckEmail(t *testing.T) {
	good := []string{"owner@drakon.com", "a.b+shop@mail.example.bd", "x@y.co"}
	for _, e := range good {
		if p := CheckEmail(e); p != "" {
			t.Errorf("CheckEmail(%q) = %q, want ok", e, p)
		}
	}
	long := strings.Repeat("a", maxEmailRunes-len("@x.co")+1) + "@x.co" // one over the limit
	bad := []string{"", "owner", "owner@", "@drakon.com", "owner@drakon", "own er@drakon.com", "a@b@c.com", long}
	for _, e := range bad {
		if p := CheckEmail(e); p == "" {
			t.Errorf("CheckEmail(%q) = ok, want a problem", e)
		}
	}
	// Exactly at the limit is still fine.
	atLimit := strings.Repeat("a", maxEmailRunes-len("@x.co")) + "@x.co"
	if p := CheckEmail(atLimit); p != "" {
		t.Errorf("CheckEmail(%d runes) = %q, want ok", len(atLimit), p)
	}
}

func TestCheckNewPassword(t *testing.T) {
	email := "owner@drakon.com"
	cases := []struct {
		password string
		ok       bool
	}{
		{"correct horse battery", true},
		{strings.Repeat("ক", MinPasswordRunes), true}, // Bengali letters count as letters, not bytes
		{strings.Repeat("a", MinPasswordRunes-1), false},
		{strings.Repeat("a", MaxPasswordBytes), true},
		{strings.Repeat("a", MaxPasswordBytes+1), false}, // bcrypt reads only 72 bytes
		{" leading space pass", false},
		{"trailing space pass ", false},
		{"OWNER@DRAKON.COM", false}, // the email itself, any case
	}
	for _, c := range cases {
		p := CheckNewPassword(c.password, email)
		if (p == "") != c.ok {
			t.Errorf("CheckNewPassword(%q) = %q, want ok=%v", c.password, p, c.ok)
		}
	}
}

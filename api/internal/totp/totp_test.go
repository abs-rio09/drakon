package totp

import (
	"bytes"
	"strings"
	"testing"
	"time"
)

// RFC 6238 appendix B, SHA-1, 8 digits; we use the last 6.
func TestRFCVectors(t *testing.T) {
	secret := []byte("12345678901234567890")
	for unix, want := range map[int64]string{
		59: "94287082", 1111111109: "07081804", 1111111111: "14050471",
		1234567890: "89005924", 2000000000: "69279037", 20000000000: "65353130",
	} {
		if got := codeAt(secret, unix/Period); got != want[2:] {
			t.Errorf("t=%d: %s, want %s", unix, got, want[2:])
		}
	}
}

func TestCheckSkewAndReplay(t *testing.T) {
	secret := NewSecret()
	now := time.Unix(1_800_000_000, 0)
	code := codeAt(secret, Step(now))
	step, ok := Check(secret, code[:3]+" "+code[3:], now, 0)
	if !ok || step != Step(now) {
		t.Fatal("the current code was refused")
	}
	if _, ok := Check(secret, code, now, step); ok {
		t.Fatal("a used code worked again")
	}
	if _, ok := Check(secret, code, now.Add(Period*time.Second), 0); !ok {
		t.Fatal("the code of one step ago was refused")
	}
	if _, ok := Check(secret, code, now.Add(2*Period*time.Second), 0); ok {
		t.Fatal("a code two steps old worked")
	}
	for _, bad := range []string{"", "12345", "1234567", "abcdef"} {
		if _, ok := Check(secret, bad, now, 0); ok {
			t.Errorf("%q worked", bad)
		}
	}
}

func TestSealOpen(t *testing.T) {
	key, err := ParseKey(strings.Repeat("ab", 32))
	if err != nil {
		t.Fatal(err)
	}
	secret := NewSecret()
	sealed, err := Seal(key, secret, 1)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(sealed, secret) {
		t.Fatal("the secret is in the sealed bytes")
	}
	if got, err := Open(key, sealed, 1); err != nil || !bytes.Equal(got, secret) {
		t.Fatalf("open: %v", err)
	}
	if _, err := Open(key, sealed, 2); err == nil {
		t.Fatal("opened for another admin")
	}
	other, _ := ParseKey(strings.Repeat("cd", 32))
	if _, err := Open(other, sealed, 1); err == nil {
		t.Fatal("opened with another key")
	}
	for _, bad := range []string{"abc", strings.Repeat("ab", 31), strings.Repeat("zz", 32)} {
		if _, err := ParseKey(bad); err == nil {
			t.Errorf("key %q accepted", bad)
		}
	}
	if k, err := ParseKey(""); k != nil || err != nil {
		t.Fatal("an empty key should mean off")
	}
}

func TestBackupCodes(t *testing.T) {
	codes := NewBackupCodes()
	seen := map[string]bool{}
	for _, c := range codes {
		if len(c) != 11 || c[5] != '-' || seen[c] {
			t.Fatalf("bad code %q", c)
		}
		seen[c] = true
	}
	c := codes[0]
	if !bytes.Equal(HashBackup(c), HashBackup(" "+strings.ToUpper(strings.Replace(c, "-", " ", 1)))) {
		t.Fatal("the same code typed differently hashes differently")
	}
}

func TestSecretTextAndURI(t *testing.T) {
	s := []byte("12345678901234567890")
	if got := SecretText(s); got != "GEZD GNBV GY3T QOJQ GEZD GNBV GY3T QOJQ" {
		t.Fatalf("SecretText = %q", got)
	}
	if u := URI(s, "me@example.com"); !strings.HasPrefix(u, "otpauth://totp/DRAKON:me@example.com?") || !strings.Contains(u, "secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ") {
		t.Fatalf("URI = %q", u)
	}
}

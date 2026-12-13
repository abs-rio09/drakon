// Package totp is the authenticator-app code (RFC 6238: a 6-digit number
// from HMAC-SHA1 of the 30-second time step), the encryption of the secret
// at rest (AES-256-GCM, key from the TOTP_KEY setting on Render), and the
// backup codes for a lost phone. Admin plan phase A6.
//
// Only the standard library is used: the maths is short, and the RFC's own
// test numbers in totp_test.go prove it.
package totp

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/subtle"
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"net/url"
	"strings"
	"time"
)

const (
	Period = 30 // seconds per code
	Digits = 6
	// Skew: a code from one step before or after also counts, so a phone
	// clock that is a little off still works.
	Skew = 1
	// secretBytes: 20 bytes = 160 bits, the size RFC 4226 recommends.
	secretBytes = 20
)

var b32 = base32.StdEncoding.WithPadding(base32.NoPadding)

// NewSecret returns a fresh random secret.
func NewSecret() []byte {
	b := make([]byte, secretBytes)
	rand.Read(b) // crypto/rand never fails on supported systems
	return b
}

// SecretText is the secret as people type it into an app: base32 in groups
// of 4 ("JBSW Y3DP ...").
func SecretText(secret []byte) string {
	s := b32.EncodeToString(secret)
	var parts []string
	for len(s) > 4 {
		parts = append(parts, s[:4])
		s = s[4:]
	}
	return strings.Join(append(parts, s), " ")
}

// URI is the otpauth:// link an authenticator app reads (from the QR code,
// or tapped on the phone itself).
func URI(secret []byte, account string) string {
	v := url.Values{}
	v.Set("secret", b32.EncodeToString(secret))
	v.Set("issuer", "DRAKON")
	v.Set("algorithm", "SHA1")
	v.Set("digits", fmt.Sprint(Digits))
	v.Set("period", fmt.Sprint(Period))
	return "otpauth://totp/" + url.PathEscape("DRAKON:"+account) + "?" + v.Encode()
}

// Step is the number of the 30-second window that t falls in.
func Step(t time.Time) int64 { return t.Unix() / Period }

// codeAt is the 6-digit code for one step (RFC 4226 dynamic truncation).
func codeAt(secret []byte, step int64) string {
	var msg [8]byte
	binary.BigEndian.PutUint64(msg[:], uint64(step))
	mac := hmac.New(sha1.New, secret)
	mac.Write(msg[:])
	sum := mac.Sum(nil)
	off := sum[len(sum)-1] & 0x0f
	n := binary.BigEndian.Uint32(sum[off:off+4]) & 0x7fffffff
	return fmt.Sprintf("%0*d", Digits, n%1_000_000)
}

// CleanCode keeps only the digits ("123 456" -> "123456").
func CleanCode(code string) string {
	var b strings.Builder
	for _, r := range code {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// Check compares a typed code with the codes of now-Skew .. now+Skew. It
// returns the step that matched, and refuses a step at or before lastStep:
// a code that was used once (or an older one) never works again, even
// inside its 30 seconds.
func Check(secret []byte, code string, now time.Time, lastStep int64) (int64, bool) {
	code = CleanCode(code)
	if len(code) != Digits {
		return 0, false
	}
	now0 := Step(now)
	found, ok := int64(0), false
	for s := now0 - Skew; s <= now0+Skew; s++ {
		// Every step is compared (no early stop), in constant time.
		if subtle.ConstantTimeCompare([]byte(codeAt(secret, s)), []byte(code)) == 1 && s > lastStep {
			found, ok = s, true
		}
	}
	return found, ok
}

// Code is the code an app shows at time t (for tests and tools).
func Code(secret []byte, t time.Time) string { return codeAt(secret, Step(t)) }

// ParseSecretText reads SecretText back ("JBSW Y3DP ..." -> bytes).
func ParseSecretText(text string) ([]byte, error) {
	return b32.DecodeString(strings.ToUpper(strings.ReplaceAll(text, " ", "")))
}

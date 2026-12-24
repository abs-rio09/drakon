package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/totp"
)

var testTOTPKey = []byte(strings.Repeat("k", totp.KeyBytes))

// turnOnTwoStep runs the setup on c and returns the app secret and the
// backup codes.
func turnOnTwoStep(t *testing.T, c *adminClient, clock *testClock) ([]byte, []string) {
	t.Helper()
	status, body := c.do("POST", "/api/admin/two-step/setup", nil)
	if status != 200 || !strings.HasPrefix(fmt.Sprint(body["qr"]), "data:image/png;base64,") ||
		!strings.HasPrefix(fmt.Sprint(body["uri"]), "otpauth://totp/DRAKON:") {
		t.Fatalf("setup: %d %v", status, body)
	}
	secret, err := totp.ParseSecretText(fmt.Sprint(body["secret"]))
	if err != nil {
		t.Fatal(err)
	}
	// A wrong code does not turn it on.
	if status, body := c.do("POST", "/api/admin/two-step/enable", map[string]any{"code": "000000"}); status != 422 {
		t.Fatalf("enable with a wrong code: %d %v", status, body)
	}
	status, body = c.do("POST", "/api/admin/two-step/enable", map[string]any{"code": totp.Code(secret, clock.Now())})
	if status != 200 {
		t.Fatalf("enable: %d %v", status, body)
	}
	codes := []string{}
	for _, x := range list(body, "backupCodes") {
		codes = append(codes, x.(string))
	}
	if len(codes) != totp.BackupCount {
		t.Fatalf("backup codes: %v", codes)
	}
	clock.Add(totp.Period * time.Second) // the next code is a new one
	return secret, codes
}

func loginStepOne(t *testing.T, s *Server) *adminClient {
	t.Helper()
	c := newAdminClient(t, s)
	status, body := c.do("POST", "/api/admin/login", map[string]any{"email": ownerEmail, "password": ownerPassword})
	if status != 200 || body["needsCode"] != true || body["admin"] != nil || c.cookie == nil {
		t.Fatalf("password step: %d %v", status, body)
	}
	return c
}

func TestTwoStepLogin(t *testing.T) {
	s := newTestServer(t, false)
	clock := useClock(s, adminStart)
	allowManyLogins(t)
	c := loginOwner(t, s)
	other := newAdminClient(t, s)
	other.do("POST", "/api/admin/login", map[string]any{"email": ownerEmail, "password": ownerPassword})

	secret, backups := turnOnTwoStep(t, c, clock)
	// Turning it on logs out the other browser (it came in without a code).
	if status, _ := other.do("GET", "/api/admin/me", nil); status != http.StatusUnauthorized {
		t.Fatalf("other browser after turning on: %d", status)
	}
	if _, body := c.do("GET", "/api/admin/two-step", nil); fmt.Sprint(body["twoStep"].(map[string]any)["on"]) != "true" || body["available"] != true {
		t.Fatalf("state: %v", body)
	}
	if n := queryInt(t, "SELECT count(*) FROM admins WHERE totp_secret IS NOT NULL AND position($1::bytea in totp_secret) = 0", secret); n != 1 {
		t.Fatal("the secret is stored in plain form")
	}

	// The password alone opens nothing.
	p := loginStepOne(t, s)
	if status, _ := p.do("GET", "/api/admin/me", nil); status != http.StatusUnauthorized {
		t.Fatalf("half-logged-in /me: %d", status)
	}
	p = loginStepOne(t, s)
	// A wrong code: 422 and counted.
	if status, body := p.do("POST", "/api/admin/login/code", map[string]any{"code": "123456"}); status != 422 || errorCode(body) != "VALIDATION" {
		t.Fatalf("wrong code: %d %v", status, body)
	}
	if n := queryInt(t, "SELECT failed_attempts FROM admins"); n != 1 {
		t.Fatalf("failed_attempts = %d", n)
	}
	// The right one logs in with a new token.
	pending := p.cookie.Value
	code := totp.Code(secret, clock.Now())
	status, body := p.do("POST", "/api/admin/login/code", map[string]any{"code": code[:3] + " " + code[3:]})
	if status != 200 || body["admin"] == nil || p.cookie == nil || p.cookie.Value == pending {
		t.Fatalf("code: %d %v", status, body)
	}
	if status, _ := p.do("GET", "/api/admin/me", nil); status != 200 {
		t.Fatalf("/me after the code: %d", status)
	}
	if n := queryInt(t, "SELECT failed_attempts FROM admins"); n != 0 {
		t.Fatalf("failed_attempts after login = %d", n)
	}
	// The same code never works twice.
	q := loginStepOne(t, s)
	if status, _ := q.do("POST", "/api/admin/login/code", map[string]any{"code": code}); status != 422 {
		t.Fatalf("a used code worked again: %d", status)
	}
	// A backup code works once.
	if status, _ := q.do("POST", "/api/admin/login/code", map[string]any{"code": strings.ToUpper(backups[0])}); status != 200 {
		t.Fatalf("backup code: %d", status)
	}
	r := loginStepOne(t, s)
	if status, _ := r.do("POST", "/api/admin/login/code", map[string]any{"code": backups[0]}); status != 422 {
		t.Fatalf("a used backup code worked again: %d", status)
	}
	// After 5 minutes the half-login is gone.
	clock.Add(6 * time.Minute)
	if status, body := r.do("POST", "/api/admin/login/code", map[string]any{"code": totp.Code(secret, clock.Now())}); status != 401 || errorCode(body) != "LOGIN_AGAIN" {
		t.Fatalf("late code: %d %v", status, body)
	}
	// No cookie at all.
	if status, body := newAdminClient(t, s).do("POST", "/api/admin/login/code", map[string]any{"code": "123456"}); status != 401 || errorCode(body) != "LOGIN_AGAIN" {
		t.Fatalf("no cookie: %d %v", status, body)
	}

	want := []string{"CODE_WRONG ", "BACKUP_CODE_USED ", "CODE_WRONG ", "LOGIN ", "CODE_WRONG "}
	_, body = p.do("GET", "/api/admin/security", nil)
	if got := kinds(body)[:5]; fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("login history = %v, want %v", got, want)
	}
}

// A backup code with exactly 6 digits was once taken for an app code and
// refused. Codes are random, so this test uses fixed ones.
func TestBackupCodeWithSixDigits(t *testing.T) {
	s := newTestServer(t, false)
	clock := useClock(s, adminStart)
	allowManyLogins(t)
	turnOnTwoStep(t, loginOwner(t, s), clock)
	const forLogin, forOff = "k7m2p-94x35", "234ab-c567d"
	for _, code := range []string{forLogin, forOff} {
		if n := len(totp.CleanCode(code)); n != totp.Digits {
			t.Fatalf("%s has %d digits, the test needs %d", code, n, totp.Digits)
		}
		exec(t, "INSERT INTO admin_backup_codes (admin_id, code_hash, created_at) SELECT id, $1, $2 FROM admins", totp.HashBackup(code), clock.Now())
	}

	c := loginStepOne(t, s)
	if status, body := c.do("POST", "/api/admin/login/code", map[string]any{"code": forLogin}); status != 200 {
		t.Fatalf("login with a backup code: %d %v", status, body)
	}
	// It still works only once.
	if status, _ := loginStepOne(t, s).do("POST", "/api/admin/login/code", map[string]any{"code": forLogin}); status != 422 {
		t.Fatalf("a used backup code worked again: %d", status)
	}
	// Turning 2-step login off takes a backup code too.
	if status, body := c.do("POST", "/api/admin/two-step/disable", map[string]any{"code": forOff}); status != 200 {
		t.Fatalf("off with a backup code: %d %v", status, body)
	}
}

func TestTwoStepWrongCodesLockLikePasswords(t *testing.T) {
	s := newTestServer(t, false)
	clock := useClock(s, adminStart)
	allowManyLogins(t)
	c := loginOwner(t, s)
	secret, _ := turnOnTwoStep(t, c, clock)
	p := loginStepOne(t, s)
	for i := 0; i < 5; i++ { // login_max_failures = 5
		p.do("POST", "/api/admin/login/code", map[string]any{"code": "000000"})
	}
	// Paused: the half-login is gone and a new password step is refused.
	if status, _ := p.do("POST", "/api/admin/login/code", map[string]any{"code": totp.Code(secret, clock.Now())}); status != 401 {
		t.Fatalf("code after lockout: %d", status)
	}
	if status, _ := newAdminClient(t, s).do("POST", "/api/admin/login", map[string]any{"email": ownerEmail, "password": ownerPassword}); status != 401 {
		t.Fatalf("password during lockout: %d", status)
	}
}

func TestTwoStepOffAndBackupRenewal(t *testing.T) {
	s := newTestServer(t, false)
	clock := useClock(s, adminStart)
	c := loginOwner(t, s)
	secret, old := turnOnTwoStep(t, c, clock)

	status, body := c.do("POST", "/api/admin/two-step/backup-codes", nil)
	if status != 200 || len(list(body, "backupCodes")) != totp.BackupCount {
		t.Fatalf("renew: %d %v", status, body)
	}
	if n := queryInt(t, "SELECT count(*) FROM admin_backup_codes WHERE code_hash = $1", totp.HashBackup(old[0])); n != 0 {
		t.Fatal("an old backup code is still there")
	}
	// Turning off needs a code.
	if status, _ := c.do("POST", "/api/admin/two-step/disable", map[string]any{"code": "000000"}); status != 422 {
		t.Fatalf("off with a wrong code: %d", status)
	}
	status, body = c.do("POST", "/api/admin/two-step/disable", map[string]any{"code": totp.Code(secret, clock.Now())})
	if status != 200 || fmt.Sprint(body["twoStep"].(map[string]any)["on"]) != "false" {
		t.Fatalf("off: %d %v", status, body)
	}
	if n := queryInt(t, "SELECT count(*) FROM admin_backup_codes"); n != 0 {
		t.Fatalf("backup codes left after off: %d", n)
	}
	// Plain password login again.
	if status, body := newAdminClient(t, s).do("POST", "/api/admin/login", map[string]any{"email": ownerEmail, "password": ownerPassword}); status != 200 || body["admin"] == nil {
		t.Fatalf("login after off: %d %v", status, body)
	}
}

func TestTwoStepNeedsTheKey(t *testing.T) {
	s := newTestServer(t, false)
	s.opts.TOTPKey = nil
	c := loginOwner(t, s)
	if _, body := c.do("GET", "/api/admin/two-step", nil); body["available"] != false {
		t.Fatalf("available without a key: %v", body)
	}
	if status, body := c.do("POST", "/api/admin/two-step/setup", nil); status != 503 || errorCode(body) != "TWO_STEP_KEY" {
		t.Fatalf("setup without a key: %d %v", status, body)
	}
}

func TestResetTwoStepFromTheCommandLine(t *testing.T) {
	s := newTestServer(t, false)
	clock := useClock(s, adminStart)
	c := loginOwner(t, s)
	turnOnTwoStep(t, c, clock)
	if err := auth.ResetTwoStep(context.Background(), testDB.Pool, ownerEmail, clock.Now()); err != nil {
		t.Fatal(err)
	}
	// Every browser is logged out, and the password alone works again.
	if status, _ := c.do("GET", "/api/admin/me", nil); status != http.StatusUnauthorized {
		t.Fatalf("old session after reset: %d", status)
	}
	if status, body := newAdminClient(t, s).do("POST", "/api/admin/login", map[string]any{"email": ownerEmail, "password": ownerPassword}); status != 200 || body["admin"] == nil {
		t.Fatalf("login after reset: %d %v", status, body)
	}
	if err := auth.ResetTwoStep(context.Background(), testDB.Pool, "nobody@drakon.test", clock.Now()); err == nil {
		t.Fatal("reset for an unknown email worked")
	}
}

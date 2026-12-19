package httpapi

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/abs-rio09/drakon/api/internal/customers"
)

// fakeGoogle is a stand-in for Google's token endpoint. It hands out an ID
// token for the code "good-code", only with the right client secret and
// the PKCE verifier that matches the challenge from the start redirect.
type fakeGoogle struct {
	t      *testing.T
	srv    *httptest.Server
	mu     sync.Mutex
	claims map[string]any // the next ID token's claims; "nonce" is filled in
	// set by the test from the start redirect:
	challenge, nonce string
}

const testClientID = "test-client.apps.googleusercontent.com"

func newFakeGoogle(t *testing.T) *fakeGoogle {
	f := &fakeGoogle{t: t}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.ParseForm()
		f.mu.Lock()
		defer f.mu.Unlock()
		sum := sha256.Sum256([]byte(r.Form.Get("code_verifier")))
		switch {
		case r.Form.Get("client_secret") != "test-secret",
			r.Form.Get("code") != "good-code",
			r.Form.Get("grant_type") != "authorization_code",
			base64.RawURLEncoding.EncodeToString(sum[:]) != f.challenge:
			w.WriteHeader(http.StatusBadRequest)
			w.Write([]byte(`{"error":"invalid_grant"}`))
			return
		}
		claims := map[string]any{"nonce": f.nonce}
		for k, v := range f.claims {
			claims[k] = v
		}
		payload, _ := json.Marshal(claims)
		idToken := "eyJhbGciOiJSUzI1NiJ9." + base64.RawURLEncoding.EncodeToString(payload) + ".sig"
		json.NewEncoder(w).Encode(map[string]string{"id_token": idToken, "token_type": "Bearer"})
	}))
	t.Cleanup(f.srv.Close)
	return f
}

func (f *fakeGoogle) person(sub, email, name string, now time.Time) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.claims = map[string]any{
		"iss": "https://accounts.google.com", "aud": testClientID, "exp": now.Add(time.Hour).Unix(),
		"sub": sub, "email": email, "email_verified": true, "name": name,
	}
}

func (f *fakeGoogle) set(key string, v any) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.claims[key] = v
}

func newGoogleServer(t *testing.T) (*Server, *fakeGoogle) {
	t.Helper()
	return withGoogle(t, newTestServer(t, false))
}

// withGoogle turns on Google sign-in (the fake one) for a test server.
func withGoogle(t *testing.T, s *Server) (*Server, *fakeGoogle) {
	t.Helper()
	useClock(s, adminStart)
	f := newFakeGoogle(t)
	s.opts.Google = &customers.Google{
		ClientID: testClientID, ClientSecret: "test-secret",
		RedirectURL: "http://localhost:5173/api/auth/google/callback",
		AuthURL:     "https://accounts.example/auth", TokenURL: f.srv.URL,
	}
	return s, f
}

// raw sends one request with the given cookies and returns the recorder.
func raw(s *Server, method, target string, cookies []*http.Cookie, origin string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, target, nil)
	for _, c := range cookies {
		req.AddCookie(c)
	}
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	rec := httptest.NewRecorder()
	s.Handler().ServeHTTP(rec, req)
	return rec
}

func cookieNamed(rec *httptest.ResponseRecorder, name string) *http.Cookie {
	for _, c := range rec.Result().Cookies() {
		if c.Name == name {
			return c
		}
	}
	return nil
}

// startSignin runs /start and remembers the challenge and nonce for the
// fake Google. It returns the flow cookie and the state.
func startSignin(t *testing.T, s *Server, f *fakeGoogle, next string) (*http.Cookie, string) {
	t.Helper()
	rec := raw(s, "GET", "/api/auth/google/start?next="+url.QueryEscape(next), nil, "")
	if rec.Code != http.StatusSeeOther {
		t.Fatalf("start: %d %s", rec.Code, rec.Body.String())
	}
	loc, _ := url.Parse(rec.Header().Get("Location"))
	q := loc.Query()
	if loc.Host != "accounts.example" || q.Get("client_id") != testClientID || q.Get("scope") != "openid email profile" ||
		q.Get("code_challenge_method") != "S256" || q.Get("redirect_uri") != "http://localhost:5173/api/auth/google/callback" {
		t.Fatalf("start redirect: %s", loc)
	}
	flow := cookieNamed(rec, signinCookie)
	if flow == nil || !flow.HttpOnly || !flow.Secure || flow.Path != signinCookiePath || flow.SameSite != http.SameSiteLaxMode {
		t.Fatalf("flow cookie: %+v", flow)
	}
	f.mu.Lock()
	f.challenge, f.nonce = q.Get("code_challenge"), q.Get("nonce")
	f.mu.Unlock()
	return flow, q.Get("state")
}

// signIn runs the whole Google sign-in and returns where it ended and the
// customer cookie (nil when it failed).
func signIn(t *testing.T, s *Server, f *fakeGoogle, next string) (string, *http.Cookie) {
	t.Helper()
	flow, state := startSignin(t, s, f, next)
	rec := raw(s, "GET", "/api/auth/google/callback?code=good-code&state="+url.QueryEscape(state), []*http.Cookie{flow}, "")
	if rec.Code != http.StatusSeeOther {
		t.Fatalf("callback: %d %s", rec.Code, rec.Body.String())
	}
	return rec.Header().Get("Location"), cookieNamed(rec, customerCookie)
}

func me(t *testing.T, s *Server, c *http.Cookie) map[string]any {
	t.Helper()
	var cookies []*http.Cookie
	if c != nil {
		cookies = []*http.Cookie{c}
	}
	rec := raw(s, "GET", "/api/me", cookies, "")
	if rec.Code != 200 || rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("me: %d %s", rec.Code, rec.Body.String())
	}
	var out map[string]any
	json.Unmarshal(rec.Body.Bytes(), &out)
	return out
}

func TestCustomerSigninOff(t *testing.T) {
	s := newTestServer(t, false) // no GOOGLE_* settings
	if out := me(t, s, nil); out["customer"] != nil || out["signinOn"] != false {
		t.Fatalf("me: %v", out)
	}
	rec := raw(s, "GET", "/api/auth/google/start", nil, "")
	if rec.Code != http.StatusSeeOther || rec.Header().Get("Location") != "/signin?error=off" {
		t.Fatalf("start when off: %d %s", rec.Code, rec.Header().Get("Location"))
	}
}

func TestCustomerGoogleSignin(t *testing.T) {
	s, f := newGoogleServer(t)
	f.person("google-sub-1", "Rahim@Example.com", "Rahim Uddin", adminStart)

	where, c := signIn(t, s, f, "/product/dragon-flame")
	if where != "/product/dragon-flame" || c == nil {
		t.Fatalf("sign-in ended at %q, cookie %v", where, c)
	}
	if !c.HttpOnly || !c.Secure || c.Path != "/api" || c.SameSite != http.SameSiteLaxMode {
		t.Fatalf("customer cookie: %+v", c)
	}
	if c.MaxAge != 30*24*3600 { // customer_session_days = 30
		t.Fatalf("cookie lasts %d s", c.MaxAge)
	}
	out := me(t, s, c)
	got, _ := out["customer"].(map[string]any)
	if got["email"] != "rahim@example.com" || got["name"] != "Rahim Uddin" || out["signinOn"] != true {
		t.Fatalf("me: %v", out)
	}
	if _, hasID := got["id"]; hasID {
		t.Fatal("the database id must not be sent to the browser")
	}

	// Signing in again with the same Google account (new Gmail address):
	// the same account, email updated, the name the customer has kept.
	f.person("google-sub-1", "rahim.new@example.com", "Other Name", adminStart)
	_, c2 := signIn(t, s, f, "/")
	var n int
	var email, name string
	testDB.Pool.QueryRow(context.Background(), `SELECT count(*), max(email), max(name) FROM customers`).Scan(&n, &email, &name)
	if n != 1 || email != "rahim.new@example.com" || name != "Rahim Uddin" {
		t.Fatalf("customers: %d %q %q", n, email, name)
	}
	var sessions int
	testDB.Pool.QueryRow(context.Background(), `SELECT count(*) FROM customer_sessions`).Scan(&sessions)
	if sessions != 2 {
		t.Fatalf("%d sessions, want one per browser (2)", sessions)
	}

	// Sign out needs our own site's Origin (CSRF guard).
	if rec := raw(s, "POST", "/api/me/signout", []*http.Cookie{c2}, "https://evil.example"); rec.Code != http.StatusForbidden {
		t.Fatalf("signout from another site: %d", rec.Code)
	}
	rec := raw(s, "POST", "/api/me/signout", []*http.Cookie{c2}, testOrigin)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("signout: %d %s", rec.Code, rec.Body.String())
	}
	if gone := cookieNamed(rec, customerCookie); gone == nil || gone.MaxAge >= 0 {
		t.Fatalf("signout must clear the cookie: %+v", gone)
	}
	if out := me(t, s, c2); out["customer"] != nil {
		t.Fatalf("after signout: %v", out)
	}
	// The other browser is still signed in.
	if out := me(t, s, c); out["customer"] == nil {
		t.Fatal("signing out one browser must not sign out the other")
	}

	// A session ends after customer_session_days.
	useClock(s, adminStart.Add(31*24*time.Hour))
	if out := me(t, s, c); out["customer"] != nil {
		t.Fatalf("expired session still works: %v", out)
	}
}

func TestCustomerSigninRefusals(t *testing.T) {
	s, f := newGoogleServer(t)
	failsWith := func(t *testing.T, want string, rec *httptest.ResponseRecorder) {
		t.Helper()
		if rec.Code != http.StatusSeeOther || rec.Header().Get("Location") != "/signin?error="+want {
			t.Fatalf("want /signin?error=%s, got %d %q", want, rec.Code, rec.Header().Get("Location"))
		}
		if cookieNamed(rec, customerCookie) != nil {
			t.Fatal("a failed sign-in must not set a session cookie")
		}
	}
	callback := func(code, state string, cookies ...*http.Cookie) *httptest.ResponseRecorder {
		return raw(s, "GET", "/api/auth/google/callback?code="+code+"&state="+url.QueryEscape(state), cookies, "")
	}

	t.Run("no flow cookie", func(t *testing.T) {
		f.person("sub-a", "a@example.com", "A", adminStart)
		_, state := startSignin(t, s, f, "/")
		failsWith(t, "expired", callback("good-code", state))
	})
	t.Run("wrong state (sign-in started by another site)", func(t *testing.T) {
		flow, _ := startSignin(t, s, f, "/")
		failsWith(t, "expired", callback("good-code", "not-the-state", flow))
	})
	t.Run("visitor pressed Cancel at Google", func(t *testing.T) {
		flow, state := startSignin(t, s, f, "/")
		failsWith(t, "cancelled", raw(s, "GET", "/api/auth/google/callback?error=access_denied&state="+state, []*http.Cookie{flow}, ""))
	})
	t.Run("Google refuses the code", func(t *testing.T) {
		flow, state := startSignin(t, s, f, "/")
		failsWith(t, "google", callback("bad-code", state, flow))
	})
	t.Run("token for another app", func(t *testing.T) {
		f.person("sub-a", "a@example.com", "A", adminStart)
		f.set("aud", "someone-else.apps.googleusercontent.com")
		flow, state := startSignin(t, s, f, "/")
		failsWith(t, "google", callback("good-code", state, flow))
	})
	t.Run("wrong nonce", func(t *testing.T) {
		f.person("sub-a", "a@example.com", "A", adminStart)
		flow, state := startSignin(t, s, f, "/")
		f.mu.Lock()
		f.nonce = "replayed"
		f.mu.Unlock()
		failsWith(t, "google", callback("good-code", state, flow))
	})
	t.Run("expired token", func(t *testing.T) {
		f.person("sub-a", "a@example.com", "A", adminStart)
		f.set("exp", adminStart.Add(-time.Minute).Unix())
		flow, state := startSignin(t, s, f, "/")
		failsWith(t, "google", callback("good-code", state, flow))
	})
	t.Run("email not checked by Google", func(t *testing.T) {
		f.person("sub-a", "a@example.com", "A", adminStart)
		f.set("email_verified", false)
		flow, state := startSignin(t, s, f, "/")
		failsWith(t, "email", callback("good-code", state, flow))
	})
	t.Run("closed account", func(t *testing.T) {
		exec(t, `INSERT INTO customers (google_sub, email, closed_at) VALUES ('sub-closed', 'closed@example.com', now())`)
		f.person("sub-closed", "closed@example.com", "C", adminStart)
		flow, state := startSignin(t, s, f, "/")
		failsWith(t, "closed", callback("good-code", state, flow))
	})
	t.Run("email of another Google account", func(t *testing.T) {
		exec(t, `INSERT INTO customers (google_sub, email) VALUES ('sub-owner', 'shared@example.com')`)
		f.person("sub-other", "shared@example.com", "X", adminStart)
		flow, state := startSignin(t, s, f, "/")
		failsWith(t, "taken", callback("good-code", state, flow))
	})
	var n int
	testDB.Pool.QueryRow(context.Background(), `SELECT count(*) FROM customer_sessions`).Scan(&n)
	if n != 0 {
		t.Fatalf("%d sessions after only failed sign-ins", n)
	}
}

func TestCustomerSigninIsRateLimited(t *testing.T) {
	s, _ := newGoogleServer(t)
	exec(t, `UPDATE settings SET value = '2' WHERE key = 'rate_signin_tries'`)
	for i := range 3 {
		rec := raw(s, "GET", "/api/auth/google/start", nil, "")
		if want := map[bool]int{true: http.StatusTooManyRequests, false: http.StatusSeeOther}[i == 2]; rec.Code != want {
			t.Fatalf("try %d: %d, want %d", i+1, rec.Code, want)
		}
	}
}

func TestSigninNextStaysOnTheSite(t *testing.T) {
	for in, want := range map[string]string{
		"":                             "/",
		"/product/a?x=1":               "/product/a?x=1",
		"//evil.example":               "/",
		"/\\evil.example":              "/",
		"https://evil.example/x":       "/",
		"/api/me/signout":              "/",
		"/admin":                       "/",
		"product/a":                    "/",
		"/" + strings.Repeat("a", 400): "/",
	} {
		if got := customers.SafeNext(in); got != want {
			t.Errorf("SafeNext(%q) = %q, want %q", in, got, want)
		}
	}
}

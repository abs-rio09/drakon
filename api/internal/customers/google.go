package customers

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Google's sign-in addresses (OpenID Connect, "server flow"). Tests point
// Google.AuthURL / TokenURL at a fake server instead.
const (
	GoogleAuthURL  = "https://accounts.google.com/o/oauth2/v2/auth"
	GoogleTokenURL = "https://oauth2.googleapis.com/token"
)

// Google is the "Sign in with Google" client. ClientSecret comes from the
// environment (Render), never from the repo.
type Google struct {
	ClientID     string
	ClientSecret string
	RedirectURL  string // https://<site>/api/auth/google/callback, exactly as in Google Cloud
	AuthURL      string
	TokenURL     string
	HTTP         *http.Client
}

// Flow is what one sign-in attempt must remember between "start" and
// "callback". It lives in a short HttpOnly cookie in the visitor's browser:
//   - State proves that the callback answers a sign-in THIS browser started
//     (a strange site cannot sign someone in to its own account).
//   - Verifier is the PKCE secret: a stolen code is useless without it.
//   - Nonce must come back inside the ID token (no replayed tokens).
//   - Next is the page to return to.
type Flow struct {
	State    string `json:"s"`
	Verifier string `json:"v"`
	Nonce    string `json:"n"`
	Next     string `json:"x"`
}

func randomText(n int) string {
	b := make([]byte, n)
	rand.Read(b) // crypto/rand never fails on supported systems
	return base64.RawURLEncoding.EncodeToString(b)
}

// NewFlow starts a sign-in that returns to next (a page of this site).
func NewFlow(next string) Flow {
	return Flow{State: randomText(24), Verifier: randomText(48), Nonce: randomText(24), Next: SafeNext(next)}
}

// SafeNext keeps only a page of this site ("/product/x"), so the sign-in
// can never send someone on to another website.
func SafeNext(next string) string {
	if !strings.HasPrefix(next, "/") || strings.HasPrefix(next, "//") || strings.HasPrefix(next, "/\\") ||
		strings.HasPrefix(next, "/api") || strings.HasPrefix(next, "/admin") || len(next) > 300 {
		return "/"
	}
	if u, err := url.Parse(next); err != nil || u.Host != "" || u.Scheme != "" {
		return "/"
	}
	return next
}

// Encode / DecodeFlow: the cookie value (base64 JSON, no secrets of ours).
func (f Flow) Encode() string {
	b, _ := json.Marshal(f)
	return base64.RawURLEncoding.EncodeToString(b)
}

func DecodeFlow(s string) (Flow, error) {
	b, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return Flow{}, err
	}
	var f Flow
	if err := json.Unmarshal(b, &f); err != nil {
		return Flow{}, err
	}
	if f.State == "" || f.Verifier == "" || f.Nonce == "" {
		return Flow{}, errors.New("incomplete sign-in flow")
	}
	f.Next = SafeNext(f.Next)
	return f, nil
}

// AuthCodeURL is Google's sign-in page for this flow. Only the basic
// scopes (openid email profile): Google does not need to review the app.
func (g Google) AuthCodeURL(f Flow) string {
	sum := sha256.Sum256([]byte(f.Verifier))
	v := url.Values{
		"client_id":             {g.ClientID},
		"redirect_uri":          {g.RedirectURL},
		"response_type":         {"code"},
		"scope":                 {"openid email profile"},
		"state":                 {f.State},
		"nonce":                 {f.Nonce},
		"code_challenge":        {base64.RawURLEncoding.EncodeToString(sum[:])},
		"code_challenge_method": {"S256"},
		"prompt":                {"select_account"},
	}
	return g.AuthURL + "?" + v.Encode()
}

// Profile is what we keep from Google's answer.
type Profile struct {
	Sub   string
	Email string
	Name  string
}

// ErrGoogle: Google refused the code, or its answer was not what we expect.
// The visitor just tries again; the details go to the server log.
var ErrGoogle = errors.New("google sign-in failed")

// Exchange swaps the one-time code for an ID token and checks it.
//
// The token comes straight from Google over HTTPS, in answer to a request
// signed with our client secret, so Google's docs say its signature need
// not be checked again ("Obtain user information from the ID token").
// We still check who it is for (aud), who made it (iss), that it is fresh
// (exp), that it belongs to this sign-in (nonce) and that Google has
// checked the email (email_verified).
func (g Google) Exchange(ctx context.Context, code string, f Flow, now time.Time) (Profile, error) {
	form := url.Values{
		"code":          {code},
		"client_id":     {g.ClientID},
		"client_secret": {g.ClientSecret},
		"redirect_uri":  {g.RedirectURL},
		"grant_type":    {"authorization_code"},
		"code_verifier": {f.Verifier},
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.TokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return Profile{}, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	client := g.HTTP
	if client == nil {
		client = http.DefaultClient
	}
	res, err := client.Do(req)
	if err != nil {
		return Profile{}, fmt.Errorf("%w: %v", ErrGoogle, err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	if err != nil {
		return Profile{}, fmt.Errorf("%w: %v", ErrGoogle, err)
	}
	if res.StatusCode != http.StatusOK {
		// Google's error JSON names the problem (e.g. "invalid_grant"),
		// never a secret. Keep only a short piece for the log.
		return Profile{}, fmt.Errorf("%w: token endpoint said %d %.200s", ErrGoogle, res.StatusCode, body)
	}
	var tok struct {
		IDToken string `json:"id_token"`
	}
	if err := json.Unmarshal(body, &tok); err != nil || tok.IDToken == "" {
		return Profile{}, fmt.Errorf("%w: no id_token in the answer", ErrGoogle)
	}
	return g.checkIDToken(tok.IDToken, f.Nonce, now)
}

// idClaims: the parts of a Google ID token we read. email_verified is a
// boolean in today's tokens, but Google's own docs show it as "true", so
// both are accepted.
type idClaims struct {
	Iss           string          `json:"iss"`
	Aud           string          `json:"aud"`
	Exp           int64           `json:"exp"`
	Sub           string          `json:"sub"`
	Email         string          `json:"email"`
	EmailVerified json.RawMessage `json:"email_verified"`
	Name          string          `json:"name"`
	Nonce         string          `json:"nonce"`
}

func (g Google) checkIDToken(idToken, nonce string, now time.Time) (Profile, error) {
	parts := strings.Split(idToken, ".")
	if len(parts) != 3 {
		return Profile{}, fmt.Errorf("%w: the ID token is not a JWT", ErrGoogle)
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return Profile{}, fmt.Errorf("%w: bad ID token payload", ErrGoogle)
	}
	var c idClaims
	if err := json.Unmarshal(payload, &c); err != nil {
		return Profile{}, fmt.Errorf("%w: bad ID token JSON", ErrGoogle)
	}
	verified := string(c.EmailVerified) == "true" || string(c.EmailVerified) == `"true"`
	switch {
	case c.Iss != "https://accounts.google.com" && c.Iss != "accounts.google.com":
		return Profile{}, fmt.Errorf("%w: wrong issuer %q", ErrGoogle, c.Iss)
	case c.Aud != g.ClientID:
		return Profile{}, fmt.Errorf("%w: the token is for another app", ErrGoogle)
	case c.Exp <= now.Unix():
		return Profile{}, fmt.Errorf("%w: the token has expired", ErrGoogle)
	case c.Nonce != nonce:
		return Profile{}, fmt.Errorf("%w: the nonce does not match", ErrGoogle)
	case c.Sub == "":
		return Profile{}, fmt.Errorf("%w: no sub", ErrGoogle)
	case c.Email == "" || !verified:
		return Profile{}, ErrEmailNotVerified
	}
	return Profile{Sub: c.Sub, Email: c.Email, Name: c.Name}, nil
}

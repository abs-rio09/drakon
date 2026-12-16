package httpapi

import (
	"errors"
	"net/http"
	"net/url"
	"slices"

	"github.com/abs-rio09/drakon/api/internal/customers"
)

// customerCookie holds a customer's session token. Path=/api: only API
// calls carry it, and JavaScript cannot read it (HttpOnly).
const customerCookie = "drakon_customer"

// signinCookie remembers one Google sign-in between start and callback
// (customers.Flow). Path=/api/auth/google, gone after 10 minutes.
const (
	signinCookie     = "drakon_signin"
	signinCookiePath = "/api/auth/google"
	signinMaxAge     = 600
)

// signinPage is where a failed sign-in lands, with ?error=<code>.
const signinPage = "/signin"

func (s *Server) customerRoutes(mux *http.ServeMux) {
	// Rate limited per IP (rate_signin_* settings). Both are top-level
	// page visits (the browser goes to Google and back), so they answer
	// with redirects, not JSON.
	mux.HandleFunc("GET /api/auth/google/start", s.wrap(s.limited("signin", signinLimit, s.handleGoogleStart)))
	mux.HandleFunc("GET /api/auth/google/callback", s.wrap(s.limited("signin", signinLimit, s.handleGoogleCallback)))
	mux.HandleFunc("GET /api/me", s.wrap(s.handleMe))
	mux.HandleFunc("POST /api/me/signout", s.wrap(s.handleSignOut))
}

// signinFailed sends the browser to the sign-in page with a short reason
// the page turns into a sentence.
func signinFailed(w http.ResponseWriter, r *http.Request, code string) error {
	http.Redirect(w, r, signinPage+"?error="+url.QueryEscape(code), http.StatusSeeOther)
	return nil
}

// GET /api/auth/google/start?next=/product/x -> 303 to Google's sign-in.
func (s *Server) handleGoogleStart(w http.ResponseWriter, r *http.Request) error {
	w.Header().Set("Cache-Control", "no-store")
	g := s.opts.Google
	if g == nil {
		return signinFailed(w, r, "off") // GOOGLE_CLIENT_ID etc. not set
	}
	flow := customers.NewFlow(r.URL.Query().Get("next"))
	http.SetCookie(w, &http.Cookie{
		Name: signinCookie, Value: flow.Encode(), Path: signinCookiePath, MaxAge: signinMaxAge,
		HttpOnly: true, Secure: s.opts.CookieSecure,
		// Lax: the browser sends it when Google sends the visitor back
		// (a top-level GET), but not with other sites' requests.
		SameSite: http.SameSiteLaxMode,
	})
	http.Redirect(w, r, g.AuthCodeURL(flow), http.StatusSeeOther)
	return nil
}

// GET /api/auth/google/callback?code=...&state=... (Google sends the
// browser here) -> sets the session cookie, 303 to the page it came from.
func (s *Server) handleGoogleCallback(w http.ResponseWriter, r *http.Request) error {
	w.Header().Set("Cache-Control", "no-store")
	g := s.opts.Google
	if g == nil {
		return signinFailed(w, r, "off")
	}
	// The flow cookie is used once: drop it whatever happens next.
	c, cookieErr := r.Cookie(signinCookie)
	http.SetCookie(w, &http.Cookie{
		Name: signinCookie, Value: "", Path: signinCookiePath, MaxAge: -1,
		HttpOnly: true, Secure: s.opts.CookieSecure, SameSite: http.SameSiteLaxMode,
	})
	q := r.URL.Query()
	if q.Get("error") != "" {
		return signinFailed(w, r, "cancelled") // e.g. the visitor pressed Cancel at Google
	}
	if cookieErr != nil {
		return signinFailed(w, r, "expired") // more than 10 minutes, or another browser
	}
	flow, err := customers.DecodeFlow(c.Value)
	if err != nil || q.Get("state") == "" || q.Get("state") != flow.State || q.Get("code") == "" {
		return signinFailed(w, r, "expired")
	}
	profile, err := g.Exchange(r.Context(), q.Get("code"), flow, s.now())
	if errors.Is(err, customers.ErrEmailNotVerified) {
		return signinFailed(w, r, "email")
	}
	if err != nil {
		s.log.Warn("google sign-in failed", "err", err)
		return signinFailed(w, r, "google")
	}
	sess, err := customers.SignIn(r.Context(), s.pool, profile, s.now())
	switch {
	case errors.Is(err, customers.ErrClosed):
		return signinFailed(w, r, "closed")
	case errors.Is(err, customers.ErrEmailTaken):
		return signinFailed(w, r, "taken")
	case errors.Is(err, customers.ErrEmailNotVerified):
		return signinFailed(w, r, "email")
	case err != nil:
		return err
	}
	http.SetCookie(w, &http.Cookie{
		Name: customerCookie, Value: sess.Token, Path: "/api",
		Expires: sess.ExpiresAt, MaxAge: int(sess.ExpiresAt.Sub(s.now()).Seconds()),
		HttpOnly: true, Secure: s.opts.CookieSecure, SameSite: http.SameSiteLaxMode,
	})
	http.Redirect(w, r, flow.Next, http.StatusSeeOther)
	return nil
}

func (s *Server) clearCustomerCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name: customerCookie, Value: "", Path: "/api", MaxAge: -1,
		HttpOnly: true, Secure: s.opts.CookieSecure, SameSite: http.SameSiteLaxMode,
	})
}

func customerToken(r *http.Request) string {
	c, err := r.Cookie(customerCookie)
	if err != nil {
		return ""
	}
	return c.Value
}

// currentCustomer: the signed-in customer, or nil for a guest. A dead
// cookie is dropped.
func (s *Server) currentCustomer(w http.ResponseWriter, r *http.Request) (*customers.Customer, error) {
	token := customerToken(r)
	if token == "" {
		return nil, nil
	}
	c, err := customers.Authenticate(r.Context(), s.q, token, s.now())
	if errors.Is(err, customers.ErrNoSession) {
		s.clearCustomerCookie(w)
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &c, nil
}

// GET /api/me -> {"customer": {email, name}} or {"customer": null}.
// Always 200: a guest is not an error. signinOn tells the website whether
// to show the "Sign in with Google" button at all.
func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) error {
	w.Header().Set("Cache-Control", "no-store")
	c, err := s.currentCustomer(w, r)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"customer": c, "signinOn": s.opts.Google != nil})
	return nil
}

// POST /api/me/signout -> 204, the session is gone.
// Like admin changes, it must come from our own site (Origin header).
func (s *Server) handleSignOut(w http.ResponseWriter, r *http.Request) error {
	if !slices.Contains(s.opts.AllowedOrigins, r.Header.Get("Origin")) {
		return errorf(http.StatusForbidden, "BAD_ORIGIN", "This request did not come from the DRAKON site.")
	}
	if err := customers.SignOut(r.Context(), s.q, customerToken(r)); err != nil {
		return err
	}
	s.clearCustomerCookie(w)
	w.WriteHeader(http.StatusNoContent)
	return nil
}

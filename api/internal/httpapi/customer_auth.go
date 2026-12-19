package httpapi

import (
	"errors"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/abs-rio09/drakon/api/internal/customers"
	"github.com/abs-rio09/drakon/api/internal/db"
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
	mux.HandleFunc("POST /api/me/hearts", s.wrap(s.handleMyHearts))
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

type heart struct {
	Slug   string `json:"slug"`
	Name   string `json:"name"`
	Status string `json:"status"`
	Thumb  string `json:"thumb"`
}

// POST /api/me/hearts {"visitorKey": "..."} -> {"hearts": [...]}
// The website calls it once per page load while a customer is signed in.
// First the hearts this browser gave as a guest move to the account (so
// they follow the customer to other devices), then it answers every heart
// of the account, newest first. visitorKey may be empty (storage off): then
// it only answers the list. Not rate limited: it needs a live session and
// does nothing new when called twice.
func (s *Server) handleMyHearts(w http.ResponseWriter, r *http.Request) error {
	w.Header().Set("Cache-Control", "no-store")
	// It changes rows, so like sign out it must come from our own site.
	if !slices.Contains(s.opts.AllowedOrigins, r.Header.Get("Origin")) {
		return errorf(http.StatusForbidden, "BAD_ORIGIN", "This request did not come from the DRAKON site.")
	}
	var in struct {
		VisitorKey string `json:"visitorKey"`
	}
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	in.VisitorKey = strings.TrimSpace(in.VisitorKey)
	if in.VisitorKey != "" {
		if n := utf8.RuneCountInString(in.VisitorKey); n < minVisitorKeyRunes || n > maxVisitorKeyRunes || !visitorKeyRe.MatchString(in.VisitorKey) {
			return badRequest("BAD_VISITOR_KEY", "Please reload the page and try again.")
		}
	}
	c, err := s.currentCustomer(w, r)
	if err != nil {
		return err
	}
	if c == nil {
		return errorf(http.StatusUnauthorized, "SIGNED_OUT", "Please sign in again.")
	}

	hearts := []heart{}
	err = pgx.BeginFunc(r.Context(), s.pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		if in.VisitorKey != "" {
			// A guest heart for a product the account already has would
			// count this person twice: it goes, then the rest are linked.
			if err := q.DropGuestHeartsTheCustomerHas(r.Context(), db.DropGuestHeartsTheCustomerHasParams{
				VisitorKey: in.VisitorKey, CustomerID: &c.ID,
			}); err != nil {
				return err
			}
			if _, err := q.LinkGuestHearts(r.Context(), db.LinkGuestHeartsParams{
				VisitorKey: in.VisitorKey, CustomerID: &c.ID,
			}); err != nil {
				return err
			}
		}
		rows, err := q.ListCustomerHearts(r.Context(), &c.ID)
		if err != nil {
			return err
		}
		for _, row := range rows {
			hearts = append(hearts, heart{Slug: row.Slug, Name: row.Name, Status: row.Status, Thumb: row.Thumb})
		}
		return nil
	})
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"hearts": hearts})
	return nil
}

package httpapi

import (
	"errors"
	"net/http"
	"time"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/db"
)

// Admin security (admin plan A5): the logged-in devices, the login history,
// "log out other devices" and typing the password again before risky actions.

// loginEventsShown: the Security page lists the newest login events.
const loginEventsShown = 100

type sessionRow struct {
	ID         int64     `json:"id"`
	Current    bool      `json:"current"` // the browser asking
	CreatedAt  time.Time `json:"createdAt"`
	LastSeenAt time.Time `json:"lastSeenAt"`
	ExpiresAt  time.Time `json:"expiresAt"`
	IP         string    `json:"ip"`
	UserAgent  string    `json:"userAgent"`
}

type loginEventRow struct {
	At         time.Time `json:"at"`
	Kind       string    `json:"kind"`
	EmailTried string    `json:"emailTried"`
	IP         string    `json:"ip"`
	UserAgent  string    `json:"userAgent"`
}

// GET /api/admin/security
func (s *Server) handleAdminSecurity(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	now := s.now()
	sessions, err := s.q.ListAdminSessions(r.Context(), db.ListAdminSessionsParams{
		AdminID: admin.ID, Now: now, IdleCutoff: now.Add(-auth.SessionIdle),
	})
	if err != nil {
		return err
	}
	events, err := s.q.ListLoginEvents(r.Context(), loginEventsShown)
	if err != nil {
		return err
	}
	out := make([]sessionRow, 0, len(sessions))
	for _, x := range sessions {
		out = append(out, sessionRow{
			ID: x.ID, Current: x.ID == admin.SessionID, CreatedAt: x.CreatedAt, LastSeenAt: x.LastSeenAt,
			ExpiresAt: x.ExpiresAt, IP: x.Ip, UserAgent: x.UserAgent,
		})
	}
	logins := make([]loginEventRow, 0, len(events))
	for _, e := range events {
		logins = append(logins, loginEventRow{At: e.At, Kind: e.Kind, EmailTried: e.EmailTried, IP: e.Ip, UserAgent: e.UserAgent})
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"sessions": out, "logins": logins, "confirmedUntil": admin.ConfirmedUntil(now),
	})
	return nil
}

// GET /api/admin/confirm: is this session confirmed right now? The web asks
// before a plain download link (the CSV), which cannot show the password box.
func (s *Server) handleAdminConfirmStatus(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	writeJSON(w, http.StatusOK, map[string]any{"confirmedUntil": admin.ConfirmedUntil(s.now())})
	return nil
}

// POST /api/admin/confirm {password}: type the password again. Counted
// like the login (per IP), and a wrong one is in the login history.
func (s *Server) handleAdminConfirm(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	return s.limited("password", loginLimit, func(w http.ResponseWriter, r *http.Request) error {
		var in struct {
			Password string `json:"password"`
		}
		if err := decodeJSON(w, r, &in); err != nil {
			return err
		}
		if in.Password == "" {
			return formError(map[string]string{"password": "Enter your password."})
		}
		now := s.now()
		err := auth.ConfirmPassword(r.Context(), s.pool, admin, sessionToken(r), in.Password, now, s.client(r))
		if errors.Is(err, auth.ErrWrongPassword) {
			return formError(map[string]string{"password": "This is not your password."})
		}
		if err != nil {
			return err
		}
		until := now.Add(auth.ConfirmWindow)
		writeJSON(w, http.StatusOK, map[string]any{"confirmedUntil": until})
		return nil
	})(w, r)
}

// POST /api/admin/sessions/logout-others: every other browser must log in again.
func (s *Server) handleAdminLogoutOthers(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	if err := auth.LogoutOthers(r.Context(), s.pool, admin, sessionToken(r), s.now(), s.client(r)); err != nil {
		return err
	}
	return s.handleAdminSecurity(w, r, admin)
}

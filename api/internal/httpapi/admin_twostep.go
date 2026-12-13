package httpapi

import (
	"encoding/base64"
	"errors"
	"net/http"

	qrcode "github.com/skip2/go-qrcode"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/totp"
)

// Two-step login (admin plan A6): POST /api/admin/login/code, and turning it
// on and off on the Security page. The logic is in internal/auth/twostep.go.

// twoStepError turns the auth errors into answers people can act on.
func twoStepError(err error) error {
	switch {
	case errors.Is(err, auth.ErrWrongCode):
		return formError(map[string]string{"code": "This code is not right. Use the newest code in the app, or a backup code."})
	case errors.Is(err, auth.ErrNoPendingLogin):
		return errorf(http.StatusUnauthorized, "LOGIN_AGAIN", "Too slow, or this page was reloaded. Log in with your password again.")
	case errors.Is(err, auth.ErrTwoStepOn):
		return errorf(http.StatusConflict, "TWO_STEP_ON", "2-step login is already on.")
	case errors.Is(err, auth.ErrTwoStepOff):
		return errorf(http.StatusConflict, "TWO_STEP_OFF", "2-step login is off.")
	case errors.Is(err, auth.ErrNoSetup):
		return errorf(http.StatusConflict, "NO_SETUP", "Start the setup again.")
	case errors.Is(err, totp.ErrNoKey), errors.Is(err, totp.ErrOpen):
		return errorf(http.StatusServiceUnavailable, "TWO_STEP_KEY",
			"2-step login needs the TOTP_KEY setting on the server (the same one as when it was turned on). To get in now, run make reset-2fa.")
	}
	return err
}

// POST /api/admin/login/code {code}: the second step of a 2-step login.
// The cookie from POST /login says which login this is.
func (s *Server) handleAdminLoginCode(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Code string `json:"code"`
	}
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	if in.Code == "" {
		return formError(map[string]string{"code": "Enter the 6-digit code from your app."})
	}
	sess, err := auth.CompleteLogin(r.Context(), s.pool, s.opts.TOTPKey, sessionToken(r), in.Code, s.now(), s.client(r))
	if errors.Is(err, auth.ErrInvalidLogin) {
		return errorf(http.StatusUnauthorized, "INVALID_LOGIN", "Too many wrong tries: login is paused for a while. Try again later.")
	}
	if err != nil {
		return twoStepError(err)
	}
	s.setAdminCookie(w, sess)
	writeJSON(w, http.StatusOK, map[string]any{"admin": sess.Admin})
	return nil
}

// GET /api/admin/two-step
func (s *Server) handleAdminTwoStep(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	st, err := auth.TwoStepState(r.Context(), s.q, admin.ID)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"twoStep": st, "available": s.opts.TOTPKey != nil})
	return nil
}

// POST /api/admin/two-step/setup: a new secret as a QR code and as text.
// Nothing changes for the login until /enable sees a right code.
func (s *Server) handleAdminTwoStepSetup(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	if s.opts.TOTPKey == nil {
		return twoStepError(totp.ErrNoKey)
	}
	secret, err := auth.StartTwoStep(r.Context(), s.pool, s.opts.TOTPKey, admin, s.now())
	if err != nil {
		return twoStepError(err)
	}
	uri := totp.URI(secret, admin.Email)
	png, err := qrcode.Encode(uri, qrcode.Medium, 256)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"secret": totp.SecretText(secret),
		"uri":    uri,
		"qr":     "data:image/png;base64," + base64.StdEncoding.EncodeToString(png),
	})
	return nil
}

type codeRequest struct {
	Code string `json:"code"`
}

func (s *Server) readCode(w http.ResponseWriter, r *http.Request) (string, error) {
	var in codeRequest
	if err := decodeJSON(w, r, &in); err != nil {
		return "", err
	}
	if in.Code == "" {
		return "", formError(map[string]string{"code": "Enter the 6-digit code from your app."})
	}
	return in.Code, nil
}

// POST /api/admin/two-step/enable {code}: turns it on; answers the backup
// codes (shown once, never again).
func (s *Server) handleAdminTwoStepEnable(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	code, err := s.readCode(w, r)
	if err != nil {
		return err
	}
	codes, err := auth.EnableTwoStep(r.Context(), s.pool, s.opts.TOTPKey, admin, sessionToken(r), code, s.now(), s.client(r))
	if err != nil {
		return twoStepError(err)
	}
	writeJSON(w, http.StatusOK, map[string]any{"backupCodes": codes})
	return nil
}

// POST /api/admin/two-step/disable {code}
func (s *Server) handleAdminTwoStepDisable(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	code, err := s.readCode(w, r)
	if err != nil {
		return err
	}
	if err := auth.DisableTwoStep(r.Context(), s.pool, s.opts.TOTPKey, admin, code, s.now(), s.client(r)); err != nil {
		return twoStepError(err)
	}
	return s.handleAdminTwoStep(w, r, admin)
}

// POST /api/admin/two-step/backup-codes: 10 new codes, the old ones die.
func (s *Server) handleAdminBackupCodes(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	codes, err := auth.RenewBackupCodes(r.Context(), s.pool, admin, s.now())
	if err != nil {
		return twoStepError(err)
	}
	writeJSON(w, http.StatusOK, map[string]any{"backupCodes": codes})
	return nil
}

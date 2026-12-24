package auth

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/abs-rio09/drakon/api/internal/db"
	"github.com/abs-rio09/drakon/api/internal/settings"
	"github.com/abs-rio09/drakon/api/internal/totp"
)

// Two-step login (admin plan A6): after the password, a 6-digit code from
// an authenticator app, or one of 10 one-time backup codes. The app secret
// is stored encrypted with TOTP_KEY (internal/totp).

// PendingLogin: how long the code may take after the right password.
const PendingLogin = 5 * time.Minute

// Login event kinds added by migration 00018.
const (
	EventCodeWrong      = "CODE_WRONG"
	EventBackupCodeUsed = "BACKUP_CODE_USED"
	EventTwoStepOn      = "TWO_STEP_ON"
	EventTwoStepOff     = "TWO_STEP_OFF"
)

var (
	// ErrNoPendingLogin: no cookie, a wrong one, or the 5 minutes ran out.
	ErrNoPendingLogin = errors.New("log in with your password again")
	// ErrWrongCode: neither the app code nor a backup code.
	ErrWrongCode  = errors.New("wrong code")
	ErrTwoStepOn  = errors.New("2-step login is already on")
	ErrTwoStepOff = errors.New("2-step login is off")
	ErrNoSetup    = errors.New("start the setup again")
)

// checkCode tries the app code, then a backup code (which is used up).
// It returns the matched app step (0 for a backup code) and the event kind.
func checkCode(ctx context.Context, q *db.Queries, adminID int64, secret []byte, lastStep int64, code string, now time.Time) (step int64, backup bool, err error) {
	if s, ok := totp.Check(secret, code, now, lastStep); ok {
		return s, false, nil
	}
	// A 6-character code is never a backup code (those have 10). Count the
	// letters too: a backup code can have exactly 6 digits among its 10.
	if len(totp.NormalizeBackup(code)) == totp.Digits {
		return 0, false, ErrWrongCode
	}
	n, err := q.UseBackupCode(ctx, db.UseBackupCodeParams{AdminID: adminID, CodeHash: totp.HashBackup(code), At: &now})
	if err != nil {
		return 0, false, err
	}
	if n == 1 {
		return 0, true, nil
	}
	return 0, false, ErrWrongCode
}

// CompleteLogin is the second step: the pending token from Login plus the
// app code (or a backup code). A wrong code counts like a wrong password
// (the same lockout). Right: the pending row is replaced by a real session
// with a new token.
func CompleteLogin(ctx context.Context, pool *pgxpool.Pool, key []byte, pendingToken, code string, now time.Time, client Client) (*Session, error) {
	q := db.New(pool)
	set, err := settings.Load(ctx, q)
	if err != nil {
		return nil, err
	}
	var session *Session
	var kind string
	var adminID int64
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		qtx := q.WithTx(tx)
		p, err := qtx.GetPendingLogin(ctx, db.GetPendingLoginParams{IDHash: HashToken(pendingToken), Now: now})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNoPendingLogin
		}
		if err != nil {
			return err
		}
		adminID = p.ID
		if p.LockedUntil != nil && p.LockedUntil.After(now) {
			kind = EventLocked
			return ErrInvalidLogin
		}
		if p.TotpSecret == nil {
			return ErrNoPendingLogin // 2-step was turned off meanwhile (make reset-2fa)
		}
		secret, err := totp.Open(key, p.TotpSecret, p.ID)
		if err != nil {
			return err // TOTP_KEY missing or changed: a server problem, logged
		}
		step, backup, err := checkCode(ctx, qtx, p.ID, secret, p.TotpLastStep, code, now)
		if errors.Is(err, ErrWrongCode) {
			kind = EventCodeWrong
			failed := p.FailedAttempts
			if p.LockedUntil != nil {
				failed = 0
			}
			failed++
			var lockedUntil *time.Time
			if int(failed) >= set.LoginMaxFailures {
				until := now.Add(time.Duration(set.LoginLockoutMinutes) * time.Minute)
				lockedUntil = &until
				// Locked: this half-login is over too.
				if err := qtx.DeletePendingLogins(ctx, p.ID); err != nil {
					return err
				}
			}
			// Commit the counter; the caller gets ErrWrongCode.
			return qtx.RecordLoginFailure(ctx, db.RecordLoginFailureParams{ID: p.ID, FailedAttempts: failed, LockedUntil: lockedUntil, At: now})
		}
		if err != nil {
			return err
		}
		if !backup {
			if err := qtx.SetTotpLastStep(ctx, db.SetTotpLastStepParams{ID: p.ID, TotpLastStep: step}); err != nil {
				return err
			}
		}
		if err := qtx.RecordLoginSuccess(ctx, db.RecordLoginSuccessParams{ID: p.ID, At: now}); err != nil {
			return err
		}
		if err := qtx.DeletePendingLogins(ctx, p.ID); err != nil {
			return err
		}
		token, hash := newToken()
		expires := now.Add(SessionMax)
		c := client.clean()
		if err := qtx.InsertAdminSession(ctx, db.InsertAdminSessionParams{
			IDHash: hash, AdminID: p.ID, At: now, ExpiresAt: expires, Ip: c.IP, UserAgent: c.UserAgent,
		}); err != nil {
			return err
		}
		kind = EventLogin
		if backup {
			kind = EventBackupCodeUsed
		}
		session = &Session{Token: token, ExpiresAt: expires, Admin: Admin{ID: p.ID, Email: p.Email, Role: string(p.Role), ConfirmedAt: &now}}
		return nil
	})
	if err != nil && !errors.Is(err, ErrInvalidLogin) {
		return nil, err
	}
	if kind != "" {
		if err := logEvent(ctx, q, now, &adminID, kind, "", client); err != nil {
			return nil, err
		}
	}
	if session == nil {
		if kind == EventCodeWrong {
			return nil, ErrWrongCode
		}
		return nil, ErrInvalidLogin
	}
	return session, nil
}

// TwoStep is the state shown on the Security page.
type TwoStep struct {
	On         bool       `json:"on"`
	OnSince    *time.Time `json:"onSince"`
	BackupLeft int32      `json:"backupLeft"`
}

func TwoStepState(ctx context.Context, q *db.Queries, adminID int64) (TwoStep, error) {
	r, err := q.GetTwoStep(ctx, adminID)
	if err != nil {
		return TwoStep{}, err
	}
	return TwoStep{On: r.TotpSecret != nil, OnSince: r.TotpEnabledAt, BackupLeft: r.BackupLeft}, nil
}

// StartTwoStep makes a new secret and keeps it (encrypted) as pending until
// EnableTwoStep sees a right code from it. Returns the secret for the QR code.
func StartTwoStep(ctx context.Context, pool *pgxpool.Pool, key []byte, admin Admin, now time.Time) ([]byte, error) {
	var secret []byte
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		r, err := q.GetTwoStep(ctx, admin.ID)
		if err != nil {
			return err
		}
		if r.TotpSecret != nil {
			return ErrTwoStepOn
		}
		secret = totp.NewSecret()
		sealed, err := totp.Seal(key, secret, admin.ID)
		if err != nil {
			return err
		}
		return q.SetTotpPending(ctx, db.SetTotpPendingParams{ID: admin.ID, TotpPending: sealed, At: now})
	})
	return secret, err
}

// newBackupCodes replaces every backup code with 10 new ones.
func newBackupCodes(ctx context.Context, q *db.Queries, adminID int64, now time.Time) ([]string, error) {
	if err := q.DeleteBackupCodes(ctx, adminID); err != nil {
		return nil, err
	}
	codes := totp.NewBackupCodes()
	for _, c := range codes {
		if err := q.InsertBackupCode(ctx, db.InsertBackupCodeParams{AdminID: adminID, CodeHash: totp.HashBackup(c), At: now}); err != nil {
			return nil, err
		}
	}
	return codes, nil
}

// EnableTwoStep turns 2-step login on with the pending secret, once the app
// shows a right code (proof the phone has it). Returns the backup codes,
// shown once. Every other browser is logged out (they logged in without a code).
func EnableTwoStep(ctx context.Context, pool *pgxpool.Pool, key []byte, admin Admin, token, code string, now time.Time, client Client) ([]string, error) {
	var codes []string
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		r, err := q.GetTwoStep(ctx, admin.ID)
		if err != nil {
			return err
		}
		if r.TotpSecret != nil {
			return ErrTwoStepOn
		}
		if r.TotpPending == nil {
			return ErrNoSetup
		}
		secret, err := totp.Open(key, r.TotpPending, admin.ID)
		if err != nil {
			return err
		}
		step, ok := totp.Check(secret, code, now, 0)
		if !ok {
			return ErrWrongCode
		}
		if err := q.EnableTotp(ctx, db.EnableTotpParams{ID: admin.ID, LastStep: step, At: &now}); err != nil {
			return err
		}
		if codes, err = newBackupCodes(ctx, q, admin.ID, now); err != nil {
			return err
		}
		if err := q.DeleteOtherAdminSessions(ctx, db.DeleteOtherAdminSessionsParams{AdminID: admin.ID, Keep: HashToken(token)}); err != nil {
			return err
		}
		return logEvent(ctx, q, now, &admin.ID, EventTwoStepOn, "", client)
	})
	return codes, err
}

// DisableTwoStep turns it off; it needs a current code (or a backup code)
// as well as the password typed again (the route is in needsConfirm).
func DisableTwoStep(ctx context.Context, pool *pgxpool.Pool, key []byte, admin Admin, code string, now time.Time, client Client) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		r, err := q.GetTwoStep(ctx, admin.ID)
		if err != nil {
			return err
		}
		if r.TotpSecret == nil {
			return ErrTwoStepOff
		}
		secret, err := totp.Open(key, r.TotpSecret, admin.ID)
		if err != nil {
			return err
		}
		if _, _, err := checkCode(ctx, q, admin.ID, secret, r.TotpLastStep, code, now); err != nil {
			return err
		}
		if err := q.DisableTotpByID(ctx, db.DisableTotpByIDParams{ID: admin.ID, At: now}); err != nil {
			return err
		}
		if err := q.DeleteBackupCodes(ctx, admin.ID); err != nil {
			return err
		}
		return logEvent(ctx, q, now, &admin.ID, EventTwoStepOff, "", client)
	})
}

// RenewBackupCodes: 10 new codes; the old ones stop working.
func RenewBackupCodes(ctx context.Context, pool *pgxpool.Pool, admin Admin, now time.Time) ([]string, error) {
	var codes []string
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		r, err := q.GetTwoStep(ctx, admin.ID)
		if err != nil {
			return err
		}
		if r.TotpSecret == nil {
			return ErrTwoStepOff
		}
		codes, err = newBackupCodes(ctx, q, admin.ID, now)
		return err
	})
	return codes, err
}

// ResetTwoStep turns 2-step login off from a terminal (cmd/admin reset-2fa),
// for a lost phone without backup codes. It also logs out every browser.
func ResetTwoStep(ctx context.Context, pool *pgxpool.Pool, email string, now time.Time) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		id, err := q.DisableTotpByEmail(ctx, db.DisableTotpByEmailParams{Email: NormalizeEmail(email), At: now})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNoSuchAdmin
		}
		if err != nil {
			return err
		}
		if err := q.DeleteBackupCodes(ctx, id); err != nil {
			return err
		}
		if err := q.DeleteAdminSessionsFor(ctx, id); err != nil {
			return err
		}
		return logEvent(ctx, q, now, &id, EventTwoStepOff, "", Client{UserAgent: "make reset-2fa"})
	})
}

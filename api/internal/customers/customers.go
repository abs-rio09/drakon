// Package customers is the shop's customer accounts (migration 00023):
// "Sign in with Google" for now, no passwords. The session works like the
// admin one (internal/auth): a random token in an HttpOnly cookie, and only
// its SHA-256 hash in the database.
//
// The phone number is not part of an account: it is asked at checkout only.
package customers

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/db"
	"github.com/abs-rio09/drakon/api/internal/settings"
)

// Customer is the signed-in person, as the handlers and the website see it.
type Customer struct {
	ID    int64  `json:"-"`
	Email string `json:"email"`
	Name  string `json:"name"`
}

// Session is what a sign-in gives back. Token goes into the cookie and is
// never stored.
type Session struct {
	Token     string
	ExpiresAt time.Time
	Customer  Customer
}

var (
	ErrNoSession        = errors.New("not signed in")
	ErrEmailNotVerified = errors.New("google has not checked this email")
	// ErrClosed: the customer closed the account; it cannot sign in again.
	ErrClosed = errors.New("this account is closed")
	// ErrEmailTaken: another account (another Google account) already has
	// this email. Rare: it needs one email to move between Google accounts.
	ErrEmailTaken = errors.New("another account already uses this email")
)

const maxNameRunes = 80

func cleanName(s string) string {
	s = strings.TrimSpace(s)
	if utf8.RuneCountInString(s) > maxNameRunes {
		s = string([]rune(s)[:maxNameRunes])
	}
	return s
}

func newToken() (string, []byte) {
	b := make([]byte, 32)
	rand.Read(b) // crypto/rand never fails on supported systems
	t := base64.RawURLEncoding.EncodeToString(b)
	return t, auth.HashToken(t)
}

// SignIn finds or makes the account for a Google profile and starts a
// session of customer_session_days.
//   - Found by Google's sub: the email is updated (people change Gmail).
//   - Else found by email with no Google id yet: Google is attached.
//   - Else a new account.
func SignIn(ctx context.Context, pool *pgxpool.Pool, p Profile, now time.Time) (*Session, error) {
	q := db.New(pool)
	set, err := settings.Load(ctx, q)
	if err != nil {
		return nil, err
	}
	email := auth.NormalizeEmail(p.Email)
	if auth.CheckEmail(email) != "" || p.Sub == "" {
		return nil, ErrEmailNotVerified
	}
	name := cleanName(p.Name)
	sub := p.Sub

	var sess *Session
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		qtx := q.WithTx(tx)
		var id int64
		bySub, err := qtx.GetCustomerByGoogleSub(ctx, &sub)
		switch {
		case err == nil:
			if bySub.ClosedAt != nil {
				return ErrClosed
			}
			id = bySub.ID
			if bySub.Email != email {
				other, err := qtx.GetCustomerByEmail(ctx, email)
				if err == nil && other.ID != id {
					return ErrEmailTaken
				}
				if err != nil && !errors.Is(err, pgx.ErrNoRows) {
					return err
				}
			}
		case errors.Is(err, pgx.ErrNoRows):
			byEmail, err := qtx.GetCustomerByEmail(ctx, email)
			switch {
			case err == nil:
				if byEmail.GoogleSub != nil {
					return ErrEmailTaken // the email belongs to another Google account
				}
				if byEmail.ClosedAt != nil {
					return ErrClosed
				}
				id = byEmail.ID
			case errors.Is(err, pgx.ErrNoRows):
				id, err = qtx.InsertCustomer(ctx, db.InsertCustomerParams{GoogleSub: &sub, Email: email, Name: name, At: &now})
				if err != nil {
					return err
				}
			default:
				return err
			}
		default:
			return err
		}
		if err := qtx.RecordCustomerSignin(ctx, db.RecordCustomerSigninParams{GoogleSub: &sub, Email: email, Name: name, At: &now, ID: id}); err != nil {
			return err
		}
		token, hash := newToken()
		expires := now.Add(time.Duration(set.CustomerSessionDays) * 24 * time.Hour)
		if err := qtx.InsertCustomerSession(ctx, db.InsertCustomerSessionParams{IDHash: hash, CustomerID: id, At: now, ExpiresAt: expires}); err != nil {
			return err
		}
		sess = &Session{Token: token, ExpiresAt: expires}
		return nil
	})
	if err != nil {
		return nil, err
	}
	c, err := Authenticate(ctx, q, sess.Token, now)
	if err != nil {
		return nil, err
	}
	sess.Customer = c
	return sess, nil
}

// Authenticate returns the customer behind a session token.
func Authenticate(ctx context.Context, q *db.Queries, token string, now time.Time) (Customer, error) {
	if token == "" {
		return Customer{}, ErrNoSession
	}
	hash := auth.HashToken(token)
	row, err := q.GetSessionCustomer(ctx, db.GetSessionCustomerParams{IDHash: hash, Now: now})
	if errors.Is(err, pgx.ErrNoRows) {
		return Customer{}, ErrNoSession
	}
	if err != nil {
		return Customer{}, err
	}
	if err := q.TouchCustomerSession(ctx, db.TouchCustomerSessionParams{IDHash: hash, At: now}); err != nil {
		return Customer{}, err
	}
	return Customer{ID: row.ID, Email: row.Email, Name: row.Name}, nil
}

// SignOut ends one session; the token is worth nothing afterwards.
func SignOut(ctx context.Context, q *db.Queries, token string) error {
	if token == "" {
		return nil
	}
	return q.DeleteCustomerSession(ctx, auth.HashToken(token))
}

// Package audit makes every admin change land in admin_audit_log (migration
// 00013), with who did it, which admin route, and the old and new values.
//
// How: an admin request carries an Actor in its context (set in adminOnly).
// When such a request takes a database connection from the pool, PrepareConn
// tags the connection with set_config (drakon.admin_id, drakon.action,
// drakon.request_id). The trigger admin_audit_write() reads those values and
// writes the audit row in the same transaction as the change. A request
// without an Actor (the shop, the sweep) gets the tags cleared, so it is never
// counted as an admin change.
package audit

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"strconv"
	"sync"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Actor is the admin behind a request.
type Actor struct {
	AdminID   int64
	Action    string // the route pattern, e.g. "PUT /api/admin/settings"
	RequestID string // one admin action = one id, to group its rows
}

type ctxKey struct{}

// WithActor marks ctx as an admin request.
func WithActor(ctx context.Context, a Actor) context.Context {
	if a.RequestID == "" {
		a.RequestID = NewRequestID()
	}
	return context.WithValue(ctx, ctxKey{}, a)
}

// WithoutActor is for work an admin request starts but that is not the
// admin's own change, such as the sweep that auto-cancels old orders.
func WithoutActor(ctx context.Context) context.Context {
	return context.WithValue(ctx, ctxKey{}, Actor{})
}

// ActorFrom returns the admin behind ctx, if any.
func ActorFrom(ctx context.Context) (Actor, bool) {
	a, ok := ctx.Value(ctxKey{}).(Actor)
	return a, ok && a.AdminID != 0
}

// NewRequestID returns 16 random hex characters.
func NewRequestID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b) // never fails (crypto/rand)
	return hex.EncodeToString(b)
}

// tag is what a connection is currently set to ("" = no admin).
func tag(a Actor) string {
	if a.AdminID == 0 {
		return ""
	}
	return strconv.FormatInt(a.AdminID, 10) + "\x00" + a.Action + "\x00" + a.RequestID
}

const setSQL = `SELECT set_config('drakon.admin_id', $1, false),
       set_config('drakon.action', $2, false),
       set_config('drakon.request_id', $3, false)`

// Install adds the hooks to a pool config. Connections are tagged only when
// the tag must change, so shop requests usually cost no extra round trip.
func Install(cfg *pgxpool.Config) {
	var tags sync.Map // *pgx.Conn -> string
	cfg.PrepareConn = func(ctx context.Context, conn *pgx.Conn) (bool, error) {
		a, _ := ActorFrom(ctx)
		want := tag(a)
		have, _ := tags.Load(conn)
		if have == nil {
			have = ""
		}
		if have.(string) == want {
			return true, nil
		}
		id := ""
		if a.AdminID != 0 {
			id = strconv.FormatInt(a.AdminID, 10)
		}
		if _, err := conn.Exec(ctx, setSQL, id, a.Action, a.RequestID); err != nil {
			tags.Delete(conn)
			return false, err // the connection is closed; the query fails
		}
		tags.Store(conn, want)
		return true, nil
	}
	cfg.BeforeClose = func(conn *pgx.Conn) { tags.Delete(conn) }
}

// NewPool opens a pool with the audit hooks. Use it for the server and the
// tests; every pool that serves admin requests must have them.
func NewPool(ctx context.Context, url string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	Install(cfg)
	return pgxpool.NewWithConfig(ctx, cfg)
}

package httpapi

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Render asks /api/health whether the API is alive. With the database
// gone the answer must be a clear 503 in the usual JSON shape, quickly,
// so the problem shows instead of a hanging page.
func TestHealthWhenTheDatabaseIsDown(t *testing.T) {
	// Port 1 on this machine: nothing listens, the connection is refused at once.
	pool, err := pgxpool.New(context.Background(), "postgres://nobody@127.0.0.1:1/none?connect_timeout=1")
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	s := NewServer(pool, slog.New(slog.NewTextHandler(io.Discard, nil)), Options{CookieSecure: true, AllowedOrigins: []string{testOrigin}})
	status, body := do(t, s, http.MethodGet, "/api/health", nil)
	if status != http.StatusServiceUnavailable || errorCode(body) != "DATABASE_DOWN" {
		t.Fatalf("health with no database = %d %v", status, body)
	}
}

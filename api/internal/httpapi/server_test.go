package httpapi

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// A crash inside a handler must answer the normal JSON error, keep the
// details (here a phone number) out of the answer, and put them in the log.
func TestRecoverPanicsAnswersJSON500(t *testing.T) {
	var logs bytes.Buffer
	s := &Server{log: slog.New(slog.NewTextHandler(&logs, nil))}
	h := s.recoverPanics(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		panic("secret detail 01711111111")
	}))

	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/api/products", nil))

	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Errorf("Content-Type = %q, want JSON", ct)
	}
	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("body is not JSON: %s", rec.Body.String())
	}
	if got := errorCode(body); got != "INTERNAL" {
		t.Errorf("error.code = %q, want INTERNAL", got)
	}
	if strings.Contains(rec.Body.String(), "01711111111") {
		t.Error("the panic value reached the client")
	}
	if !strings.Contains(logs.String(), "01711111111") || !strings.Contains(logs.String(), "stack") {
		t.Errorf("the log should hold the panic value and the stack, got: %s", logs.String())
	}

	// The same handler keeps answering: one crash does not stop the server.
	rec2 := httptest.NewRecorder()
	h.ServeHTTP(rec2, httptest.NewRequest("GET", "/api/products", nil))
	if rec2.Code != http.StatusInternalServerError {
		t.Errorf("second request status = %d, want 500", rec2.Code)
	}
}

// http.ErrAbortHandler is Go's own way to drop a connection on purpose; it
// must be passed on, not turned into a 500.
func TestRecoverPanicsPassesAbortHandlerOn(t *testing.T) {
	s := &Server{log: slog.New(slog.DiscardHandler)}
	h := s.recoverPanics(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		panic(http.ErrAbortHandler)
	}))
	defer func() {
		if v := recover(); v != http.ErrAbortHandler {
			t.Errorf("recovered %v, want http.ErrAbortHandler", v)
		}
	}()
	h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/api/health", nil))
	t.Error("ServeHTTP returned; it should have panicked again")
}

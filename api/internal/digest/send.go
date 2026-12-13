package digest

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/abs-rio09/drakon/api/internal/db"
)

// Email is one message to send.
type Email struct {
	From, To, Subject, Text, HTML string
	// IdempotencyKey: Resend sends a second request with the same key only
	// once (for 24 hours), so a retry never mails the owner twice.
	IdempotencyKey string
}

// Sender sends an email and returns the provider's id for it.
type Sender interface {
	Send(ctx context.Context, e Email) (string, error)
}

// Resend sends through https://resend.com (POST /emails).
type Resend struct {
	Key     string
	BaseURL string // https://api.resend.com; tests point it at a fake server
	HTTP    *http.Client
}

func NewResend(key string) *Resend {
	return &Resend{Key: key, BaseURL: "https://api.resend.com", HTTP: &http.Client{Timeout: 20 * time.Second}}
}

func (r *Resend) Send(ctx context.Context, e Email) (string, error) {
	body, err := json.Marshal(map[string]any{"from": e.From, "to": []string{e.To}, "subject": e.Subject, "text": e.Text, "html": e.HTML})
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, r.BaseURL+"/emails", bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+r.Key)
	req.Header.Set("Content-Type", "application/json")
	if e.IdempotencyKey != "" {
		req.Header.Set("Idempotency-Key", e.IdempotencyKey)
	}
	res, err := r.HTTP.Do(req)
	if err != nil {
		return "", fmt.Errorf("resend: %w", err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	if res.StatusCode/100 != 2 {
		// Resend's error JSON has a "message"; the key is never in it.
		var e struct {
			Message string `json:"message"`
		}
		_ = json.Unmarshal(raw, &e)
		return "", fmt.Errorf("resend: %d %s", res.StatusCode, e.Message)
	}
	var ok struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(raw, &ok); err != nil {
		return "", fmt.Errorf("resend: unreadable answer: %w", err)
	}
	return ok.ID, nil
}

// Job sends the Monday digest from the hourly sweep.
type Job struct {
	Sender   Sender
	From, To string // From: "DRAKON <onboarding@resend.dev>" until there is a domain
	AdminURL string // link in the email; "" = no link
}

// Run sends last week's digest when it is due (Monday 09:00 Bangladesh or
// later in the week) and not sent yet. It reports whether it sent one.
func (j *Job) Run(ctx context.Context, pool *pgxpool.Pool, now time.Time) (bool, error) {
	monday := Monday(now)
	if now.Before(monday.Add(SendHour * time.Hour)) {
		return false, nil
	}
	q := db.New(pool)
	week := monday.Format(dayLayout)
	claimed, err := q.ClaimDigestWeek(ctx, db.ClaimDigestWeekParams{Week: week, At: now})
	if err != nil || !claimed {
		return false, err
	}
	id, err := j.send(ctx, q, monday)
	if err != nil {
		// Give the week back so the next sweep tries again.
		if rerr := q.ReleaseDigestWeek(context.WithoutCancel(ctx), week); rerr != nil {
			err = errors.Join(err, rerr)
		}
		return false, fmt.Errorf("monday digest: %w", err)
	}
	if err := q.SetDigestResendID(ctx, db.SetDigestResendIDParams{ResendID: id, Week: week}); err != nil {
		return true, err
	}
	return true, nil
}

func (j *Job) send(ctx context.Context, q *db.Queries, monday time.Time) (string, error) {
	d, err := Build(ctx, q, monday.AddDate(0, 0, -7))
	if err != nil {
		return "", err
	}
	html, err := HTML(d, j.AdminURL)
	if err != nil {
		return "", err
	}
	return j.Sender.Send(ctx, Email{From: j.From, To: j.To, Subject: Subject(d), Text: Text(d, j.AdminURL), HTML: html,
		IdempotencyKey: "drakon-digest/" + monday.Format(dayLayout)})
}

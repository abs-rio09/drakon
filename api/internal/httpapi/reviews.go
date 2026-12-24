package httpapi

import (
	"errors"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/db"
)

// Comments and reviews on a product (migration 00024). Anyone can write one
// without an account. It waits as PENDING until the owner publishes it in
// Admin > Reviews; the public list never shows anything else.

const (
	maxReviewNameRunes    = 60
	minReviewMessageRunes = 3
	maxReviewMessageRunes = 1000
	maxPublicReviews      = 100
	maxAdminReviews       = 100
)

var (
	reviewStatuses = []string{"PENDING", "PUBLISHED", "HIDDEN"}
	// Three or more line breaks in a row: one text must not push the rest
	// of the page away.
	manyBreaksRe = regexp.MustCompile(`\n\s*\n\s*\n`)
)

type publicReview struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	Rating    *int32    `json:"rating"` // null = a comment without stars
	Message   string    `json:"message"`
	CreatedAt time.Time `json:"createdAt"`
}

// reviewProduct finds the product in the path. A draft is a 404, like on
// the product page.
func (s *Server) reviewProduct(r *http.Request) (db.GetReviewableProductRow, error) {
	p, err := s.q.GetReviewableProduct(r.Context(), r.PathValue("slug"))
	if errors.Is(err, pgx.ErrNoRows) {
		return p, notFound("There is no such product.")
	}
	return p, err
}

// GET /api/products/{slug}/reviews: the published ones, newest first.
func (s *Server) handleReviews(w http.ResponseWriter, r *http.Request) error {
	p, err := s.reviewProduct(r)
	if err != nil {
		return err
	}
	sum, err := s.q.SummarizePublishedReviews(r.Context(), p.ID)
	if err != nil {
		return err
	}
	rows, err := s.q.ListPublishedReviews(r.Context(), db.ListPublishedReviewsParams{ProductID: p.ID, MaxRows: maxPublicReviews})
	if err != nil {
		return err
	}
	list := make([]publicReview, 0, len(rows))
	for _, x := range rows {
		list = append(list, publicReview{x.ID, x.Name, x.Rating, x.Message, x.CreatedAt})
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"reviews": list, "total": sum.Total, "rated": sum.Rated, "average": sum.Average,
	})
	return nil
}

// POST /api/products/{slug}/reviews  (rate limited per IP, no account)
// {name, message, rating}: rating is 1 to 5, or null for a plain comment.
func (s *Server) handleAddReview(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Name    string `json:"name"`
		Message string `json:"message"`
		Rating  *int32 `json:"rating"`
	}
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	in.Name = strings.Join(strings.Fields(in.Name), " ")
	in.Message = strings.ReplaceAll(strings.TrimSpace(in.Message), "\r\n", "\n")
	in.Message = manyBreaksRe.ReplaceAllString(in.Message, "\n\n")

	p, err := s.reviewProduct(r)
	if err != nil {
		return err
	}

	fields := map[string]string{}
	switch n := utf8.RuneCountInString(in.Name); {
	case n == 0:
		fields["name"] = "Write your name."
	case n > maxReviewNameRunes:
		fields["name"] = "Keep the name shorter (60 characters at most)."
	}
	switch n := utf8.RuneCountInString(in.Message); {
	case n < minReviewMessageRunes:
		fields["message"] = "Write a little more."
	case n > maxReviewMessageRunes:
		fields["message"] = "Keep it shorter (1000 characters at most)."
	}
	if in.Rating != nil {
		switch {
		case p.Status == "COMING_SOON":
			// Nobody has it yet, so stars would mislead buyers.
			fields["rating"] = "Stars open when this goes on sale."
		case *in.Rating < 1 || *in.Rating > 5:
			fields["rating"] = "Choose 1 to 5 stars."
		}
	}
	if len(fields) > 0 {
		return formError(fields)
	}

	if err := s.q.InsertReview(r.Context(), db.InsertReviewParams{
		ProductID: p.ID, Name: in.Name, Rating: in.Rating, Message: in.Message, At: s.now(),
	}); err != nil {
		return err
	}
	writeJSON(w, http.StatusCreated, map[string]any{"ok": true})
	return nil
}

// ---- admin ----

type adminReview struct {
	ID          int64     `json:"id"`
	Name        string    `json:"name"`
	Rating      *int32    `json:"rating"`
	Message     string    `json:"message"`
	Status      string    `json:"status"`
	CreatedAt   time.Time `json:"createdAt"`
	ProductName string    `json:"productName"`
	ProductSlug string    `json:"productSlug"`
}

// GET /api/admin/reviews?status=PENDING|PUBLISHED|HIDDEN (empty = PENDING)
func (s *Server) handleAdminReviews(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	status := r.URL.Query().Get("status")
	if status == "" {
		status = "PENDING"
	}
	if !slices.Contains(reviewStatuses, status) {
		return badRequest("BAD_STATUS", "Choose PENDING, PUBLISHED or HIDDEN.")
	}
	rows, err := s.q.ListAdminReviews(r.Context(), db.ListAdminReviewsParams{Status: status, MaxRows: maxAdminReviews})
	if err != nil {
		return err
	}
	list := make([]adminReview, 0, len(rows))
	for _, x := range rows {
		list = append(list, adminReview{x.ID, x.Name, x.Rating, x.Message, x.Status, x.CreatedAt, x.ProductName, x.ProductSlug})
	}
	rowCounts, err := s.q.CountReviewsByStatus(r.Context())
	if err != nil {
		return err
	}
	counts := map[string]int32{"PENDING": 0, "PUBLISHED": 0, "HIDDEN": 0}
	for _, c := range rowCounts {
		counts[c.Status] = c.Reviews
	}
	writeJSON(w, http.StatusOK, map[string]any{"reviews": list, "counts": counts})
	return nil
}

// PUT /api/admin/reviews/{id}  {status}: show it to everyone, or hide it.
// The text itself can never be changed here.
func (s *Server) handleAdminUpdateReview(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in struct {
		Status string `json:"status"`
	}
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	if in.Status != "PUBLISHED" && in.Status != "HIDDEN" {
		return formError(map[string]string{"status": "Choose public or hidden."})
	}
	n, err := s.q.SetReviewStatus(r.Context(), db.SetReviewStatusParams{ID: id, Status: in.Status, UpdatedAt: s.now()})
	if err != nil {
		return err
	}
	if n == 0 {
		return notFound("There is no review with this id.")
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	return nil
}

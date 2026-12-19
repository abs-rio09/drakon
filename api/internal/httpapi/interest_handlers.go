package httpapi

import (
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/abs-rio09/drakon/api/internal/catalog"
	"github.com/abs-rio09/drakon/api/internal/db"
)

// "Coming soon" demo products and their "I'm interested" sign-ups
// (migrations 00011 and 00012). Nothing here sells anything: a sign-up is
// not an order, has no price and no phone number. The owner makes a product
// once enough people are interested.

const (
	maxInterestNameRunes     = 80
	maxInterestDistrictRunes = 40
	maxInterestEmailRunes    = 254
	// The browser makes the key with crypto.randomUUID() (36 characters).
	minVisitorKeyRunes = 16
	maxVisitorKeyRunes = 64
)

var (
	interestEmailRe = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]+$`)
	visitorKeyRe    = regexp.MustCompile(`^[A-Za-z0-9-]+$`)
)

// GET /api/products/coming-soon: the demo products with their progress.
func (s *Server) handleComingSoon(w http.ResponseWriter, r *http.Request) error {
	ids, err := s.q.ListComingSoonProductIDs(r.Context())
	if err != nil {
		return err
	}
	products, err := catalog.LoadProducts(r.Context(), s.q, ids)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"products": products})
	return nil
}

type interestRequest struct {
	VisitorKey string `json:"visitorKey"`
	Name       string `json:"name"`
	District   string `json:"district"`
	Email      string `json:"email"`
}

// POST /api/products/{slug}/interest  (rate limited per IP)
// Answers only whether it was added. The same browser or email twice is not an
// error: the count just stays the same ("added": false).
func (s *Server) handleAddInterest(w http.ResponseWriter, r *http.Request) error {
	var in interestRequest
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	in.VisitorKey = strings.TrimSpace(in.VisitorKey)
	in.Name = strings.TrimSpace(in.Name)
	in.District = strings.TrimSpace(in.District)
	in.Email = strings.ToLower(strings.TrimSpace(in.Email))

	if n := utf8.RuneCountInString(in.VisitorKey); n < minVisitorKeyRunes || n > maxVisitorKeyRunes || !visitorKeyRe.MatchString(in.VisitorKey) {
		return badRequest("BAD_VISITOR_KEY", "Please reload the page and try again.")
	}
	fields := map[string]string{}
	if utf8.RuneCountInString(in.Name) > maxInterestNameRunes {
		fields["name"] = "Keep the name shorter."
	}
	if in.Email != "" && (utf8.RuneCountInString(in.Email) > maxInterestEmailRunes || !interestEmailRe.MatchString(in.Email)) {
		fields["email"] = "Check the email address, or leave it empty."
	}
	if in.District != "" {
		ok := utf8.RuneCountInString(in.District) <= maxInterestDistrictRunes
		if ok {
			var err error
			ok, err = s.q.DistrictExists(r.Context(), in.District)
			if err != nil {
				return err
			}
		}
		if !ok {
			fields["district"] = "Choose a district from the list, or leave it empty."
		}
	}
	if len(fields) > 0 {
		return &apiError{Status: http.StatusUnprocessableEntity, Code: "VALIDATION", Message: "Please check the form.", Fields: fields}
	}

	p, err := s.q.GetComingSoonProductBySlug(r.Context(), r.PathValue("slug"))
	if errors.Is(err, pgx.ErrNoRows) {
		return notFound("This product is not taking sign-ups.")
	}
	if err != nil {
		return err
	}
	// Signed in: the heart belongs to the account too, so it shows on the
	// customer's other devices. A guest heart stays one tap, no account.
	customer, err := s.currentCustomer(w, r)
	if err != nil {
		return err
	}
	var customerID *int64
	if customer != nil {
		customerID = &customer.ID
	}
	added, err := s.q.AddInterest(r.Context(), db.AddInterestParams{
		ProductID: p.ID, VisitorKey: in.VisitorKey, Name: in.Name,
		District: in.District, Email: in.Email, CreatedAt: time.Now(),
		CustomerID: customerID,
	})
	if err != nil {
		return err
	}
	// No count in the answer: only the owner sees how many, in admin.
	writeJSON(w, http.StatusOK, map[string]any{"added": added == 1})
	return nil
}

// DELETE /api/products/{slug}/interest  (rate limited per IP, with POST)
// Tap the heart again: this browser is no longer interested. Its row goes,
// with any name, district or email it gave. A signed-in customer's heart
// goes from every device. Not there already is not an
// error ("removed": false), so a double tap is harmless.
func (s *Server) handleRemoveInterest(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		VisitorKey string `json:"visitorKey"`
	}
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	in.VisitorKey = strings.TrimSpace(in.VisitorKey)
	if n := utf8.RuneCountInString(in.VisitorKey); n < minVisitorKeyRunes || n > maxVisitorKeyRunes || !visitorKeyRe.MatchString(in.VisitorKey) {
		return badRequest("BAD_VISITOR_KEY", "Please reload the page and try again.")
	}
	p, err := s.q.GetComingSoonProductBySlug(r.Context(), r.PathValue("slug"))
	if errors.Is(err, pgx.ErrNoRows) {
		return notFound("This product is not taking sign-ups.")
	}
	if err != nil {
		return err
	}
	customer, err := s.currentCustomer(w, r)
	if err != nil {
		return err
	}
	var removed int64
	if customer != nil {
		// Also the heart this customer gave on another device.
		removed, err = s.q.RemoveCustomerInterest(r.Context(), db.RemoveCustomerInterestParams{
			ProductID: p.ID, VisitorKey: in.VisitorKey, CustomerID: &customer.ID,
		})
	} else {
		removed, err = s.q.RemoveInterest(r.Context(), db.RemoveInterestParams{ProductID: p.ID, VisitorKey: in.VisitorKey})
	}
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"removed": removed > 0})
	return nil
}

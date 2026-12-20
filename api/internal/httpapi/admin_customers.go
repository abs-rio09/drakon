package httpapi

import (
	"net/http"
	"time"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/db"
)

// Admin > Customers (customer accounts step 4b): who has signed in with
// Google, read only. The owner sees the email Google gave and how many
// hearts each account has. Nothing here changes an account.

const (
	maxCustomersListed = 200
	// "Signed in lately" on the page: the last 30 days.
	recentCustomerDays = 30
)

type adminCustomer struct {
	Email        string     `json:"email"`
	Name         string     `json:"name"`
	CreatedAt    time.Time  `json:"createdAt"`
	LastSigninAt *time.Time `json:"lastSigninAt"`
	Closed       bool       `json:"closed"`
	Hearts       int32      `json:"hearts"`
}

// GET /api/admin/customers -> {total, recent, recentDays, customers: [...]}
// total and recent count open accounts; the list (newest first, at most
// maxCustomersListed) also shows closed ones.
func (s *Server) handleAdminCustomers(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	w.Header().Set("Cache-Control", "no-store")
	since := s.now().AddDate(0, 0, -recentCustomerDays)
	counts, err := s.q.CountAdminCustomers(r.Context(), &since)
	if err != nil {
		return err
	}
	rows, err := s.q.ListAdminCustomers(r.Context(), maxCustomersListed)
	if err != nil {
		return err
	}
	list := make([]adminCustomer, 0, len(rows))
	for _, c := range rows {
		list = append(list, toAdminCustomer(c))
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"total": counts.Total, "recent": counts.Recent, "recentDays": recentCustomerDays,
		"customers": list,
	})
	return nil
}

func toAdminCustomer(c db.ListAdminCustomersRow) adminCustomer {
	return adminCustomer{
		Email: c.Email, Name: c.Name, CreatedAt: c.CreatedAt, LastSigninAt: c.LastSigninAt,
		Closed: c.ClosedAt != nil, Hearts: c.Hearts,
	}
}

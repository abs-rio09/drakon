package httpapi

import (
	"context"
	"time"

	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/db"
	"github.com/abs-rio09/drakon/api/internal/orders"
	"github.com/abs-rio09/drakon/api/internal/products"
	"github.com/abs-rio09/drakon/api/internal/settings"
)

// The admin's product work. The rules live in internal/products; these
// handlers only read the request and write the answer.
// There is no DELETE for products or variants anywhere, on purpose.

var productStatuses = map[string]db.ProductStatus{
	"DRAFT": db.ProductStatusDRAFT, "ACTIVE": db.ProductStatusACTIVE,
	"SOLD_OUT": db.ProductStatusSOLDOUT, "ARCHIVED": db.ProductStatusARCHIVED,
	"COMING_SOON": db.ProductStatusCOMINGSOON,
}

// idParam reads a positive whole number {name} from the path.
func idParam(r *http.Request, name string) (int64, error) {
	id, err := strconv.ParseInt(r.PathValue(name), 10, 64)
	if err != nil || id <= 0 {
		return 0, notFound("There is nothing with this id.")
	}
	return id, nil
}

// writeProduct sends the product as the edit page shows it.
func (s *Server) writeProduct(w http.ResponseWriter, r *http.Request, status int, id int64) error {
	p, err := products.Load(r.Context(), s.q, id)
	if err != nil {
		return asAPIError(err)
	}
	writeJSON(w, status, map[string]any{"product": p})
	return nil
}

// GET /api/admin/products?status=&category=&q=
// GET /api/admin/products/low-stock: what to restock, for the dashboard.
func (s *Server) handleAdminLowStock(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	set, err := settings.Load(r.Context(), s.q)
	if err != nil {
		return err
	}
	low, err := s.lowStock(r.Context(), set)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, low)
	return nil
}

type lowStockRow struct {
	VariantID   int64  `json:"variantId"`
	ProductID   int64  `json:"productId"`
	ProductName string `json:"productName"`
	Label       string `json:"label"`
	Name        string `json:"name"` // as orders show it: "Size M", "Metal"
	Sku         string `json:"sku"`
	Stock       int32  `json:"stock"`
	IsLimited   bool   `json:"isLimited"`
}

type lowStockList struct {
	Variants  []lowStockRow `json:"variants"`
	Threshold int           `json:"threshold"`
}

// lowStock: options on sale with low_stock_threshold or fewer pieces left.
func (s *Server) lowStock(ctx context.Context, set settings.Settings) (lowStockList, error) {
	rows, err := s.q.ListLowStock(ctx, int32(set.LowStockThreshold))
	if err != nil {
		return lowStockList{}, err
	}
	items := make([]lowStockRow, 0, len(rows))
	for _, v := range rows {
		items = append(items, lowStockRow{v.VariantID, v.ProductID, v.ProductName, v.Label, orders.VariantName(v.VariantKind, v.Label), v.Sku, v.Stock, v.IsLimited})
	}
	return lowStockList{Variants: items, Threshold: set.LowStockThreshold}, nil
}

func (s *Server) handleAdminProducts(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	query := r.URL.Query()
	var status *db.ProductStatus
	if raw := strings.ToUpper(strings.TrimSpace(query.Get("status"))); raw != "" {
		st, ok := productStatuses[raw]
		if !ok {
			return badRequest("BAD_QUERY", "status must be DRAFT, COMING_SOON, ACTIVE, SOLD_OUT or ARCHIVED.")
		}
		status = &st
	}
	var category *string
	if c := strings.TrimSpace(query.Get("category")); c != "" {
		category = &c
	}
	var patterns []string // nil = no search; each word in the name or a SKU
	if text := strings.TrimSpace(query.Get("q")); text != "" {
		if utf8.RuneCountInString(text) > maxSearchRunes {
			return badRequest("BAD_QUERY", "The search text is too long (at most 100 characters).")
		}
		patterns = searchPatterns(text)
	}
	s.runSweep(r) // SOLD_OUT runs older than archive_after_days move first
	rows, err := products.List(r.Context(), s.q, status, category, patterns)
	if err != nil {
		return err
	}
	counts := map[string]int64{"DRAFT": 0, "COMING_SOON": 0, "ACTIVE": 0, "SOLD_OUT": 0, "ARCHIVED": 0}
	countRows, err := s.q.CountProductsByStatus(r.Context())
	if err != nil {
		return err
	}
	for _, c := range countRows {
		counts[string(c.Status)] = c.N
	}
	writeJSON(w, http.StatusOK, map[string]any{"products": rows, "counts": counts})
	return nil
}

// POST /api/admin/products: a new product, always DRAFT.
func (s *Server) handleAdminCreateProduct(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	var in products.Input
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	id, err := products.Create(r.Context(), s.pool, in, s.now())
	if err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusCreated, id)
}

// GET /api/admin/products/{id}
func (s *Server) handleAdminProduct(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	return s.writeProduct(w, r, http.StatusOK, id)
}

// GET /api/admin/products/{id}/stock-book?offset=: older stock book rows.
// The product page already holds the newest products.MovementPage rows.
func (s *Server) handleAdminStockBook(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	offset, err := intParam(r.URL.Query().Get("offset"), 0, 0, 1_000_000, "offset")
	if err != nil {
		return err
	}
	rows, err := products.StockBook(r.Context(), s.q, id, int32(offset))
	if err != nil {
		return asAPIError(err)
	}
	writeJSON(w, http.StatusOK, map[string]any{"movements": rows, "pageSize": products.MovementPage})
	return nil
}

// PUT /api/admin/products/{id}: the whole product form.
func (s *Server) handleAdminUpdateProduct(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in products.Input
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	if err := products.Update(r.Context(), s.pool, id, in, s.now()); err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusOK, id)
}

type publishRequest struct {
	// The prices the admin saw on the "check the prices" screen.
	Prices []products.ConfirmedPrice `json:"prices"`
}

// POST /api/admin/products/{id}/publish {prices}: DRAFT or COMING_SOON -> ACTIVE.
func (s *Server) handleAdminPublish(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in publishRequest
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	if err := products.Publish(r.Context(), s.pool, id, in.Prices, admin.ID, s.now()); err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusOK, id)
}

type reasonRequest struct {
	Reason string `json:"reason"`
}

// POST /api/admin/products/{id}/archive {reason}: SOLD_OUT -> ARCHIVED.
func (s *Server) handleAdminArchive(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in reasonRequest
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	if err := products.Archive(r.Context(), s.pool, id, in.Reason, admin.ID, s.now()); err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusOK, id)
}

// POST /api/admin/products/{id}/reactivate {reason}: ARCHIVED -> ACTIVE (Owner, recorded).
func (s *Server) handleAdminReactivate(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in reasonRequest
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	if err := products.Reactivate(r.Context(), s.pool, id, in.Reason, admin.ID, s.now()); err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusOK, id)
}

// POST /api/admin/products/{id}/variants: a new variant (stock starts at 0).
func (s *Server) handleAdminAddVariant(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in products.VariantInput
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	if _, err := products.AddVariant(r.Context(), s.pool, id, in, admin.ID, s.now()); err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusCreated, id)
}

// PUT /api/admin/variants/{id}: label, note, photo, order, on/off (and the
// price while the product is a draft).
func (s *Server) handleAdminUpdateVariant(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in products.VariantInput
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	productID, err := products.UpdateVariant(r.Context(), s.pool, id, in, admin.ID, s.now())
	if err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusOK, productID)
}

// POST /api/admin/variants/{id}/stock {change, reason, note}
func (s *Server) handleAdminStock(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in products.StockInput
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	productID, err := products.ChangeStock(r.Context(), s.pool, id, in, admin.ID, s.now())
	if err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusOK, productID)
}

// POST /api/admin/variants/{id}/price-fix {pricePaisa, reason}
func (s *Server) handleAdminPriceFix(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in products.PriceFixInput
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	productID, err := products.PriceFix(r.Context(), s.pool, id, in, admin.ID, s.now())
	if err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusOK, productID)
}

// POST /api/admin/products/{id}/images {url, thumbUrl, shortName, alt}
func (s *Server) handleAdminAddImage(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in products.ImageInput
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	if err := products.AddImage(r.Context(), s.pool, s.images, id, in, s.now()); err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusCreated, id)
}

// PUT /api/admin/products/{id}/images/order {ids}: the first is the cover.
func (s *Server) handleAdminImageOrder(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in struct {
		IDs []int64 `json:"ids"`
	}
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	if err := products.ReorderImages(r.Context(), s.pool, id, in.IDs, s.now()); err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusOK, id)
}

// PUT /api/admin/images/{id} {url, thumbUrl, shortName, alt}
func (s *Server) handleAdminUpdateImage(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in products.ImageInput
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	productID, err := products.UpdateImage(r.Context(), s.pool, s.images, id, in, s.now())
	if err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusOK, productID)
}

// DELETE /api/admin/images/{id}: takes the photo off (the product stays).
func (s *Server) handleAdminRemoveImage(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	productID, err := products.RemoveImage(r.Context(), s.pool, id, s.now())
	if err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusOK, productID)
}

// POST /api/admin/products/{id}/coming-soon: DRAFT -> COMING_SOON.
func (s *Server) handleAdminShowComingSoon(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	if err := products.ShowComingSoon(r.Context(), s.pool, id, admin.ID, s.now()); err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusOK, id)
}

// POST /api/admin/products/{id}/hide: COMING_SOON -> DRAFT.
func (s *Server) handleAdminHideComingSoon(w http.ResponseWriter, r *http.Request, admin auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	if err := products.HideComingSoon(r.Context(), s.pool, id, admin.ID, s.now()); err != nil {
		return asAPIError(err)
	}
	return s.writeProduct(w, r, http.StatusOK, id)
}

// maxInterestsListed: the admin list shows the newest sign-ups.
const maxInterestsListed = 1000

// GET /api/admin/products/{id}/interests: who said "I'm interested", the
// goal and the count. Emails are only ever shown here, to the admin.
func (s *Server) handleAdminInterests(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	p, err := s.q.GetAdminProduct(r.Context(), id)
	if err != nil {
		return asAPIError(products.NotFoundAsProduct(err))
	}
	district := districtFilter(r)
	rows, err := s.q.ListInterestsForProduct(r.Context(), db.ListInterestsForProductParams{ProductID: id, District: district, MaxRows: maxInterestsListed})
	if err != nil {
		return err
	}
	districts, err := s.q.CountInterestDistricts(r.Context(), id)
	if err != nil {
		return err
	}
	counts, err := s.q.CountInterestsForProducts(r.Context(), []int64{id})
	if err != nil {
		return err
	}
	set, err := settings.Load(r.Context(), s.q)
	if err != nil {
		return err
	}
	type item struct {
		Name     string    `json:"name"`
		District string    `json:"district"`
		Email    string    `json:"email"`
		At       time.Time `json:"at"`
		SignedIn bool      `json:"signedIn"` // tapped while signed in to a customer account
	}
	items := make([]item, 0, len(rows))
	for _, x := range rows {
		items = append(items, item{x.Name, x.District, x.Email, x.CreatedAt, x.SignedIn})
	}
	var count int32
	if len(counts) == 1 {
		count = counts[0].Interested
	}
	goal := int32(set.DefaultInterestGoal)
	if p.InterestGoal != nil {
		goal = *p.InterestGoal
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"interests": items, "count": count, "goal": goal,
		"ownGoal": p.InterestGoal, "defaultGoal": set.DefaultInterestGoal,
		"districts": districtCounts(districts), "district": district,
	})
	return nil
}

type interestGoalRequest struct {
	Goal *int32 `json:"goal"` // null = the default_interest_goal setting
}

// PUT /api/admin/products/{id}/interest-goal {goal}
func (s *Server) handleAdminInterestGoal(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in interestGoalRequest
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	if err := products.SetInterestGoal(r.Context(), s.q, id, in.Goal, s.now()); err != nil {
		return asAPIError(err)
	}
	return s.handleAdminInterests(w, r, auth.Admin{})
}

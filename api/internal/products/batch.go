package products

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/abs-rio09/drakon/api/internal/db"
	"github.com/abs-rio09/drakon/api/internal/words"
)

// BatchLine is one variant of the first batch: its final price and how
// many pieces were made.
type BatchLine struct {
	VariantID  int64 `json:"variantId"`
	PricePaisa int64 `json:"pricePaisa"`
	Pieces     int32 `json:"pieces"`
}

// BatchInput: POST /api/admin/products/{id}/start-batch.
type BatchInput struct {
	Lines []BatchLine `json:"lines"`
}

// StartBatch is the end of a coming-soon demo: enough people said they are
// interested, the first batch is made, and the product goes on sale. In one
// transaction it sets each active variant's final price, adds the new
// pieces to the stock book (RESTOCK "First batch") and publishes the
// product with the same checks as Publish. Either all of it happens or
// none of it does.
//
// Every active variant must be in the list exactly once, so the admin has
// looked at every price that goes live (like the Publish confirm screen).
func StartBatch(ctx context.Context, pool *pgxpool.Pool, productID int64, in BatchInput, adminID int64, now time.Time) error {
	f := map[string]string{}
	seen := map[int64]bool{}
	pieces := int64(0)
	for _, l := range in.Lines {
		key := fmt.Sprintf("lines.%d", l.VariantID)
		switch {
		case seen[l.VariantID]:
			f[key] = "This option is in the list twice."
		case l.PricePaisa <= 0 || l.PricePaisa > MaxPricePaisa:
			f[key] = "Enter a price above ৳0 (and under ৳10,00,000)."
		case l.Pieces < 0 || l.Pieces > maxStockChange:
			f[key] = "Enter how many pieces were made (0 or more)."
		}
		seen[l.VariantID] = true
		pieces += int64(l.Pieces)
	}
	if len(in.Lines) == 0 {
		f["lines"] = "Give a price and the number of pieces for each option."
	} else if pieces == 0 && len(f) == 0 {
		f["lines"] = "Enter how many pieces were made."
	}
	if len(f) > 0 {
		return invalid(f)
	}

	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		q := db.New(tx)
		before, err := Load(ctx, q, productID)
		if err != nil {
			return notFoundAs(err, errNoProduct)
		}
		// Variants first, then the product (the order checkout uses), so the
		// two never wait for each other in a circle.
		ids := make([]int64, 0, len(before.Variants))
		for _, v := range before.Variants {
			ids = append(ids, v.ID)
		}
		sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })
		for _, id := range ids {
			if _, err := q.LockVariant(ctx, id); err != nil {
				return err
			}
		}
		p, err := q.LockProduct(ctx, productID)
		if err != nil {
			return notFoundAs(err, errNoProduct)
		}
		if p.Status != db.ProductStatusCOMINGSOON {
			return refuse("NOT_COMING_SOON", "Only a coming-soon product can start its first batch.")
		}
		full, err := Load(ctx, q, productID)
		if err != nil {
			return err
		}

		active := map[int64]Variant{}
		for _, v := range full.Variants {
			if v.IsActive {
				active[v.ID] = v
			}
		}
		for _, l := range in.Lines {
			if _, ok := active[l.VariantID]; !ok {
				return refuse("BATCH_CHANGED", "The options changed since you opened this page. Look at them again.")
			}
		}
		if len(in.Lines) != len(active) {
			return refuse("BATCH_CHANGED", "The options changed since you opened this page. Look at them again.")
		}

		for _, l := range in.Lines {
			if active[l.VariantID].PricePaisa != l.PricePaisa {
				if err := q.SetVariantPrice(ctx, db.SetVariantPriceParams{ID: l.VariantID, PricePaisa: l.PricePaisa}); err != nil {
					return err
				}
			}
			if l.Pieces == 0 {
				continue
			}
			if _, err := q.ChangeStock(ctx, db.ChangeStockParams{ID: l.VariantID, Change: l.Pieces}); err != nil {
				return err
			}
			if err := q.InsertInventoryMovement(ctx, db.InsertInventoryMovementParams{
				VariantID: l.VariantID, Change: l.Pieces, Reason: db.InventoryReasonRESTOCK,
				Note: "First batch", ByAdminID: &adminID,
			}); err != nil {
				return err
			}
		}

		after, err := Load(ctx, q, productID)
		if err != nil {
			return err
		}
		if problems := publishProblems(after); len(problems) > 0 {
			return refuse("CANNOT_PUBLISH", strings.Join(problems, " "))
		}
		if err := q.SetProductStatus(ctx, db.SetProductStatusParams{ID: productID, Status: db.ProductStatusACTIVE, At: now}); err != nil {
			return err
		}
		reason := priceList(after) + " (first batch: " + words.Count(int(pieces), "piece") + ")"
		return event(ctx, q, productID, db.ProductEventTypePUBLISH, reason,
			strp(string(db.ProductStatusCOMINGSOON)), strp(string(db.ProductStatusACTIVE)), adminID, now)
	})
}

package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// Business-rule refusals that had no test yet (found with a coverage scan,
// docs/LONG_LOG.md). Each one protects money, stock or the record.

// Rule 10: the owner confirms every price before going live. A confirmation
// that misses an option, or names one that is not there, is refused.
func TestAdminPublishNeedsEveryPriceConfirmed(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	id, vid := draftProduct(t, c, "Two option deck")
	status, body := c.do("POST", fmt.Sprintf("/api/admin/products/%d/variants", id),
		map[string]any{"sku": fmt.Sprintf("TST-%d-B", id), "label": "Foil", "pricePaisa": 250000})
	if status != http.StatusCreated {
		t.Fatalf("second variant: %d %v", status, body)
	}
	path := fmt.Sprintf("/api/admin/products/%d/publish", id)
	for name, prices := range map[string][]map[string]any{
		"one option missing": {{"variantId": vid, "pricePaisa": 160000}},
		"an extra option": {
			{"variantId": vid, "pricePaisa": 160000}, {"variantId": vid + 1000, "pricePaisa": 1},
			{"variantId": vid + 1, "pricePaisa": 250000},
		},
		"nothing confirmed": {},
	} {
		status, body := c.do("POST", path, map[string]any{"prices": prices})
		if status != http.StatusConflict || errorCode(body) != "PRICES_CHANGED" {
			t.Errorf("%s: %d %v", name, status, body)
		}
	}
	if st := queryString(t, "SELECT status::text FROM products WHERE id = $1", id); st != "DRAFT" {
		t.Fatalf("status after refused publishes = %s", st)
	}
	if status, body := publish(t, c, id); status != 200 {
		t.Fatalf("publish with every price: %d %v", status, body)
	}
}

// Rule 9: an archived run is finished; it cannot grow a new option.
func TestAdminArchivedProductGetsNoNewVariant(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	id, _ := draftProduct(t, c, "Finished deck")
	publish(t, c, id)
	exec(t, "UPDATE products SET status = 'ARCHIVED', sold_out_at = now(), archived_at = now() WHERE id = $1", id)
	status, body := c.do("POST", fmt.Sprintf("/api/admin/products/%d/variants", id),
		map[string]any{"sku": fmt.Sprintf("TST-%d-X", id), "label": "Gold", "pricePaisa": 990000, "reason": "Collectors asked for gold"})
	if status != http.StatusConflict || errorCode(body) != "ARCHIVED" {
		t.Fatalf("new variant on an archived product: %d %v", status, body)
	}
	if n := queryInt(t, "SELECT count(*) FROM product_variants WHERE product_id = $1", id); n != 1 {
		t.Fatalf("variants = %d, want 1", n)
	}
}

// A price fix to the price it already has would add a record that changes
// nothing; it is refused on the price box.
func TestAdminPriceFixToTheSamePriceIsRefused(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	id, vid := draftProduct(t, c, "Same price deck")
	publish(t, c, id)
	status, body := c.do("POST", fmt.Sprintf("/api/admin/variants/%d/price-fix", vid),
		map[string]any{"pricePaisa": 160000, "reason": "Checking the price again"})
	if status != http.StatusUnprocessableEntity || fieldError(body, "pricePaisa") == "" {
		t.Fatalf("price fix to the same price: %d %v", status, body)
	}
	if n := queryInt(t, "SELECT count(*) FROM product_events WHERE product_id = $1 AND type = 'PRICE_FIX'", id); n != 0 {
		t.Fatalf("PRICE_FIX events = %d, want 0", n)
	}
}

// "Newer edition" links an archived run to the next one; a product cannot
// point at itself (the archive card would link to its own page).
func TestAdminProductCannotFollowItself(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	id, _ := draftProduct(t, c, "Self deck")
	_, body := c.do("GET", fmt.Sprintf("/api/admin/products/%d", id), nil)
	slug, _ := productOf(body)["slug"].(string)
	b := newProductBody("Self deck")
	b["successorSlug"] = slug
	status, body := c.do("PUT", fmt.Sprintf("/api/admin/products/%d", id), b)
	if status != http.StatusUnprocessableEntity || fieldError(body, "successorSlug") == "" {
		t.Fatalf("successor = itself (%q): %d %v", slug, status, body)
	}
}

// Shipping needs the courier's name (part 8, step 4); the buyer sees it on Track.
func TestAdminShipNeedsACourier(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	number, _ := placeTestOrder(t, s, "01712345678", line(variantID(t, "BALL-5"), 1))
	move(c, number, "CONFIRMED")
	for name, body := range map[string]map[string]any{
		"no courier":        {"to": "SHIPPED", "trackingCode": "SF-1"},
		"spaces only":       {"to": "SHIPPED", "courierName": "   ", "trackingCode": "SF-1"},
		"courier too long":  {"to": "SHIPPED", "courierName": strings.Repeat("x", 61), "trackingCode": "SF-1"},
		"tracking too long": {"to": "SHIPPED", "courierName": "Steadfast", "trackingCode": strings.Repeat("9", 101)},
	} {
		status, resp := c.do("POST", "/api/admin/orders/"+number+"/status", body)
		field := "courierName"
		if name == "tracking too long" {
			field = "trackingCode"
		}
		if status != http.StatusUnprocessableEntity || fieldError(resp, field) == "" {
			t.Errorf("%s: %d %v", name, status, resp)
		}
	}
	if st := queryString(t, "SELECT status::text FROM orders WHERE order_number = $1", number); st != "CONFIRMED" {
		t.Fatalf("status = %s, want CONFIRMED", st)
	}
}

// The return form's checks (rule 3): each problem lands on its own box and
// nothing is saved.
func TestAdminReturnFormChecks(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	number, items := deliveredOrder(t, s, c, "01712345678", line(variantID(t, "BALL-5"), 2))
	path := "/api/admin/orders/" + number + "/returns"
	one := []map[string]any{back(items[0], 1, true)}
	cases := []struct {
		name  string
		edit  func(b map[string]any)
		field string
	}{
		{"who pays unknown", func(b map[string]any) {
			b["reasonType"], b["deliveryPaidBy"], b["conditionChecked"] = "OTHER", "NOBODY", true
		}, "deliveryPaidBy"},
		{"refund below zero", func(b map[string]any) { b["refundPaisa"] = -100 }, "refundPaisa"},
		{"reference too long", func(b map[string]any) { b["refundRef"] = strings.Repeat("R", 61) }, "refundRef"},
		{"note too long", func(b map[string]any) { b["note"] = strings.Repeat("n", 501) }, "note"},
		{"same line twice", func(b map[string]any) {
			b["items"] = []map[string]any{back(items[0], 1, true), back(items[0], 1, true)}
		}, "items"},
		{"zero pieces", func(b map[string]any) { b["items"] = []map[string]any{back(items[0], 0, true)} }, "items"},
	}
	for _, tc := range cases {
		b := returnBody(one, 180000)
		tc.edit(b)
		status, body := c.do("POST", path, b)
		if status != http.StatusUnprocessableEntity || fieldError(body, tc.field) == "" {
			t.Errorf("%s: %d %v", tc.name, status, body)
		}
	}
	if n := queryInt(t, "SELECT count(*) FROM returns r JOIN orders o ON o.id = r.order_id WHERE o.order_number = $1", number); n != 0 {
		t.Fatalf("returns saved = %d, want 0", n)
	}
}

// A refund is only recorded against cash that was collected. A delivered
// order always has it; if the payment row is ever not COLLECTED, the return
// is refused instead of refunding money that never came in.
func TestAdminReturnNeedsACollectedPayment(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	number, items := deliveredOrder(t, s, c, "01712345678", line(variantID(t, "BALL-5"), 1))
	exec(t, "UPDATE payments SET status = 'PENDING', collected_at = NULL WHERE order_id = (SELECT id FROM orders WHERE order_number = $1)", number)
	status, body := c.do("POST", "/api/admin/orders/"+number+"/returns", returnBody([]map[string]any{back(items[0], 1, true)}, 180000))
	if status != http.StatusConflict || errorCode(body) != "NOT_PAID" {
		t.Fatalf("return without a collected payment: %d %v", status, body)
	}
	if n := queryInt(t, "SELECT stock FROM product_variants WHERE id = $1", variantID(t, "BALL-5")); n != 19 {
		t.Fatalf("stock = %d, want 19 (nothing put back)", n)
	}
}

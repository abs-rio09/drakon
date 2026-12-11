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

// The option, photo and stock forms: each problem on its own box, never a
// server error.
func TestAdminVariantPhotoAndStockFormChecks(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	id, vid := draftProduct(t, c, "Form check deck")
	variants := fmt.Sprintf("/api/admin/products/%d/variants", id)
	good := func() map[string]any {
		return map[string]any{"sku": fmt.Sprintf("TST-%d-N", id), "label": "Foil", "pricePaisa": 250000}
	}
	for _, tc := range []struct {
		name  string
		edit  func(b map[string]any)
		field string
	}{
		{"sku with spaces", func(b map[string]any) { b["sku"] = "HD 02" }, "sku"},
		{"sku of one letter", func(b map[string]any) { b["sku"] = "H" }, "sku"},
		{"no label", func(b map[string]any) { b["label"] = "  " }, "label"},
		{"label too long", func(b map[string]any) { b["label"] = strings.Repeat("L", 61) }, "label"},
		{"note too long", func(b map[string]any) { b["note"] = strings.Repeat("n", 121) }, "note"},
		{"price 0", func(b map[string]any) { b["pricePaisa"] = 0 }, "pricePaisa"},
		{"price over the top", func(b map[string]any) { b["pricePaisa"] = 100_000_001 }, "pricePaisa"},
		{"photo that is not there", func(b map[string]any) { b["imageIndex"] = 5 }, "imageIndex"},
		{"photo number below 0", func(b map[string]any) { b["imageIndex"] = -1 }, "imageIndex"},
	} {
		b := good()
		tc.edit(b)
		status, body := c.do("POST", variants, b)
		if status != http.StatusUnprocessableEntity || fieldError(body, tc.field) == "" {
			t.Errorf("variant, %s: %d %v", tc.name, status, body)
		}
	}

	images := fmt.Sprintf("/api/admin/products/%d/images", id)
	for _, tc := range []struct {
		name  string
		body  map[string]any
		field string
	}{
		{"no description", map[string]any{"url": "/img/p-logo-tee.webp", "alt": " "}, "alt"},
		{"description too long", map[string]any{"url": "/img/p-logo-tee.webp", "alt": strings.Repeat("a", 201)}, "alt"},
		{"short name too long", map[string]any{"url": "/img/p-logo-tee.webp", "alt": "Tee", "shortName": strings.Repeat("s", 41)}, "shortName"},
		{"bad thumbnail", map[string]any{"url": "/img/p-logo-tee.webp", "alt": "Tee", "thumbUrl": "javascript:alert(1)"}, "thumbUrl"},
	} {
		status, body := c.do("POST", images, tc.body)
		if status != http.StatusUnprocessableEntity || fieldError(body, tc.field) == "" {
			t.Errorf("photo, %s: %d %v", tc.name, status, body)
		}
	}

	for _, tc := range []struct {
		name         string
		change       int
		reason, note string
		field        string
	}{
		{"change 0", 0, "RESTOCK", "From the printer", "change"},
		{"too many at once", 100_001, "RESTOCK", "From the printer", "change"},
		{"restock that takes away", -2, "RESTOCK", "From the printer", "change"},
		{"unknown reason", 2, "GIFT", "From the printer", "reason"},
		{"no note", 2, "RESTOCK", "", "note"},
		{"note too long", 2, "RESTOCK", strings.Repeat("n", 301), "note"},
	} {
		status, body := stock(t, c, vid, tc.change, tc.reason, tc.note)
		if status != http.StatusUnprocessableEntity || fieldError(body, tc.field) == "" {
			t.Errorf("stock, %s: %d %v", tc.name, status, body)
		}
	}
	if n := queryInt(t, "SELECT stock FROM product_variants WHERE id = $1", vid); n != 10 {
		t.Fatalf("stock = %d, want 10 (nothing changed)", n)
	}
}

// Delivery areas (rule 5): the remaining form checks, on add and on edit.
func TestAdminAreaFormChecks(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	zone := int64(queryInt(t, "SELECT id FROM delivery_zones WHERE is_active ORDER BY id LIMIT 1"))
	area := int64(queryInt(t, "SELECT id FROM delivery_areas ORDER BY id LIMIT 1"))
	for _, tc := range []struct {
		name  string
		body  map[string]any
		field string
	}{
		{"label of one letter", map[string]any{"district": "Chattogram", "label": " C ", "zoneId": zone}, "label"},
		{"label too long", map[string]any{"district": "Chattogram", "label": strings.Repeat("c", 61), "zoneId": zone}, "label"},
		{"hint too long", map[string]any{"district": "Chattogram", "label": "Chattogram city", "hint": strings.Repeat("h", 101), "zoneId": zone}, "hint"},
		{"zone that is not there", map[string]any{"district": "Chattogram", "label": "Chattogram city", "zoneId": 999999}, "zoneId"},
	} {
		status, body := c.do("POST", "/api/admin/delivery/areas", tc.body)
		if status != http.StatusUnprocessableEntity || fieldError(body, tc.field) == "" {
			t.Errorf("add, %s: %d %v", tc.name, status, body)
		}
	}
	status, body := c.do("PUT", fmt.Sprintf("/api/admin/delivery/areas/%d", area), map[string]any{"label": "Somewhere", "zoneId": zone})
	if status != http.StatusUnprocessableEntity || fieldError(body, "isActive") == "" {
		t.Fatalf("edit without on/off: %d %v", status, body)
	}
	if n := queryInt(t, "SELECT count(*) FROM delivery_areas WHERE district = 'Chattogram'"); n != 1 {
		t.Fatalf("Chattogram areas = %d, want the 1 from the seed", n)
	}
}

// The running-low list names an option as orders do: "Size L", not "L".
func TestAdminLowStockNamesTheOption(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	exec(t, "UPDATE product_variants SET stock = 50")
	exec(t, "UPDATE product_variants SET stock = 1 WHERE sku = 'HD02-L'")
	_, body := c.do("GET", "/api/admin/products/low-stock", nil)
	rows := list(body, "variants")
	if len(rows) != 1 {
		t.Fatalf("variants = %v", rows)
	}
	if row := rows[0].(map[string]any); row["name"] != "Size L" || row["label"] != "L" {
		t.Fatalf("row = %v", row)
	}
}

// Archive and reactivate reasons go into the product's record: over the
// limit they are refused on the reason box, and nothing changes.
func TestAdminArchiveAndReactivateReasonLimit(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	drone := int64(queryInt(t, "SELECT id FROM products WHERE slug = 'midnight-circuit-desk-drone'"))
	path := fmt.Sprintf("/api/admin/products/%d", drone)
	long := strings.Repeat("r", 301)
	stock(t, c, variantID(t, "DRN-01"), -3, "ADJUST", "Three arrived broken") // SOLD_OUT
	if status, body := c.do("POST", path+"/archive", map[string]any{"reason": long}); status != http.StatusUnprocessableEntity || fieldError(body, "reason") == "" {
		t.Fatalf("archive with a long reason: %d %v", status, body)
	}
	if st := queryString(t, "SELECT status::text FROM products WHERE id = $1", drone); st != "SOLD_OUT" {
		t.Fatalf("status = %s, want SOLD_OUT", st)
	}
	c.do("POST", path+"/archive", map[string]any{"reason": "Done with this run"})
	if status, body := c.do("POST", path+"/reactivate", map[string]any{"reason": long}); status != http.StatusUnprocessableEntity || fieldError(body, "reason") == "" {
		t.Fatalf("reactivate with a long reason: %d %v", status, body)
	}
	if st := queryString(t, "SELECT status::text FROM products WHERE id = $1", drone); st != "ARCHIVED" {
		t.Fatalf("status = %s, want ARCHIVED", st)
	}
}

// Rule 3: returns are open for return_days after delivery, to the hour.
func TestAdminReturnWindowEdge(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	exec(t, "UPDATE settings SET value = '3' WHERE key = 'return_days'")
	inside, insideItems := deliveredOrder(t, s, c, "01712345678", line(variantID(t, "BALL-5"), 1))
	outside, outsideItems := deliveredOrder(t, s, c, "01812345678", line(variantID(t, "BALL-5"), 1))
	exec(t, "UPDATE orders SET delivered_at = now() - interval '3 days' + interval '1 hour' WHERE order_number = $1", inside)
	exec(t, "UPDATE orders SET delivered_at = now() - interval '3 days' - interval '1 hour' WHERE order_number = $1", outside)
	if status, body := c.do("POST", "/api/admin/orders/"+inside+"/returns", returnBody([]map[string]any{back(insideItems[0], 1, true)}, 0)); status != 200 {
		t.Fatalf("one hour before the window closes: %d %v", status, body)
	}
	if status, body := c.do("POST", "/api/admin/orders/"+outside+"/returns", returnBody([]map[string]any{back(outsideItems[0], 1, true)}, 0)); status != http.StatusConflict || errorCode(body) != "RETURN_WINDOW_OVER" {
		t.Fatalf("one hour after the window closed: %d %v", status, body)
	}
}

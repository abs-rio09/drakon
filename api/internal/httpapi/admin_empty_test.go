package httpapi

import (
	"net/http"
	"testing"
)

// On launch day every list is empty. An empty list must come back as []
// (JSON null would make the admin page crash on .map). The database has no
// sample data here, only the settings and delivery zones from the migrations.
func TestAdminListsAreEmptyArraysNotNull(t *testing.T) {
	s := newTestServer(t, false)
	c := loginOwner(t, s)
	cases := []struct{ path, key string }{
		{"/api/admin/orders", "orders"},
		{"/api/admin/orders/call-list", "orders"},
		{"/api/admin/blocked-phones", "phones"},
		{"/api/admin/products", "products"},
		{"/api/admin/products/low-stock", "variants"},
		{"/api/admin/categories", "categories"},
		{"/api/admin/reports/summary", "days"},
		{"/api/admin/reports/summary", "topProducts"},
		{"/api/admin/delivery/suggestions?district=Dhaka", "suggestions"},
	}
	for _, tc := range cases {
		status, body := c.do("GET", tc.path, nil)
		if status != http.StatusOK {
			t.Errorf("%s: status %d %v", tc.path, status, body)
			continue
		}
		v, ok := body[tc.key]
		if !ok {
			t.Errorf("%s: no %q in %v", tc.path, tc.key, body)
			continue
		}
		if _, isList := v.([]any); !isList {
			t.Errorf("%s: %q = %#v, want an empty list []", tc.path, tc.key, v)
		}
	}
}

package httpapi

import (
	"context"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// The data in migration 00010 must fit our districts: every delivery area
// gets at least one suggestion, and no suggestion names a district (or a
// Dhaka card) that does not exist. Fails if a district name is misspelled.
func TestAreaSuggestionsMatchDistricts(t *testing.T) {
	newTestServer(t, false)
	ctx := context.Background()

	var unknown []string
	rows, err := testDB.Pool.Query(ctx, `
		SELECT DISTINCT s.district FROM area_suggestions s
		WHERE NOT EXISTS (SELECT 1 FROM delivery_areas a WHERE a.district = s.district)`)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var d string
		if err := rows.Scan(&d); err != nil {
			t.Fatal(err)
		}
		unknown = append(unknown, d)
	}
	if rows.Err() != nil || len(unknown) > 0 {
		t.Fatalf("suggestions for unknown districts: %v %v", unknown, rows.Err())
	}

	var wrongCard int
	if err := testDB.Pool.QueryRow(ctx, `
		SELECT count(*) FROM area_suggestions s
		JOIN delivery_areas a ON a.id = s.city_area_id
		WHERE a.district <> s.district`).Scan(&wrongCard); err != nil || wrongCard != 0 {
		t.Fatalf("%d suggestions point at another district's area (%v)", wrongCard, err)
	}

	var empty []string
	rows, err = testDB.Pool.Query(ctx, `
		SELECT a.district || ' / ' || a.area_label FROM delivery_areas a
		WHERE NOT EXISTS (
			SELECT 1 FROM area_suggestions s
			WHERE s.district = a.district AND (s.city_area_id IS NULL OR s.city_area_id = a.id))`)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var d string
		if err := rows.Scan(&d); err != nil {
			t.Fatal(err)
		}
		empty = append(empty, d)
	}
	if rows.Err() != nil || len(empty) > 0 {
		t.Fatalf("delivery areas without suggestions: %v %v", empty, rows.Err())
	}
}

// areaSuggestions returns the suggestions of one district's area from
// GET /api/delivery/areas.
func areaSuggestions(t *testing.T, body map[string]any, district, label string) []string {
	t.Helper()
	for _, d := range list(body, "districts") {
		m := d.(map[string]any)
		if m["name"] != district {
			continue
		}
		for _, a := range m["areas"].([]any) {
			am := a.(map[string]any)
			if am["label"] != label {
				continue
			}
			out := []string{}
			for _, s := range am["suggestions"].([]any) {
				out = append(out, s.(string))
			}
			return out
		}
	}
	t.Fatalf("no area %s / %s", district, label)
	return nil
}

func TestDeliveryAreasCarrySuggestions(t *testing.T) {
	s := newTestServer(t, false)
	_, body := do(t, s, http.MethodGet, "/api/delivery/areas", nil)

	sylhet := areaSuggestions(t, body, "Sylhet", "Sylhet")
	if !slices.Contains(sylhet, "Beanibazar") || slices.Contains(sylhet, "Savar") {
		t.Fatalf("Sylhet: %v", sylhet)
	}
	city := areaSuggestions(t, body, "Dhaka", "Dhaka city")
	outside := areaSuggestions(t, body, "Dhaka", "Outside Dhaka city")
	if len(city) != 50 || !slices.Contains(city, "Mirpur Model") || slices.Contains(city, "Savar") {
		t.Fatalf("Dhaka city: %d %v", len(city), city)
	}
	if !slices.Equal(outside, []string{"Dhamrai", "Dohar", "Keraniganj", "Nawabganj", "Savar"}) {
		t.Fatalf("Outside Dhaka city: %v", outside)
	}
	if got := areaSuggestions(t, body, "Cox's Bazar", "Cox's Bazar"); !slices.Contains(got, "Teknaf") {
		t.Fatalf("Cox's Bazar: %v", got)
	}

	// A name the Owner turned off is no longer suggested.
	if _, err := testDB.Pool.Exec(context.Background(),
		`UPDATE area_suggestions SET is_active = false WHERE district = 'Sylhet' AND name = 'Beanibazar'`); err != nil {
		t.Fatal(err)
	}
	_, body = do(t, s, http.MethodGet, "/api/delivery/areas", nil)
	if slices.Contains(areaSuggestions(t, body, "Sylhet", "Sylhet"), "Beanibazar") {
		t.Fatal("inactive suggestion is still listed")
	}
}

func TestAdminSuggestionsAddAndTurnOff(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	shopNames := func(district string) []string {
		t.Helper()
		_, body := do(t, s, http.MethodGet, "/api/delivery/areas", nil)
		names := []string{}
		for _, d := range body["districts"].([]any) {
			dist := d.(map[string]any)
			if dist["name"] != district {
				continue
			}
			for _, a := range dist["areas"].([]any) {
				for _, n := range a.(map[string]any)["suggestions"].([]any) {
					names = append(names, n.(string))
				}
			}
		}
		return names
	}

	status, body := c.do("POST", "/api/admin/delivery/suggestions", map[string]any{"district": "Bagerhat", "cityAreaId": nil, "name": "  Daulatpur Bazar "})
	if status != 200 {
		t.Fatalf("add: %d %v", status, body)
	}
	if !slices.Contains(shopNames("Bagerhat"), "Daulatpur Bazar") {
		t.Fatal("the shop does not offer the new name")
	}

	// The same name twice is refused, even with another spelling of spaces.
	status, body = c.do("POST", "/api/admin/delivery/suggestions", map[string]any{"district": "Bagerhat", "name": "Daulatpur Bazar"})
	if status != 422 || body["error"].(map[string]any)["fields"].(map[string]any)["name"] == nil {
		t.Fatalf("duplicate: %d %v", status, body)
	}

	var id int64
	for _, row := range suggestionRows(t, c, "Bagerhat") {
		if row["name"] == "Daulatpur Bazar" {
			id = int64(num(row["id"]))
		}
	}
	if status, body = c.do("PUT", "/api/admin/delivery/suggestions/"+strconv.FormatInt(id, 10), map[string]any{"isActive": false}); status != 200 {
		t.Fatalf("off: %d %v", status, body)
	}
	if slices.Contains(shopNames("Bagerhat"), "Daulatpur Bazar") {
		t.Fatal("the shop still offers a name that is off")
	}
	// Off is not deleted: the admin still sees it.
	found := false
	for _, row := range suggestionRows(t, c, "Bagerhat") {
		found = found || (row["name"] == "Daulatpur Bazar" && row["isActive"] == false)
	}
	if !found {
		t.Fatal("a name turned off left the admin list")
	}
}

func suggestionRows(t *testing.T, c *adminClient, district string) []map[string]any {
	t.Helper()
	status, body := c.do("GET", "/api/admin/delivery/suggestions?district="+district, nil)
	if status != 200 {
		t.Fatalf("list: %d %v", status, body)
	}
	rows := []map[string]any{}
	for _, r := range body["suggestions"].([]any) {
		rows = append(rows, r.(map[string]any))
	}
	return rows
}

func TestAdminSuggestionsRefusals(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)
	if status, body := c.do("GET", "/api/admin/delivery/suggestions?district=Atlantis", nil); status != 400 || errorCode(body) != "BAD_QUERY" {
		t.Fatalf("unknown district: %d %v", status, body)
	}
	dhakaArea := queryInt(t, "SELECT id FROM delivery_areas WHERE district = 'Dhaka' LIMIT 1")
	for _, in := range []map[string]any{
		{"district": "Atlantis", "name": "Somewhere"},
		{"district": "Bagerhat", "name": "x"},
		{"district": "Bagerhat", "name": strings.Repeat("ন", 61)},
		{"district": "Bagerhat", "name": "Somewhere", "cityAreaId": dhakaArea}, // another district's area
	} {
		if status, body := c.do("POST", "/api/admin/delivery/suggestions", in); status != 422 {
			t.Fatalf("%v: %d %v", in, status, body)
		}
	}
	// 60 Bangla letters are fine (letters, not bytes).
	if status, body := c.do("POST", "/api/admin/delivery/suggestions", map[string]any{"district": "Bagerhat", "name": strings.Repeat("ন", 60)}); status != 200 {
		t.Fatalf("Bangla name: %d %v", status, body)
	}
	if status, _ := c.do("PUT", "/api/admin/delivery/suggestions/99999999", map[string]any{"isActive": false}); status != 404 {
		t.Fatalf("unknown id: %d", status)
	}
	if status, _ := c.do("PUT", "/api/admin/delivery/suggestions/1", map[string]any{}); status != 422 {
		t.Fatalf("no isActive: %d", status)
	}
}

package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/db"
)

// auditedTables are the tables with the audit trigger (migration 00013).
// The Activity page can filter by them; TestEveryBusinessTableIsAudited
// checks this list against the database.
var auditedTables = []string{
	"orders", "order_items", "payments", "returns", "return_items", "blocked_phones",
	"categories", "products", "product_details", "product_images", "product_variants", "product_interests",
	"settings", "delivery_zones", "delivery_areas", "area_suggestions", "customer_reports", "product_reviews", "agent_suggestions",
}

const activityPageSize = 50

type activityEntry struct {
	ID          int64           `json:"id"`
	At          time.Time       `json:"at"`
	RequestID   string          `json:"requestId"`
	Action      string          `json:"action"`
	TargetTable string          `json:"targetTable"`
	TargetID    string          `json:"targetId"`
	TargetLabel string          `json:"targetLabel"`
	Op          string          `json:"op"`
	Before      json.RawMessage `json:"before"`
	After       json.RawMessage `json:"after"`
}

// GET /api/admin/activity?table=settings&id=cod_confirm_hours&before=345
// GET /api/admin/activity?product=12   (or ?order=7, or ?order=DRK-AB2CDE)
// The audit log, newest first, 50 rows a page. table and id narrow it to one
// table or one row; product / order to one product or order with its
// variants, photos, items, payments and returns (the History panels).
// before is the nextBefore of the last page; 0 = no older rows.
func (s *Server) handleAdminActivity(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	q := r.URL.Query()
	table, id := q.Get("table"), q.Get("id")
	if table != "" && !slices.Contains(auditedTables, table) {
		return errorf(http.StatusBadRequest, "BAD_TABLE", "There is no activity list for this table.")
	}
	if id != "" && (table == "" || len(id) > 100) {
		return errorf(http.StatusBadRequest, "BAD_TARGET", "Choose a table to look up one row.")
	}
	subject := ""
	for _, kind := range []string{"product", "order"} {
		v := q.Get(kind)
		if v == "" {
			continue
		}
		if subject != "" || table != "" {
			return errorf(http.StatusBadRequest, "BAD_TARGET", "Choose one product or one order.")
		}
		if kind == "order" && strings.HasPrefix(strings.ToUpper(v), "DRK-") {
			// The order pages know the order number, not the id.
			oid, err := s.q.OrderIDByNumber(r.Context(), strings.ToUpper(v))
			if errors.Is(err, pgx.ErrNoRows) {
				writeJSON(w, http.StatusOK, map[string]any{"entries": []activityEntry{}, "nextBefore": 0})
				return nil
			}
			if err != nil {
				return err
			}
			v = strconv.FormatInt(oid, 10)
		}
		n, err := strconv.ParseInt(v, 10, 64)
		if err != nil || n <= 0 {
			return errorf(http.StatusBadRequest, "BAD_TARGET", "Choose one product or one order.")
		}
		subject = kind + "s:" + strconv.FormatInt(n, 10)
	}
	var before int64
	if v := q.Get("before"); v != "" {
		n, err := strconv.ParseInt(v, 10, 64)
		if err != nil || n <= 0 {
			return errorf(http.StatusBadRequest, "BAD_PAGE", "This page of the activity list does not exist.")
		}
		before = n
	}
	rows, err := s.q.ListAuditLog(r.Context(), db.ListAuditLogParams{
		BeforeID: before, TargetTable: table, TargetID: id, Subject: subject, MaxRows: activityPageSize + 1,
	})
	if err != nil {
		return err
	}
	var next int64
	if len(rows) > activityPageSize {
		rows = rows[:activityPageSize]
		next = rows[len(rows)-1].ID
	}
	entries := make([]activityEntry, 0, len(rows))
	for _, row := range rows {
		entries = append(entries, activityEntry{
			ID: row.ID, At: row.At, RequestID: row.RequestID, Action: row.Action,
			TargetTable: row.TargetTable, TargetID: row.TargetID, TargetLabel: row.TargetLabel, Op: row.Op,
			Before: rawOrNull(row.Before), After: rawOrNull(row.After),
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"entries": entries, "nextBefore": next})
	return nil
}

func rawOrNull(b []byte) json.RawMessage {
	if len(b) == 0 {
		return json.RawMessage("null")
	}
	return b
}

package httpapi

import (
	"net/http"
	"time"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/db"
)

const (
	reportDateLayout  = "2006-01-02"
	reportDefaultDays = 30
	reportMaxDays     = 366
)

// reportPeriod reads ?from=&to= (Bangladesh calendar days, both included).
// It answers the start of the first day and the start of the day after the
// last one. No dates = the last 30 days, today included.
func (s *Server) reportPeriod(r *http.Request) (from, end time.Time, err error) {
	parse := func(name, fallback string) (time.Time, error) {
		v := r.URL.Query().Get(name)
		if v == "" {
			v = fallback
		}
		day, err := time.ParseInLocation(reportDateLayout, v, dhaka)
		if err != nil {
			return day, badRequest("BAD_QUERY", name+" must be a date like 2026-11-01.")
		}
		return day, nil
	}
	today := startOfDay(s.now())
	to, err := parse("to", today.Format(reportDateLayout))
	if err != nil {
		return from, end, err
	}
	from, err = parse("from", to.AddDate(0, 0, 1-reportDefaultDays).Format(reportDateLayout))
	if err != nil {
		return from, end, err
	}
	if from.After(to) {
		return from, end, badRequest("BAD_QUERY", "The first date must not be after the last date.")
	}
	end = to.AddDate(0, 0, 1)
	if end.After(from.AddDate(0, 0, reportMaxDays)) {
		return from, end, badRequest("BAD_QUERY", "Choose at most one year.")
	}
	return from, end, nil
}

type reportDay struct {
	Date       string `json:"date"`
	Orders     int64  `json:"orders"`
	TotalPaisa int64  `json:"totalPaisa"`
}

type reportProduct struct {
	ProductID  int64  `json:"productId"`
	Name       string `json:"name"`
	Qty        int64  `json:"qty"`
	TotalPaisa int64  `json:"totalPaisa"`
}

// GET /api/admin/reports/summary: the simple sales numbers (blueprint part 1
// and part 9). Sales are cash collected (DELIVERED orders); net takes away
// the refunds recorded in the same period.
func (s *Server) handleAdminReportSummary(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	from, end, err := s.reportPeriod(r)
	if err != nil {
		return err
	}
	s.runSweep(r)
	ctx := r.Context()

	delivered, err := s.q.ReportDelivered(ctx, db.ReportDeliveredParams{FromAt: &from, ToAt: &end})
	if err != nil {
		return err
	}
	placed, err := s.q.ReportPlaced(ctx, db.ReportPlacedParams{FromAt: from, ToAt: end})
	if err != nil {
		return err
	}
	cancelled, err := s.q.ReportCancelled(ctx, db.ReportCancelledParams{FromAt: &from, ToAt: &end})
	if err != nil {
		return err
	}
	refunds, err := s.q.ReportRefunds(ctx, db.ReportRefundsParams{FromAt: from, ToAt: end})
	if err != nil {
		return err
	}
	dayRows, err := s.q.ReportDeliveredByDay(ctx, db.ReportDeliveredByDayParams{FromAt: &from, ToAt: &end})
	if err != nil {
		return err
	}
	productRows, err := s.q.ReportTopProducts(ctx, db.ReportTopProductsParams{FromAt: &from, ToAt: &end})
	if err != nil {
		return err
	}

	days := make([]reportDay, 0, len(dayRows))
	for _, d := range dayRows {
		days = append(days, reportDay{Date: d.Day, Orders: d.N, TotalPaisa: d.TotalPaisa})
	}
	products := make([]reportProduct, 0, len(productRows))
	for _, p := range productRows {
		products = append(products, reportProduct{ProductID: p.ProductID, Name: p.ProductName, Qty: p.Qty, TotalPaisa: p.TotalPaisa})
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"from":          from.Format(reportDateLayout),
		"to":            end.AddDate(0, 0, -1).Format(reportDateLayout),
		"delivered":     moneyCount{Orders: delivered.N, TotalPaisa: delivered.TotalPaisa},
		"deliveryPaisa": delivered.DeliveryPaisa,
		"goodsPaisa":    delivered.TotalPaisa - delivered.DeliveryPaisa,
		"refunds":       moneyCount{Orders: refunds.N, TotalPaisa: refunds.TotalPaisa},
		"netPaisa":      delivered.TotalPaisa - refunds.TotalPaisa,
		"placed":        moneyCount{Orders: placed.N, TotalPaisa: placed.TotalPaisa},
		"cancelled":     moneyCount{Orders: cancelled.N, TotalPaisa: cancelled.TotalPaisa},
		"days":          days,
		"topProducts":   products,
		"currency":      "BDT",
	})
	return nil
}

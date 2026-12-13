package httpapi

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/db"
)

// Problems on the site (migration 00019, AI Advisor plan B1):
//   - site errors: browser crashes (POST /api/errors) and API 500s/panics
//     (recordAPIError), grouped and counted per Bangladesh day;
//   - customer reports: "Something wrong? Tell us" (POST /api/reports).
// The admin reads both on the Problems page (GET /api/admin/problems).

const (
	maxErrorMessageRunes  = 300
	maxErrorPlaceRunes    = 200
	minReportMessageRunes = 5
	maxReportMessageRunes = 1000
	maxReportContactRunes = 120
	maxReportPageRunes    = 200
	maxAdminNoteRunes     = 500
	problemDays           = 7 // the Problems page looks at the last 7 days
	maxProblemRows        = 100
)

var (
	reportTopics   = []string{"order", "delivery", "product", "website", "other"}
	reportStatuses = []string{"NEW", "SEEN", "DONE"}
	// A page path on our own site: starts with "/", no spaces.
	sitePathRe = regexp.MustCompile(`^/[^\s]*$`)
	// Things that may be a person's data inside an error text: emails, and
	// runs of 6+ digits (phone numbers, order tokens).
	emailRe     = regexp.MustCompile(`[^\s@]+@[^\s@]+\.[^\s@]+`)
	longDigitRe = regexp.MustCompile(`\d{6,}`)
)

// scrub hides emails and long numbers in an error text. Error texts are
// kept in the database and later read by the AI Advisor, so a phone
// number that slipped into a panic message must not travel with them.
// It also makes "order 01711111111 failed" and "order 01822222222 failed"
// one row instead of two.
func scrub(s string) string {
	s = emailRe.ReplaceAllString(s, "[email]")
	return longDigitRe.ReplaceAllString(s, "[number]")
}

// clip trims s and cuts it to at most n characters (runes, not bytes, so
// Bangla text is never cut in the middle of a letter).
func clip(s string, n int) string {
	s = strings.TrimSpace(s)
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}

// deviceOf guesses phone / tablet / desktop from the User-Agent, with the
// same rule as the Worker's visit counter (web/worker/events.ts).
func deviceOf(userAgent string) string {
	ua := strings.ToLower(userAgent)
	switch {
	case strings.Contains(ua, "ipad") || strings.Contains(ua, "tablet"):
		return "tablet"
	case strings.Contains(ua, "mobi") || strings.Contains(ua, "android") || strings.Contains(ua, "iphone"):
		return "phone"
	case ua == "":
		return ""
	default:
		return "desktop"
	}
}

func bdDate(t time.Time) pgtype.Date {
	return pgtype.Date{Time: startOfDay(t), Valid: true}
}

// recordError counts one error. It never fails the caller: a problem while
// saving an error is only logged. Its own short timeout, so a slow database
// cannot hold the visitor's answer for long.
func (s *Server) recordError(source, place, message string) {
	message = clip(scrub(message), maxErrorMessageRunes)
	if message == "" || s.q == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	now := s.now()
	err := s.q.RecordSiteError(ctx, db.RecordSiteErrorParams{
		Day: bdDate(now), Source: source, Place: clip(scrub(place), maxErrorPlaceRunes), Message: message, At: now,
	})
	if err != nil {
		s.log.Warn("could not record site error", "err", err)
	}
}

// recordAPIError is called for every 500 and panic. The place is the route
// pattern ("POST /api/orders"), not the full URL, so order numbers and
// slugs do not split one bug into many rows.
func (s *Server) recordAPIError(r *http.Request, err any) {
	place := r.Pattern
	if place == "" {
		place = r.Method + " " + r.URL.Path
	}
	var msg string
	switch v := err.(type) {
	case error:
		msg = v.Error()
	case string:
		msg = "panic: " + v
	default:
		msg = "panic"
	}
	s.recordError("api", place, msg)
}

type browserErrorRequest struct {
	Message string `json:"message"`
	Page    string `json:"page"`
}

// POST /api/errors  (rate limited per IP)
// A JavaScript error from a visitor's browser (web/src/lib/errorReport.ts).
// Answers 204 even for a message we drop, so the browser never retries.
func (s *Server) handleBrowserError(w http.ResponseWriter, r *http.Request) error {
	var in browserErrorRequest
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	page := clip(in.Page, maxErrorPlaceRunes)
	if !sitePathRe.MatchString(page) {
		page = "?"
	}
	// Admin pages are not the customers' problem, and their URLs are private.
	if page == "/admin" || strings.HasPrefix(page, "/admin/") {
		page = "/admin"
	}
	s.recordError("web", page, in.Message)
	w.WriteHeader(http.StatusNoContent)
	return nil
}

type customerReportRequest struct {
	Topic   string `json:"topic"`
	Message string `json:"message"`
	Page    string `json:"page"`
	Contact string `json:"contact"`
}

// POST /api/reports  (rate limited per IP)
// "Something wrong? Tell us". The contact is optional (email or phone).
func (s *Server) handleCustomerReport(w http.ResponseWriter, r *http.Request) error {
	var in customerReportRequest
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	in.Topic = strings.TrimSpace(in.Topic)
	in.Message = strings.TrimSpace(in.Message)
	in.Contact = strings.TrimSpace(in.Contact)
	page := clip(in.Page, maxReportPageRunes)
	if !sitePathRe.MatchString(page) {
		page = ""
	}

	fields := map[string]string{}
	if !slices.Contains(reportTopics, in.Topic) {
		fields["topic"] = "Choose what it is about."
	}
	switch n := utf8.RuneCountInString(in.Message); {
	case n < minReportMessageRunes:
		fields["message"] = "Tell us a little more."
	case n > maxReportMessageRunes:
		fields["message"] = "Keep it shorter (1000 characters at most)."
	}
	if utf8.RuneCountInString(in.Contact) > maxReportContactRunes {
		fields["contact"] = "Keep the email or phone shorter."
	}
	if len(fields) > 0 {
		return &apiError{Status: http.StatusUnprocessableEntity, Code: "VALIDATION", Message: "Please check the form.", Fields: fields}
	}

	if _, err := s.q.InsertCustomerReport(r.Context(), db.InsertCustomerReportParams{
		Topic: in.Topic, Message: in.Message, Page: page, Contact: in.Contact,
		Device: deviceOf(r.UserAgent()), CreatedAt: s.now(),
	}); err != nil {
		return err
	}
	writeJSON(w, http.StatusCreated, map[string]any{"ok": true})
	return nil
}

// ---- admin ----

type siteErrorView struct {
	Source    string    `json:"source"`
	Place     string    `json:"place"`
	Message   string    `json:"message"`
	Hits      int64     `json:"hits"`
	Days      int32     `json:"days"`
	FirstSeen time.Time `json:"firstSeen"`
	LastSeen  time.Time `json:"lastSeen"`
}

type errorDayView struct {
	Date string `json:"date"`
	Web  int64  `json:"web"`
	API  int64  `json:"api"`
}

type customerReportView struct {
	ID        int64     `json:"id"`
	Topic     string    `json:"topic"`
	Message   string    `json:"message"`
	Page      string    `json:"page"`
	Contact   string    `json:"contact"`
	Device    string    `json:"device"`
	Status    string    `json:"status"`
	AdminNote string    `json:"adminNote"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

func reportView(c db.CustomerReport) customerReportView {
	return customerReportView{ID: c.ID, Topic: c.Topic, Message: c.Message, Page: c.Page, Contact: c.Contact,
		Device: c.Device, Status: c.Status, AdminNote: c.AdminNote, CreatedAt: c.CreatedAt, UpdatedAt: c.UpdatedAt}
}

type healthView struct {
	DatabaseMs int64     `json:"databaseMs"` // one tiny query, round trip
	CheckedAt  time.Time `json:"checkedAt"`
}

// problems is everything the Problems page shows. The AI Advisor (plan B2)
// reads the same facts through this function.
type problems struct {
	Days         int                  `json:"days"`
	Health       healthView           `json:"health"`
	Errors       []siteErrorView      `json:"errors"`
	ErrorDays    []errorDayView       `json:"errorDays"`
	Reports      []customerReportView `json:"reports"`
	ReportCounts map[string]int32     `json:"reportCounts"` // NEW / SEEN / DONE
	TopicCounts  map[string]int32     `json:"topicCounts"`  // last `days` days
}

func (s *Server) loadProblems(ctx context.Context, status *string) (problems, error) {
	now := s.now()
	first := startOfDay(now).AddDate(0, 0, 1-problemDays)
	res := problems{Days: problemDays, Errors: []siteErrorView{}, ErrorDays: []errorDayView{}, Reports: []customerReportView{},
		ReportCounts: map[string]int32{"NEW": 0, "SEEN": 0, "DONE": 0}, TopicCounts: map[string]int32{}}

	start := time.Now()
	if err := s.pool.Ping(ctx); err != nil {
		return res, err
	}
	res.Health = healthView{DatabaseMs: time.Since(start).Milliseconds(), CheckedAt: now}

	fromDay := pgtype.Date{Time: first, Valid: true}
	errs, err := s.q.ListSiteErrorsSince(ctx, db.ListSiteErrorsSinceParams{FromDay: fromDay, MaxRows: maxProblemRows})
	if err != nil {
		return res, err
	}
	for _, e := range errs {
		res.Errors = append(res.Errors, siteErrorView{Source: e.Source, Place: e.Place, Message: e.Message,
			Hits: e.Hits, Days: e.Days, FirstSeen: e.FirstSeen, LastSeen: e.LastSeen})
	}

	perDay, err := s.q.SiteErrorsPerDay(ctx, fromDay)
	if err != nil {
		return res, err
	}
	byDay := map[string]*errorDayView{}
	for d := first; !d.After(startOfDay(now)); d = d.AddDate(0, 0, 1) {
		key := d.Format(reportDateLayout)
		res.ErrorDays = append(res.ErrorDays, errorDayView{Date: key})
		byDay[key] = &res.ErrorDays[len(res.ErrorDays)-1]
	}
	for _, d := range perDay {
		v := byDay[d.Day]
		if v == nil {
			continue
		}
		if d.Source == "web" {
			v.Web += d.Hits
		} else {
			v.API += d.Hits
		}
	}

	reports, err := s.q.ListCustomerReports(ctx, db.ListCustomerReportsParams{Status: status, MaxRows: maxProblemRows})
	if err != nil {
		return res, err
	}
	for _, c := range reports {
		res.Reports = append(res.Reports, reportView(c))
	}
	counts, err := s.q.CountCustomerReportsByStatus(ctx)
	if err != nil {
		return res, err
	}
	for _, c := range counts {
		res.ReportCounts[c.Status] = c.Reports
	}
	topics, err := s.q.CountReportTopicsSince(ctx, first)
	if err != nil {
		return res, err
	}
	for _, t := range topics {
		res.TopicCounts[t.Topic] = t.Reports
	}
	return res, nil
}

// GET /api/admin/problems?status=NEW|SEEN|DONE (empty = not DONE)
func (s *Server) handleAdminProblems(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	var status *string
	if v := r.URL.Query().Get("status"); v != "" {
		if !slices.Contains(reportStatuses, v) {
			return badRequest("BAD_STATUS", "Choose NEW, SEEN or DONE.")
		}
		status = &v
	}
	res, err := s.loadProblems(r.Context(), status)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, res)
	return nil
}

// PUT /api/admin/reports/{id}  {status, adminNote}
func (s *Server) handleAdminUpdateReport(w http.ResponseWriter, r *http.Request, _ auth.Admin) error {
	id, err := idParam(r, "id")
	if err != nil {
		return err
	}
	var in struct {
		Status    string `json:"status"`
		AdminNote string `json:"adminNote"`
	}
	if err := decodeJSON(w, r, &in); err != nil {
		return err
	}
	in.AdminNote = strings.TrimSpace(in.AdminNote)
	fields := map[string]string{}
	if !slices.Contains(reportStatuses, in.Status) {
		fields["status"] = "Choose new, seen or done."
	}
	if utf8.RuneCountInString(in.AdminNote) > maxAdminNoteRunes {
		fields["adminNote"] = "Keep the note shorter (500 characters at most)."
	}
	if len(fields) > 0 {
		return formError(fields)
	}
	c, err := s.q.UpdateCustomerReport(r.Context(), db.UpdateCustomerReportParams{
		ID: id, Status: in.Status, AdminNote: in.AdminNote, UpdatedAt: s.now(),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return notFound("There is no report with this id.")
	}
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, map[string]any{"report": reportView(c)})
	return nil
}

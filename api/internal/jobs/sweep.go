// Package jobs runs the background sweep (docs/blueprint.md, part 4):
//   - PENDING orders not confirmed within cod_confirm_hours are cancelled
//     and their stock goes back
//   - SOLD_OUT products older than archive_after_days move to ARCHIVED
//   - dead admin sessions (expired or idle too long) are deleted
//   - visit counts for yesterday and today are copied from Cloudflare into
//     daily_stats (internal/visits), when the Analytics settings are set
//   - Coming soon products that reached 25/50/75/100 % of their interest
//     goal get a row in interest_milestones (shown on the admin Today page)
//   - from Monday 09:00 (Bangladesh), last week's digest email goes to the
//     owner once (internal/digest), when RESEND_API_KEY is set
//   - after agent_brief_hour (Bangladesh), the AI Advisor writes today's
//     brief once (httpapi WriteDailyBrief), when it is set up and on
//
// The free Render server sleeps when nobody visits, so instead of a fixed
// clock time the sweep runs when the server starts and then every 10
// minutes while it is awake. Running it twice changes nothing the second
// time (idempotent), so overlapping runs are harmless.
package jobs

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/db"
	"github.com/abs-rio09/drakon/api/internal/digest"
	"github.com/abs-rio09/drakon/api/internal/orders"
	"github.com/abs-rio09/drakon/api/internal/settings"
	"github.com/abs-rio09/drakon/api/internal/visits"
	"github.com/abs-rio09/drakon/api/internal/words"
)

// Interval between sweeps while the server is awake. One hour, not 10
// minutes: the Worker's keep-awake ping (web/worker/index.ts) keeps the
// server running all day, and a sweep every 10 minutes would then wake the
// Neon database every 10 minutes (it sleeps after 5 idle minutes; the free
// plan has 100 compute hours a month). Auto-cancel after 48 h and
// auto-archive after 7 days do not need minute precision, and the admin's
// orders page still sweeps first, so the owner always sees fresh data.
const Interval = time.Hour

// LoginEventDays: how long the admin login history (admin_login_events) is kept.
const LoginEventDays = 90

type Sweeper struct {
	pool *pgxpool.Pool
	log  *slog.Logger
	// Now returns the current time. Tests set a fixed clock.
	Now func() time.Time
	// Visits is where visit counts come from (Cloudflare Analytics Engine).
	// nil = the visit rollup is off (ANALYTICS_* not set, and in tests).
	Visits visits.Source
	// Digest sends the Monday email. nil = off (RESEND_API_KEY not set).
	Digest *digest.Job
	// Brief writes the AI Advisor's daily brief (httpapi.Server.WriteDailyBrief).
	// nil = off (and on the admin pages' own sweeps, which must stay fast).
	Brief func(ctx context.Context, now time.Time) (bool, error)
}

func NewSweeper(pool *pgxpool.Pool, logger *slog.Logger) *Sweeper {
	return &Sweeper{pool: pool, log: logger, Now: time.Now}
}

// Result says what one sweep changed.
type Result struct {
	Cancelled       int  // orders auto-cancelled
	Archived        int  // products moved to ARCHIVED
	SessionsRemoved int  // dead admin sessions deleted
	VisitRows       int  // daily_stats rows written by the visit rollup
	Milestones      int  // new interest_milestones rows
	DigestSent      bool // the Monday digest email went out in this run
	BriefWritten    bool // the AI Advisor wrote today's brief in this run
}

// RunOnce does one full sweep. A step that fails does not stop the others:
// every failure comes back together in the error, next to what did get done.
func (s *Sweeper) RunOnce(ctx context.Context) (Result, error) {
	var res Result
	now := s.Now()
	q := db.New(s.pool)
	set, err := settings.Load(ctx, q)
	if err != nil {
		return res, err
	}

	// 1. Auto-cancel. Each order gets its own small transaction, so one
	//    problem order does not block the others.
	cutoff := now.Add(-time.Duration(set.CodConfirmHours) * time.Hour)
	ids, err := q.ListExpiredPendingOrders(ctx, cutoff)
	if err != nil {
		return res, err
	}
	var failed []error
	reason := "Not confirmed by phone within " + words.Count(set.CodConfirmHours, "hour")
	onlyPending := func(st db.OrderStatus) bool { return st == db.OrderStatusPENDING }
	for _, id := range ids {
		var cancelled bool
		err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
			// CancelLocked locks the row and checks again that it is still
			// PENDING (the admin may have confirmed it a second ago).
			var err error
			cancelled, err = orders.CancelLocked(ctx, q.WithTx(tx), id, onlyPending, db.ActorTypeSYSTEM, nil, reason, now)
			return err
		})
		if err != nil {
			failed = append(failed, fmt.Errorf("auto-cancel order %d: %w", id, err))
			continue
		}
		if cancelled {
			res.Cancelled++
		}
	}

	// 2. Auto-archive, in one transaction with its product_events rows.
	archiveCutoff := now.Add(-time.Duration(set.ArchiveAfterDays) * 24 * time.Hour)
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		qtx := q.WithTx(tx)
		archived, err := qtx.ArchiveOldSoldOut(ctx, db.ArchiveOldSoldOutParams{Cutoff: &archiveCutoff, At: &now})
		if err != nil {
			return err
		}
		old, next := string(db.ProductStatusSOLDOUT), string(db.ProductStatusARCHIVED)
		for _, productID := range archived {
			if err := qtx.InsertProductEvent(ctx, db.InsertProductEventParams{
				ProductID: productID, Type: db.ProductEventTypeARCHIVE, Actor: db.ActorTypeSYSTEM,
				Reason:   "Sold out for more than " + words.Count(set.ArchiveAfterDays, "day"),
				OldValue: &old, NewValue: &next, At: now,
			}); err != nil {
				return err
			}
		}
		res.Archived = len(archived)
		return nil
	})
	if err != nil {
		res.Archived = 0 // the transaction rolled back
		failed = append(failed, err)
	}

	// 3. Housekeeping: admin sessions that can never be used again.
	removed, err := q.DeleteDeadAdminSessions(ctx, db.DeleteDeadAdminSessionsParams{
		Now: now, IdleCutoff: now.Add(-auth.SessionIdle),
	})
	res.SessionsRemoved = int(removed)
	if err != nil {
		failed = append(failed, err)
	}
	// The login history is kept LoginEventDays days.
	if _, err := q.DeleteOldLoginEvents(ctx, now.AddDate(0, 0, -LoginEventDays)); err != nil {
		failed = append(failed, err)
	}

	// 4. Visit counts. A Cloudflare problem never stops the steps above.
	if s.Visits != nil {
		n, err := visits.Rollup(ctx, s.pool, s.Visits, now)
		res.VisitRows = n
		if err != nil {
			failed = append(failed, err)
		}
	}

	// 5. Interest milestones: one row the first time a product passes
	//    25/50/75/100 % of its goal.
	reached, err := q.RecordInterestMilestones(ctx, db.RecordInterestMilestonesParams{
		At: now, DefaultGoal: int32(set.DefaultInterestGoal),
	})
	res.Milestones = len(reached)
	if err != nil {
		failed = append(failed, fmt.Errorf("interest milestones: %w", err))
	}

	// 6. The Monday digest, after the visit counts and milestones above so
	//    it reads the newest numbers. An email problem stops nothing else.
	if s.Digest != nil {
		res.DigestSent, err = s.Digest.Run(ctx, s.pool, now)
		if err != nil {
			failed = append(failed, err)
		}
	}

	// 7. The AI Advisor's daily brief, last: it reads everything above, and
	//    the model may take a minute.
	if s.Brief != nil {
		res.BriefWritten, err = s.Brief(ctx, now)
		if err != nil {
			failed = append(failed, err)
		}
	}
	return res, errors.Join(failed...)
}

// Start runs a sweep now and then every interval, until ctx is cancelled.
// Call wg.Wait() after cancelling to let a running sweep finish.
func (s *Sweeper) Start(ctx context.Context, interval time.Duration, wg *sync.WaitGroup) {
	wg.Add(1)
	go func() {
		defer wg.Done()
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			s.runAndLog(ctx)
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
			}
		}
	}()
}

func (s *Sweeper) runAndLog(ctx context.Context) {
	res, err := s.RunOnce(ctx)
	if err != nil {
		if ctx.Err() == nil {
			s.log.Error("sweep failed", "err", err)
		}
		return
	}
	if res.Cancelled > 0 || res.Archived > 0 || res.SessionsRemoved > 0 || res.Milestones > 0 || res.DigestSent || res.BriefWritten {
		s.log.Info("sweep", "auto_cancelled", res.Cancelled, "archived", res.Archived, "sessions_removed", res.SessionsRemoved,
			"milestones", res.Milestones, "digest_sent", res.DigestSent, "brief_written", res.BriefWritten)
	}
}

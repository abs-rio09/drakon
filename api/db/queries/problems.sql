-- Site errors and customer reports (migration 00019).

-- name: RecordSiteError :exec
-- The same error on the same day only counts up.
INSERT INTO site_errors (day, source, place, message, hits, first_seen, last_seen)
VALUES (sqlc.arg('day')::date, sqlc.arg('source'), sqlc.arg('place'), sqlc.arg('message'), 1, sqlc.arg('at'), sqlc.arg('at'))
ON CONFLICT (day, source, place, message)
DO UPDATE SET hits = site_errors.hits + 1, last_seen = EXCLUDED.last_seen;

-- name: ListSiteErrorsSince :many
-- Admin: each error of the last days with its total hits, most hits first.
SELECT source, place, message,
       sum(hits)::bigint      AS hits,
       count(*)::int          AS days,
       min(first_seen)::timestamptz AS first_seen,
       max(last_seen)::timestamptz  AS last_seen
FROM site_errors
WHERE day >= sqlc.arg('from_day')::date
GROUP BY source, place, message
ORDER BY hits DESC, last_seen DESC
LIMIT sqlc.arg('max_rows');

-- name: SiteErrorsPerDay :many
-- Admin: total hits per day and source, for the small trend line.
SELECT to_char(day, 'YYYY-MM-DD')::text AS day, source, sum(hits)::bigint AS hits
FROM site_errors
WHERE day >= sqlc.arg('from_day')::date
GROUP BY day, source
ORDER BY day, source;

-- name: InsertCustomerReport :one
INSERT INTO customer_reports (topic, message, page, contact, device, created_at, updated_at)
VALUES ($1, $2, $3, $4, $5, $6, $6)
RETURNING id;

-- name: ListCustomerReports :many
-- Admin: newest first. status NULL = every report that is not DONE.
SELECT id, topic, message, page, contact, device, status, admin_note, created_at, updated_at
FROM customer_reports
WHERE (sqlc.narg('status')::text IS NULL AND status <> 'DONE')
   OR status = sqlc.narg('status')
ORDER BY created_at DESC, id DESC
LIMIT sqlc.arg('max_rows');

-- name: CountCustomerReportsByStatus :many
SELECT status, count(*)::int AS reports
FROM customer_reports
GROUP BY status;

-- name: CountReportTopicsSince :many
SELECT topic, count(*)::int AS reports
FROM customer_reports
WHERE created_at >= sqlc.arg('since')
GROUP BY topic
ORDER BY reports DESC, topic;

-- name: UpdateCustomerReport :one
UPDATE customer_reports
SET status = $2, admin_note = $3, updated_at = $4
WHERE id = $1
RETURNING id, topic, message, page, contact, device, status, admin_note, created_at, updated_at;

-- name: GetCustomerReport :one
SELECT id, topic, status, admin_note FROM customer_reports WHERE id = $1;

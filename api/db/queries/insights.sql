-- Visit counts (daily_stats, migration 00014) and the interest board for the
-- admin Insights page. Days are Bangladesh calendar days, passed as text
-- like '2026-12-12'.

-- name: DeleteDailyStats :exec
DELETE FROM daily_stats WHERE day = ANY(sqlc.arg('days')::text[]::date[]);

-- name: InsertDailyStat :exec
INSERT INTO daily_stats (day, kind, key, views, visitors, visible_ms, time_reports, scroll_sum, updated_at)
VALUES (sqlc.arg('day')::text::date, sqlc.arg('kind'), sqlc.arg('key'), sqlc.arg('views'), sqlc.arg('visitors'),
        sqlc.arg('visible_ms'), sqlc.arg('time_reports'), sqlc.arg('scroll_sum'), sqlc.arg('updated_at'));

-- name: DailyTotals :many
SELECT day::text AS day, views, visitors, visible_ms, time_reports, scroll_sum
FROM daily_stats
WHERE kind = 'total' AND day >= sqlc.arg('from_day')::text::date AND day <= sqlc.arg('to_day')::text::date
ORDER BY day;

-- name: DailyTop :many
-- The busiest keys of one kind in a period, by page views.
SELECT key,
       sum(views)::bigint        AS views,
       sum(visitors)::bigint     AS visitors,
       sum(visible_ms)::bigint   AS visible_ms,
       sum(time_reports)::bigint AS time_reports
FROM daily_stats
WHERE kind = sqlc.arg('kind') AND day >= sqlc.arg('from_day')::text::date AND day <= sqlc.arg('to_day')::text::date
GROUP BY key
ORDER BY sum(views) DESC, key
LIMIT sqlc.arg('limit');

-- name: PageViewsFor :many
-- Page views of the given paths in a period (product pages for the board).
SELECT key, sum(views)::bigint AS views
FROM daily_stats
WHERE kind = 'page' AND key = ANY(sqlc.arg('paths')::text[])
  AND day >= sqlc.arg('from_day')::text::date AND day <= sqlc.arg('to_day')::text::date
GROUP BY key;

-- name: LastDailyStatsUpdate :one
-- 'epoch' (1970) = never rolled up yet.
SELECT COALESCE(max(updated_at), 'epoch'::timestamptz)::timestamptz AS updated_at FROM daily_stats;

-- name: InterestBoard :many
-- Coming soon products (and any product that has interests) with their
-- count, goal and recent pace. The goal falls back to the
-- default_interest_goal setting, like the shop page.
SELECT p.id, p.name, p.slug, p.status::text AS status,
       COALESCE(p.interest_goal,
                (SELECT (value #>> '{}')::int FROM settings WHERE key = 'default_interest_goal'),
                100)::int AS goal,
       count(i.id)::int AS interested,
       (count(i.id) FILTER (WHERE i.created_at >= sqlc.arg('week_from')))::int AS last7,
       (count(i.id) FILTER (WHERE i.created_at >= sqlc.arg('from_at') AND i.created_at < sqlc.arg('to_at')))::int AS in_period
FROM products p
LEFT JOIN product_interests i ON i.product_id = p.id
WHERE p.status = 'COMING_SOON' OR i.id IS NOT NULL
GROUP BY p.id
ORDER BY interested DESC, p.id DESC
LIMIT 50;

-- The Monday digest email (internal/digest, migration 00016).

-- name: ClaimDigestWeek :one
-- true when this run is the one that sends this week's email.
WITH claimed AS (
    INSERT INTO digest_log (week, sent_at) VALUES (sqlc.arg(week)::text::date, sqlc.arg(at))
    ON CONFLICT (week) DO NOTHING
    RETURNING week
)
SELECT EXISTS (SELECT 1 FROM claimed)::bool AS claimed;

-- name: ReleaseDigestWeek :exec
-- Sending failed: give the week back, so the next sweep tries again.
DELETE FROM digest_log WHERE week = sqlc.arg(week)::text::date;

-- name: SetDigestResendID :exec
UPDATE digest_log SET resend_id = sqlc.arg(resend_id) WHERE week = sqlc.arg(week)::text::date;

-- name: OrdersPlacedBetween :one
SELECT count(*) AS n, COALESCE(sum(total_paisa), 0)::bigint AS total_paisa
FROM orders
WHERE created_at >= sqlc.arg(from_at) AND created_at < sqlc.arg(to_at) AND status <> 'CANCELLED';

-- name: DeliveredSalesBetween :one
SELECT count(*) AS n, COALESCE(sum(total_paisa), 0)::bigint AS total_paisa
FROM orders
WHERE status = 'DELIVERED' AND delivered_at >= sqlc.arg(from_at) AND delivered_at < sqlc.arg(to_at);

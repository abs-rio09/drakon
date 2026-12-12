-- The admin audit log (migration 00013). Rows are only ever added, by the
-- admin_audit_write() trigger; there is no INSERT, UPDATE or DELETE here.

-- name: ListAuditLog :many
-- Newest first. before_id pages back (0 = from the newest). Empty filters
-- mean "all": target_table narrows to one table, target_id to one row of
-- it, subject to one product or order with everything under it.
SELECT id, at, action, target_table, target_id, target_label, op, before, after, request_id
FROM admin_audit_log
WHERE (sqlc.arg('before_id')::bigint = 0 OR id < sqlc.arg('before_id')::bigint)
  AND (sqlc.arg('target_table')::text = '' OR target_table = sqlc.arg('target_table')::text)
  AND (sqlc.arg('target_id')::text = '' OR target_id = sqlc.arg('target_id')::text)
  AND (sqlc.arg('subject')::text = '' OR subject = sqlc.arg('subject')::text)
ORDER BY id DESC
LIMIT sqlc.arg('max_rows')::int;

-- name: OrderIDByNumber :one
-- For ?order=DRK-XXXXXX on the activity list (the admin pages know the number).
SELECT id FROM orders WHERE order_number = $1;

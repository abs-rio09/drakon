-- Customer accounts (migration 00023, internal/customers).

-- name: GetCustomerByGoogleSub :one
SELECT id, email, name, closed_at FROM customers WHERE google_sub = $1 FOR UPDATE;

-- name: GetCustomerByEmail :one
SELECT id, google_sub, closed_at FROM customers WHERE email = $1 FOR UPDATE;

-- name: InsertCustomer :one
INSERT INTO customers (google_sub, email, name, last_signin_at)
VALUES (sqlc.arg('google_sub'), sqlc.arg('email'), sqlc.arg('name'), sqlc.arg('at'))
RETURNING id;

-- name: RecordCustomerSignin :exec
-- Google's email may have changed since last time: keep the newest. The
-- name is filled only when it is still empty (the customer may change it
-- on the account page later).
UPDATE customers
SET google_sub     = sqlc.arg('google_sub'),
    email          = sqlc.arg('email'),
    name           = CASE WHEN name = '' THEN sqlc.arg('name') ELSE name END,
    last_signin_at = sqlc.arg('at'),
    updated_at     = sqlc.arg('at')
WHERE id = sqlc.arg('id');

-- name: InsertCustomerSession :exec
INSERT INTO customer_sessions (id_hash, customer_id, created_at, last_seen_at, expires_at)
VALUES ($1, $2, sqlc.arg('at'), sqlc.arg('at'), sqlc.arg('expires_at'));

-- name: GetSessionCustomer :one
-- The customer behind a session, if it has not ended and the account is open.
SELECT c.id, c.email, c.name
FROM customer_sessions s
JOIN customers c ON c.id = s.customer_id
WHERE s.id_hash = $1 AND s.expires_at > sqlc.arg('now') AND c.closed_at IS NULL;

-- name: TouchCustomerSession :exec
UPDATE customer_sessions SET last_seen_at = sqlc.arg('at') WHERE id_hash = $1;

-- name: DeleteCustomerSession :exec
DELETE FROM customer_sessions WHERE id_hash = $1;

-- name: ListAdminCustomers :many
-- Admin > Customers: newest accounts first, with how many hearts each has.
SELECT c.id, c.email, c.name, c.created_at, c.last_signin_at, c.closed_at,
       (SELECT count(*) FROM product_interests i WHERE i.customer_id = c.id)::int AS hearts
FROM customers c
ORDER BY c.created_at DESC, c.id DESC
LIMIT sqlc.arg('max_rows');

-- name: CountAdminCustomers :one
-- Open accounts, and how many of them signed in since `since`.
SELECT count(*)::int AS total,
       (count(*) FILTER (WHERE last_signin_at >= sqlc.arg('since')))::int AS recent
FROM customers
WHERE closed_at IS NULL;

-- "I'm interested" sign-ups for COMING_SOON products (migration 00012).

-- name: GetComingSoonProductBySlug :one
SELECT id, interest_goal FROM products
WHERE slug = $1 AND status = 'COMING_SOON';

-- name: AddInterest :execrows
-- 0 rows = this browser (or this email) already said it is interested:
-- not an error, the count simply stays the same.
INSERT INTO product_interests (product_id, visitor_key, name, district, email, created_at)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT DO NOTHING;

-- name: CountInterestsForProducts :many
SELECT product_id, count(*)::int AS interested
FROM product_interests
WHERE product_id = ANY(sqlc.arg('ids')::bigint[])
GROUP BY product_id;

-- name: ListInterestsForProduct :many
-- Admin: newest first. The email is shown only to the admin, never public.
SELECT id, name, district, email, created_at
FROM product_interests
WHERE product_id = $1
ORDER BY created_at DESC, id DESC
LIMIT sqlc.arg('limit');

-- name: SetInterestGoal :exec
UPDATE products SET interest_goal = sqlc.narg('goal'), updated_at = sqlc.arg('at')
WHERE id = sqlc.arg('id');

-- name: ListComingSoonProductIDs :many
-- Coming soon products for the shop: the owner's featured order first,
-- then the newest.
SELECT id FROM products
WHERE status = 'COMING_SOON'
ORDER BY featured_order NULLS LAST, id DESC
LIMIT 48;

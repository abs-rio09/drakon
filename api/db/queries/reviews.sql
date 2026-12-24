-- Comments and reviews on a product (migration 00024).

-- name: GetReviewableProduct :one
-- Any product the shop shows (everything but a draft).
SELECT id, status::text AS status FROM products
WHERE slug = $1 AND status <> 'DRAFT';

-- name: InsertReview :exec
-- Always PENDING: only the owner makes it public.
INSERT INTO product_reviews (product_id, name, rating, message, created_at, updated_at)
VALUES (sqlc.arg('product_id'), sqlc.arg('name'), sqlc.narg('rating'), sqlc.arg('message'), sqlc.arg('at'), sqlc.arg('at'));

-- name: ListPublishedReviews :many
SELECT id, name, rating, message, created_at
FROM product_reviews
WHERE product_id = sqlc.arg('product_id') AND status = 'PUBLISHED'
ORDER BY created_at DESC, id DESC
LIMIT sqlc.arg('max_rows');

-- name: SummarizePublishedReviews :one
-- How many are public, how many of them have stars, and the average.
SELECT count(*)::int AS total,
       count(rating)::int AS rated,
       COALESCE(avg(rating), 0)::float8 AS average
FROM product_reviews
WHERE product_id = $1 AND status = 'PUBLISHED';

-- name: ListAdminReviews :many
SELECT r.id, r.name, r.rating, r.message, r.status, r.created_at,
       p.name AS product_name, p.slug AS product_slug
FROM product_reviews r
JOIN products p ON p.id = r.product_id
WHERE r.status = sqlc.arg('status')
ORDER BY r.created_at DESC, r.id DESC
LIMIT sqlc.arg('max_rows');

-- name: CountReviewsByStatus :many
SELECT status, count(*)::int AS reviews
FROM product_reviews
GROUP BY status;

-- name: SetReviewStatus :execrows
UPDATE product_reviews SET status = $2, updated_at = $3
WHERE id = $1;

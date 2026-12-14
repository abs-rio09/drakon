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

-- name: RemoveInterest :execrows
-- The visitor tapped the heart again. 0 rows = was not interested: fine.
DELETE FROM product_interests
WHERE product_id = $1 AND visitor_key = $2;

-- name: CountInterestsForProducts :many
SELECT product_id, count(*)::int AS interested
FROM product_interests
WHERE product_id = ANY(sqlc.arg('ids')::bigint[])
GROUP BY product_id;

-- name: ListInterestsForProduct :many
-- Admin: newest first. The email is shown only to the admin, never public.
-- district is optional (NULL = every district; '' = people who left it empty).
SELECT id, name, district, email, created_at
FROM product_interests
WHERE product_id = sqlc.arg('product_id')
  AND (sqlc.narg('district')::text IS NULL OR district = sqlc.narg('district'))
ORDER BY created_at DESC, id DESC
LIMIT sqlc.arg('max_rows');

-- name: CountInterestDistricts :many
-- Admin: how many sign-ups per district, most first ('' = not given).
SELECT district, count(*)::int AS interested
FROM product_interests
WHERE product_id = $1
GROUP BY district
ORDER BY interested DESC, district;

-- name: ListLaunchRace :many
-- Admin Launch page: every coming-soon product with its sign-ups, the
-- sign-ups since `since` (for the pace), its price range and stock.
-- The Go side sorts by how close each one is to its goal.
SELECT p.id, p.slug, p.name, p.interest_goal, p.is_limited,
       COALESCE((SELECT i.thumb_url FROM product_images i WHERE i.product_id = p.id ORDER BY i.sort_order, i.id LIMIT 1), '')::text AS thumb,
       COALESCE((SELECT min(v.price_paisa) FROM product_variants v WHERE v.product_id = p.id AND v.is_active), 0)::bigint AS min_price_paisa,
       COALESCE((SELECT max(v.price_paisa) FROM product_variants v WHERE v.product_id = p.id AND v.is_active), 0)::bigint AS max_price_paisa,
       (SELECT count(*) FROM product_interests x WHERE x.product_id = p.id)::int AS interested,
       (SELECT count(*) FROM product_interests x WHERE x.product_id = p.id AND x.created_at >= sqlc.arg('since'))::int AS recent
FROM products p
WHERE p.status = 'COMING_SOON'
ORDER BY p.id;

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

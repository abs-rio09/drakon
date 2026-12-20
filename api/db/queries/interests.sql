-- "I'm interested" sign-ups for COMING_SOON products (migration 00012).

-- name: GetComingSoonProductBySlug :one
SELECT id, interest_goal FROM products
WHERE slug = $1 AND status = 'COMING_SOON';

-- name: AddInterest :execrows
-- 0 rows = this browser (or this email) already said it is interested:
-- not an error, the count simply stays the same.
-- customer_id is set when a signed-in customer taps it (migration 00023);
-- that customer also counts once per product, on any device.
INSERT INTO product_interests (product_id, visitor_key, name, district, email, created_at, customer_id)
VALUES ($1, $2, $3, $4, $5, $6, sqlc.narg('customer_id'))
ON CONFLICT DO NOTHING;

-- name: RemoveInterest :execrows
-- The visitor tapped the heart again. 0 rows = was not interested: fine.
DELETE FROM product_interests
WHERE product_id = $1 AND visitor_key = $2;

-- name: RemoveCustomerInterest :execrows
-- A signed-in customer tapped the heart again: the heart goes from this
-- browser and from the account (it may have been tapped on another device).
DELETE FROM product_interests
WHERE product_id = sqlc.arg('product_id')
  AND (visitor_key = sqlc.arg('visitor_key') OR customer_id = sqlc.arg('customer_id'));

-- name: DropGuestHeartsTheCustomerHas :exec
-- Before linking: this browser's guest hearts for products the customer
-- already hearted on another device would count the person twice.
DELETE FROM product_interests g
WHERE g.visitor_key = sqlc.arg('visitor_key') AND g.customer_id IS NULL
  AND EXISTS (SELECT 1 FROM product_interests c
              WHERE c.product_id = g.product_id AND c.customer_id = sqlc.arg('customer_id'));

-- name: LinkGuestHearts :execrows
-- The hearts this browser gave as a guest now belong to the customer.
UPDATE product_interests SET customer_id = sqlc.arg('customer_id')
WHERE visitor_key = sqlc.arg('visitor_key') AND customer_id IS NULL;

-- name: ListCustomerHearts :many
-- "Your hearts" on the account page, newest first. Drafts and archived
-- products are left out (nothing to see there).
SELECT p.slug, p.name, p.status::text AS status,
       COALESCE((SELECT im.thumb_url FROM product_images im WHERE im.product_id = p.id ORDER BY im.sort_order, im.id LIMIT 1), '')::text AS thumb
FROM product_interests i
JOIN products p ON p.id = i.product_id
WHERE i.customer_id = sqlc.arg('customer_id')
  AND p.status IN ('COMING_SOON', 'ACTIVE', 'SOLD_OUT')
ORDER BY i.created_at DESC, i.id DESC
LIMIT 200;

-- name: CountInterestsForProducts :many
SELECT product_id, count(*)::int AS interested
FROM product_interests
WHERE product_id = ANY(sqlc.arg('ids')::bigint[])
GROUP BY product_id;

-- name: ListInterestsForProduct :many
-- Admin: newest first. The email is shown only to the admin, never public.
-- district is optional (NULL = every district; '' = people who left it empty).
-- signed_in: the heart belongs to a customer account (migration 00023).
SELECT id, name, district, email, created_at, (customer_id IS NOT NULL)::bool AS signed_in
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

-- Interest milestones (migration 00015), written by the hourly sweep.

-- name: RecordInterestMilestones :many
-- Every Coming soon product that has reached 25/50/75/100 % of its goal gets
-- one row per percent, once. Returns only the rows new in this run.
WITH counts AS (
    SELECT p.id,
           COALESCE(p.interest_goal, sqlc.arg(default_goal)::int) AS goal,
           (SELECT count(*) FROM product_interests i WHERE i.product_id = p.id)::int AS interested
    FROM products p
    WHERE p.status = 'COMING_SOON'
)
INSERT INTO interest_milestones (product_id, goal, percent, interested, reached_at)
SELECT c.id, c.goal, m.percent, c.interested, sqlc.arg(at)::timestamptz
FROM counts c
CROSS JOIN (VALUES (25), (50), (75), (100)) AS m (percent)
WHERE c.goal > 0 AND c.interested * 100 >= m.percent * c.goal
ON CONFLICT (product_id, goal, percent) DO NOTHING
RETURNING product_id, percent;

-- name: RecentInterestMilestones :many
-- For the Today page: the newest first. When one run found several percents
-- of the same product (a product shown as coming soon already half full),
-- only the highest is listed.
SELECT DISTINCT ON (m.product_id, m.goal, m.reached_at)
       m.product_id, p.name, p.slug, m.goal, m.percent, m.interested, m.reached_at
FROM interest_milestones m
JOIN products p ON p.id = m.product_id
WHERE m.reached_at >= sqlc.arg(since)
ORDER BY m.product_id, m.goal, m.reached_at DESC, m.percent DESC;

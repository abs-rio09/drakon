-- Interest milestones: when a Coming soon product reaches 25, 50, 75 or 100 %
-- of its interest goal, the hourly sweep (internal/jobs) writes one row here.
-- The admin Today page lists the recent ones, so the owner sees "Flame keyring
-- reached 50 % of its goal" without checking every product. A later step
-- emails them too.
--
-- One row per product, goal and percent, written once (ON CONFLICT DO
-- NOTHING). The goal is part of the key: when the owner raises a goal, the
-- milestones of the new goal are reported again. Taps removed later never
-- remove a milestone.
-- Written only by the sweep, never by an admin, so it has no audit trigger.
-- Never edit this file after it has been applied. Make a new migration instead.

-- +goose Up
CREATE TABLE interest_milestones (
    product_id BIGINT      NOT NULL REFERENCES products (id),
    goal       INTEGER     NOT NULL CHECK (goal > 0),
    percent    INTEGER     NOT NULL CHECK (percent IN (25, 50, 75, 100)),
    interested INTEGER     NOT NULL CHECK (interested >= 0), -- the count when it was found
    reached_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (product_id, goal, percent)
);

CREATE INDEX interest_milestones_reached_idx ON interest_milestones (reached_at DESC);

-- +goose Down
DROP TABLE interest_milestones;

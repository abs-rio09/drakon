-- "Coming soon": a demo product people can see and say "I'm interested" in,
-- but cannot buy yet (decided by Abu Bakkar Siddik, 2026-12-11).
-- Lifecycle becomes: DRAFT -> COMING_SOON -> ACTIVE <-> SOLD_OUT -> ARCHIVED
-- (DRAFT -> ACTIVE still works for a product that skips the demo stage).
--
-- A new enum value is in its own migration: Postgres does not let the same
-- transaction use a value it just added (00012 uses it).
-- Never edit this file after it has been applied. Make a new migration instead.

-- +goose Up
ALTER TYPE product_status ADD VALUE IF NOT EXISTS 'COMING_SOON' AFTER 'DRAFT';
-- Records in a product's history: shown as coming soon, hidden again (back
-- to DRAFT, for a demo nobody wanted).
ALTER TYPE product_event_type ADD VALUE IF NOT EXISTS 'COMING_SOON';
ALTER TYPE product_event_type ADD VALUE IF NOT EXISTS 'HIDE';

-- +goose Down
-- Postgres cannot drop one value from an enum (the 3 values stay). Move coming-soon products
-- back to DRAFT by hand first if you really need to go back:
--   UPDATE products SET status = 'DRAFT' WHERE status = 'COMING_SOON';
SELECT 1;

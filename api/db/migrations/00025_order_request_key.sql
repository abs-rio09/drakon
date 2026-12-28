-- No double orders when the connection drops (docs/NIGHT_LOG.md question 5).
--
-- The problem: the buyer presses Place order, the order is saved, and the
-- connection drops before the answer arrives. The buyer presses again, and a
-- second order was made.
--
-- Now the browser sends one random key for each checkout page (the
-- Idempotency-Key header). Go keeps the SHA-256 of that key plus the order's
-- details here. The same key with the same details finds the first order and
-- answers with it; anything changed is a new order. UNIQUE makes sure of it
-- even if the Go code has a mistake.
--
-- Empty (NULL) = an order from before this change, or a browser that sent no
-- key. Many NULLs are allowed in a UNIQUE column.
--
-- Safe while the shop is open: the API that is live now does not know the
-- column and works as before. Run this BEFORE the new API goes live.
-- Never edit this file after it has been applied. Make a new migration instead.

-- +goose Up
ALTER TABLE orders ADD COLUMN request_key_hash BYTEA UNIQUE CHECK (octet_length(request_key_hash) = 32);

-- +goose Down
ALTER TABLE orders DROP COLUMN request_key_hash;

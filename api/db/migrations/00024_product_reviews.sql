-- Comments and reviews on a product, written without an account (Abu Bakkar
-- Siddik asked for it on 2026-12-24).
--
-- How it works: anyone can write one on a product page. It is saved as
-- PENDING and nobody sees it. The owner reads it in Admin > Reviews and makes
-- it PUBLISHED (public) or HIDDEN. He can change his mind later. The
-- visitor's words are never edited by us, only shown or not shown.
--
--   name    what the visitor calls themselves, shown with the text
--   rating  1 to 5 stars, or empty (NULL) for a plain comment. The server
--           refuses stars on a COMING_SOON product: nobody has it yet, so
--           stars would mislead buyers.
--   status  PENDING -> PUBLISHED or HIDDEN, and between those two.
--           Never deleted (rule 5).
--
-- No email, phone or IP address is stored. Spam is slowed by the per-IP rate
-- limit (in memory) and stopped by the approval.
--
-- Never edit this file after it has been applied. Make a new migration instead.

-- +goose Up
CREATE TABLE product_reviews (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id BIGINT      NOT NULL REFERENCES products (id),
    name       TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    rating     INTEGER     CHECK (rating BETWEEN 1 AND 5),
    message    TEXT        NOT NULL CHECK (char_length(message) BETWEEN 3 AND 1000),
    status     TEXT        NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PUBLISHED', 'HIDDEN')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The owner's decisions go into the audit log (migration 00013).
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON product_reviews FOR EACH ROW EXECUTE FUNCTION admin_audit_write();

INSERT INTO settings (key, value, description) VALUES
    ('rate_review_tries',   '5',  'Comments and reviews per IP address in one window'),
    ('rate_review_minutes', '60', 'Length of the comments and reviews window, in minutes');

-- +goose Down
DELETE FROM settings WHERE key IN ('rate_review_tries', 'rate_review_minutes');
DROP TABLE product_reviews;

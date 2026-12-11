-- "I'm interested" sign-ups for COMING_SOON products (00011).
-- The owner makes a product only when enough people want it: the public
-- page shows "37 of 100 interested". No phone number is asked at this stage
-- (Abu Bakkar Siddik, 2026-12-11); the email is optional and only used to
-- tell that person when the product launches.
--
-- visitor_key: a random id the browser keeps (localStorage), so one browser
-- counts once per product. Not proof of a real person, but together with the
-- per-IP rate limit it keeps the count honest enough for a demand check.
-- Never edit this file after it has been applied. Make a new migration instead.

-- +goose Up
ALTER TABLE products
    -- How many sign-ups the owner wants before making it. Empty (NULL) =
    -- the default_interest_goal setting.
    ADD COLUMN interest_goal INTEGER CHECK (interest_goal > 0);

CREATE TABLE product_interests (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id  BIGINT      NOT NULL REFERENCES products (id),
    visitor_key TEXT        NOT NULL CHECK (char_length(visitor_key) BETWEEN 16 AND 64),
    name        TEXT        NOT NULL DEFAULT '' CHECK (char_length(name) <= 80),
    district    TEXT        NOT NULL DEFAULT '' CHECK (char_length(district) <= 40),
    email       TEXT        NOT NULL DEFAULT '' CHECK (char_length(email) <= 254),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (product_id, visitor_key)
);

-- One email counts once per product too.
CREATE UNIQUE INDEX product_interests_email_idx
    ON product_interests (product_id, lower(email)) WHERE email <> '';

INSERT INTO settings (key, value, description) VALUES
    ('default_interest_goal',  '100', 'Interested people wanted before a coming-soon product is made, when the product has no own goal'),
    ('rate_interest_tries',    '20',  '"I''m interested" sign-ups per IP address in one window'),
    ('rate_interest_minutes',  '60',  'Length of the "I''m interested" window, in minutes');

-- +goose Down
DELETE FROM settings WHERE key IN ('default_interest_goal', 'rate_interest_tries', 'rate_interest_minutes');
DROP TABLE product_interests;
ALTER TABLE products DROP COLUMN interest_goal;

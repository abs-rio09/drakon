-- Customer accounts, step 1: the tables (answers open question 3; Abu Bakkar
-- Siddik chose "Google sign-in now" on 2026-12-16).
--
-- How a customer signs in: "Sign in with Google" only, for now. Google has
-- already checked the email, and DRAKON stores no password. Email codes come
-- later, once the shop has its own domain (without one, Resend can only email
-- the owner). So google_sub may be empty in a later migration; today every
-- customer has one.
--
-- The phone number is NOT asked here. It is asked only at checkout, as now
-- (no phone at the coming-soon stage, 2026-12-11).
--
-- Hearts ("I'm interested", 00012) stay one tap without an account. When a
-- customer signs in, the browser's visitor_key rows get this customer_id, so
-- the hearts follow the customer to other devices. Old guest orders are not
-- linked to an account (a stranger could otherwise see them; 2026-10-13).
--
-- Nothing is deleted (rule 5): a closed account keeps its row with closed_at.
-- Never edit this file after it has been applied. Make a new migration instead.

-- +goose Up
CREATE TABLE customers (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- Google's own id for this person ("sub" in the ID token). It never
    -- changes, even when the person changes their Gmail address.
    google_sub     TEXT        UNIQUE CHECK (char_length(google_sub) BETWEEN 1 AND 255),
    -- Stored in lower case, so one email is one account.
    email          TEXT        NOT NULL CHECK (email = lower(email) AND char_length(email) BETWEEN 3 AND 254),
    name           TEXT        NOT NULL DEFAULT '' CHECK (char_length(name) <= 80),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_signin_at TIMESTAMPTZ,
    closed_at      TIMESTAMPTZ  -- the customer closed the account; sign-in refused
);

CREATE UNIQUE INDEX customers_email_idx ON customers (email);

-- One row per signed-in browser, like admin_sessions (00004): the browser
-- keeps a random secret in an HttpOnly cookie, and here we keep only its
-- SHA-256 hash, so someone who reads this table still cannot sign in.
CREATE TABLE customer_sessions (
    id_hash      BYTEA       PRIMARY KEY,
    customer_id  BIGINT      NOT NULL REFERENCES customers (id),
    created_at   TIMESTAMPTZ NOT NULL,
    last_seen_at TIMESTAMPTZ NOT NULL,
    expires_at   TIMESTAMPTZ NOT NULL  -- customer_session_days after sign-in
);

CREATE INDEX customer_sessions_customer_id_idx ON customer_sessions (customer_id);

-- Hearts that belong to a signed-in customer. Empty (NULL) = a guest heart,
-- known only by its browser's visitor_key.
ALTER TABLE product_interests ADD COLUMN customer_id BIGINT REFERENCES customers (id);

-- One customer counts once per product, whichever devices they heart it on.
CREATE UNIQUE INDEX product_interests_customer_idx
    ON product_interests (product_id, customer_id) WHERE customer_id IS NOT NULL;

INSERT INTO settings (key, value, description) VALUES
    ('customer_session_days', '30', 'Days a customer stays signed in on one browser'),
    ('rate_signin_tries',     '20', 'Customer sign-ins per IP address in one window'),
    ('rate_signin_minutes',   '60', 'Length of the customer sign-in window, in minutes');

-- +goose Down
DELETE FROM settings WHERE key IN ('customer_session_days', 'rate_signin_tries', 'rate_signin_minutes');
DROP INDEX product_interests_customer_idx;
ALTER TABLE product_interests DROP COLUMN customer_id;
DROP TABLE customer_sessions;
DROP TABLE customers;

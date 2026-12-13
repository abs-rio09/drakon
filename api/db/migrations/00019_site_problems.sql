-- Problems on the site, so the owner (and later the AI Advisor, plan B1)
-- can see what goes wrong for customers.
--
-- site_errors: crashes, grouped and counted per Bangladesh day.
--   source 'web' = a JavaScript error in a visitor's browser (sent to
--                  POST /api/errors, rate limited per IP)
--          'api' = a 500 answer or a crash in the Go API (written by the
--                  server itself)
--   place   where: a page path ('/product/flame-set') or an API route
--           ('POST /api/orders')
--   message what went wrong, cut to 300 characters. Never a request body,
--           so no phone numbers or addresses.
--   One row per (day, source, place, message); the same error again only
--   raises hits and last_seen, so a broken page cannot fill the database.
--
-- customer_reports: "Something wrong? Tell us" messages from visitors.
--   topic   what it is about (fixed list, for counting)
--   contact optional email or phone, only so the owner can answer
--   status  NEW -> SEEN -> DONE. Never deleted; DONE keeps the history.
--
-- Never edit this file after it has been applied. Make a new migration instead.

-- +goose Up
CREATE TABLE site_errors (
    day        DATE        NOT NULL,
    source     TEXT        NOT NULL CHECK (source IN ('web', 'api')),
    place      TEXT        NOT NULL CHECK (char_length(place) <= 200),
    message    TEXT        NOT NULL CHECK (char_length(message) BETWEEN 1 AND 300),
    hits       BIGINT      NOT NULL DEFAULT 1 CHECK (hits > 0),
    first_seen TIMESTAMPTZ NOT NULL,
    last_seen  TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (day, source, place, message)
);

CREATE TABLE customer_reports (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    topic      TEXT        NOT NULL CHECK (topic IN ('order', 'delivery', 'product', 'website', 'other')),
    message    TEXT        NOT NULL CHECK (char_length(message) BETWEEN 5 AND 1000),
    page       TEXT        NOT NULL DEFAULT '' CHECK (char_length(page) <= 200),
    contact    TEXT        NOT NULL DEFAULT '' CHECK (char_length(contact) <= 120),
    device     TEXT        NOT NULL DEFAULT '' CHECK (device IN ('', 'phone', 'tablet', 'desktop')),
    status     TEXT        NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'SEEN', 'DONE')),
    admin_note TEXT        NOT NULL DEFAULT '' CHECK (char_length(admin_note) <= 500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX customer_reports_open_idx ON customer_reports (created_at DESC) WHERE status <> 'DONE';

-- The owner's changes (status, note) go into the audit log like every
-- other business table (migration 00013).
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON customer_reports FOR EACH ROW EXECUTE FUNCTION admin_audit_write();

INSERT INTO settings (key, value, description) VALUES
    ('rate_report_tries',   '5',  '"Something wrong?" reports per IP address in one window'),
    ('rate_report_minutes', '60', 'Length of the "Something wrong?" window, in minutes'),
    ('rate_error_tries',    '30', 'Browser error reports per IP address in one window'),
    ('rate_error_minutes',  '10', 'Length of the browser error window, in minutes');

-- +goose Down
DELETE FROM settings WHERE key IN ('rate_report_tries', 'rate_report_minutes', 'rate_error_tries', 'rate_error_minutes');
DROP TABLE customer_reports;
DROP TABLE site_errors;

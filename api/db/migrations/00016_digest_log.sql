-- The Monday digest email (internal/digest): one row per week it was sent,
-- so the hourly sweep sends each week's email once. The row is written
-- before sending ("claimed") and removed again if Resend refuses, so the
-- next hour tries again. No email address is stored here (it is in the
-- DIGEST_EMAIL setting on Render).
-- Written only by the sweep, never by an admin, so it has no audit trigger.
-- Never edit this file after it has been applied. Make a new migration instead.

-- +goose Up
CREATE TABLE digest_log (
    week      DATE        PRIMARY KEY,           -- the Monday (Bangladesh) the email was due
    sent_at   TIMESTAMPTZ NOT NULL,
    resend_id TEXT        NOT NULL DEFAULT '' CHECK (char_length(resend_id) <= 100) -- for Resend's log
);

-- +goose Down
DROP TABLE digest_log;

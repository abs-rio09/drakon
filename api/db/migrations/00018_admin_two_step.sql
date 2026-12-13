-- Two-step login with an authenticator app (admin plan phase A6, chosen by
-- Abu Bakkar Siddik 2026-12-11). Off until the owner turns it on in
-- Setup -> Security.
--
-- admins:
--   totp_secret     the app's secret, encrypted (AES-256-GCM) with TOTP_KEY,
--                   which lives only on Render. NULL = 2-step is off.
--   totp_pending    a secret being set up (shown as a QR code), until the
--                   first right code turns it on.
--   totp_last_step  the 30-second step of the last code used: a code works
--                   only once.
-- admin_backup_codes: 10 one-time codes for a lost phone, SHA-256 only.
-- admin_sessions.needs_code: the password was right, the code not yet typed.
--   Such a row is not a login: it lasts 5 minutes and opens nothing.
-- New login event kinds: CODE_WRONG, BACKUP_CODE_USED, TWO_STEP_ON, TWO_STEP_OFF.
-- Never edit this file after it has been applied. Make a new migration instead.

-- +goose Up
ALTER TABLE admins
    ADD COLUMN totp_secret     BYTEA,
    ADD COLUMN totp_pending    BYTEA,
    ADD COLUMN totp_enabled_at TIMESTAMPTZ,
    ADD COLUMN totp_last_step  BIGINT NOT NULL DEFAULT 0;

CREATE TABLE admin_backup_codes (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    admin_id   BIGINT      NOT NULL REFERENCES admins (id),
    code_hash  BYTEA       NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ
);

CREATE INDEX admin_backup_codes_admin_id_idx ON admin_backup_codes (admin_id);

ALTER TABLE admin_sessions ADD COLUMN needs_code BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE admin_login_events DROP CONSTRAINT admin_login_events_kind_check;
ALTER TABLE admin_login_events ADD CONSTRAINT admin_login_events_kind_check CHECK (kind IN (
    'LOGIN', 'WRONG_PASSWORD', 'LOCKED', 'UNKNOWN_EMAIL', 'CONFIRM_FAILED', 'LOGOUT_OTHERS',
    'CODE_WRONG',       -- right password, wrong app code (or backup code)
    'BACKUP_CODE_USED', -- logged in with a backup code
    'TWO_STEP_ON',
    'TWO_STEP_OFF'
));

-- +goose Down
DELETE FROM admin_login_events WHERE kind IN ('CODE_WRONG', 'BACKUP_CODE_USED', 'TWO_STEP_ON', 'TWO_STEP_OFF');
ALTER TABLE admin_login_events DROP CONSTRAINT admin_login_events_kind_check;
ALTER TABLE admin_login_events ADD CONSTRAINT admin_login_events_kind_check CHECK (kind IN (
    'LOGIN', 'WRONG_PASSWORD', 'LOCKED', 'UNKNOWN_EMAIL', 'CONFIRM_FAILED', 'LOGOUT_OTHERS'
));
DELETE FROM admin_sessions WHERE needs_code;
ALTER TABLE admin_sessions DROP COLUMN needs_code;
DROP TABLE admin_backup_codes;
ALTER TABLE admins
    DROP COLUMN totp_last_step,
    DROP COLUMN totp_enabled_at,
    DROP COLUMN totp_pending,
    DROP COLUMN totp_secret;

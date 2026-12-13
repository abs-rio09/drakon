-- Admin accounts and sessions.

-- name: GetAdminForLogin :one
-- FOR UPDATE: two login tries at the same moment take turns, so every
-- wrong password is counted.
SELECT id, email, password_hash, role, failed_attempts, locked_until, (totp_secret IS NOT NULL)::boolean AS two_step
FROM admins
WHERE email = $1
FOR UPDATE;

-- name: RecordLoginFailure :exec
UPDATE admins
SET failed_attempts = sqlc.arg('failed_attempts'), locked_until = sqlc.narg('locked_until'), updated_at = sqlc.arg('at')
WHERE id = sqlc.arg('id');

-- name: RecordLoginSuccess :exec
UPDATE admins
SET failed_attempts = 0, locked_until = NULL, updated_at = sqlc.arg('at')
WHERE id = sqlc.arg('id');

-- name: InsertAdmin :one
INSERT INTO admins (email, password_hash, role, created_at, updated_at)
VALUES ($1, $2, $3, sqlc.arg('at'), sqlc.arg('at'))
RETURNING id;

-- name: OwnerExists :one
SELECT EXISTS (SELECT 1 FROM admins WHERE role = 'OWNER');

-- name: SetAdminPassword :one
-- A new password also ends the lockout.
UPDATE admins
SET password_hash = $2, failed_attempts = 0, locked_until = NULL, updated_at = sqlc.arg('at')
WHERE email = $1
RETURNING id;

-- name: InsertAdminSession :exec
-- A fresh login has just typed the password, so it counts as confirmed.
-- needs_code: the password was right but the 2-step code is still to come;
-- such a row opens nothing (GetSessionAdmin skips it).
INSERT INTO admin_sessions (id_hash, admin_id, created_at, last_seen_at, expires_at, ip, user_agent, confirmed_at, needs_code)
VALUES ($1, $2, sqlc.arg('at'), sqlc.arg('at'), sqlc.arg('expires_at'), sqlc.arg('ip'), sqlc.arg('user_agent'), sqlc.arg('at'), sqlc.arg('needs_code'));

-- name: GetSessionAdmin :one
-- The admin behind a session, if the session is still alive: not past its
-- 7-day end, and used within the idle time (idle_cutoff = now - 12 hours).
SELECT a.id, a.email, a.role, s.id AS session_id, s.confirmed_at
FROM admin_sessions s
JOIN admins a ON a.id = s.admin_id
WHERE s.id_hash = $1 AND NOT s.needs_code AND s.expires_at > sqlc.arg('now') AND s.last_seen_at > sqlc.arg('idle_cutoff');

-- name: TouchAdminSession :exec
UPDATE admin_sessions SET last_seen_at = sqlc.arg('at') WHERE id_hash = $1;

-- name: DeleteAdminSession :exec
DELETE FROM admin_sessions WHERE id_hash = $1;

-- name: DeleteAdminSessionsFor :exec
-- After a password change every logged-in browser must log in again.
DELETE FROM admin_sessions WHERE admin_id = $1;

-- name: DeleteOtherAdminSessions :exec
-- After a password change in the panel, every other browser logs in again.
DELETE FROM admin_sessions WHERE admin_id = $1 AND id_hash <> sqlc.arg('keep');

-- name: DeleteDeadAdminSessions :execrows
-- Housekeeping for the sweep: sessions past their end or idle too long.
DELETE FROM admin_sessions
WHERE expires_at <= sqlc.arg('now') OR last_seen_at <= sqlc.arg('idle_cutoff');

-- name: ConfirmAdminSession :exec
-- The password was typed again in this session (risky actions, 10 minutes).
UPDATE admin_sessions SET confirmed_at = sqlc.arg('at') WHERE id_hash = $1;

-- name: GetAdminPasswordHash :one
SELECT password_hash FROM admins WHERE id = $1;

-- name: ListAdminSessions :many
-- Admin Security page: the logged-in browsers, the newest used first.
SELECT id, id_hash, created_at, last_seen_at, expires_at, ip, user_agent
FROM admin_sessions
WHERE admin_id = $1 AND NOT needs_code AND expires_at > sqlc.arg('now') AND last_seen_at > sqlc.arg('idle_cutoff')
ORDER BY last_seen_at DESC, id DESC;

-- name: InsertLoginEvent :exec
INSERT INTO admin_login_events (at, admin_id, kind, email_tried, ip, user_agent)
VALUES (sqlc.arg('at'), sqlc.narg('admin_id'), sqlc.arg('kind'), sqlc.arg('email_tried'), sqlc.arg('ip'), sqlc.arg('user_agent'));

-- name: ListLoginEvents :many
-- Admin Security page: the newest first.
SELECT id, at, kind, email_tried, ip, user_agent
FROM admin_login_events
ORDER BY at DESC, id DESC
LIMIT sqlc.arg('max_rows');

-- name: DeleteOldLoginEvents :execrows
-- Housekeeping for the sweep: login events are kept 90 days.
DELETE FROM admin_login_events WHERE at < sqlc.arg('before');

-- ---------- Two-step login (migration 00018) ----------

-- name: GetPendingLogin :one
-- A login waiting for its 2-step code. Locks the admin row, so two codes
-- at once take turns (each wrong one is counted, a code works only once).
SELECT a.id, a.email, a.role, a.failed_attempts, a.locked_until, a.totp_secret, a.totp_last_step
FROM admin_sessions s
JOIN admins a ON a.id = s.admin_id
WHERE s.id_hash = $1 AND s.needs_code AND s.expires_at > sqlc.arg('now')
FOR UPDATE OF a;

-- name: GetTwoStep :one
SELECT a.totp_secret, a.totp_pending, a.totp_enabled_at, a.totp_last_step,
       (SELECT count(*) FROM admin_backup_codes b WHERE b.admin_id = a.id AND b.used_at IS NULL)::int AS backup_left
FROM admins a
WHERE a.id = $1
FOR UPDATE;

-- name: SetTotpPending :exec
UPDATE admins SET totp_pending = $2, updated_at = sqlc.arg('at') WHERE id = $1;

-- name: EnableTotp :exec
UPDATE admins
SET totp_secret = totp_pending, totp_pending = NULL, totp_enabled_at = sqlc.arg('at'),
    totp_last_step = sqlc.arg('last_step'), updated_at = sqlc.arg('at')
WHERE id = sqlc.arg('id') AND totp_pending IS NOT NULL;

-- name: DisableTotpByID :exec
UPDATE admins
SET totp_secret = NULL, totp_pending = NULL, totp_enabled_at = NULL, totp_last_step = 0, updated_at = sqlc.arg('at')
WHERE id = sqlc.arg('id');

-- name: DisableTotpByEmail :one
-- make reset-2fa (a lost phone and no backup codes).
UPDATE admins
SET totp_secret = NULL, totp_pending = NULL, totp_enabled_at = NULL, totp_last_step = 0, updated_at = sqlc.arg('at')
WHERE email = $1
RETURNING id;

-- name: SetTotpLastStep :exec
UPDATE admins SET totp_last_step = $2 WHERE id = $1;

-- name: InsertBackupCode :exec
INSERT INTO admin_backup_codes (admin_id, code_hash, created_at) VALUES ($1, $2, sqlc.arg('at'));

-- name: DeleteBackupCodes :exec
DELETE FROM admin_backup_codes WHERE admin_id = $1;

-- name: UseBackupCode :execrows
-- 1 row = a right, unused backup code (now used); 0 = no.
UPDATE admin_backup_codes SET used_at = sqlc.arg('at')
WHERE admin_id = $1 AND code_hash = $2 AND used_at IS NULL;

-- name: DeletePendingLogins :exec
-- The pending (code not yet typed) rows of this admin.
DELETE FROM admin_sessions WHERE admin_id = $1 AND needs_code;

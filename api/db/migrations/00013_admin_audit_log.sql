-- Audit log: every change the Owner makes in the admin, with the old and the
-- new values (admin plan phase A2, approved by Abu Bakkar Siddik 2026-12-11;
-- answers open question 15).
--
-- How rows get here: the Go server tags each database connection that serves
-- an admin request with the admin's id, the route ("PUT /api/admin/settings")
-- and a request id (set_config, see internal/audit). An AFTER trigger on each
-- business table writes one row per changed table row, inside the same
-- transaction as the change: if the change is rolled back, so is its audit
-- row. Changes without an admin (checkout, the hourly sweep) are not logged
-- here; orders already keep their own history.
--
-- Rows are never changed or deleted: a trigger refuses UPDATE, DELETE and
-- TRUNCATE. Only the test database reset and `make reset-dev` (localhost
-- only) may empty it, by setting drakon.audit_wipe = 'on' in their own
-- transaction.
--
-- Never edit this file after it has been applied. Make a new migration instead.

-- +goose Up
CREATE TABLE admin_audit_log (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    admin_id     BIGINT      NOT NULL REFERENCES admins (id),
    request_id   TEXT        NOT NULL, -- groups the rows of one admin action
    action       TEXT        NOT NULL, -- the route: "POST /api/admin/variants/{id}/price-fix"
    target_table TEXT        NOT NULL, -- "settings", "products", ...
    target_id    TEXT        NOT NULL, -- the row's id (or key for settings)
    target_label TEXT        NOT NULL DEFAULT '', -- order number, name or key, for reading
    -- The product or order the row belongs to ("products:12", "orders:7"),
    -- so a product's History also shows its variants, photos and price fixes.
    subject      TEXT        NOT NULL DEFAULT '',
    op           TEXT        NOT NULL CHECK (op IN ('INSERT', 'UPDATE', 'DELETE')),
    before       JSONB,               -- changed columns only (whole row for DELETE)
    after        JSONB                -- changed columns only (whole row for INSERT)
);

CREATE INDEX admin_audit_log_at_idx ON admin_audit_log (at DESC);
CREATE INDEX admin_audit_log_subject_idx ON admin_audit_log (subject, id DESC) WHERE subject <> '';

-- +goose StatementBegin
CREATE FUNCTION admin_audit_write() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    who    TEXT := current_setting('drakon.admin_id', true);
    old_j  JSONB;
    new_j  JSONB;
    row_j  JSONB;
    b      JSONB := NULL;
    a      JSONB := NULL;
    k      TEXT;
BEGIN
    IF who IS NULL OR who = '' THEN
        RETURN NULL; -- not an admin request
    END IF;
    IF TG_OP <> 'INSERT' THEN old_j := to_jsonb(OLD); END IF;
    IF TG_OP <> 'DELETE' THEN new_j := to_jsonb(NEW); END IF;
    row_j := COALESCE(new_j, old_j);

    IF TG_OP = 'UPDATE' THEN
        b := '{}'; a := '{}';
        FOR k IN SELECT jsonb_object_keys(new_j) LOOP
            CONTINUE WHEN k = 'updated_at';
            IF new_j -> k IS DISTINCT FROM old_j -> k THEN
                b := b || jsonb_build_object(k, old_j -> k);
                a := a || jsonb_build_object(k, new_j -> k);
            END IF;
        END LOOP;
        IF a = '{}' THEN
            RETURN NULL; -- nothing really changed (e.g. a save with the same values)
        END IF;
    ELSIF TG_OP = 'INSERT' THEN
        a := new_j;
    ELSE
        b := old_j;
    END IF;

    INSERT INTO admin_audit_log (admin_id, request_id, action, target_table, target_id, target_label, subject, op, before, after)
    VALUES (
        who::BIGINT,
        COALESCE(NULLIF(current_setting('drakon.request_id', true), ''), '?'),
        COALESCE(NULLIF(current_setting('drakon.action', true), ''), '?'),
        TG_TABLE_NAME,
        COALESCE(row_j ->> 'id', row_j ->> 'key', ''),
        COALESCE(row_j ->> 'order_number', row_j ->> 'name', row_j ->> 'label', row_j ->> 'area_label', row_j ->> 'key', row_j ->> 'phone', ''),
        CASE
            WHEN TG_TABLE_NAME = 'products' THEN 'products:' || (row_j ->> 'id')
            WHEN TG_TABLE_NAME = 'orders'   THEN 'orders:' || (row_j ->> 'id')
            WHEN row_j ? 'product_id'       THEN 'products:' || (row_j ->> 'product_id')
            WHEN row_j ? 'order_id'         THEN 'orders:' || (row_j ->> 'order_id')
            ELSE ''
        END,
        TG_OP, b, a);
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION admin_audit_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'TRUNCATE' AND current_setting('drakon.audit_wipe', true) = 'on' THEN
        RETURN NULL; -- test reset or make reset-dev, see the top of this file
    END IF;
    RAISE EXCEPTION 'admin_audit_log is append-only: % is not allowed', TG_OP
        USING ERRCODE = 'insufficient_privilege';
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER admin_audit_log_no_change
    BEFORE UPDATE OR DELETE ON admin_audit_log
    FOR EACH ROW EXECUTE FUNCTION admin_audit_append_only();
CREATE TRIGGER admin_audit_log_no_truncate
    BEFORE TRUNCATE ON admin_audit_log
    FOR EACH STATEMENT EXECUTE FUNCTION admin_audit_append_only();

-- The tables an admin changes. Not here: admins and admin_sessions (password
-- hashes, session tokens; logins get their own log in phase A5), and the
-- tables that are already a history with the admin's id
-- (order_status_history, inventory_movements, product_events).
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON orders            FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON order_items       FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON payments          FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON returns           FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON return_items      FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON blocked_phones    FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON categories        FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON products          FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON product_details   FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON product_images    FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON product_variants  FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON product_interests FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON settings          FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON delivery_zones    FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON delivery_areas    FOR EACH ROW EXECUTE FUNCTION admin_audit_write();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON area_suggestions  FOR EACH ROW EXECUTE FUNCTION admin_audit_write();

-- +goose Down
DROP TRIGGER audit ON area_suggestions;
DROP TRIGGER audit ON delivery_areas;
DROP TRIGGER audit ON delivery_zones;
DROP TRIGGER audit ON settings;
DROP TRIGGER audit ON product_interests;
DROP TRIGGER audit ON product_variants;
DROP TRIGGER audit ON product_images;
DROP TRIGGER audit ON product_details;
DROP TRIGGER audit ON products;
DROP TRIGGER audit ON categories;
DROP TRIGGER audit ON blocked_phones;
DROP TRIGGER audit ON return_items;
DROP TRIGGER audit ON returns;
DROP TRIGGER audit ON payments;
DROP TRIGGER audit ON order_items;
DROP TRIGGER audit ON orders;
DROP TABLE admin_audit_log;
DROP FUNCTION admin_audit_append_only();
DROP FUNCTION admin_audit_write();

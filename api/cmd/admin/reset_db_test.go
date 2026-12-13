package main

import (
	"context"
	"testing"
	"time"

	dbfiles "github.com/abs-rio09/drakon/api/db"
	"github.com/abs-rio09/drakon/api/internal/audit"
	"github.com/abs-rio09/drakon/api/internal/auth"
	"github.com/abs-rio09/drakon/api/internal/testdb"
)

// The reset script really runs: every table that points at the emptied ones
// is in resetTables (no CASCADE, so a missing one makes it fail), and the
// append-only audit log can be emptied by this script only.
func TestResetScriptRunsOnARealDatabase(t *testing.T) {
	ctx := context.Background()
	d, err := testdb.Setup(ctx)
	if err != nil {
		t.Fatal("test database: ", err)
	}
	defer d.Close()
	if err := d.Reset(ctx, true); err != nil {
		t.Fatal(err)
	}
	id, err := auth.CreateOwner(ctx, d.Pool, "owner@drakon.test", "correct horse battery", time.Now())
	if err != nil {
		t.Fatal(err)
	}
	// One audit row and one interest, so both tables have something to empty.
	admin := audit.WithActor(ctx, audit.Actor{AdminID: id, Action: "TEST"})
	if _, err := d.Pool.Exec(admin, "UPDATE settings SET value = '40' WHERE key = 'cod_confirm_hours'"); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Pool.Exec(ctx, `INSERT INTO product_interests (product_id, visitor_key) SELECT id, 'abcdefghijklmnop' FROM products LIMIT 1`); err != nil {
		t.Fatal(err)
	}

	script, err := resetScript(dbfiles.DevSeed)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := d.Pool.Exec(ctx, script); err != nil {
		t.Fatalf("reset script: %v", err)
	}
	var audits, interests, products, admins int
	err = d.Pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM admin_audit_log), (SELECT count(*) FROM product_interests),
	                                   (SELECT count(*) FROM products), (SELECT count(*) FROM admins)`).Scan(&audits, &interests, &products, &admins)
	if err != nil {
		t.Fatal(err)
	}
	if audits != 0 || interests != 0 || products == 0 || admins != 1 {
		t.Fatalf("after reset: audit %d, interests %d, products %d, admins %d", audits, interests, products, admins)
	}
	// Outside the reset script the audit log still refuses to be emptied.
	if _, err := d.Pool.Exec(ctx, "TRUNCATE admin_audit_log"); err == nil {
		t.Fatal("TRUNCATE admin_audit_log was allowed outside the reset")
	}
}

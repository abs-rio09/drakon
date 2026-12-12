package httpapi

import (
	"context"
	"errors"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"path/filepath"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
)

// DRAKON has exactly one admin, the Owner (decided 2026-12-11), and nobody
// else may get in. These tests fail if a later change opens another way in:
// a second role, a second admin row, or code that creates admins from the API.

// The database knows one role only, and refuses a second admin row even when
// the Go check in auth.CreateOwner is skipped.
func TestOneOwnerOnlyInTheDatabase(t *testing.T) {
	newTestServer(t, false)
	createTestOwner(t)
	if roles := queryString(t, "SELECT enum_range(NULL::admin_role)::text"); roles != "{OWNER}" {
		t.Fatalf("admin roles = %s, want only {OWNER}: DRAKON has one admin", roles)
	}
	_, err := testDB.Pool.Exec(context.Background(),
		`INSERT INTO admins (email, password_hash, role) VALUES ('second@drakon.test', 'x', 'OWNER')`)
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "23505" || pgErr.ConstraintName != "admins_one_owner_idx" {
		t.Fatalf("a second admin row was not refused by admins_one_owner_idx: %v", err)
	}
}

// No admin route is about making or listing admin accounts.
func TestNoAdminRouteCreatesAdmins(t *testing.T) {
	s := newTestServer(t, false)
	for _, r := range s.adminRoutes() {
		p := strings.ToLower(r.Path)
		for _, bad := range []string{"/admins", "signup", "sign-up", "register", "invite", "owner", "/users"} {
			if strings.Contains(p, bad) {
				t.Errorf("%s %s looks like a way to make another admin; DRAKON has one Owner only", r.Method, r.Path)
			}
		}
	}
}

// Only the command line tool on the owner's own computer (cmd/admin) may
// create the Owner. Any other caller of auth.CreateOwner, or of the raw
// InsertAdmin query outside package auth, fails this test.
func TestOnlyTheAdminToolCreatesTheOwner(t *testing.T) {
	root := filepath.Join("..", "..") // the api/ folder
	fset := token.NewFileSet()
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		slash := filepath.ToSlash(path)
		if strings.Contains(slash, "/internal/db/") { // sqlc output: defines InsertAdmin
			return nil
		}
		f, err := parser.ParseFile(fset, path, nil, 0)
		if err != nil {
			return err
		}
		ast.Inspect(f, func(n ast.Node) bool {
			sel, ok := n.(*ast.SelectorExpr)
			if !ok {
				return true
			}
			switch sel.Sel.Name {
			case "CreateOwner":
				if !strings.Contains(slash, "/cmd/admin/") {
					t.Errorf("%s calls CreateOwner; only cmd/admin may create the Owner", fset.Position(sel.Pos()))
				}
			case "InsertAdmin":
				if !strings.Contains(slash, "/internal/auth/") {
					t.Errorf("%s calls InsertAdmin; only auth.CreateOwner may insert an admin", fset.Position(sel.Pos()))
				}
			}
			return true
		})
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

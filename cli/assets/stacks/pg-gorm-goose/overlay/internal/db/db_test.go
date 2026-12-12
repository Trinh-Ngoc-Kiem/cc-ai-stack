package db

import (
	"context"
	"testing"
	"time"
)

// [C-API-06] A connect timeout is added once, and a password with special characters is not touched.
func TestWithDefaults(t *testing.T) {
	cases := map[string]string{
		"postgresql://app:app@localhost:5432/app":                          "postgresql://app:app@localhost:5432/app?connect_timeout=5",
		"postgres://app:p%40ss%25@localhost/app?sslmode=disable":           "postgres://app:p%40ss%25@localhost/app?sslmode=disable&connect_timeout=5",
		"postgresql://app@localhost/app?connect_timeout=1&sslmode=require": "postgresql://app@localhost/app?connect_timeout=1&sslmode=require",
		"host=localhost user=app dbname=app":                               "host=localhost user=app dbname=app",
	}
	for url, want := range cases {
		if got := WithDefaults(url); got != want {
			t.Errorf("WithDefaults(%q) = %q, want %q", url, got, want)
		}
	}
}

// [C-API-06] The pool is prepared without a connection; an unreachable database shows up when it is used.
func TestOpenDoesNotConnectAndPingFails(t *testing.T) {
	database, err := Open("postgresql://app:p%40ss@127.0.0.1:1/app?sslmode=disable&connect_timeout=1")
	if err != nil {
		t.Fatal(err)
	}
	defer database.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if database.Ping(ctx) == nil {
		t.Fatal("the ping succeeded against a closed port")
	}
	if database.Items() == nil {
		t.Fatal("no store")
	}
	if err := database.Migrate(ctx); err == nil {
		t.Fatal("the migration succeeded against a closed port")
	}
}

func TestOpenRejectsAnUnreadableURL(t *testing.T) {
	if _, err := Open("postgresql://app@localhost:notaport/app"); err == nil {
		t.Fatal("expected an error")
	}
}

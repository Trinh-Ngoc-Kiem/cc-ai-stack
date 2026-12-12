package app

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"api/internal/items"
)

type fakeDatabase struct {
	items.Store
	migrateErr error
	migrated   bool
	closed     bool
}

func (f *fakeDatabase) Ping(context.Context) error    { return nil }
func (f *fakeDatabase) Items() items.Store            { return f.Store }
func (f *fakeDatabase) Migrate(context.Context) error { f.migrated = true; return f.migrateErr }
func (f *fakeDatabase) Close() error                  { f.closed = true; return nil }

type slowStore struct {
	started chan struct{}
	release chan struct{}
}

func (s *slowStore) List(context.Context) ([]items.Item, error) {
	close(s.started)
	<-s.release
	return []items.Item{}, nil
}
func (s *slowStore) Create(context.Context, string) (items.Item, error) { return items.Item{}, nil }

func env(values map[string]string) func(string) string {
	return func(key string) string { return values[key] }
}

type harness struct {
	out, err bytes.Buffer
	options  Options
	database *fakeDatabase
	addr     chan net.Addr
}

func newHarness(values map[string]string, store items.Store) *harness {
	h := &harness{database: &fakeDatabase{Store: store}, addr: make(chan net.Addr, 1)}
	if values == nil {
		values = map[string]string{"DATABASE_URL": "postgresql://app:app@localhost/app", "PORT": "0"}
	}
	h.options = Options{
		Getenv:    env(values),
		Stdout:    &h.out,
		Stderr:    &h.err,
		Spec:      []byte("openapi: 3.1.0\n"),
		Open:      func(string) (Database, error) { return h.database, nil },
		Listening: func(addr net.Addr) { h.addr <- addr },
	}
	return h
}

func TestAnUnknownCommandExitsWith2(t *testing.T) {
	h := newHarness(nil, nil)
	if code := Run(context.Background(), []string{"dance"}, h.options); code != 2 || !strings.Contains(h.err.String(), "unknown command") {
		t.Fatalf("got %d %q", code, h.err.String())
	}
}

// [C-API-06] Without DATABASE_URL the process stops with a clear message.
func TestAMissingDatabaseURLExitsWithAMessage(t *testing.T) {
	for _, command := range []string{"serve", "migrate"} {
		h := newHarness(map[string]string{}, nil)
		if code := Run(context.Background(), []string{command}, h.options); code != 1 || !strings.Contains(h.err.String(), "DATABASE_URL is not set") {
			t.Errorf("%s: got %d %q", command, code, h.err.String())
		}
	}
}

func TestADatabaseThatCannotBeOpenedExitsWith1(t *testing.T) {
	h := newHarness(nil, nil)
	h.options.Open = func(string) (Database, error) { return nil, errors.New("bad url") }
	if code := Run(context.Background(), []string{"migrate"}, h.options); code != 1 || !strings.Contains(h.err.String(), "bad url") {
		t.Fatalf("got %d %q", code, h.err.String())
	}
}

// [C-API-08] migrate exits 0 when it succeeds and non-zero when a migration fails.
func TestMigrateExitsWith0OrWith1(t *testing.T) {
	h := newHarness(nil, nil)
	if code := Run(context.Background(), []string{"migrate"}, h.options); code != 0 || !h.database.migrated || !h.database.closed {
		t.Fatalf("got %d, migrated %v, closed %v", code, h.database.migrated, h.database.closed)
	}
	h = newHarness(nil, nil)
	h.database.migrateErr = errors.New("syntax error at or near \"BROKEN\"")
	if code := Run(context.Background(), []string{"migrate"}, h.options); code != 1 || !strings.Contains(h.err.String(), "migration failed") {
		t.Fatalf("got %d %q", code, h.err.String())
	}
}

// The server never migrates: that is a step of its own in the deploy pipeline.
func TestServeDoesNotMigrate(t *testing.T) {
	h := newHarness(nil, nil)
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan int, 1)
	go func() { done <- Run(ctx, nil, h.options) }()
	<-h.addr
	cancel()
	if code := <-done; code != 0 || h.database.migrated {
		t.Fatalf("exit %d, migrated %v", code, h.database.migrated)
	}
}

func TestServeFailsWhenThePortIsTaken(t *testing.T) {
	taken, err := net.Listen("tcp", ":0")
	if err != nil {
		t.Fatal(err)
	}
	defer taken.Close()
	h := newHarness(map[string]string{"DATABASE_URL": "x", "PORT": portOf(taken.Addr())}, nil)
	if code := Run(context.Background(), []string{"serve"}, h.options); code != 1 || !strings.Contains(h.err.String(), "server error") {
		t.Fatalf("got %d %q", code, h.err.String())
	}
}

func portOf(addr net.Addr) string {
	_, port, _ := net.SplitHostPort(addr.String())
	return port
}

// [C-API-09] SIGTERM lets the request in flight finish, then the server stops and exits 0.
func TestSIGTERMLetsTheRunningRequestFinish(t *testing.T) {
	store := &slowStore{started: make(chan struct{}), release: make(chan struct{})}
	h := newHarness(nil, store)
	done := make(chan int, 1)
	go func() { done <- Run(context.Background(), []string{"serve"}, h.options) }()
	url := "http://127.0.0.1:" + portOf(<-h.addr) + "/api/items"

	var wg sync.WaitGroup
	wg.Add(1)
	var status int
	var body string
	go func() {
		defer wg.Done()
		response, err := http.Get(url)
		if err != nil {
			t.Error(err)
			return
		}
		defer response.Body.Close()
		data, _ := io.ReadAll(response.Body)
		status, body = response.StatusCode, string(data)
	}()
	<-store.started

	process, _ := os.FindProcess(os.Getpid())
	if err := process.Signal(sigterm); err != nil {
		t.Fatal(err)
	}
	select {
	case code := <-done:
		t.Fatalf("the server stopped (%d) while a request was running", code)
	case <-time.After(300 * time.Millisecond):
	}
	close(store.release)
	wg.Wait()
	if code := <-done; code != 0 {
		t.Fatalf("exit %d, stderr %q", code, h.err.String())
	}
	if status != http.StatusOK || body != "[]" {
		t.Fatalf("the running request got %d %q", status, body)
	}
	if _, err := http.Get(url); err == nil {
		t.Fatal("the server still accepts connections")
	}
}

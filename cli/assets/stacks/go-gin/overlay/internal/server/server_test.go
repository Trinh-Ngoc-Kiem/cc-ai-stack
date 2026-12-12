package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

type pinger func(ctx context.Context) error

func (p pinger) Ping(ctx context.Context) error { return p(ctx) }

func up() Pinger { return pinger(func(context.Context) error { return nil }) }

func call(t *testing.T, handler http.Handler, method, path string) *httptest.ResponseRecorder {
	t.Helper()
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(method, path, nil))
	return recorder
}

func decode(t *testing.T, recorder *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var body map[string]any
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
		t.Fatalf("not JSON: %q", recorder.Body.String())
	}
	return body
}

// [C-API-01] The health check answers 200 while the database is up.
func TestHealthReportsTheDatabaseUp(t *testing.T) {
	recorder := call(t, New(Options{Pinger: up()}), http.MethodGet, "/api/health")
	if recorder.Code != http.StatusOK || recorder.Body.String() != `{"database":"up","status":"ok"}` {
		t.Fatalf("got %d %s", recorder.Code, recorder.Body.String())
	}
}

// [C-API-01] ... and 503 when it is down.
func TestHealthReportsTheDatabaseDown(t *testing.T) {
	down := pinger(func(context.Context) error { return errors.New("connection refused") })
	recorder := call(t, New(Options{Pinger: down}), http.MethodGet, "/api/health")
	body := decode(t, recorder)
	if recorder.Code != http.StatusServiceUnavailable || body["status"] != "error" || body["database"] != "down" {
		t.Fatalf("got %d %s", recorder.Code, recorder.Body.String())
	}
}

// [C-API-01] A paused database does not hang the check: it answers 503 within the timeout.
func TestHealthGivesUpOnAHangingDatabase(t *testing.T) {
	previous := pingTimeout
	pingTimeout = 50 * time.Millisecond
	t.Cleanup(func() { pingTimeout = previous })
	hanging := pinger(func(ctx context.Context) error {
		<-ctx.Done()
		return ctx.Err()
	})
	start := time.Now()
	recorder := call(t, New(Options{Pinger: hanging}), http.MethodGet, "/api/health")
	if recorder.Code != http.StatusServiceUnavailable || time.Since(start) > 3*time.Second {
		t.Fatalf("got %d after %s", recorder.Code, time.Since(start))
	}
}

func TestUnknownRoutesAnswer404InTheCommonFormat(t *testing.T) {
	handler := New(Options{Pinger: up()})
	for _, tc := range []struct{ method, path string }{
		{http.MethodGet, "/api/nothing"},
		{http.MethodGet, "/nothing"},
		{http.MethodDelete, "/api/health"},
		{http.MethodGet, "/api/health/"},
	} {
		recorder := call(t, handler, tc.method, tc.path)
		body := decode(t, recorder)
		if recorder.Code != http.StatusNotFound || body["statusCode"] != float64(404) || body["error"] != "Not Found" {
			t.Errorf("%s %s: got %d %s", tc.method, tc.path, recorder.Code, recorder.Body.String())
		}
		if !strings.HasPrefix(body["message"].(string), "Cannot "+tc.method+" ") {
			t.Errorf("%s %s: message %v", tc.method, tc.path, body["message"])
		}
	}
}

// [C-API-10] A panic answers a 500 without the stack, and the server keeps running.
func TestAPanicAnswers500AndTheServerKeepsRunning(t *testing.T) {
	var logs bytes.Buffer
	handler := New(Options{
		Pinger: up(),
		Logger: slog.New(slog.NewJSONHandler(&logs, nil)),
		Routes: []func(*gin.RouterGroup){func(api *gin.RouterGroup) {
			api.GET("/boom", func(*gin.Context) { panic("secret detail") })
		}},
	})
	recorder := call(t, handler, http.MethodGet, "/api/boom")
	body := decode(t, recorder)
	if recorder.Code != http.StatusInternalServerError || body["message"] != "Internal server error" {
		t.Fatalf("got %d %s", recorder.Code, recorder.Body.String())
	}
	if strings.Contains(recorder.Body.String(), "secret detail") || strings.Contains(recorder.Body.String(), "goroutine") {
		t.Fatalf("the response reveals the cause: %s", recorder.Body.String())
	}
	if !strings.Contains(logs.String(), "secret detail") {
		t.Fatalf("the panic was not logged: %s", logs.String())
	}
	if call(t, handler, http.MethodGet, "/api/health").Code != http.StatusOK {
		t.Fatal("the server stopped answering")
	}
}

func TestFailUsesTheCommonBody(t *testing.T) {
	handler := New(Options{
		Pinger: up(),
		Routes: []func(*gin.RouterGroup){func(api *gin.RouterGroup) {
			api.GET("/bad", func(c *gin.Context) { BadRequest(c, "title must be a string", "other") })
		}},
	})
	recorder := call(t, handler, http.MethodGet, "/api/bad")
	body := decode(t, recorder)
	messages, _ := body["message"].([]any)
	if recorder.Code != http.StatusBadRequest || body["error"] != "Bad Request" || body["statusCode"] != float64(400) || len(messages) != 2 {
		t.Fatalf("got %d %s", recorder.Code, recorder.Body.String())
	}
}

func TestDocsPageAndSpecAreServed(t *testing.T) {
	handler := New(Options{Pinger: up(), Spec: []byte("openapi: 3.1.0\n")})
	page := call(t, handler, http.MethodGet, "/api/docs")
	if page.Code != http.StatusOK || !strings.Contains(page.Body.String(), "/api/docs/openapi.yaml") || !strings.HasPrefix(page.Header().Get("Content-Type"), "text/html") {
		t.Fatalf("docs page: %d %q", page.Code, page.Header().Get("Content-Type"))
	}
	spec := call(t, handler, http.MethodGet, "/api/docs/openapi.yaml")
	if spec.Code != http.StatusOK || spec.Body.String() != "openapi: 3.1.0\n" {
		t.Fatalf("spec: %d %q", spec.Code, spec.Body.String())
	}
}

func TestMiddlewareOfTheCallerRunsAroundTheRoutes(t *testing.T) {
	calls := 0
	handler := New(Options{Pinger: up(), Middleware: []gin.HandlerFunc{func(c *gin.Context) { calls++; c.Next() }}})
	call(t, handler, http.MethodGet, "/api/health")
	if calls != 1 {
		t.Fatalf("the middleware ran %d times", calls)
	}
}

func TestAccessLogWritesOneJSONLinePerRequest(t *testing.T) {
	var logs bytes.Buffer
	call(t, New(Options{Pinger: up(), Logger: slog.New(slog.NewJSONHandler(&logs, nil))}), http.MethodGet, "/api/health")
	var line map[string]any
	if err := json.Unmarshal(logs.Bytes(), &line); err != nil || line["path"] != "/api/health" || line["status"] != float64(200) {
		t.Fatalf("got %q", logs.String())
	}
}

func TestADefaultLoggerIsUsedWhenNoneIsGiven(t *testing.T) {
	if call(t, New(Options{Pinger: up()}), http.MethodGet, "/api/health").Code != http.StatusOK {
		t.Fatal("health failed")
	}
}

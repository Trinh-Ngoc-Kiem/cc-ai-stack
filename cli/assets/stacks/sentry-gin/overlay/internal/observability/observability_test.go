package observability

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/getsentry/sentry-go"
	"github.com/gin-gonic/gin"
)

type transport struct {
	mu     sync.Mutex
	events []*sentry.Event
}

func (t *transport) Configure(sentry.ClientOptions) {}
func (t *transport) SendEvent(event *sentry.Event) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.events = append(t.events, event)
}
func (t *transport) Flush(time.Duration) bool              { return true }
func (t *transport) FlushWithContext(context.Context) bool { return true }
func (t *transport) Close()                                {}

func (t *transport) count() int {
	t.mu.Lock()
	defer t.mu.Unlock()
	return len(t.events)
}

// engine answers like the real server: a recovery outside the reporting middleware turns a panic into 500.
func engine(middleware gin.HandlerFunc) *gin.Engine {
	gin.SetMode(gin.ReleaseMode)
	engine := gin.New()
	engine.Use(gin.CustomRecovery(func(c *gin.Context, _ any) { c.AbortWithStatus(http.StatusInternalServerError) }))
	engine.Use(middleware)
	engine.GET("/ok", func(c *gin.Context) { c.Status(http.StatusNoContent) })
	engine.GET("/bad", func(c *gin.Context) { c.AbortWithStatus(http.StatusBadRequest) })
	engine.GET("/fail", func(c *gin.Context) {
		_ = c.Error(errors.New("the database exploded"))
		c.AbortWithStatus(http.StatusInternalServerError)
	})
	engine.GET("/panic", func(*gin.Context) { panic("boom") })
	return engine
}

func get(handler http.Handler, path string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(http.MethodGet, path, nil)
	request.Header.Set("Authorization", "Bearer secret-token")
	request.Header.Set("Cookie", "session=secret-cookie")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

func started(t *testing.T) (*gin.Engine, *transport, func()) {
	t.Helper()
	fake := &transport{}
	middleware, flush, err := SetupWith(sentry.ClientOptions{Dsn: "https://public@example.invalid/1", Transport: fake})
	if err != nil {
		t.Fatal(err)
	}
	return engine(middleware), fake, flush
}

// [C-SEN-01] Without a DSN nothing is reported and the requests are not touched.
func TestSetupWithoutADSNReportsNothing(t *testing.T) {
	middleware, flush, err := Setup("")
	if err != nil {
		t.Fatal(err)
	}
	defer flush()
	if get(engine(middleware), "/ok").Code != http.StatusNoContent {
		t.Fatal("the request was not let through")
	}
}

func TestSetupRejectsAnInvalidDSN(t *testing.T) {
	if _, _, err := Setup("not a dsn"); err == nil {
		t.Fatal("expected an error")
	}
}

// [C-SEN-02] A panic is reported once and the answer is still the 500 of the recovery.
func TestAPanicIsReportedOnce(t *testing.T) {
	handler, fake, flush := started(t)
	defer flush()
	if recorder := get(handler, "/panic"); recorder.Code != http.StatusInternalServerError {
		t.Fatalf("got %d", recorder.Code)
	}
	if fake.count() != 1 {
		t.Fatalf("%d events were sent", fake.count())
	}
}

// [C-SEN-02] A 500 the handler answered itself is reported once, with the cause.
func TestAHandledServerErrorIsReportedOnce(t *testing.T) {
	handler, fake, flush := started(t)
	defer flush()
	get(handler, "/fail")
	if fake.count() != 1 || fake.events[0].Exception[0].Value != "the database exploded" {
		t.Fatalf("events: %d", fake.count())
	}
}

// [C-SEN-02] Client errors and successful requests are not reported.
func TestA400AndASuccessAreNotReported(t *testing.T) {
	handler, fake, flush := started(t)
	defer flush()
	get(handler, "/bad")
	get(handler, "/ok")
	if fake.count() != 0 {
		t.Fatalf("%d events were sent", fake.count())
	}
}

// [C-SEN-02] The request headers, cookies and query never leave the server.
func TestAReportCarriesNoHeadersCookiesOrQuery(t *testing.T) {
	handler, fake, flush := started(t)
	defer flush()
	get(handler, "/panic?token=secret-query")
	event := fake.events[0]
	if event.Request == nil || event.Request.Method != http.MethodGet || event.Request.URL == "" {
		t.Fatalf("unexpected request %+v", event.Request)
	}
	if len(event.Request.Headers) != 0 || event.Request.Cookies != "" || event.Request.Data != "" || event.Request.QueryString != "" || strings.Contains(event.Request.URL, "secret") {
		t.Fatalf("the request leaks data: %+v", event.Request)
	}
	if event.User.ID != "" || event.User.IPAddress != "" {
		t.Fatalf("the user leaks: %+v", event.User)
	}
}

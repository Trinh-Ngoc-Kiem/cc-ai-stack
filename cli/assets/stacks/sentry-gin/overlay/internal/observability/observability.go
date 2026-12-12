// Package observability reports errors to Sentry. An empty SENTRY_DSN leaves it off.
package observability

import (
	"strings"
	"time"

	"github.com/getsentry/sentry-go"
	sentrygin "github.com/getsentry/sentry-go/gin"
	"github.com/gin-gonic/gin"
)

const flushTimeout = 2 * time.Second

// Setup starts error reporting with the given DSN. It returns the middleware to install and a function
// that sends what is still pending, to call before the process stops. Without a DSN nothing is sent.
func Setup(dsn string) (gin.HandlerFunc, func(), error) {
	if dsn == "" {
		return func(c *gin.Context) { c.Next() }, func() {}, nil
	}
	return SetupWith(sentry.ClientOptions{Dsn: dsn})
}

// SetupWith is Setup with the options of the client, so a test can give it a transport of its own.
// What is sent: the error with its message and stack, and the method and path of the request.
// PII is off by default and scrub removes what is left. Never sent: headers, cookies, the body, the query string or the user.
func SetupWith(options sentry.ClientOptions) (gin.HandlerFunc, func(), error) {
	// Breadcrumbs would carry queries and URLs.
	options.MaxBreadcrumbs = -1
	options.BeforeSend = scrub
	if err := sentry.Init(options); err != nil {
		return nil, nil, err
	}
	reporter := sentrygin.New(sentrygin.Options{Repanic: true})
	middleware := func(c *gin.Context) {
		// A panic is reported by reporter, which then panics again for the recovery to answer 500.
		reporter(c)
		// A handler that failed on its own answered 500 and left the cause in c.Errors.
		if c.Writer.Status() >= 500 && len(c.Errors) > 0 {
			if hub := sentrygin.GetHubFromContext(c); hub != nil {
				hub.CaptureException(c.Errors.Last().Err)
			}
		}
	}
	return middleware, func() { sentry.Flush(flushTimeout) }, nil
}

func scrub(event *sentry.Event, _ *sentry.EventHint) *sentry.Event {
	event.User = sentry.User{}
	if event.Request != nil {
		event.Request = &sentry.Request{Method: event.Request.Method, URL: strings.SplitN(event.Request.URL, "?", 2)[0]}
	}
	return event
}

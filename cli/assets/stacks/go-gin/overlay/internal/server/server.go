// Package server builds the HTTP handler: the routes under /api, the error format and the middleware.
package server

import (
	"context"
	"log/slog"
	"time"

	"github.com/gin-gonic/gin"
)

// Pinger tells whether the database answers.
type Pinger interface {
	Ping(ctx context.Context) error
}

// Options are what the handler needs from the rest of the program.
type Options struct {
	Pinger Pinger
	// Routes register the routes of the resources under /api.
	Routes []func(api *gin.RouterGroup)
	// Middleware runs around everything, outside the recovery of panics: error reporting goes here.
	Middleware []gin.HandlerFunc
	// CORSOrigins are the origins allowed to call the API from a browser. Empty disables CORS.
	CORSOrigins []string
	// Spec is the OpenAPI document served at /api/docs/openapi.yaml.
	Spec   []byte
	Logger *slog.Logger
}

// New builds the engine. Every route lives under /api.
func New(o Options) *gin.Engine {
	gin.SetMode(gin.ReleaseMode)
	logger := o.Logger
	if logger == nil {
		logger = slog.Default()
	}
	engine := gin.New()
	// An unknown path answers 404 in the common format, with or without a trailing slash.
	engine.RedirectTrailingSlash = false
	engine.RedirectFixedPath = false
	engine.NoRoute(notFound)

	engine.Use(recovery(logger))
	// Reporting sits inside the recovery: it sees a panic first, reports it and lets the recovery answer 500.
	engine.Use(o.Middleware...)
	engine.Use(accessLog(logger), cors(o.CORSOrigins))

	api := engine.Group("/api")
	api.GET("/health", health(o.Pinger))
	registerDocs(api, o.Spec)
	for _, register := range o.Routes {
		register(api)
	}
	return engine
}

// accessLog writes one JSON line per request.
func accessLog(logger *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		c.Next()
		logger.Info("request", "method", c.Request.Method, "path", c.Request.URL.Path, "status", c.Writer.Status(), "ms", time.Since(start).Milliseconds())
	}
}

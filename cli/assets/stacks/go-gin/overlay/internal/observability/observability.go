// Package observability reports errors to a monitoring tool. It does nothing until one is chosen
// (infra.observability): the "sentry-gin" pack replaces this file.
package observability

import "github.com/gin-gonic/gin"

// Setup starts error reporting with the given DSN. It returns the middleware to install and a function
// that sends what is still pending, to call before the process stops.
func Setup(_ string) (gin.HandlerFunc, func(), error) {
	return func(c *gin.Context) { c.Next() }, func() {}, nil
}

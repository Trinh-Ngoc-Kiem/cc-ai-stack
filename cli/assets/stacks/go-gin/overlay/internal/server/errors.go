package server

import (
	"log/slog"
	"net/http"
	"runtime/debug"

	"github.com/gin-gonic/gin"
)

// Fail answers with the error body of the whole stack: statusCode, message and error.
// message is a string, or a list of strings for a validation error.
func Fail(c *gin.Context, status int, message any) {
	c.AbortWithStatusJSON(status, gin.H{"statusCode": status, "message": message, "error": http.StatusText(status)})
}

// BadRequest answers 400 with the list of what is wrong, the status the web app and the browser tests expect.
func BadRequest(c *gin.Context, problems ...string) {
	Fail(c, http.StatusBadRequest, problems)
}

// recovery turns a panic into a 500 that does not reveal the stack, and logs it.
func recovery(logger *slog.Logger) gin.HandlerFunc {
	return gin.CustomRecoveryWithWriter(nil, func(c *gin.Context, recovered any) {
		logger.Error("panic in a handler", "method", c.Request.Method, "path", c.Request.URL.Path, "panic", recovered, "stack", string(debug.Stack()))
		c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"statusCode": http.StatusInternalServerError, "message": "Internal server error"})
	})
}

func notFound(c *gin.Context) {
	Fail(c, http.StatusNotFound, "Cannot "+c.Request.Method+" "+c.Request.URL.Path)
}

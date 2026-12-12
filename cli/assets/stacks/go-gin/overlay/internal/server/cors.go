package server

import "github.com/gin-gonic/gin"

// cors lets the listed origins call the API from a browser. Without a mobile app nothing needs it,
// so this version does nothing: the "cors-gin" pack replaces this file when the project has one.
func cors(_ []string) gin.HandlerFunc {
	return func(c *gin.Context) { c.Next() }
}

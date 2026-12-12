package server

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

// The page loads Swagger UI from a CDN, so it needs network access; the YAML itself is served from here.
const docsPage = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>API docs</title>
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.ui = SwaggerUIBundle({ url: '/api/docs/openapi.yaml', dom_id: '#swagger-ui' });
    </script>
  </body>
</html>
`

func registerDocs(api *gin.RouterGroup, spec []byte) {
	api.GET("/docs", func(c *gin.Context) {
		c.Data(http.StatusOK, "text/html; charset=utf-8", []byte(docsPage))
	})
	api.GET("/docs/openapi.yaml", func(c *gin.Context) {
		c.Data(http.StatusOK, "application/yaml; charset=utf-8", spec)
	})
}

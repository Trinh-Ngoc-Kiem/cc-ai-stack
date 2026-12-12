package observability

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

// [C-SEN-01] Without a DSN nothing is reported: the middleware lets the request through and flush does nothing.
func TestSetupWithoutADSNLetsRequestsThrough(t *testing.T) {
	gin.SetMode(gin.ReleaseMode)
	middleware, flush, err := Setup("")
	if err != nil {
		t.Fatal(err)
	}
	defer flush()
	engine := gin.New()
	engine.Use(middleware)
	engine.GET("/ok", func(c *gin.Context) { c.Status(http.StatusNoContent) })
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/ok", nil))
	if recorder.Code != http.StatusNoContent {
		t.Fatalf("got %d", recorder.Code)
	}
}

package server

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func send(origins []string, method, origin string, headers map[string]string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, "/api/health", nil)
	if origin != "" {
		request.Header.Set("Origin", origin)
	}
	for key, value := range headers {
		request.Header.Set(key, value)
	}
	recorder := httptest.NewRecorder()
	New(Options{Pinger: up(), CORSOrigins: origins}).ServeHTTP(recorder, request)
	return recorder
}

// [C-COR-01] Without origins no CORS header is sent.
func TestCORSIsOffWithoutOrigins(t *testing.T) {
	recorder := send(nil, http.MethodGet, "http://localhost:8081", nil)
	if recorder.Code != http.StatusOK || recorder.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatalf("got %d %v", recorder.Code, recorder.Header())
	}
}

// [C-COR-01] A listed origin is allowed; any other one is not.
func TestCORSAllowsOnlyTheListedOrigins(t *testing.T) {
	origins := []string{"http://localhost:8081", "https://app.example.com"}
	allowed := send(origins, http.MethodGet, "https://app.example.com", nil)
	if allowed.Code != http.StatusOK || allowed.Header().Get("Access-Control-Allow-Origin") != "https://app.example.com" || allowed.Header().Get("Vary") != "Origin" {
		t.Fatalf("got %d %v", allowed.Code, allowed.Header())
	}
	if refused := send(origins, http.MethodGet, "https://evil.example.com", nil); refused.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatalf("an unlisted origin was allowed: %v", refused.Header())
	}
	if noOrigin := send(origins, http.MethodGet, "", nil); noOrigin.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatalf("a request without Origin got a header: %v", noOrigin.Header())
	}
}

// [C-COR-01] A preflight request answers 204 with what the browser asked for.
func TestCORSAnswersAPreflight(t *testing.T) {
	recorder := send([]string{"http://localhost:8081"}, http.MethodOptions, "http://localhost:8081", map[string]string{
		"Access-Control-Request-Method":  "POST",
		"Access-Control-Request-Headers": "content-type",
	})
	header := recorder.Header()
	if recorder.Code != http.StatusNoContent || header.Get("Access-Control-Allow-Origin") != "http://localhost:8081" ||
		header.Get("Access-Control-Allow-Methods") != "GET, POST, OPTIONS" || header.Get("Access-Control-Allow-Headers") != "content-type" {
		t.Fatalf("got %d %v", recorder.Code, header)
	}
}

func TestCORSAnswersAPreflightWithoutRequestedHeaders(t *testing.T) {
	recorder := send([]string{"http://localhost:8081"}, http.MethodOptions, "http://localhost:8081", map[string]string{"Access-Control-Request-Method": "GET"})
	if recorder.Code != http.StatusNoContent || recorder.Header().Get("Access-Control-Allow-Headers") != "" {
		t.Fatalf("got %d %v", recorder.Code, recorder.Header())
	}
}

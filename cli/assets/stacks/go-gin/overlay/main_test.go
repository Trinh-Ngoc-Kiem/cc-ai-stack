package main

import (
	"context"
	"strings"
	"testing"

	"api/internal/items"
	"api/internal/server"
	"api/openapi"

	"github.com/gin-gonic/gin"
)

type database struct{}

func (database) Ping(context.Context) error { return nil }

// serverRoutes lists "METHOD /path" for every route the server registers.
func serverRoutes() []string {
	engine := server.New(server.Options{Pinger: database{}, Routes: []func(*gin.RouterGroup){items.Routes(nil)}})
	var list []string
	for _, route := range engine.Routes() {
		list = append(list, route.Method+" "+route.Path)
	}
	return list
}

// [C-API-05] The spec lists exactly the routes of the server (docs excluded), with the same methods.
func TestTheSpecMatchesTheRoutes(t *testing.T) {
	routes := map[string]bool{}
	for _, route := range serverRoutes() {
		if !strings.HasPrefix(route, "GET /api/docs") {
			routes[route] = true
		}
	}
	documented := map[string]bool{}
	path := ""
	for _, line := range strings.Split(string(openapi.Spec), "\n") {
		switch {
		case strings.HasPrefix(line, "components:"):
			path = ""
		case strings.HasPrefix(line, "  /") && strings.HasSuffix(line, ":"):
			path = strings.TrimSuffix(strings.TrimSpace(line), ":")
		case path != "" && strings.HasPrefix(line, "    ") && !strings.HasPrefix(line, "     ") && strings.HasSuffix(line, ":"):
			documented[strings.ToUpper(strings.TrimSuffix(strings.TrimSpace(line), ":"))+" "+path] = true
		}
	}
	for route := range routes {
		if !documented[route] {
			t.Errorf("%s is not in openapi.yaml", route)
		}
	}
	for route := range documented {
		if !routes[route] {
			t.Errorf("%s is in openapi.yaml but is not a route", route)
		}
	}
	for _, needed := range []string{"GET /api/health", "GET /api/items", "POST /api/items"} {
		if !routes[needed] {
			t.Errorf("%s is missing", needed)
		}
	}
	if !strings.Contains(string(openapi.Spec), "'400':") || strings.Contains(string(openapi.Spec), "'422':") {
		t.Error("the spec must document 400 and not 422")
	}
}

// Package openapi embeds the API description served at /api/docs. It is written by hand: a test
// compares it with the routes, so the two cannot drift apart.
package openapi

import _ "embed"

// Spec is the OpenAPI document.
//
//go:embed openapi.yaml
var Spec []byte

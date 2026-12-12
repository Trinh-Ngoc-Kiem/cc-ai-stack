// Command api is the HTTP API: "api serve" starts it, "api migrate" applies the database migrations.
package main

import (
	"context"
	"os"

	"api/internal/app"
	"api/internal/config"
	"api/openapi"
)

func main() {
	// A local run reads the repository's .env; real environment variables take precedence.
	_ = config.LoadDotEnv("../../.env", ".env")
	os.Exit(app.Run(context.Background(), os.Args[1:], app.Options{
		Getenv: os.Getenv,
		Stdout: os.Stdout,
		Stderr: os.Stderr,
		Spec:   openapi.Spec,
	}))
}

// Package migrations holds the SQL migrations, embedded in the binary so "api migrate" needs no files.
// Name a new one with the next number (00002_add_x.sql). Never edit one that has been deployed.
package migrations

import "embed"

// FS contains the *.sql files, applied in the order of their numbers by goose.
//
//go:embed *.sql
var FS embed.FS

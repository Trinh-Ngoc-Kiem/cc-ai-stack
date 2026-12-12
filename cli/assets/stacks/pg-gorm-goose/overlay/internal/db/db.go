// Package db opens the PostgreSQL connection (GORM over pgx) and applies the migrations with goose.
package db

import (
	"context"
	"database/sql"
	"fmt"
	"io/fs"
	"log/slog"
	"strings"
	"time"

	"api/internal/items"
	"api/migrations"

	"github.com/pressly/goose/v3"
	"github.com/pressly/goose/v3/lock"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

// DB is the database of the API.
type DB struct {
	gorm *gorm.DB
	sql  *sql.DB
}

// WithDefaults adds a connect timeout to a URL that has none, so an unreachable database fails
// instead of hanging. The URL is only appended to: the user and the password are not re-encoded.
func WithDefaults(url string) string {
	if !strings.HasPrefix(url, "postgres://") && !strings.HasPrefix(url, "postgresql://") || strings.Contains(url, "connect_timeout=") {
		return url
	}
	separator := "?"
	if strings.Contains(url, "?") {
		separator = "&"
	}
	return url + separator + "connect_timeout=5"
}

// Open prepares the connection pool. It does not connect: the first query does, and Ping tells if it works.
func Open(url string) (*DB, error) {
	conn, err := gorm.Open(postgres.Open(WithDefaults(url)), &gorm.Config{
		Logger:                 logger.Default.LogMode(logger.Silent),
		DisableAutomaticPing:   true,
		SkipDefaultTransaction: true,
		NowFunc:                func() time.Time { return time.Now().UTC() },
	})
	if err != nil {
		return nil, fmt.Errorf("opening the database: %w", err)
	}
	handle, err := conn.DB()
	if err != nil {
		return nil, err
	}
	handle.SetMaxOpenConns(10)
	handle.SetConnMaxLifetime(30 * time.Minute)
	return &DB{gorm: conn, sql: handle}, nil
}

// Ping checks that the database answers.
func (d *DB) Ping(ctx context.Context) error { return d.sql.PingContext(ctx) }

// Close releases the connections.
func (d *DB) Close() error { return d.sql.Close() }

// SQL returns the underlying handle, for code that needs plain SQL such as the tests.
func (d *DB) SQL() *sql.DB { return d.sql }

// Gorm returns the GORM handle, for the tests that compare the models with the schema.
func (d *DB) Gorm() *gorm.DB { return d.gorm }

// Items returns the store of the sample resource.
func (d *DB) Items() items.Store { return items.NewRepository(d.gorm) }

// Migrate applies the pending migrations of the binary.
func (d *DB) Migrate(ctx context.Context) error {
	// The advisory lock keeps two "api migrate" runs (a deploy and a manual one) from applying the same migration twice.
	locker, err := lock.NewPostgresSessionLocker()
	if err != nil {
		return err
	}
	return Migrate(ctx, d.sql, migrations.FS, goose.WithSessionLocker(locker))
}

// Migrate applies the pending migrations found in fsys, each in its own transaction: a migration that fails
// leaves no trace of itself. Only "api migrate" calls it, never the server when it starts.
func Migrate(ctx context.Context, handle *sql.DB, fsys fs.FS, options ...goose.ProviderOption) error {
	provider, err := goose.NewProvider(goose.DialectPostgres, handle, fsys, options...)
	if err != nil {
		return fmt.Errorf("preparing the migrations: %w", err)
	}
	results, err := provider.Up(ctx)
	for _, result := range results {
		slog.Info("migration", "version", result.Source.Version, "file", result.Source.Path, "ms", result.Duration.Milliseconds())
	}
	if err != nil {
		return fmt.Errorf("applying the migrations: %w", err)
	}
	if len(results) == 0 {
		slog.Info("migrations up to date")
	}
	return nil
}

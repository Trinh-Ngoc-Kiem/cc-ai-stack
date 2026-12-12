package config

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func env(values map[string]string) func(string) string {
	return func(key string) string { return values[key] }
}

func TestLoadDefaultsThePort(t *testing.T) {
	cfg, err := Load(env(map[string]string{"DATABASE_URL": "postgresql://app:app@localhost/app"}))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != "3001" || cfg.SentryDSN != "" || len(cfg.CORSOrigins) != 0 {
		t.Fatalf("unexpected config %+v", cfg)
	}
}

func TestLoadReadsEverySetting(t *testing.T) {
	cfg, err := Load(env(map[string]string{
		"DATABASE_URL": " postgresql://app@localhost/app ",
		"PORT":         "8080",
		"CORS_ORIGINS": "http://localhost:8081, ,https://example.com",
		"SENTRY_DSN":   "https://key@example.com/1",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != "8080" || cfg.DatabaseURL != "postgresql://app@localhost/app" || cfg.SentryDSN == "" {
		t.Fatalf("unexpected config %+v", cfg)
	}
	if len(cfg.CORSOrigins) != 2 || cfg.CORSOrigins[1] != "https://example.com" {
		t.Fatalf("unexpected origins %v", cfg.CORSOrigins)
	}
}

// [C-API-06] A missing DATABASE_URL stops the process with a clear message.
func TestLoadRequiresTheDatabaseURL(t *testing.T) {
	_, err := Load(env(map[string]string{"DATABASE_URL": "  "}))
	if !errors.Is(err, ErrNoDatabaseURL) {
		t.Fatalf("got %v", err)
	}
}

func TestLoadRejectsABadPort(t *testing.T) {
	for _, port := range []string{"abc", "-1", "70000"} {
		if _, err := Load(env(map[string]string{"DATABASE_URL": "x", "PORT": port})); err == nil {
			t.Errorf("port %q was accepted", port)
		}
	}
}

func TestLoadDotEnvKeepsTheVariablesThatAreSet(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, ".env")
	content := "# comment\n\nexport CFG_FROM_FILE=\"quoted value\"\nCFG_ALREADY_SET=from-file\nCFG_PLAIN = x=y \nnot a line\n=nokey\n"
	if err := os.WriteFile(file, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("CFG_ALREADY_SET", "from-shell")
	for _, key := range []string{"CFG_FROM_FILE", "CFG_PLAIN"} {
		t.Setenv(key, "")
		os.Unsetenv(key)
	}
	if err := LoadDotEnv(filepath.Join(dir, "missing"), file); err != nil {
		t.Fatal(err)
	}
	for key, want := range map[string]string{"CFG_FROM_FILE": "quoted value", "CFG_ALREADY_SET": "from-shell", "CFG_PLAIN": "x=y"} {
		if got := os.Getenv(key); got != want {
			t.Errorf("%s = %q, want %q", key, got, want)
		}
	}
}

func TestLoadDotEnvWithoutAFileDoesNothing(t *testing.T) {
	if err := LoadDotEnv(filepath.Join(t.TempDir(), "missing")); err != nil {
		t.Fatal(err)
	}
}

func TestLoadDotEnvReportsAnUnreadablePath(t *testing.T) {
	// A directory exists but cannot be read as a file.
	if err := LoadDotEnv(t.TempDir()); err == nil {
		t.Fatal("expected an error")
	}
}

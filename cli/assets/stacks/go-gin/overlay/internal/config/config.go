// Package config reads the settings of the process from environment variables.
package config

import (
	"bufio"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
)

// Config holds every setting of the API.
type Config struct {
	Port        string
	DatabaseURL string
	// CORSOrigins are the browser origins allowed to call the API directly. Empty disables CORS.
	CORSOrigins []string
	// SentryDSN is empty unless error reporting is on.
	SentryDSN string
}

// ErrNoDatabaseURL is returned when DATABASE_URL is missing.
var ErrNoDatabaseURL = errors.New("DATABASE_URL is not set (see .env.example)")

// Load reads the settings with getenv.
func Load(getenv func(string) string) (Config, error) {
	cfg := Config{
		Port:        getenv("PORT"),
		DatabaseURL: strings.TrimSpace(getenv("DATABASE_URL")),
		CORSOrigins: ParseOrigins(getenv("CORS_ORIGINS")),
		SentryDSN:   strings.TrimSpace(getenv("SENTRY_DSN")),
	}
	if cfg.Port == "" {
		cfg.Port = "3001"
	}
	if port, err := strconv.Atoi(cfg.Port); err != nil || port < 0 || port > 65535 {
		return Config{}, fmt.Errorf("PORT %q is not a port number", cfg.Port)
	}
	if cfg.DatabaseURL == "" {
		return Config{}, ErrNoDatabaseURL
	}
	return cfg, nil
}

// ParseOrigins splits a comma separated list and drops the empty entries.
func ParseOrigins(list string) []string {
	var origins []string
	for _, origin := range strings.Split(list, ",") {
		if origin = strings.TrimSpace(origin); origin != "" {
			origins = append(origins, origin)
		}
	}
	return origins
}

// LoadDotEnv sets the variables of the first of the given files that exists, leaving the ones that are already set.
func LoadDotEnv(paths ...string) error {
	for _, path := range paths {
		file, err := os.Open(path)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			return err
		}
		defer file.Close()
		scanner := bufio.NewScanner(file)
		for scanner.Scan() {
			key, value, ok := parseLine(scanner.Text())
			if _, set := os.LookupEnv(key); ok && !set {
				if err := os.Setenv(key, value); err != nil {
					return err
				}
			}
		}
		return scanner.Err()
	}
	return nil
}

// parseLine understands "KEY=value", with optional quotes around the value, and skips comments.
func parseLine(line string) (key, value string, ok bool) {
	line = strings.TrimSpace(line)
	if line == "" || strings.HasPrefix(line, "#") {
		return "", "", false
	}
	key, value, found := strings.Cut(line, "=")
	key = strings.TrimSpace(strings.TrimPrefix(key, "export "))
	if !found || key == "" {
		return "", "", false
	}
	value = strings.TrimSpace(value)
	if len(value) >= 2 && (value[0] == '"' || value[0] == '\'') && value[len(value)-1] == value[0] {
		value = value[1 : len(value)-1]
	}
	return key, value, true
}

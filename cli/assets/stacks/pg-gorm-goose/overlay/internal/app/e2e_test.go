//go:build e2e

package app

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"api/internal/config"
	"api/internal/db"
	"api/internal/items"
	"api/internal/server"
	"api/openapi"

	"github.com/gin-gonic/gin"
	"github.com/pressly/goose/v3"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

// These tests run the whole API against the test database (DATABASE_URL_TEST) with "pnpm test:e2e".
// They delete data, so the database name must end with "_test".

func testDatabaseURL(t *testing.T) string {
	t.Helper()
	_ = config.LoadDotEnv("../../../../.env", "../../.env", ".env")
	url := os.Getenv("DATABASE_URL_TEST")
	if url == "" {
		t.Fatal("DATABASE_URL_TEST is not set: copy .env.example to .env and run \"pnpm db:up\"")
	}
	if name := url[strings.LastIndex(url, "/")+1:]; !strings.HasSuffix(strings.SplitN(name, "?", 2)[0], "_test") {
		t.Fatalf("refusing to run: the name of the test database must end with _test (%s)", name)
	}
	return url
}

type stack struct {
	database *db.DB
	url      string
	http     *httptest.Server
}

func newStack(t *testing.T) *stack {
	t.Helper()
	url := testDatabaseURL(t)
	database, err := db.Open(url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { database.Close() })
	ctx := context.Background()
	if err := database.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := database.SQL().ExecContext(ctx, "TRUNCATE items CASCADE"); err != nil {
		t.Fatal(err)
	}
	engine := server.New(server.Options{
		Pinger: database,
		Routes: []func(*gin.RouterGroup){items.Routes(database.Items())},
		Spec:   openapi.Spec,
	})
	httpServer := httptest.NewServer(engine)
	t.Cleanup(httpServer.Close)
	return &stack{database: database, url: url, http: httpServer}
}

func (s *stack) post(t *testing.T, body string) *http.Response {
	t.Helper()
	response, err := http.Post(s.http.URL+"/api/items", "application/json", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { response.Body.Close() })
	return response
}

func (s *stack) count(t *testing.T) int {
	t.Helper()
	var count int
	if err := s.database.SQL().QueryRow("SELECT count(*) FROM items").Scan(&count); err != nil {
		t.Fatal(err)
	}
	return count
}

func TestHealthReportsTheDatabaseUp(t *testing.T) {
	s := newStack(t)
	response, err := http.Get(s.http.URL + "/api/health")
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	var body map[string]string
	if err := json.NewDecoder(response.Body).Decode(&body); err != nil || response.StatusCode != 200 || body["status"] != "ok" || body["database"] != "up" {
		t.Fatalf("got %d %v %v", response.StatusCode, body, err)
	}
}

// [C-API-02] [C-API-04] An item is stored trimmed and listed with an RFC 3339 UTC creation time.
func TestCreatesAndListsAnItem(t *testing.T) {
	s := newStack(t)
	if response := s.post(t, `{"title":"  first  "}`); response.StatusCode != http.StatusCreated {
		t.Fatalf("got %d", response.StatusCode)
	}
	var stored string
	if err := s.database.SQL().QueryRow("SELECT title FROM items").Scan(&stored); err != nil || stored != "first" {
		t.Fatalf("stored %q (%v)", stored, err)
	}
	response, err := http.Get(s.http.URL + "/api/items")
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	var listed []struct {
		Title     string `json:"title"`
		CreatedAt string `json:"createdAt"`
	}
	if err := json.NewDecoder(response.Body).Decode(&listed); err != nil || len(listed) != 1 || listed[0].Title != "first" {
		t.Fatalf("got %v (%v)", listed, err)
	}
	if !regexp.MustCompile(`Z$`).MatchString(listed[0].CreatedAt) {
		t.Fatalf("createdAt %q is not in UTC", listed[0].CreatedAt)
	}
	created, err := time.Parse(time.RFC3339Nano, listed[0].CreatedAt)
	if err != nil || time.Since(created) > time.Minute || time.Since(created) < -time.Minute {
		t.Fatalf("createdAt %q is not now (%v)", listed[0].CreatedAt, err)
	}
}

// [C-API-03] Invalid input answers 400 and stores nothing; 200 characters of Vietnamese pass.
func TestRejectsInvalidInputAndStoresNothing(t *testing.T) {
	s := newStack(t)
	for _, body := range []string{`{}`, `{"title":"   "}`, `{"title":5}`, `{"title":false}`, `{"title":null}`,
		`{"title":"` + strings.Repeat("x", 201) + `"}`, `{"title":"a\u0000b"}`, `{oops`, ``} {
		if response := s.post(t, body); response.StatusCode != http.StatusBadRequest {
			t.Errorf("%.30q: got %d", body, response.StatusCode)
		}
	}
	if count := s.count(t); count != 0 {
		t.Fatalf("%d rows were stored", count)
	}
	if response := s.post(t, `{"title":"`+strings.Repeat("ệ", 200)+`"}`); response.StatusCode != http.StatusCreated {
		t.Fatalf("200 characters were refused: %d", response.StatusCode)
	}
}

func TestListsAtMost50ItemsNewestFirst(t *testing.T) {
	s := newStack(t)
	for i := 1; i <= 52; i++ {
		s.post(t, fmt.Sprintf(`{"title":"item %d"}`, i))
	}
	response, err := http.Get(s.http.URL + "/api/items")
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	var listed []struct{ Title string }
	if err := json.NewDecoder(response.Body).Decode(&listed); err != nil || len(listed) != 50 || listed[0].Title != "item 52" {
		t.Fatalf("got %d items, first %v (%v)", len(listed), listed[0], err)
	}
}

func TestServesTheDocs(t *testing.T) {
	s := newStack(t)
	for _, path := range []string{"/api/docs", "/api/docs/openapi.yaml"} {
		response, err := http.Get(s.http.URL + path)
		if err != nil || response.StatusCode != http.StatusOK {
			t.Errorf("%s: %v %v", path, response, err)
		}
		response.Body.Close()
	}
}

// models lists every model of the API. Add a new one here: GORM does not check the schema itself.
var models = []any{&items.Item{}}

// columnType is the PostgreSQL type a field of a model must have in the migrated schema.
func columnType(field *schema.Field) (string, bool) {
	switch field.DataType {
	case schema.String:
		return "text", true
	case schema.Bool:
		return "boolean", true
	case schema.Time:
		return "timestamp with time zone", true
	case schema.Bytes:
		return "bytea", true
	case schema.Int, schema.Uint:
		return map[int]string{16: "smallint", 32: "integer", 64: "bigint"}[field.Size], field.Size == 16 || field.Size == 32 || field.Size == 64
	case schema.Float:
		return map[int]string{32: "real", 64: "double precision"}[field.Size], field.Size == 32 || field.Size == 64
	}
	return "", false
}

// [C-API-07] GORM does not check the schema, so this does: every model has the columns, types and
// nullability the migrations created.
func TestTheModelsMatchTheMigratedSchema(t *testing.T) {
	s := newStack(t)
	for _, model := range models {
		statement := &gorm.Statement{DB: s.database.Gorm()}
		if err := statement.Parse(model); err != nil {
			t.Fatal(err)
		}
		type column struct{ dataType, nullable string }
		actual := map[string]column{}
		rows, err := s.database.SQL().Query("SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1", statement.Schema.Table)
		if err != nil {
			t.Fatal(err)
		}
		for rows.Next() {
			var name string
			var c column
			if err := rows.Scan(&name, &c.dataType, &c.nullable); err != nil {
				t.Fatal(err)
			}
			actual[name] = c
		}
		rows.Close()
		if len(actual) != len(statement.Schema.DBNames) {
			t.Errorf("%s: the table has the columns %v, the model has %v", statement.Schema.Table, actual, statement.Schema.DBNames)
		}
		for _, field := range statement.Schema.Fields {
			want, known := columnType(field)
			if !known {
				t.Errorf("%s.%s: add the type %s (size %d) to columnType in this test", statement.Schema.Table, field.DBName, field.DataType, field.Size)
				continue
			}
			nullable := "YES"
			if field.NotNull || field.PrimaryKey {
				nullable = "NO"
			}
			got, found := actual[field.DBName]
			if !found || got.dataType != want || got.nullable != nullable {
				t.Errorf("%s.%s: the table has %+v (found %v), the model expects %s %s", statement.Schema.Table, field.DBName, got, found, want, nullable)
			}
		}
	}
}

// [C-API-08] migrate works on an empty database and does nothing when it is already migrated.
func TestMigrateOnAnEmptyAndOnAMigratedDatabase(t *testing.T) {
	url := testDatabaseURL(t)
	database, err := db.Open(url)
	if err != nil {
		t.Fatal(err)
	}
	defer database.Close()
	if _, err := database.SQL().Exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public"); err != nil {
		t.Fatal(err)
	}
	options := Options{Getenv: func(key string) string { return map[string]string{"DATABASE_URL": url}[key] }, Stdout: os.Stderr, Stderr: os.Stderr}
	versions := func() int {
		var count int
		if err := database.SQL().QueryRow("SELECT count(*) FROM goose_db_version").Scan(&count); err != nil {
			t.Fatal(err)
		}
		return count
	}
	if code := Run(context.Background(), []string{"migrate"}, options); code != 0 {
		t.Fatalf("first run exited %d", code)
	}
	first := versions()
	if code := Run(context.Background(), []string{"migrate"}, options); code != 0 || versions() != first {
		t.Fatalf("second run exited %d and changed the versions (%d -> %d)", code, first, versions())
	}
}

// [C-API-08] A migration that fails exits non-zero and leaves nothing half done.
func TestABrokenMigrationLeavesNothingBehind(t *testing.T) {
	url := testDatabaseURL(t)
	database, err := db.Open(url)
	if err != nil {
		t.Fatal(err)
	}
	defer database.Close()
	const versionTable = "goose_broken_probe"
	cleanup := func() { database.SQL().Exec("DROP TABLE IF EXISTS broken_probe, " + versionTable) }
	cleanup()
	defer cleanup()
	broken := fstest.MapFS{
		"00001_ok.sql":     {Data: []byte("-- +goose Up\nCREATE TABLE broken_probe (id int);\n")},
		"00002_broken.sql": {Data: []byte("-- +goose Up\nALTER TABLE broken_probe ADD COLUMN ok int;\nTHIS IS NOT SQL;\n")},
	}
	if err := db.Migrate(context.Background(), database.SQL(), broken, goose.WithTableName(versionTable)); err == nil {
		t.Fatal("the broken migration succeeded")
	}
	var columns int
	if err := database.SQL().QueryRow("SELECT count(*) FROM information_schema.columns WHERE table_name = 'broken_probe' AND column_name = 'ok'").Scan(&columns); err != nil || columns != 0 {
		t.Fatalf("the failed migration left its column behind (%d, %v)", columns, err)
	}
	var applied int
	if err := database.SQL().QueryRow("SELECT count(*) FROM " + versionTable + " WHERE version_id = 2").Scan(&applied); err != nil || applied != 0 {
		t.Fatalf("the failed migration was recorded (%d, %v)", applied, err)
	}
}

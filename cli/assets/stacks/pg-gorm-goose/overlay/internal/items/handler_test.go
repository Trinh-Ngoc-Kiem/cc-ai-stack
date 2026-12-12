package items

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"api/internal/server"

	"github.com/gin-gonic/gin"
)

type fakeStore struct {
	items []Item
	err   error
}

func (f *fakeStore) List(context.Context) ([]Item, error) { return f.items, f.err }

func (f *fakeStore) Create(_ context.Context, title string) (Item, error) {
	if f.err != nil {
		return Item{}, f.err
	}
	item := Item{ID: int64(len(f.items) + 1), Title: title, CreatedAt: time.Date(2026, 1, 2, 3, 4, 5, 0, time.FixedZone("x", 7*3600))}
	f.items = append(f.items, item)
	return item, nil
}

type healthy struct{}

func (healthy) Ping(context.Context) error { return nil }

func engine(store Store) http.Handler {
	return server.New(server.Options{Pinger: healthy{}, Routes: []func(*gin.RouterGroup){Routes(store)}})
}

func post(handler http.Handler, body string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(http.MethodPost, "/api/items", strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

// [C-API-02] The title is trimmed and the creation time is an RFC 3339 UTC timestamp.
func TestCreateTrimsTheTitle(t *testing.T) {
	store := &fakeStore{}
	recorder := post(engine(store), `{"title":"  first  "}`)
	if recorder.Code != http.StatusCreated {
		t.Fatalf("got %d %s", recorder.Code, recorder.Body.String())
	}
	var body map[string]any
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body["title"] != "first" || body["id"] != float64(1) || body["createdAt"] != "2026-01-01T20:04:05Z" {
		t.Fatalf("unexpected body %v", body)
	}
	if store.items[0].Title != "first" {
		t.Fatalf("stored %q", store.items[0].Title)
	}
}

// [C-API-03] Every kind of invalid input answers 400 in the common body and stores nothing.
func TestCreateRejectsInvalidInput(t *testing.T) {
	cases := map[string]string{
		"empty title":       `{"title":""}`,
		"only spaces":       `{"title":"   \t\n"}`,
		"only a no-break":   "{\"title\":\"  \"}",
		"missing":           `{}`,
		"a number":          `{"title":5}`,
		"a boolean":         `{"title":false}`,
		"an array":          `{"title":["a"]}`,
		"null":              `{"title":null}`,
		"201 characters":    `{"title":"` + strings.Repeat("x", 201) + `"}`,
		"201 wide runes":    `{"title":"` + strings.Repeat("ệ", 201) + `"}`,
		"a NUL":             `{"title":"a\u0000b"}`,
		"broken JSON":       `{oops`,
		"empty body":        ``,
		"not an object":     `"title"`,
		"two objects":       `{"title":"a"}{"title":"b"}`,
		"trailing garbage":  `{"title":"a"} x`,
		"top level number":  `5`,
		"unterminated JSON": `{"title":"a"`,
	}
	for name, body := range cases {
		store := &fakeStore{}
		recorder := post(engine(store), body)
		var parsed struct {
			StatusCode int      `json:"statusCode"`
			Message    []string `json:"message"`
			Error      string   `json:"error"`
		}
		if err := json.Unmarshal(recorder.Body.Bytes(), &parsed); err != nil {
			t.Errorf("%s: not JSON: %q", name, recorder.Body.String())
			continue
		}
		if recorder.Code != http.StatusBadRequest || parsed.StatusCode != 400 || parsed.Error != "Bad Request" || len(parsed.Message) != 1 {
			t.Errorf("%s: got %d %s", name, recorder.Code, recorder.Body.String())
		}
		if len(store.items) != 0 {
			t.Errorf("%s: something was stored", name)
		}
	}
}

// [C-API-03] The length counts characters, not bytes: 200 Vietnamese characters pass.
func TestCreateAcceptsATitleOf200Characters(t *testing.T) {
	for _, title := range []string{strings.Repeat("x", 200), strings.Repeat("ệ", 200), "  " + strings.Repeat("😀", 200) + "  "} {
		body, _ := json.Marshal(map[string]string{"title": title})
		if recorder := post(engine(&fakeStore{}), string(body)); recorder.Code != http.StatusCreated {
			t.Errorf("got %d %s", recorder.Code, recorder.Body.String())
		}
	}
}

func TestCreateRejectsABodyThatIsTooLarge(t *testing.T) {
	recorder := post(engine(&fakeStore{}), `{"title":"`+strings.Repeat("x", 2<<20)+`"}`)
	if recorder.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("got %d", recorder.Code)
	}
}

func TestListReturnsTheItemsAsJSON(t *testing.T) {
	store := &fakeStore{items: []Item{{ID: 2, Title: "b", CreatedAt: time.Unix(0, 0)}, {ID: 1, Title: "a", CreatedAt: time.Unix(0, 0)}}}
	recorder := httptest.NewRecorder()
	engine(store).ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/items", nil))
	var body []map[string]any
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil || recorder.Code != http.StatusOK {
		t.Fatalf("got %d %s", recorder.Code, recorder.Body.String())
	}
	if len(body) != 2 || body[0]["title"] != "b" || body[0]["createdAt"] != "1970-01-01T00:00:00Z" {
		t.Fatalf("unexpected body %v", body)
	}
}

func TestListOfNothingIsAnEmptyArray(t *testing.T) {
	recorder := httptest.NewRecorder()
	engine(&fakeStore{items: []Item{}}).ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/items", nil))
	if recorder.Body.String() != "[]" {
		t.Fatalf("got %s", recorder.Body.String())
	}
}

func TestAStoreFailureAnswers500WithoutTheCause(t *testing.T) {
	store := &fakeStore{err: errors.New("connection to 10.0.0.5 refused")}
	for _, recorder := range []*httptest.ResponseRecorder{post(engine(store), `{"title":"a"}`), func() *httptest.ResponseRecorder {
		recorder := httptest.NewRecorder()
		engine(store).ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/items", nil))
		return recorder
	}()} {
		if recorder.Code != http.StatusInternalServerError || strings.Contains(recorder.Body.String(), "10.0.0.5") {
			t.Errorf("got %d %s", recorder.Code, recorder.Body.String())
		}
	}
}

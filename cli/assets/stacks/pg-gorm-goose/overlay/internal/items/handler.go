package items

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"api/internal/server"

	"github.com/gin-gonic/gin"
)

const (
	maxTitleLength = 200
	maxBodyBytes   = 1 << 20
)

type response struct {
	ID        int64     `json:"id"`
	Title     string    `json:"title"`
	CreatedAt time.Time `json:"createdAt"`
}

func toResponse(item Item) response {
	return response{ID: item.ID, Title: item.Title, CreatedAt: item.CreatedAt.UTC()}
}

// Routes returns the function that registers the routes of the items under /api.
func Routes(store Store) func(api *gin.RouterGroup) {
	return func(api *gin.RouterGroup) {
		api.GET("/items", list(store))
		api.POST("/items", create(store))
	}
}

func list(store Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		items, err := store.List(c.Request.Context())
		if err != nil {
			internalError(c, err)
			return
		}
		out := make([]response, len(items))
		for i, item := range items {
			out[i] = toResponse(item)
		}
		c.JSON(http.StatusOK, out)
	}
}

func create(store Store) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxBodyBytes)
		title, invalid := parseTitle(c.Request.Body)
		if invalid != nil {
			server.Fail(c, invalid.status, invalid.message)
			return
		}
		item, err := store.Create(c.Request.Context(), title)
		if err != nil {
			internalError(c, err)
			return
		}
		c.JSON(http.StatusCreated, toResponse(item))
	}
}

// internalError answers 500 and leaves the cause in c.Errors, where logging and error reporting read it.
func internalError(c *gin.Context, err error) {
	_ = c.Error(err)
	server.Fail(c, http.StatusInternalServerError, "Internal server error")
}

// invalid is why a request was refused: the status and the message of the error body.
type invalid struct {
	status  int
	message any
}

func badRequest(problem string) *invalid {
	return &invalid{status: http.StatusBadRequest, message: []string{problem}}
}

// parseTitle reads the body of a creation request and returns the title, trimmed, or what is wrong with it.
// A *string tells a missing or null title (nil) from an empty one.
func parseTitle(body io.Reader) (string, *invalid) {
	var request struct {
		Title *string `json:"title"`
	}
	decoder := json.NewDecoder(body)
	if err := decoder.Decode(&request); err != nil {
		var typeError *json.UnmarshalTypeError
		var tooLarge *http.MaxBytesError
		switch {
		case errors.As(err, &tooLarge):
			return "", &invalid{status: http.StatusRequestEntityTooLarge, message: "Payload too large"}
		case errors.As(err, &typeError) && typeError.Field == "title":
			return "", badRequest("title must be a string")
		case errors.Is(err, io.EOF):
			return "", badRequest("body must not be empty")
		default:
			return "", badRequest("body must be valid JSON")
		}
	}
	// Anything after the object, such as a second object, is not valid JSON either.
	if _, err := decoder.Token(); !errors.Is(err, io.EOF) {
		return "", badRequest("body must be valid JSON")
	}
	if request.Title == nil {
		return "", badRequest("title must be a string")
	}
	title := strings.TrimFunc(*request.Title, func(r rune) bool { return unicode.IsSpace(r) || r == '\uFEFF' })
	switch {
	case title == "":
		return "", badRequest("title should not be empty")
	case utf8.RuneCountInString(title) > maxTitleLength:
		return "", badRequest("title must be shorter than or equal to 200 characters")
	case strings.ContainsRune(title, 0):
		return "", badRequest("title must not contain a NUL character")
	}
	return title, nil
}

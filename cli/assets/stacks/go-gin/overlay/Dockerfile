FROM golang:__GO_VERSION__-alpine__ALPINE_VERSION__ AS build
WORKDIR /app/apps/api
# The modules come first, so a change in the code does not download them again.
COPY apps/api/go.mod apps/api/go.sum ./
RUN go mod download
# Only what is built is copied, so a local bin or coverage file never ends up in the image.
COPY apps/api/main.go ./
COPY apps/api/internal internal
COPY apps/api/migrations migrations
COPY apps/api/openapi openapi
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api .

FROM alpine:__ALPINE_VERSION__
# Alpine brings the wget the compose health check uses; the certificates and the time zones are for TLS and time.
RUN apk add --no-cache ca-certificates tzdata && adduser -D app
COPY --from=build /out/api /app/api
USER app
EXPOSE 3001
# Applies pending migrations, then starts. Suitable for a single instance.
CMD ["sh", "-c", "/app/api migrate && exec /app/api serve"]

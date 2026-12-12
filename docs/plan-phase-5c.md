# Plan: Giai đoạn 5c — Go lên T1

- **Trạng thái:** Đã triển khai 2026-12-12 trên branch `feat/phase-5c-m1-go-gin` (M1–M4 là các nhóm commit); PR #72 đã merge; **đã phát hành `0.13.0` 2026-12-12** qua workflow 4a ([run 48984638866](https://github.com/kiemtn-98/cc-ai-stack/actions/runs/48984638866)). Chi tiết ở mục 11
- **Ngày tạo:** 2026-12-12
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 4b bảng mức hỗ trợ, mục 7 giai đoạn 5)
- **Plan trước:** [`plan-phase-3b.md`](plan-phase-3b.md) (bảng pack, FastAPI), [`plan-phase-5a.md`](plan-phase-5a.md) (`TARGETS`, AWS), [`plan-phase-5b.md`](plan-phase-5b.md) (Spring Boot: khuôn gần nhất, các bài học ở mục 11 của nó)
- **Cỡ task:** L, 4 mốc, mỗi mốc một PR (hoặc một branch như 5b nếu bạn muốn gộp). Chạm lệnh migrate của pipeline deploy (VPS và AWS) nên M2 và M4 phải qua review độc lập.

## 1. Mục tiêu

Người dùng chọn `language: go` + `backend.framework: gin` và nhận được dự án chạy được, test được, deploy được như với NestJS, FastAPI và Spring Boot:

```bash
npx cc-ai-stack init my-app --preset gin-next-pg
cd my-app && claude "/cc:kickoff"            # PRD → ADR → infra → scaffold
pnpm install && pnpm lint && pnpm typecheck && pnpm test && pnpm build   # lệnh gốc giống các preset khác
pnpm db:up && pnpm test:e2e && pnpm e2e
```

**Phạm vi:** Go (bản ổn định mới nhất lúc làm M1), **Gin** (quyết định 10.1), **GORM + pgx** cho truy vấn, **goose** cho migration SQL nhúng vào binary (10.2), `go test` + ngưỡng coverage, trong monorepo pnpm + Turborepo hiện có. Kết hợp được với mọi web T1 (Next.js, Vite, Vue, Nuxt), Expo, Sentry, `vps-compose` và `aws-ecs`.

**Xong khi:**

1. `init` hiện Go, Gin, GORM, `go test` với nhãn ★; chọn Go thì mặc định `gin` + `gorm` + `go-test` (như Python → FastAPI, Java → Spring). `scaffold` không còn báo `unsupported` cho Gin + web T1 + PostgreSQL.
2. `scaffold-e2e` hằng đêm xanh với preset `gin-next-pg` và các biến thể ở mục 3.6: lint, typecheck, test (coverage ≥ ngưỡng), build, `test:e2e`, Playwright, compose up, healthcheck qua web.
3. A5b (VPS giả) xanh cho Go: deploy, deploy lần 2, migrate lỗi, rollback; migrate chạy bằng `api migrate` trong service `migrate`.
4. Job Terraform + A5c (AWS giả) xanh với một biến thể Go.
5. `update`, `add sentry`, `add mobile expo`, `add deploy aws-ecs`, `add dependency-bot dependabot` chạy đúng trên dự án Go.
6. Unit test `cli/` 100% pass, coverage giữ quanh 98% lines / 92% branches; README hai bản, CHANGELOG, mục 11; phát hành CLI + `cc` `0.13.0` qua workflow 4a.

**Ngoài phạm vi:** Echo, chi (giữ T2); sqlc, ent (giữ T3, xem 10.2); gRPC; hot reload (`air`); auth (vẫn `later`); Testcontainers; DB khác PostgreSQL; chuyển dự án đã sinh từ backend này sang backend khác.

## 2. Hiện trạng (đã khảo sát 2026-12-12)

| Thành phần | Hiện có | Phải đổi |
|---|---|---|
| Bảng pack (`cli/src/scaffold/stacks.ts:84-172`) | `BACKENDS`: `nestjs`, `fastapi`, `spring-boot`. Placeholder chung đã đủ: `MIGRATE_COMMAND`, `API_COMMAND`, `PRETTIER_IGNORES`, `DOCKER_IGNORES`, `CI_BACKEND_SETUP`, `API_MEMORY`, `API_SENTRY_DEPENDENCY` | Thêm `gin` (mục 3.1). Không cần placeholder chung mới |
| `plan.ts:134-139` | Thay `__UV_VERSION__`, `__JAVA_VERSION__` trong `values` bằng tay từng khoá | Thêm `__GO_VERSION__`; nên tổng quát hoá (mọi khoá trong `versions.json` có tên hợp lệ) để stack sau không phải sửa chỗ này — golden phải giữ nguyên |
| `pack.json` | Có `verbatim` (5b) | Không đổi |
| Catalog (`cli/src/catalog/catalog.ts:133,165-175,330,534`) | `go` có trong ngôn ngữ nhưng không T1, `implies` chỉ `gorm` + `go-test`; `gin`/`echo`/`chi` T2; `gorm`/`sqlc`/`ent` và `go-test` T3 | `go`, `gin`, `gorm`, `go-test` lên T1; `go` thêm `implies backend.framework: gin`. Echo/chi giữ T2 |
| `detect` (`rules.ts:50-52,103-105,181`, `packages.ts:79-84`) | Đã nhận `gin`/`echo`/`chi`, `gorm`, `sqlc`, `go-test` từ `go.mod` và `*_test.go` | Thêm test trên dự án sinh bằng `scaffold` (`apps/api/go.mod` trong monorepo pnpm); chưa nhận `goose` (không có trường cho công cụ migration, không cần) |
| `doctor` (`commands/doctor.ts:82-99`) | `uv` khi FastAPI, `javac` ≥ 25 khi Spring | `go version` ≥ bản ghim khi Gin: thiếu/cũ → lỗi kèm cách cài |
| `run.ts` | `scaffold` từ chối sớm khi thiếu công cụ (qua kiểm của `doctor`) | Thêm Go vào kiểm đó |
| Contract API (`web-common`, Playwright, e2e) | `/api/health` → `{status:'ok',database:'up'}` / 503; `GET/POST /api/items`; `title` trim, rỗng/toàn khoảng trắng/thiếu/null/không phải chuỗi/> 200 ký tự/chứa NUL/JSON hỏng → **400**; `/api/docs` | Go phải trả đúng như vậy (mục 3.3). `encoding/json` báo lỗi khi số vào trường `string` (tốt), nhưng thiếu trường và `null` đều thành `""` nên phải dùng `*string` để phân biệt — cả hai vẫn là 400 |
| `DATABASE_URL` | URL Postgres ở `.env`, compose, Secrets Manager | pgx nhận thẳng `postgresql://…` (kể cả `?sslmode=`): **không** cần lớp tách URL như Spring |
| `ci-github/ci.yml` | `__CI_BACKEND_SETUP__` | Gin: `actions/setup-go@v6` (`go-version-file: apps/api/go.mod`, cache theo `apps/api/go.sum`) |
| `deploy-vps-compose`, `infra-vps-compose` | Healthcheck `wget` trong container api (`docker-compose*.yml:41`) | Image runtime phải có `wget`: dùng `alpine` (busybox), không dùng distroless/scratch (quyết định 10.5) |
| `infra-aws-terraform` | `API_MEMORY` theo backend | Go: `512` (như Nest/FastAPI) |
| Dependabot (`render/github.ts:20-24`) | `LANGUAGE_ECOSYSTEM.go = 'gomod'`; `API_ECOSYSTEM` có `python`, `java` | Thêm `go: 'gomod'` vào `API_ECOSYSTEM` để có mục `/apps/api` + `npm` ở `/` |
| `ownership.json` | `apps/*/Dockerfile` đã là tracked | Không thêm gì: `go.mod`, `go.sum`, code là `seed` (như `pom.xml`, `uv.lock`) |
| `scripts/stacks-check.mjs` | Kiểm pin npm, bỏ qua pin không phải gói npm (E404) | Pin `go`, `golang`/`alpine` image không phải gói npm: kiểm đường bỏ qua vẫn đúng |
| Skill / eval | `scaffold`, `dev-project-setup/references/stacks.md`, `infra/references/{vps-compose,aws-ecs}.md` có Spring/Flyway | Thêm Go/goose; 3 eval mới (mục 4) |
| Máy dev | **Chưa cài Go** (`go: command not found`) | Cài Go trước M1 (mục 8) |

**Mức độ ảnh hưởng:**

- Code CLI bị chạm ít: `stacks.ts` (thêm một mục), `plan.ts` (placeholder phiên bản), `doctor.ts`, `run.ts`, catalog, preset, `render/github.ts` (một dòng), i18n. Phần lớn công việc là overlay mới và CI — giống 5b.
- Output của mọi preset hiện có phải **giống hệt** 0.12.0 (golden C-PL-01). Không có thay đổi có chủ đích nào lên preset cũ (khác 5b: runbook và dependabot đã sửa ở 5b). Nếu runbook cần đoạn goose thì chỉ thêm khi backend là Go (placeholder), không đổi hash preset cũ.
- **Rủi ro lớn nhất:** lệnh migrate trong pipeline deploy (goose chạy như bước riêng, không chạy lúc app khởi động ở prod) và khớp contract 400 (dạng body lỗi). Giảm bằng A5b có migration lỗi, Playwright `web-common` chung, review độc lập M2.
- Dự án đã sinh trước 0.13.0 không bị ảnh hưởng, kể cả khi chạy `update`.

## 3. Quyết định thiết kế

### 3.1 Mục `gin` trong `BACKENDS`

```ts
gin: {
  language: 'go', orm: 'gorm', unit: 'go-test',
  generators: [],                       // Go không có generator chính thức; overlay ghi trọn apps/api
  testRunner: 'go test',
  postSteps: [{ command: 'go', args: ['-C', 'api', 'mod', 'tidy'] }],   // sinh go.sum (và sau khi thêm Sentry)
  packs: ['go-gin', 'pg-gorm-goose'],
  cors: 'cors-gin',
  sentry: { pack: 'sentry-gin', values: { API_SENTRY_DEPENDENCY: '\n\tgithub.com/getsentry/sentry-go/gin v…' } },
  values: {
    API_SENTRY_DEPENDENCY: '',
    API_MEMORY: '512',
    // goose chạy như bước riêng; binary là entrypoint nên lệnh chỉ là tham số
    MIGRATE_COMMAND: "['/app/api', 'migrate']",
    API_COMMAND: "['/app/api', 'serve']",
    PRETTIER_IGNORES: '\napps/api',
    DOCKER_IGNORES: '\n**/bin\n**/coverage.out',
    CI_BACKEND_SETUP: '…actions/setup-go@v6 (go-version-file, cache-dependency-path)…',
  },
}
```

- `postSteps` dạng `{ command, args }` hiện chạy trong thư mục `apps`; FastAPI dùng `uv lock --directory api`. Go không có cờ tương đương cho `go mod tidy` nên dùng `go -C api mod tidy` (cờ `-C` có từ Go 1.20) — không phải đổi kiểu `postSteps`.
- `go mod tidy` cần mạng (như `uv lock`). Để `scaffold` vẫn tất định, overlay ghi `go.mod` với bản ghim đầy đủ; `go.sum` sinh ra là kết quả của các bản đó (không đổi theo thời gian).
- Lệnh cụ thể chốt ở M1 khi chạy thật; khung trên là hình dạng.

### 3.2 Pack `go-gin` + `pg-gorm-goose`

Overlay ghi trọn `apps/api` (như FastAPI, Spring):

```
apps/api/
  package.json        # scripts gọi go, để turbo chạy được
  turbo.json          # outputs bin/**, coverage.out; passThroughEnv GOPATH, GOCACHE, GOMODCACHE, GOFLAGS
  go.mod              # module api; go __GO_VERSION__; require ghim; tool (staticcheck)
  Dockerfile          # build: golang:__GO_VERSION__-alpine, CGO_ENABLED=0; runtime: alpine ghim, user không root
  main.go             # lệnh con: serve (mặc định), migrate
  internal/server/    # router Gin, health, errors, middleware, graceful shutdown
  internal/items/     # handler, request/response, repository (GORM)
  internal/db/        # mở pool pgx + GORM từ DATABASE_URL; migrate bằng goose
  migrations/         # 00001_init.sql (goose), nhúng bằng //go:embed
  openapi.yaml        # spec viết tay, nhúng và phục vụ ở /api/docs (mục 3.3)
  scripts/coverage.sh # kiểm tổng coverage ≥ ngưỡng
  *_test.go           # unit (httptest + repository giả); e2e có build tag `e2e`, chạy trên db-test
```

| Script (`apps/api/package.json`) | Lệnh |
|---|---|
| `dev` | `go run . migrate && go run . serve` (cổng 3001; dev tự migrate như các backend kia) |
| `lint` | `test -z "$(gofmt -l .)" && go tool staticcheck ./...` |
| `format` | `gofmt -w .` |
| `typecheck` | `go vet ./... && go vet -tags e2e ./...` (biên dịch cả test e2e) |
| `test` | `go test -coverprofile=coverage.out ./... && sh scripts/coverage.sh __COVERAGE__` |
| `test:e2e` | `go test -tags e2e -count=1 ./...` trên `db-test` (`DATABASE_URL_TEST`) |
| `build` | `go build -trimpath -o bin/api .` |
| `db:migrate` | `go run . migrate` |

- **Module:** tên cố định `api` (như package Java cố định `com.example.api` ở 5b: đường dẫn overlay không dùng placeholder). Import nội bộ `api/internal/...`.
- **Phiên bản:** Go bản ổn định mới nhất lúc làm M1; Gin, GORM (driver `gorm.io/driver/postgres` dùng pgx v5), goose, staticcheck ghim trong `go.mod`; `versions.json` thêm `go` (bản tối thiểu cho `doctor`, tag image build) và `alpine` (tag image runtime).
- **Lint:** `gofmt` + `go vet` (trong `typecheck`) + **staticcheck** qua chỉ thị `tool` của `go.mod` (`go tool staticcheck`: không cài gì ngoài Go, phiên bản ghim, thuần Go). Không dùng golangci-lint (quyết định 10.4).
- **Coverage:** Go không có ngưỡng sẵn: `scripts/coverage.sh` đọc tổng từ `go tool cover -func`, so với `workflow.coverage`, thoát ≠ 0 khi thấp hơn. Loại `main.go` khỏi phép đo nếu kéo tụt (chốt ở M1).

### 3.3 Contract API và cấu hình

| Điểm | Cách làm |
|---|---|
| Tiền tố `/api`, cổng | `PORT` (mặc định 3001); nhóm route Gin `/api`. `gin.SetMode(release)` ngoài dev; tắt log màu, log JSON một dòng (`log/slog`) |
| `/api/health` | `db.PingContext` với timeout 2 s (bài học `connectTimeout` của 5b: DB bị `pause` làm health treo) → 200 `{status:'ok',database:'up'}`, lỗi → 503 |
| `DATABASE_URL` | Truyền thẳng cho pgx/GORM; thiếu biến → `serve`/`migrate` thoát ≠ 0 với thông báo rõ. Pool: `connect_timeout` mặc định nếu URL chưa có |
| Validation | Đọc body bằng `json.Decoder` vào struct `{ Title *string }`: JSON hỏng, sai kiểu (`5`, `true`), `null`, thiếu trường → 400; sau đó trim, rỗng, > 200 ký tự (đếm rune, không đếm byte), chứa NUL → 400. Body lỗi cùng dạng với NestJS (`statusCode`, `message`, `error` — kiểm dạng body thật ở M1 như 5b) |
| Lỗi chung | Middleware recovery của Gin trả 500 JSON cùng dạng, không lộ stack; 404 cho route lạ dưới `/api` cùng dạng |
| `createdAt` | `time.Time` UTC, JSON RFC 3339 (có `Z`); cột `timestamptz` |
| Model khớp migration | GORM **không** tự kiểm schema (không có `ddl-auto=validate`). Test e2e chạy trên DB đã migrate bằng goose, đọc `information_schema.columns` của `items` và so với model (tên, kiểu, nullable). Không bao giờ dùng `AutoMigrate` |
| OpenAPI | `openapi.yaml` viết tay (OpenAPI 3.1), nhúng bằng `//go:embed`, phục vụ ở `/api/docs/openapi.yaml` và trang Swagger UI ở `/api/docs` (tải từ CDN như FastAPI). Unit test so danh sách route của Gin với `paths` trong spec để không lệch; spec ghi 400, không có 422 (quyết định 10.3) |
| Migrate | `api migrate`: goose `Up` với migration nhúng, chạy xong thoát 0, lỗi → ≠ 0. goose chạy mỗi migration trong transaction nên migration lỗi trên PostgreSQL không để lại bản ghi hỏng (kiểm ở M1 và A5b). Đúng hình dạng service `migrate` của compose prod và task `migrate` của ECS. `serve` **không** migrate |
| Tắt máy | Bắt `SIGTERM`/`SIGINT`, `http.Server.Shutdown` với timeout 10 s (compose và ECS gửi `SIGTERM` khi thay bản) |

### 3.4 Deploy

- **VPS:** chỉ cần `MIGRATE_COMMAND`/`API_COMMAND`; `deploy.sh`, `backup.sh`, `rollback.sh` không đổi. Image runtime `alpine` ghim (có `wget` của busybox cho healthcheck), binary tĩnh `CGO_ENABLED=0`, user không root, `ca-certificates` + `tzdata`. Image dự kiến < 40 MB, khởi động < 1 s.
- **Runbook** (vi/en, VPS và AWS) mục "Khi migration lỗi": thêm đoạn goose (migration lỗi rollback trong transaction; sửa file rồi deploy lại; `goose fix`/sửa bảng `goose_db_version` chỉ khi có bản ghi lỗi — kiểm hành vi thật ở M2). Đoạn này vào runbook theo backend (placeholder hoặc khối riêng), để hash runbook của preset cũ không đổi.
- **AWS:** `API_COMMAND_HCL`/`MIGRATE_COMMAND_HCL` sinh tự động; `api_memory` 512; grace 60 s dư cho Go.

### 3.5 Sentry, CORS, Expo

- `sentry-gin`: `sentry-go` + middleware `sentrygin` qua `API_SENTRY_DEPENDENCY` trong `go.mod` và một file `internal/observability/sentry.go` chỉ có trong pack này (pack chung ghi file móc rỗng/no-op như Spring). `SENTRY_DSN` rỗng → tắt; mặc định riêng tư như 3b (không PII, body, header). Test với transport giả: DSN rỗng không gửi, panic/500 gửi một lần, 400 không gửi. `flush` trước khi tắt máy.
- `cors-gin`: middleware tự viết (vài dòng, không thêm phụ thuộc) đọc `CORS_ORIGINS` (rỗng → tắt), giống `cors-nestjs`/`cors-fastapi`/`cors-spring`, dùng khi có Expo.

### 3.6 CI và kiểm thử của repo

- `scaffold-e2e.yml`: thêm bước `actions/setup-go@v6` (`go-version: '<bản ghim>'`, không cache vì dự án sinh ở thư mục tạm — như setup-java ở 5b) khi preset/biến thể là Gin; matrix thêm:
  - `gin-next-pg` (preset),
  - `gin-vite-sentry` (Sentry api + web Vite),
  - `gin-nuxt-expo-sentry` (CORS + Expo + Nuxt — chọn Nuxt để phủ web chưa có ở biến thể Spring),
  - job `deploy` (A5b) thêm `gin-next-pg`,
  - job `terraform` thêm `gin-vite-aws` (Terraform + A5c).
- Thời gian thêm ước ≈ 8 phút mỗi đêm (Go build nhanh, tải module ít).
- Fixture A5b: một bản có `00002_broken.sql` lỗi (như `V2__broken.sql` của Spring).

## 4. Các mốc

| Mốc | Nội dung | Phát hành | Ước lượng |
|---|---|---|---|
| **M1** | Cài Go trên máy dev; pack `go-gin` + `pg-gorm-goose` (contract 3.3, OpenAPI, migrate, shutdown), mục `BACKENDS`, `__GO_VERSION__` (tổng quát hoá placeholder phiên bản), catalog T1 + `implies`, preset `gin-next-pg`, `doctor`/`scaffold` kiểm Go, `ci.yml` setup-go, `scaffold-e2e` preset `gin-next-pg`. Golden preset cũ không đổi | — | 2 ngày |
| **M2** | Deploy: Dockerfile alpine, A5b Go (deploy, lần 2, migration lỗi, rollback), runbook vi/en phần goose (chỉ khi Go), job Terraform + A5c `gin-vite-aws`. **Review độc lập** | CLI `0.13.0-rc.0` (`next`) | 1 ngày |
| **M3** | `sentry-gin`, `cors-gin`, 2 biến thể `scaffold-e2e`; `update`/`add` trên dự án Go; dependabot `gomod` ở `/apps/api`; C-DET-01 trên dự án sinh ra | — | 1,5 ngày |
| **M4** | Skill `scaffold`, `dev-project-setup/references/stacks.md`, `infra/references/*`; 3 eval mới; round 2–3 trên dự án sinh ra; README/CHANGELOG/mục 11; phát hành `0.13.0`. **Review độc lập** | CLI + `cc` `0.13.0` | 1 ngày |

Tổng ≈ 5,5 ngày (ít hơn 5b ≈ 1 ngày: không có lớp tách `DATABASE_URL`, không có wrapper, image và build nhẹ).

### M4 — eval mới

- `scaffold-go-preset`: manifest Go → skill chạy `cc-ai-stack scaffold`, không tự viết tay overlay hay gọi `go mod init` thay cho CLI; báo cần Go ≥ bản ghim nếu thiếu.
- `dev-project-setup-go-api`: monorepo có `apps/api/go.mod` → Hồ sơ ghi lệnh test qua `pnpm` (hoặc `go test` trong `apps/api`), test e2e dùng tag `e2e` + `db-test`, không đề xuất cài golangci-lint toàn cục hay Testcontainers.
- `infra-go-migrate`: `infra.md` ghi migrate bằng `api migrate` (goose) chạy như bước riêng, backup/snapshot trước migrate, không migrate lúc app khởi động ở prod.

## 5. Kiểm thử — ma trận case

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-PL-01 | 8 preset hiện có sau khi thêm Go + tổng quát hoá placeholder phiên bản | A1 | Pack, bước, hash từng file **giống hệt** 0.12.0 |
| C-PL-02 | `gin` × mỗi web T1 × có/không Expo × `vps-compose`/`aws-ecs` | A1 | `unsupported` rỗng, pack đúng thứ tự, có bước `go mod tidy`, có `cors-gin` khi có Expo |
| C-PL-03 | `gin` + `language: typescript` / `orm: sqlc` / `unit: jest` | A1 | `unsupported` nêu đúng trường lệch kèm giá trị đã kiểm thử |
| C-PL-04 | `language: go` + backend `echo`/`chi`, hoặc `go` + `orm: none` | A1 | `unsupported` đúng trường |
| C-PL-05 | Placeholder thiếu (`__GO_VERSION__`, `__API_SENTRY_DEPENDENCY__`) | A1 | `Unknown placeholder`, không ghi file dở |
| C-PL-06 | Tên dự án lạ (bắt đầu bằng số, có dấu gạch, là từ khoá Go) | A1 + A5 | Module vẫn `api`, build được |
| C-CAT-01 | Catalog vi/en: `go`, `gin`, `gorm`, `go-test` ★; `echo`/`chi` không ★; chọn Go → mặc định Gin, GORM, go test | A1 | Đúng nhãn và `implies` |
| C-DOC-01 | `doctor`/`scaffold` với Gin khi thiếu `go` / Go cũ hơn bản ghim / đúng bản / `go1.27rc1` | A1 | Lỗi kèm cách cài / lỗi phiên bản / OK / xử lý đúng chuỗi phiên bản; backend khác không kiểm Go |
| C-DET-01 | `detect` + `adopt` trên dự án `gin-next-pg` sinh ra | A2b | `language: go`, `gin`, `gorm`, `go-test`, có bằng chứng; `adopt` round-trip sạch (còn mở từ 5b với Spring, làm luôn cho Go) |
| C-API-01 | `GET /api/health` DB lên / DB tắt / DB `pause` | `go test` sinh ra + round 2 | 200 / 503 / 503 trong ≤ 3 s |
| C-API-02 | `POST /api/items` `"  first  "` | e2e | 201, lưu `first`, `createdAt` RFC 3339 có `Z` |
| C-API-03 | `title` rỗng, toàn khoảng trắng, thiếu, số, bool, `null`, 201 ký tự (kể cả ký tự nhiều byte: 200 ký tự tiếng Việt phải **qua**), chứa NUL, JSON hỏng, body rỗng | unit + e2e | 400 cùng dạng body với NestJS (không 422, không 500) |
| C-API-04 | `GET /api/items` sau khi tạo | e2e + Playwright `web-common` | Có item, web hiển thị |
| C-API-05 | `/api/docs`, `/api/docs/openapi.yaml`; route Gin ↔ `paths` của spec | unit | 200; spec có `/api/items`, `/api/health`, mô tả 400; không lệch route |
| C-API-06 | Thiếu `DATABASE_URL`; URL có mật khẩu chứa `@`/`%`, có `?sslmode=disable` | unit | Thoát ≠ 0 với thông báo rõ / kết nối đúng |
| C-API-07 | Model lệch migration (đổi kiểu/tên cột) | e2e (`information_schema`) | Test fail (mutation thủ công ở M1) |
| C-API-08 | `api migrate`: DB trống / đã migrate / migration lỗi | e2e + A5b | Thoát 0 / thoát 0 không đổi gì / thoát ≠ 0, không có bảng nửa vời |
| C-API-09 | `SIGTERM` khi đang có request | unit (`httptest` + server thật) | Request đang chạy xong, server dừng, thoát 0 |
| C-API-10 | Panic trong handler | unit | 500 JSON cùng dạng, không lộ stack, server vẫn chạy |
| C-E2E-01 | `scaffold-e2e` `gin-next-pg` | A5 | lint, typecheck, test (coverage ≥ 80), build, `test:e2e`, Playwright, compose up, healthcheck; turbo lần 2 dùng cache |
| C-E2E-02 | `gin-vite-sentry`, `gin-nuxt-expo-sentry` | A5 | Xanh |
| C-E2E-03 | Các preset cũ | A5 | Vẫn xanh |
| C-DEP-01 | A5b Go: deploy lần 1 | A5b | Backup chạy, goose áp dụng `00001`, healthcheck qua Caddy |
| C-DEP-02 | A5b Go: deploy lần 2 không đổi | A5b | Migrate thoát 0, không đổi gì |
| C-DEP-03 | A5b Go: `00002_broken.sql` | A5b | Dừng, bản cũ vẫn chạy, có backup, dữ liệu không đổi; deploy lại sau khi sửa được (hoặc runbook ghi đúng lệnh) |
| C-DEP-04 | A5b Go: rollback | A5b | Về image trước, health OK |
| C-DEP-05 | A5c `gin-vite-aws` | A5c | Thứ tự snapshot → migrate (`/app/api migrate`) → update → stable → health |
| C-TF-01 | Terraform của `gin-vite-aws`: `fmt`, `validate`, `tflint`, `test`; `api_memory` = 512 | A5 | Sạch |
| C-SEN-01..03 | Sentry Go: DSN rỗng / có DSN + transport giả / tắt | `go test` sinh ra + A1 | Không gửi / gửi đúng một lỗi 500 hoặc panic, không gửi 400, không lộ header/body / không có `sentry-go` trong `go.mod` |
| C-COR-01 | Go + Expo: `CORS_ORIGINS` rỗng / có giá trị / preflight `OPTIONS` | `go test` | Không header CORS / đúng origin / 204 |
| C-UPD-01 | `update` dự án Go sinh bằng rc, người dùng sửa `go.mod` và một handler | A2 | Không đụng file seed; Dockerfile ghép 3 chiều |
| C-ADD-01 | `add sentry`, `add mobile expo`, `add deploy aws-ecs` trên dự án Go | A2 | Kết quả giống dự án sinh từ đầu với cùng manifest (kể cả `go.sum` sau `go mod tidy`) |
| C-BOT-01 | `add dependency-bot dependabot` cho Go | A1 | `gomod` ở `/apps/api` + `npm` ở `/` + `github-actions` |
| C-EVAL-01..03 | Eval M4 | A6 | Pass, không vượt cổng duyệt |

Round 2 (Claude in Chrome) và round 3 (Playwright MCP) trên dự án `gin-next-pg` sinh ra (local compose): thêm item có ký tự đặc biệt/tiếng Việt, dữ liệu sai → 400, reload, `/api/docs`, DB tắt/`pause` → health 503 rồi hồi phục, màn 360px, double click. Bug tìm được → test trong overlay (`go test` hoặc Playwright `web-common`) hoặc A1.

## 6. File bị ảnh hưởng

- Mới: `cli/assets/stacks/{go-gin,pg-gorm-goose,sentry-gin,cors-gin}/`; `cli/assets/presets/gin-next-pg.yaml`; fixture migration hỏng cho A5b; 3 thư mục eval; test `cli/test/.../scaffold-gin.test.ts` (theo mẫu `scaffold-spring.test.ts`).
- Sửa: `cli/src/scaffold/{stacks,plan,run}.ts`, `cli/src/catalog/catalog.ts`, `cli/src/presets.ts`, `cli/src/commands/doctor.ts`, `cli/src/render/github.ts`, i18n vi/en; `cli/assets/stacks/versions.json`; runbook vi/en (khối theo backend); `.github/workflows/scaffold-e2e.yml`, `ci/deploy-e2e.sh` (nhận goose), `ci/aws-deploy-e2e.sh` (nếu cần); skill `scaffold`, `dev-project-setup/references/stacks.md`, `infra/references/{vps-compose,aws-ecs}.md`; README hai bản, CHANGELOG, plan tổng mục 4b (bảng mức hỗ trợ), 7 và 11.

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Lệnh migrate sai → hỏng dữ liệu production | goose chỉ chạy ở `api migrate`, `serve` không migrate; backup/snapshot trước migrate có sẵn; C-DEP-03, C-API-08; review độc lập M2 |
| Model GORM lệch migration mà không ai biết (không có `validate`) | C-API-07 so `information_schema`; cấm `AutoMigrate` (ghi trong skill và comment code) |
| Lệch contract (400, dạng body, đếm ký tự theo byte) làm `web-common` hỏng | C-API-03 gồm chuỗi nhiều byte; Playwright `web-common` chạy với cả bốn backend |
| `go mod tidy` ở bước sau overlay cần mạng / proxy module bị chặn | Giống `uv lock`; lỗi báo rõ kèm `GOPROXY`; ghi README |
| Người dùng chưa có Go hoặc Go cũ | `doctor` và `scaffold` báo trước khi ghi file; README ghi yêu cầu |
| Gin / GORM / goose / sentry-go đổi API giữa bản | Ghim trong `go.mod`, `scaffold-e2e` hằng đêm; dependabot `gomod` cho dự án sinh ra |
| Swagger UI tải từ CDN (cần mạng, CSP) | Như FastAPI; spec YAML vẫn phục vụ nội bộ; ghi trong ADR mẫu |
| Tổng quát hoá placeholder phiên bản làm đổi output preset cũ | Golden C-PL-01 so hash từng file |
| Máy dev chưa có Go → không chạy được A5 cục bộ | Cài Go trước M1 (mục 8); CI vẫn là nơi xác nhận cuối |

**Rollback:** mỗi mốc một PR, revert độc lập. Bản `0.12.0` trên npm không đổi.

## 8. Lưu ý triển khai / vận hành

- **Trước M1:** cài Go (bản ổn định mới nhất) trên máy dev của repo này; CI dùng `actions/setup-go@v6`.
- Dự án Go sinh ra: người dùng cần Go ≥ bản ghim để chạy `pnpm dev/test/build` ngoài Docker; staticcheck tải qua `go tool` lần đầu (cần mạng). `.env` không có biến mới (`DATABASE_URL`, `DATABASE_URL_TEST` giữ nguyên).
- Đổi phiên bản Go hay Alpine: sửa `versions.json` (Dockerfile, `go.mod`, CI đọc qua placeholder); riêng `scaffold-e2e.yml` ghi tay `go-version`, giữ cùng (như `java-version` ở 5b).
- Windows: script dùng `sh`/`test` cho lint và coverage; dùng WSL/Git Bash như các phase trước.

## 9. Phương án đã cân nhắc, không chọn

| Phương án | Lý do không chọn |
|---|---|
| chi hoặc Echo làm framework đầu tiên | Gin phổ biến nhất trong hệ Go; chi gần thư viện chuẩn hơn nhưng ít người chọn khi hỏi "Go backend". Echo/chi giữ T2, làm sau nếu có nhu cầu (overlay `pg-gorm-goose` dùng lại được phần lớn) |
| `net/http` thuần (Go 1.22+ có route theo method) | Không khớp lựa chọn nào trong catalog; người dùng chọn "Go" thường mong một framework |
| sqlc + pgx | Gần với Go thường dùng và bắt lệch schema lúc sinh code, nhưng cần công cụ `sqlc` (cgo, không chạy qua `go tool` dễ dàng) mỗi khi đổi truy vấn, và code sinh ra nằm trong overlay; GORM giữ cùng kiểu "ORM" với Prisma/SQLAlchemy/Hibernate và khớp `implies` sẵn có của catalog |
| ent | Sinh code nhiều, nặng cho app mẫu |
| GORM `AutoMigrate` | Không có lịch sử migration, không chạy như bước riêng có backup; trái nguyên tắc pipeline |
| golang-migrate, Atlas | golang-migrate không chạy mỗi migration trong transaction mặc định (migration lỗi để lại trạng thái `dirty`); Atlas mạnh nhưng nặng và có phần trả phí. goose: SQL thuần, nhúng vào binary, transaction theo migration |
| golangci-lint | Không khuyến nghị cài qua `go tool`; cần binary riêng hoặc action riêng ở CI. `gofmt` + `go vet` + staticcheck đủ cho mẫu, không phải cài thêm |
| Sinh OpenAPI từ comment (swaggo) hoặc huma | swaggo cần CLI `swag` và ra Swagger 2.0; huma mặc định trả 422 cho lỗi validation (trái contract) và đổi kiểu viết handler. Spec viết tay + test đối chiếu route là ít phụ thuộc nhất |
| distroless/scratch cho runtime | Không có `wget` cho healthcheck compose; phải đổi healthcheck chung hoặc thêm lệnh con `healthcheck` — để sau nếu cần image nhỏ hơn nữa |
| Testcontainers cho e2e | Lệch với ba backend kia (dùng `db-test` của compose) |

## 10. Quyết định (đã chốt 2026-12-12, theo đề xuất)

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | Framework | **Gin** (Echo, chi giữ T2) |
| 2 | Truy cập DB + migration | **GORM (pgx) + goose** nhúng vào binary; sqlc/ent giữ T3 |
| 3 | OpenAPI ở `/api/docs` | **Spec viết tay `openapi.yaml`** + Swagger UI + test đối chiếu route |
| 4 | Lint | **`gofmt` + `go vet` + staticcheck qua `go tool`**; không golangci-lint |
| 5 | Image runtime | **`alpine` ghim** (có `wget` cho healthcheck sẵn có), binary tĩnh |
| 6 | Preset | **Chỉ `gin-next-pg`**; tổ hợp khác qua `init`, kiểm bằng biến thể ở 3.6 |
| 7 | Phiên bản phát hành | **`0.13.0`** (minor: thêm stack T1) |
| 8 | Gộp branch | **Một branch, 4 mốc là 4 nhóm commit** như 5b (PR #70), review độc lập ở M2 và M4 vẫn chạy |
| 9 | Tài khoản thật | Không cần tài khoản mới: A5b/A5c như 5a/5b |

**Còn mở:** không.

## 11. Kết quả triển khai

### Đã làm

- **M1:** Go 1.27.5 cài ở `~/.local/sdk` của máy dev. Pack `go-gin` (main, `config`, `server`: router, health, lỗi, docs, hook CORS, `observability` no-op, `scripts/coverage.sh`, Dockerfile alpine, turbo, package scripts) và `pg-gorm-goose` (`db`, `items`, `app`, `migrations` nhúng, `openapi`, e2e tag `e2e`). Mục `BACKENDS.gin`; `versionValues()` biến mọi khoá của `versions.json` thành `__X_VERSION__` (golden 8 preset cũ không đổi); catalog (`go`, `gin`, `gorm`, `go-test` T1, `go` implies `gin`); preset `gin-next-pg`; `doctor` và `scaffold` kiểm `go version` ≥ bản ghim; `ci.yml` dùng `actions/setup-go@v6`.
- **M2:** nhánh goose trong `ci/deploy-e2e.sh`; đoạn goose trong runbook vi/en (VPS và AWS) qua `{{#if goose}}`, chỉ khi Gin; job `scaffold-e2e` thêm `setup-go`, `gin-next-pg`, `gin-vite-sentry`, `gin-nuxt-expo-sentry`, A5b `gin-next-pg`, Terraform + A5c `gin-vite-aws`. Review độc lập đã chạy (xem bên dưới).
- **M3:** `sentry-gin` (middleware `sentrygin`, `BeforeSend` xoá header/cookie/body/query/user, `MaxBreadcrumbs` tắt), `cors-gin`; test `add sentry`/`add mobile expo`/`update`/dependabot `gomod`/detect cho Go; `scripts/stacks-check.mjs` bỏ qua pin không phải gói npm.
- **M4:** skill `scaffold`, `infra` (vps-compose, aws-ecs), `dev-project-setup` cập nhật; 3 eval mới (`scaffold-go-preset`, `dev-project-setup-go-api`, `infra-go-migrate`); README hai bản, `cli/README.md`, CHANGELOG `0.13.0`; version `0.13.0` ở `cli`, `create-cc-ai-stack`, `cc` và lockfile.

### Khác với plan

- `openapi.yaml` nằm ở `apps/api/openapi/openapi.yaml` (package `openapi`, `//go:embed` không đọc được file ở thư mục cha của package).
- `serve` luôn chạy Gin ở chế độ release (không phân biệt dev); log JSON ở mọi chế độ.
- Test đối chiếu route ↔ OpenAPI nằm ở `apps/api/main_test.go` (gốc module), vì `diskRepo` của `detect` chỉ quét sâu 4 cấp và không thấy `internal/*/_test.go`; `main_test.go` giúp `detect` nhận `go-test`.
- `api migrate` chạy dưới khoá advisory của PostgreSQL (`goose.WithSessionLocker`): thêm sau review.
- Validation lỗi `413` cho body > 1 MiB (NestJS cũng trả 413).
- `go.mod` ghim `go 1.27.5` đầy đủ; image build `golang:1.27.5-alpine3.24`, runtime `alpine:3.24` (Alpine 3.23 chưa có tag Go 1.27.5).

### Kiểm thử

| Lớp | Kết quả |
|---|---|
| CLI (`cli/`, vitest) | **1036/1036 pass (100%)**; coverage 96,89% statements, 92,66% branches, 98,21% functions, **98,43% lines** (giữ quanh 98/92); `tsc` và `eslint` sạch; golden 8 preset cũ giữ nguyên; snapshot ma trận render chỉ thêm các biến thể `gin-*` |
| Test release và hook | 25/25 và 302/302 pass; `validate.sh` pass |
| Go sinh ra, unit (`pnpm test`) | 5 package có test, 0 lỗi; coverage 88,3% (ngưỡng 80; không tính `main.go`); với Sentry + CORS 90,0% |
| Go sinh ra, e2e (`pnpm test:e2e`) | 9 test pass: health, tạo/liệt kê, 400 + không lưu gì, 50 mới nhất, docs, model ↔ schema, migrate DB trống/đã migrate, migration lỗi không để lại gì. Thử thêm `00002` có khoá ngoại: vẫn pass sau khi sửa review |
| Đột biến C-API-07 | Đổi tên cột trong model → test fail đúng cột; đổi kiểu → không biên dịch |
| `scaffold-e2e` chạy tay (cùng `ci/exercise-project.sh`) | `gin-next-pg`: install, lint, typecheck, test, build, turbo lần 2 `FULL TURBO`, `db:up`, `test:e2e`, Playwright 3/3, `docker compose up --wait`, health qua web, Playwright 3/3 với `E2E_BASE_URL`. `gin-nuxt-expo-sentry`: scaffold, lint, typecheck, test (90,0%) |
| A5b (VPS giả) `gin-next-pg` | Pass trọn: deploy lần 1, lần 2, t2, rollback, backup, migration lỗi dừng và bản cũ vẫn chạy, không có bảng nửa vời, rollback sau lỗi, deploy lại không cần sửa tay |
| A5c (AWS giả) `gin-vite-aws` | Pass trọn; `api_memory` = 512, lệnh `/app/api migrate` và `/app/api serve` trong `ecs.tf` |
| Round 2 (Claude in Chrome) | Tiêu đề tiếng Việt, HTML, emoji hiển thị đúng; chuỗi trắng, JSON hỏng, 201 ký tự → 400; 200 ký tự nhiều byte → 201; `/api/docs` 200; route lạ 404; DB `pause` → 503 sau 2,0 s, `stop` → 503, hồi phục → 200; `SIGTERM` vào container: log `shutting down`, thoát 0 |
| Round 3 (Playwright MCP) | 360px không tràn ngang, tên dài 150 ký tự, double click chỉ thêm một item, reload giữ dữ liệu, chuỗi trắng bị bỏ qua, không lỗi console; không phát hiện bug mới |
| Review độc lập (M2) | Chạy bằng subagent: 1 điểm vừa, 3 thấp, đã sửa 3 (xem dưới), 1 ghi nhận |

Image api: **36,2 MB**, user `app` không root; chạy bằng `wget` của busybox cho healthcheck.

### Phát hiện của review và cách xử lý

1. `[Vừa]` e2e `TestMigrate...` chỉ `DROP` hai bảng nên hỏng khi người dùng thêm migration thứ 2 (bảng đã tồn tại, hoặc khoá ngoại): đổi sang `DROP SCHEMA public CASCADE`, và `TRUNCATE items CASCADE` (lỗi cùng loại lộ ra khi thử migration có khoá ngoại). Đã thử lại với `00002_orders.sql`.
2. `[Thấp]` test model ↔ schema chỉ biết `text`, `timestamptz`, `bigint`: thêm `bool`, `bytea`, `int16/32/64`, `float`, danh sách `models` và thông báo rõ khi gặp kiểu chưa map.
3. `[Thấp]` thiếu khoá khi hai `api migrate` chạy cùng lúc: thêm `goose.WithSessionLocker(lock.NewPostgresSessionLocker())`.
4. `[Thấp]` A5c không kiểm lệnh migrate của task, chỉ test đơn vị kiểm `ecs.tf`: giữ nguyên (đủ cho plan; ghi nhận).

### Chưa kiểm

- ~~Job `terraform` cho `gin-vite-aws`~~: đã xanh trên CI (PR #72).
- Biến thể `gin-vite-sentry` và `gin-nuxt-expo-sentry` chưa chạy trọn `exercise-project.sh` (chưa chạy Expo `doctor`, `actionlint`, build Nuxt, Playwright) — chỉ phần api; CI sẽ chạy.
- Nâng cấp `update` thật cho dự án Go (cần một bản Go sau `0.13.0`; hiện chỉ có một bản có Go). Đã thử sau phát hành: sửa tay `go.mod`, `handler.go`, `Dockerfile` rồi `update` → báo up to date, không đụng file nào.
- Windows; AWS thật.
- ~~`adopt` round-trip~~: đã chạy sau phát hành (xem "Kiểm sau phát hành").
- **Phát hành:** bỏ qua `0.13.0-rc.0`; dry run rồi bản thật `0.13.0` (`latest`, có provenance), tag `cli--v0.13.0` và `cc--v0.13.0`, GitHub Release. `scaffold-e2e` xanh trên PR #72 gồm `gin-*`, deploy `gin-next-pg`, `terraform (gin-vite-aws)`.

### Điểm cần chú ý khi vận hành

- Máy dev cần Go ≥ 1.27.5 (`go version`); `scaffold` chạy `go mod tidy` (cần mạng, dùng `GOPROXY` nếu sau proxy); staticcheck tải qua `go tool` lần đầu. `.env` không có biến mới.
- Đổi phiên bản Go/Alpine: sửa `versions.json` (go.mod, Dockerfile, CI đọc từ đó); riêng `scaffold-e2e.yml` ghi tay `go-version: '1.27.5'`, giữ cùng.
- Người dùng `update` sẽ thấy `docs/runbook-deploy.md` đổi chỉ khi dự án là Gin; dự án khác không đổi hash. `dependabot.yml` thêm `gomod` ở `/apps/api` cho Go.
- Windows: script dùng `sh`/`test`; dùng WSL hoặc Git Bash.
- Cổng 5433 trên máy dev đang bị một Postgres khác chiếm: khi chạy tay đã đặt `DB_TEST_PORT=55433` và sửa `DATABASE_URL_TEST` trong `.env`.

### Kiểm sau phát hành (2026-12-12, trên `0.13.0` từ npm)

- `init --preset gin-next-pg --yes` + `scaffold`: 72 file; `gofmt`, `go vet` (cả tag `e2e`), `staticcheck` sạch; `go test` pass, coverage 88,3% (ngưỡng 80); `go build` ra `bin/api`.
- `detect`/`adopt`/`update`/`remove` trên dự án Go: `detect` nhận `go`, `gin`, `gorm`, `go-test`; `adopt --yes` tạo 8 thay đổi, commit trên branch `chore/adopt-cc-ai-stack`; `update` báo up to date; `remove --yes` gỡ sạch.
- Provenance (`npm publish` và SLSA v1) có trên cả hai gói `0.13.0`; plugin `cc` cập nhật lên 0.13.0.
- Eval A6 (`claude plugin eval`, 3 lần mỗi case, tổng $7,66):

| Case | Có plugin | Không có plugin |
|---|---|---|
| `scaffold-go-preset` | 1,00 | 0,25 |
| `infra-go-migrate` | 0,93 (1,00 / 0,78 / 1,00) | 0,22 |
| `dev-project-setup-go-api` | **0,83** (1,00 / 0,50 / 1,00) | 0,50 |

  Mọi grader cứng qua ở mọi lần; chỉ phiếu của LLM-judge `behaviour` lệch (kết quả không ghi lý do). `dev-project-setup-go-api` dưới mục tiêu 90%, cùng kiểu với các case yếu của `dev-project-setup` từ 4b: ghi nhận, chưa sửa (task chung cho skill này, không riêng Go).
- Lệch nhỏ của `detect`: bảng mặc định không hiện dòng `workflow.unit` (có trong `--json`); chưa kiểm với dự án không phải Go.

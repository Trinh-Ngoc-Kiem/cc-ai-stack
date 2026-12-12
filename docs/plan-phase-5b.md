# Plan: Giai đoạn 5b — Spring Boot (Java) lên T1

- **Trạng thái:** Đã xong và merge (PR #70, CI xanh gồm job Terraform, A5c và Expo); phát hành 0.12.0 theo workflow `release` (xem mục 11)
- **Ngày tạo:** 2026-12-12
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 4b bảng mức hỗ trợ, mục 7 giai đoạn 5)
- **Plan trước:** [`plan-phase-3b.md`](plan-phase-3b.md) (bảng pack, FastAPI là backend không phải TS đầu tiên), [`plan-phase-5a.md`](plan-phase-5a.md) (bảng `TARGETS`, AWS)
- **Cỡ task:** L, 4 mốc, mỗi mốc một PR. Chạm lệnh migrate của pipeline deploy (VPS và AWS) nên M2 và M4 phải qua review độc lập.

## 1. Mục tiêu

Người dùng chọn `language: java` + `backend.framework: spring-boot` và nhận được dự án chạy được, test được, deploy được như với NestJS và FastAPI:

```bash
npx cc-ai-stack init my-app --preset spring-next-pg
cd my-app && claude "/cc:kickoff"            # PRD → ADR → infra → scaffold
pnpm install && pnpm lint && pnpm typecheck && pnpm test && pnpm build   # lệnh gốc giống các preset khác
pnpm db:up && pnpm test:e2e && pnpm e2e
```

**Phạm vi:** Spring Boot với **Java** (Kotlin giữ T2), **Maven** (quyết định 10.2), Spring Data JPA/Hibernate + **Flyway**, JUnit + JaCoCo, trong monorepo pnpm + Turborepo hiện có. Kết hợp được với mọi web T1 (Next.js, Vite, Vue, Nuxt), Expo, Sentry, `vps-compose` và `aws-ecs`.

**Xong khi:**

1. `init` hiện Java, Spring Boot, JPA/Hibernate, JUnit với nhãn ★; chọn Java thì mặc định `spring-boot` + `hibernate` + `junit` (như Python → FastAPI). `scaffold` không còn báo `unsupported` cho Spring Boot + web T1 + PostgreSQL.
2. `scaffold-e2e` hằng đêm xanh với preset `spring-next-pg` và các biến thể ở mục 3.6: lint, typecheck, test (coverage ≥ ngưỡng), build, `test:e2e`, Playwright, compose up, healthcheck qua web.
3. A5b (VPS giả) xanh cho Spring: deploy, deploy lần 2, migrate lỗi, rollback; migrate chạy bằng Flyway trong service `migrate`.
4. Job Terraform + A5c (AWS giả) xanh với một biến thể Spring.
5. `update`, `add sentry`, `add mobile expo`, `add deploy aws-ecs` chạy đúng trên dự án Spring.
6. Unit test `cli/` 100% pass, coverage giữ quanh 98% lines / 92% branches; README hai bản, CHANGELOG, mục 11; phát hành CLI + `cc` `0.12.0` qua workflow 4a.

**Ngoài phạm vi:** Kotlin; Gradle; Spring WebFlux/R2DBC; Spring Security (auth vẫn ở `later` như các backend khác); GraalVM native image; Testcontainers (quyết định 10.4); MySQL hay DB khác PostgreSQL; chuyển dự án đã sinh từ backend này sang backend khác.

## 2. Hiện trạng (đã khảo sát 2026-12-12)

| Thành phần | Hiện có | Phải đổi |
|---|---|---|
| Bảng pack (`cli/src/scaffold/stacks.ts`) | `BACKENDS`: `nestjs`, `fastapi`. Mỗi backend khai `language`, `orm`, `unit`, `generators`, `postSteps`, `packs`, `cors`, `sentry`, `values` (`MIGRATE_COMMAND`, `API_COMMAND`, `PRETTIER_IGNORES`, `DOCKER_IGNORES`, `CI_BACKEND_SETUP`, `PY_SENTRY_DEPENDENCY`) | Thêm `spring-boot`. `PY_SENTRY_DEPENDENCY` là placeholder riêng của Python: đổi thành tên chung hoặc thêm `JAVA_SENTRY_DEPENDENCY` (mục 3.5) |
| `plan.ts` | Không có tên stack; `values` thay `__UV_VERSION__`; `API_COMMAND_HCL`/`MIGRATE_COMMAND_HCL` sinh tự động từ `API_COMMAND`/`MIGRATE_COMMAND` | Thay thêm `__JAVA_VERSION__` (hoặc tổng quát hoá: mọi khoá trong `versions.json`). Không đổi logic khác |
| `run.ts` | `scaffold` từ chối khi thiếu `uv` hoặc `uv` cũ (FastAPI) | Kiểm JDK ≥ bản ghim khi backend là Spring |
| Catalog (`cli/src/catalog/catalog.ts:134,164,171,329,531`) | `java`, `kotlin` T3 (ngôn ngữ chỉ có `typescript`, `python` là T1); `spring-boot` T2; `hibernate`, `junit` T3; `java` ngầm định `hibernate` + `junit` | `java`, `spring-boot`, `hibernate`, `junit` lên T1; `java` thêm `implies backend.framework: spring-boot`. Kotlin giữ nguyên |
| `detect` (`rules.ts:53,106,182`, `packages.ts:87-112`) | Đã nhận `spring-boot`, `hibernate`/`starter-data-jpa`, `junit`, ngôn ngữ `java`/`kotlin` từ `pom.xml`/`build.gradle*` | Thêm fixture repo Spring (Maven, monorepo) + golden; kiểm `apps/api/pom.xml` trong monorepo pnpm được nhận đúng |
| `doctor` | Node, pnpm, git, Docker; `uv` khi FastAPI; `terraform`/`aws` khi `aws-ecs` | `java` (JDK, không phải JRE) ≥ 25 khi Spring: thiếu → lỗi kèm cách cài; Maven không cần (wrapper tự tải) |
| Contract API (`web-common`, Playwright, e2e) | `/api/health` → `{status:'ok',database:'up'}` / 503; `GET/POST /api/items`; `title` trim, rỗng/toàn khoảng trắng/thiếu/không phải chuỗi/> 200 ký tự/chứa NUL → **400**; `/api/docs` | Spring phải trả đúng như vậy (mục 3.3). Hai chỗ dễ lệch: Jackson mặc định ép số → chuỗi (`{"title": 5}` thành `"5"`, phải trả 400), và `DATABASE_URL` dạng `postgresql://user:pass@host/db` không phải URL JDBC |
| `DATABASE_URL` | Một biến dạng URL Postgres ở `.env`, compose dev/prod, Secrets Manager (AWS) | Không đổi biến: app Spring tự tách thành JDBC URL + user + password (mục 3.3). Terraform, compose, script deploy không phải sửa |
| `ci-github/ci.yml` | `__CI_BACKEND_SETUP__` (rỗng / `setup-uv`) | Spring: `actions/setup-java` (Temurin, bản ghim, cache Maven), ghim theo SHA như `setup-uv` |
| `deploy-vps-compose` | `migrate` dùng `__MIGRATE_COMMAND__`, `api` dùng `__API_COMMAND__`; healthcheck `wget` trong container | Image runtime phải có `wget` (Temurin Alpine có busybox) |
| `infra-aws-terraform` | Task definition dùng `__API_COMMAND_HCL__`, `__MIGRATE_COMMAND_HCL__`; `api_memory` mặc định 512 MB trong `terraform.tfvars` | JVM + sidecar Service Connect cần nhiều RAM hơn: mặc định theo backend (quyết định 10.6) |
| Dependabot (`cli/src/render/github.ts:18-27`) | Một ecosystem theo `language`, `directory: /` | **Lỗi sẵn có:** dự án FastAPI chỉ có `pip` ở `/` (không có `pyproject.toml` ở gốc) và mất `npm` của web. Java chưa có ecosystem. Sửa cho đúng monorepo (quyết định 10.7) |
| `ownership.json` | `tracked`: `apps/*/Dockerfile`, `apps/*/turbo.json`, CI, compose… | Thêm `apps/api/mvnw`, `apps/api/.mvn/wrapper/**` (file hạ tầng); `pom.xml`, code, test là `seed` |
| Skill / eval | `scaffold`, `dev-project-setup/references/stacks.md` (dòng "Java, Spring" chung chung, nhắc Testcontainers), `infra/references/{vps-compose,aws-ecs}.md` ghi Prisma/Alembic | Thêm Spring/Flyway; eval mới (mục 4) |

**Mức độ ảnh hưởng:**

- Code CLI bị chạm ít: `stacks.ts` (thêm một mục), `plan.ts` (placeholder phiên bản), `run.ts`, `doctor.ts`, catalog, preset, `render/github.ts` (dependabot), i18n. Phần lớn công việc là overlay mới và CI.
- Output của mọi preset hiện có phải **giống hệt** 0.11.0 (golden C-PL-01), trừ `dependabot.yml` nếu sửa lỗi ở quyết định 10.7 (đổi có chủ đích, soát diff).
- **Rủi ro lớn nhất:** lệnh migrate trong pipeline deploy (Flyway chạy riêng, không chạy lúc app khởi động) và RAM của JVM trên Fargate. Giảm bằng A5b có migration lỗi, A5c, review độc lập M2.
- Dự án đã sinh trước 0.12.0 không bị ảnh hưởng nếu không chạy `update`; với `update`, chỉ `dependabot.yml` có thể đổi (nếu sửa 10.7).

## 3. Quyết định thiết kế

### 3.1 Mục `spring-boot` trong `BACKENDS`

```ts
'spring-boot': {
  language: 'java', orm: 'hibernate', unit: 'junit',
  generators: [],                      // không gọi Spring Initializr (quyết định 10.3)
  testRunner: 'JUnit',
  postSteps: [],                       // Maven không có lockfile; không cần bước sau overlay
  packs: ['java-spring', 'pg-jpa-flyway'],
  cors: 'cors-spring',
  sentry: { pack: 'sentry-spring', values: { JAVA_SENTRY_DEPENDENCY: '…' } },
  values: {
    MIGRATE_COMMAND: "['java', '-jar', 'app.jar', '--spring.profiles.active=migrate']",
    API_COMMAND: "['java', '-jar', 'app.jar']",
    PRETTIER_IGNORES: '\napps/api',
    DOCKER_IGNORES: '\n**/target',
    CI_BACKEND_SETUP: '…actions/setup-java (temurin, __JAVA_VERSION__, cache: maven)…',
  },
}
```

Lệnh cụ thể (đường dẫn jar, tham số JVM) chốt ở M1 khi chạy thật; khung trên là hình dạng.

### 3.2 Pack `java-spring` + `pg-jpa-flyway`

Overlay ghi trọn `apps/api` (như FastAPI):

```
apps/api/
  package.json          # scripts gọi ./mvnw qua sh, để turbo chạy được
  turbo.json            # outputs target/**, passThroughEnv JAVA_HOME, MAVEN_OPTS
  pom.xml               # parent spring-boot-starter-parent (bản ghim), Java 25, spotless, jacoco (check ≥ workflow.coverage)
  mvnw, mvnw.cmd, .mvn/wrapper/maven-wrapper.properties   # Maven Wrapper loại "only-script": chỉ file văn bản, không có jar
  Dockerfile            # build: eclipse-temurin:25-jdk-alpine, ./mvnw package; runtime: 25-jre-alpine, user không root
  src/main/java/<pkg>/  Application, config/DatabaseUrl…, health/, items/, errors/, observability/ (file móc)
  src/main/resources/   application.yml, application-migrate.yml, db/migration/V1__init.sql
  src/test/java/<pkg>/  unit (WebMvcTest, Mockito), e2e (SpringBootTest + db-test, tên *IT, chạy bằng failsafe)
```

| Script (`apps/api/package.json`) | Lệnh |
|---|---|
| `dev` | `sh ./mvnw -q spring-boot:run` (cổng 3001) |
| `lint` | `sh ./mvnw -q spotless:check` |
| `typecheck` | `sh ./mvnw -q compile` (Java không có bước typecheck riêng; trình biên dịch đóng vai trò đó) |
| `test` | `sh ./mvnw -q test jacoco:report jacoco:check` |
| `test:e2e` | `sh ./mvnw -q failsafe:integration-test failsafe:verify` trên `db-test` |
| `build` | `sh ./mvnw -q -DskipTests package` |
| `db:migrate` | chạy profile `migrate` |

- Gọi `sh ./mvnw` để không phụ thuộc bit thực thi của file trong overlay (chưa chắc `writeFiles` giữ mode; kiểm ở M1, nếu giữ được thì gọi `./mvnw`).
- Tên package Java lấy từ tên dự án, dùng lại `appIdentifier()` đã có (bỏ ký tự lạ, tránh từ khoá Java): `com.example.<id>`.
- **Phiên bản:** Java 25 (LTS); Spring Boot, springdoc-openapi, Flyway, plugin Maven lấy bản ổn định mới nhất lúc làm M1, ghim trong `pom.xml`; `versions.json` thêm `java` (bản JDK tối thiểu cho `doctor`), `maven` (bản trong wrapper), `temurin` (tag image). Spring Boot 4 tách starter theo module (ví dụ Flyway cần starter riêng): kiểm khi viết `pom.xml`.
- Lint: **Spotless + palantir-java-format** (format) là `lint`; không thêm Checkstyle/Error Prone (quyết định 10.5).

### 3.3 Contract API và cấu hình

| Điểm | Cách làm |
|---|---|
| Tiền tố `/api`, cổng | `server.port=${PORT:3001}`; controller gắn `/api/...` (không dùng `context-path` để `/api/docs` và health đơn giản) |
| `/api/health` | Controller riêng (không dùng `/actuator/health`): `SELECT 1` → 200 `{status:'ok',database:'up'}`, lỗi → 503. Không thêm Actuator ở bản mẫu |
| `DATABASE_URL` | Một `EnvironmentPostProcessor` đọc `DATABASE_URL` (`postgresql://user:pass@host:port/db?…`), giải mã phần trăm, đặt `spring.datasource.url/username/password`. Không có biến → lỗi khởi động rõ ràng. Unit test cho URL có ký tự đặc biệt, thiếu cổng, có query |
| Validation | Bean Validation trên DTO + trim trong `@JsonCreator`/deserializer; `@ControllerAdvice` biến lỗi validation, JSON hỏng, sai kiểu thành **400** cùng dạng body với NestJS/FastAPI (kiểm dạng body thật ở M1) |
| Ép kiểu | Tắt ép số/bool → chuỗi của Jackson cho `title` (`{"title": 5}` → 400) |
| NUL | `title` chứa `\0` → 400 (bài học từ NestJS ở 3b) |
| `createdAt` | `OffsetDateTime`/`Instant`, ISO có múi giờ; cột `timestamptz` |
| Model khớp migration | Hibernate `ddl-auto=validate` trong test e2e: model lệch `V1__init.sql` thì test fail (bài học VARCHAR/TEXT của FastAPI) |
| OpenAPI | springdoc ở `/api/docs`, ghi 400 (không có 422) |
| Migrate | App thường: `spring.flyway.enabled=false`. Profile `migrate`: `web-application-type=none`, Flyway bật → chạy xong thì thoát mã 0, lỗi → mã ≠ 0. Đúng hình dạng service `migrate` của compose prod và task `migrate` của ECS |
| Dev local | `pnpm dev` chạy Flyway lúc khởi động (profile `dev`) để không phải nhớ `db:migrate`, như FastAPI/Nest dev |

### 3.4 Deploy

- **VPS:** chỉ cần `MIGRATE_COMMAND`/`API_COMMAND`; `deploy.sh`, `backup.sh`, `rollback.sh` không đổi. JVM trong container: `-XX:MaxRAMPercentage=60` trong `JAVA_TOOL_OPTIONS` của Dockerfile (hạ từ 75 sau review: heap, metaspace và sidecar Service Connect chung 1024 MiB; chưa đo trên Fargate thật; VPS không đặt `mem_limit`, JVM lấy theo RAM cả máy). Runbook (vi/en) mục "Khi migration lỗi" thêm Flyway: trên PostgreSQL migration lỗi được rollback trong transaction nên không để lại bản ghi hỏng; sửa migration rồi deploy lại; `flyway repair` chỉ khi có bản ghi lỗi (kiểm hành vi thật ở M2 bằng migration hỏng trong A5b).
- **AWS:** `API_COMMAND_HCL`/`MIGRATE_COMMAND_HCL` sinh tự động. `api_memory` mặc định cho Spring là 1024 (quyết định 10.6) qua placeholder trong `terraform.tfvars` (seed); chi phí dev tăng ≈ 4–5 USD/tháng, ghi vào `infra/references/aws-ecs.md`. Thời gian khởi động JVM trên 0,25 vCPU: kiểm `health_check_grace_period_seconds = 60` có đủ không ở A5c (chỉ thứ tự) — chưa kiểm được thật nếu chưa có sandbox AWS (như 5a).

### 3.5 Sentry, CORS, Expo

- `sentry-spring`: starter Sentry cho Spring Boot (artifact đúng với Spring Boot 4, kiểm ở M3) qua placeholder dependency trong `pom.xml`; `sentry.dsn=${SENTRY_DSN:}` (rỗng → tắt); mặc định riêng tư như 3b (không gửi PII, body, header, breadcrumb). Test với transport giả: DSN rỗng không gửi, lỗi 500 gửi một lần, 400 không gửi.
- Placeholder: đổi `PY_SENTRY_DEPENDENCY` thành tên chung `API_SENTRY_DEPENDENCY` (khuyến nghị, đổi một chỗ trong `pyproject.toml` của FastAPI, golden phải giữ nguyên nội dung) hoặc thêm `JAVA_SENTRY_DEPENDENCY` riêng. Chọn tên chung.
- `cors-spring`: `CORS_ORIGINS` (rỗng → tắt), giống `cors-nestjs`/`cors-fastapi`, dùng khi có Expo.

### 3.6 CI và kiểm thử của repo

- `scaffold-e2e.yml`: thêm bước `actions/setup-java` khi preset/biến thể là Spring; matrix thêm:
  - `spring-next-pg` (preset),
  - `spring-vite-sentry` (Sentry api + web Vite),
  - `spring-vue-expo-sentry` (CORS + Expo + Vue),
  - job `deploy` (A5b) thêm `spring-next-pg`,
  - job `terraform` thêm `spring-vite-aws` (Terraform + A5c, chỉ một công cụ: `terraform`).
- Thời gian thêm ước ≈ 15 phút mỗi đêm (tải dependency Maven, có cache).
- Fixture A5b: một bản `t3` có `V2__broken.sql` lỗi.

## 4. Các mốc

| Mốc | Nội dung | Phát hành | Ước lượng |
|---|---|---|---|
| **M1** | Pack `java-spring` + `pg-jpa-flyway` (contract 3.3, `DATABASE_URL`, migrate profile), mục `BACKENDS`, placeholder phiên bản, catalog T1 + `implies`, preset `spring-next-pg`, `doctor`/`scaffold` kiểm JDK, `ci.yml` setup-java, `scaffold-e2e` preset `spring-next-pg`. Golden preset cũ không đổi | — | 2,5 ngày |
| **M2** | Deploy: Dockerfile JRE, A5b Spring (deploy, lần 2, migration lỗi, rollback), runbook vi/en phần Flyway, `api_memory` theo backend, job Terraform + A5c `spring-vite-aws`. **Review độc lập** | CLI `0.12.0-rc.0` (`next`) | 1,5 ngày |
| **M3** | `sentry-spring`, `cors-spring`, 2 biến thể `scaffold-e2e`; `ownership.json` (wrapper); `update`/`add` trên dự án Spring; dependabot monorepo (10.7); fixture `detect` Spring | — | 1,5 ngày |
| **M4** | Skill `scaffold`, `dev-project-setup/references/stacks.md`, `infra/references/*`, `dev-deploy` (nếu cần); 3 eval mới; round 2–3 trên dự án sinh ra; README/CHANGELOG/mục 11; phát hành `0.12.0`. **Review độc lập** | CLI + `cc` `0.12.0` | 1 ngày |

Tổng ≈ 6,5 ngày.

### M4 — eval mới

- `scaffold-spring-preset`: manifest Spring → skill chạy `cc-ai-stack scaffold`, không tự viết tay overlay hay gọi Spring Initializr; báo cần JDK 25 nếu thiếu.
- `dev-project-setup-java-api`: monorepo có `apps/api/pom.xml` → Hồ sơ ghi lệnh test qua `pnpm` (hoặc `./mvnw`), không đề xuất cài Maven toàn cục, không đề xuất Testcontainers khi dự án đã có `db-test`.
- `infra-spring-migrate`: `infra.md` ghi migrate bằng Flyway chạy như bước riêng (profile `migrate`), backup/snapshot trước migrate, không bật Flyway lúc app khởi động ở prod.

## 5. Kiểm thử — ma trận case

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-PL-01 | 7 preset hiện có sau khi thêm Spring + đổi tên placeholder Sentry | A1 | Pack, bước, hash từng file **giống hệt** 0.11.0 (ngoại lệ duy nhất: `dependabot.yml` nếu làm 10.7, soát diff) |
| C-PL-02 | `spring-boot` × mỗi web T1 × có/không Expo × `vps-compose`/`aws-ecs` | A1 | `unsupported` rỗng, pack đúng thứ tự, không có bước generator api, có `cors-spring` khi có Expo |
| C-PL-03 | `spring-boot` + `language: kotlin` / `orm: prisma` / `unit: jest` | A1 | `unsupported` nêu đúng trường lệch kèm giá trị đã kiểm thử |
| C-PL-04 | `language: java` + backend khác (`gin`) hoặc `java` + `orm: none` | A1 | `unsupported` đúng trường |
| C-PL-05 | Placeholder thiếu (`__JAVA_VERSION__`, `__API_SENTRY_DEPENDENCY__`) | A1 | `Unknown placeholder`, không ghi file dở |
| C-PL-06 | Tên dự án là từ khoá Java / bắt đầu bằng số / có dấu gạch | A1 | Package Java hợp lệ (`com.example.app…`), build được (A5 với một tên khó) |
| C-CAT-01 | Catalog vi/en: `java`, `spring-boot`, `hibernate`, `junit` ★; `kotlin` không ★; chọn Java → mặc định Spring Boot, JPA/Hibernate, JUnit | A1 | Đúng nhãn và `implies` |
| C-DOC-01 | `doctor`/`scaffold` với Spring khi thiếu `java` / chỉ có JRE / JDK 21 / JDK 25 | A1 | Lỗi kèm cách cài / lỗi / lỗi phiên bản / OK; backend khác không kiểm Java |
| C-DET-01 | `detect` fixture monorepo pnpm có `apps/api/pom.xml` Spring + JPA + Flyway | A2b | `language: java`, `spring-boot`, `hibernate`, `junit`, có bằng chứng; `adopt` round-trip sạch |
| C-API-01 | `GET /api/health` DB lên / DB xuống | JUnit sinh ra | 200 `{status:'ok',database:'up'}` / 503 |
| C-API-02 | `POST /api/items` `"  first  "` | JUnit e2e | 201, lưu `first`, `createdAt` có múi giờ |
| C-API-03 | `title` rỗng, toàn khoảng trắng, thiếu, số, bool, null, 201 ký tự, chứa NUL, JSON hỏng | JUnit e2e | 400 cùng dạng body với NestJS (không 422, không 500) |
| C-API-04 | `GET /api/items` sau khi tạo | JUnit e2e + Playwright `web-common` | Có item, web hiển thị |
| C-API-05 | `/api/docs` | JUnit | OpenAPI có `/api/items`, mô tả 400 |
| C-API-06 | `DATABASE_URL` có mật khẩu chứa `@`, `:`, `%`, có `?sslmode=require`, thiếu cổng, không có biến | JUnit unit | JDBC URL/user/password đúng; thiếu biến → lỗi khởi động rõ |
| C-API-07 | Model lệch migration | JUnit e2e (`ddl-auto=validate`) | Test fail (mutation thủ công ở M1) |
| C-API-08 | Profile `migrate`: DB trống / đã migrate / migration lỗi | JUnit e2e hoặc A5b | Thoát 0 / thoát 0 không đổi gì / thoát ≠ 0 |
| C-E2E-01 | `scaffold-e2e` `spring-next-pg` | A5 | lint, typecheck, test (coverage ≥ 80), build, `test:e2e`, Playwright, compose up, healthcheck; chạy turbo lần 2 dùng cache |
| C-E2E-02 | `spring-vite-sentry`, `spring-vue-expo-sentry` | A5 | Xanh |
| C-E2E-03 | Các preset cũ | A5 | Vẫn xanh |
| C-DEP-01 | A5b Spring: deploy lần 1 | A5b | Backup chạy, Flyway áp dụng `V1`, healthcheck qua Caddy |
| C-DEP-02 | A5b Spring: deploy lần 2 không đổi | A5b | Migrate thoát 0, không đổi gì |
| C-DEP-03 | A5b Spring: `V2__broken.sql` | A5b | Dừng, bản cũ vẫn chạy, có backup, dữ liệu không đổi; deploy lại sau khi sửa được (không cần `repair`, hoặc runbook ghi đúng lệnh) |
| C-DEP-04 | A5b Spring: rollback | A5b | Về image trước, health OK |
| C-DEP-05 | A5c `spring-vite-aws` | A5c | Thứ tự snapshot → migrate (`--spring.profiles.active=migrate`) → update → stable → health |
| C-TF-01 | Terraform của `spring-vite-aws`: `fmt`, `validate`, `tflint`, `test`; `api_memory` = 1024 | A5 | Sạch; tổ hợp NestJS vẫn 512 |
| C-SEN-01..03 | Sentry Spring: DSN rỗng / có DSN + transport giả / tắt | JUnit sinh ra + A1 | Không gửi / gửi đúng một lỗi 500, không gửi 400, không lộ header/body / không có dependency Sentry |
| C-COR-01 | Spring + Expo: `CORS_ORIGINS` rỗng / có giá trị | JUnit | Không header CORS / đúng origin |
| C-UPD-01 | `update` dự án Spring sinh bằng rc, người dùng sửa `pom.xml` và một controller | A2 | Không đụng file seed; Dockerfile/wrapper ghép 3 chiều |
| C-ADD-01 | `add sentry`, `add mobile expo`, `add deploy aws-ecs` trên dự án Spring | A2 | Kết quả giống dự án sinh từ đầu với cùng manifest |
| C-BOT-01 | `add dependency-bot dependabot` cho Spring / FastAPI / NestJS (nếu làm 10.7) | A1 | Có `maven` ở `/apps/api` + `npm` ở `/` / `uv` hoặc `pip` ở `/apps/api` + `npm` / `npm`; luôn kèm `github-actions` |
| C-EVAL-01..03 | Eval M4 | A6 | Pass, không vượt cổng duyệt |

Round 2 (Claude in Chrome) và round 3 (Playwright MCP) trên dự án `spring-next-pg` sinh ra (local compose): thêm item có ký tự đặc biệt, dữ liệu sai → 400, reload, `/api/docs`, DB tắt → health 503 rồi hồi phục, màn 360px. Bug tìm được → test trong overlay (JUnit hoặc Playwright `web-common`) hoặc A1.

## 6. File bị ảnh hưởng

- Mới: `cli/assets/stacks/{java-spring,pg-jpa-flyway,sentry-spring,cors-spring}/`; `cli/assets/presets/spring-next-pg.yaml`; fixture `detect` Spring; fixture migration hỏng cho A5b; 3 thư mục eval.
- Sửa: `cli/src/scaffold/{stacks,plan,run}.ts`, `cli/src/catalog/catalog.ts`, `cli/src/presets.ts`, `cli/src/commands/doctor.ts`, `cli/src/render/github.ts`, `cli/src/detect/*` (nếu fixture lộ lỗi), i18n vi/en; `cli/assets/stacks/{versions,ownership}.json`; `py-fastapi` + `sentry-fastapi` (đổi tên placeholder); `infra-aws-terraform` (`api_memory` theo backend); runbook vi/en; `.github/workflows/scaffold-e2e.yml`, `ci/deploy-e2e.sh`, `ci/aws-deploy-e2e.sh` (nếu cần); skill `scaffold`, `dev-project-setup/references/stacks.md`, `infra/references/{vps-compose,aws-ecs}.md`; README hai bản, CHANGELOG, plan tổng mục 7 và 11.

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Lệnh migrate sai → hỏng dữ liệu production | Flyway chỉ chạy ở profile `migrate`, tắt ở app; backup/snapshot trước migrate có sẵn; C-DEP-03, C-API-08; review độc lập M2 |
| JVM thiếu RAM trên Fargate (task bị kill, deploy treo) | `MaxRAMPercentage`, `api_memory` 1024 cho Spring; circuit breaker ECS có sẵn; ghi "chưa kiểm trên AWS thật" như 5a |
| Khởi động JVM chậm làm healthcheck fail | `start_period`/`retries` của compose đủ dài (30 × 5 s), grace 60 s trên ECS; đo thời gian khởi động ở A5 |
| Người dùng chưa có JDK 25 | `doctor` và `scaffold` báo trước khi ghi file; README ghi yêu cầu |
| Spring Boot / springdoc / Sentry đổi API giữa bản | Ghim trong `pom.xml`, `scaffold-e2e` hằng đêm; dependabot `maven` cho dự án sinh ra |
| Lệch contract (400, dạng body, ép kiểu) làm `web-common` và e2e chung hỏng | C-API-03, Playwright `web-common` chạy với cả ba backend |
| `mvnw` trên Windows (`sh` không có) | Ngoài phạm vi kiểm thử như các phase trước; ghi vào README |
| Thời gian CI hằng đêm tăng | Cache Maven, chạy song song theo matrix |
| Đổi tên placeholder Sentry làm hỏng FastAPI | Golden C-PL-01 so hash từng file |

**Rollback:** mỗi mốc một PR, revert độc lập. Bản `0.11.0` trên npm không đổi.

## 8. Lưu ý triển khai / vận hành

- Máy dev và CI của repo này cần JDK 25 (CI dùng `actions/setup-java`, ghim SHA). Maven không cần cài: wrapper tự tải (cần mạng lần đầu).
- Dự án Spring sinh ra: người dùng cần JDK 25 để chạy `pnpm dev/test/build` ngoài Docker; `.env` không có biến mới (`DATABASE_URL` giữ nguyên dạng). Image api chứa JRE nên lớn hơn image Node/Python.
- Đổi phiên bản Java hay Maven: sửa `versions.json` (CI và Dockerfile đọc từ đó qua placeholder) — không sửa tay nhiều chỗ.

## 9. Phương án đã cân nhắc, không chọn

| Phương án | Lý do không chọn |
|---|---|
| Gọi Spring Initializr (`start.spring.io`) làm generator | Là dịch vụ HTTP, không ghim được phiên bản Boot cũ (chỉ phục vụ các bản đang hỗ trợ), kết quả đổi theo server; sau đó vẫn phải ghi đè gần hết file. Overlay ghi trọn như FastAPI dễ kiểm golden hơn |
| Gradle (Kotlin DSL) | Wrapper cần `gradle-wrapper.jar` (file nhị phân trong overlay, khó review và ghép 3 chiều); daemon tốn RAM trong CI. Maven Wrapper "only-script" chỉ có file văn bản |
| Kotlin cùng lúc | Gấp đôi overlay và test; Java phổ biến hơn với Spring. Kotlin làm sau nếu có nhu cầu |
| Testcontainers cho e2e API | Lệch với NestJS/FastAPI (dùng `db-test` của compose); CI đã có Postgres service |
| Actuator cho health | Đường dẫn và dạng JSON khác contract chung; thêm phụ thuộc cho app mẫu |
| Flyway chạy lúc app khởi động ở prod | Nhiều task cùng migrate, không có bước backup trước; trái nguyên tắc "migrate là bước riêng" của pipeline |
| Liquibase | Flyway với SQL thuần đơn giản hơn cho app mẫu, giống tinh thần migration SQL của Prisma |
| Đổi `DATABASE_URL` sang biến JDBC riêng cho Spring | Phải sửa compose, Terraform, Secrets Manager, script theo backend; tách URL trong app gọn hơn |
| GraalVM native image | Build chậm, hạn chế reflection; để tuỳ chọn trong ADR mẫu |
| Checkstyle / Error Prone | Thêm cấu hình và thời gian build; Spotless + trình biên dịch đủ cho mức mẫu |

## 10. Quyết định (đã chốt 2026-12-12, theo đề xuất)

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | Ngôn ngữ | **Chỉ Java** (25 LTS); Kotlin giữ T2 |
| 2 | Công cụ build | **Maven + Maven Wrapper (only-script)**; Gradle không làm ở 5b |
| 3 | Generator | **Không gọi Spring Initializr**, overlay ghi trọn `apps/api` (như FastAPI) |
| 4 | e2e API | **`db-test` của compose** (như hai backend kia), không Testcontainers |
| 5 | Lint | **Spotless + palantir-java-format**; typecheck = `compile` |
| 6 | RAM api trên AWS | **1024 MB mặc định cho Spring** (backend khác giữ 512), ghi chi phí |
| 7 | Dependabot monorepo (lỗi sẵn có: FastAPI chỉ có `pip` ở `/`, thiếu `npm` của web) | **Sửa trong 5b** (M3): mỗi app một mục đúng thư mục, thêm `maven`; ghi CHANGELOG là bản sửa lỗi |
| 8 | Preset | **Chỉ `spring-next-pg`**; tổ hợp khác qua `init`, kiểm bằng biến thể ở 3.6 |
| 9 | Tài khoản thật | Không cần tài khoản mới: A5b/A5c như 5a; VPS/AWS thật vẫn là việc còn mở chung |

**Còn mở:** không.

## 11. Kết quả triển khai

Triển khai ngày 2026-12-12, gộp 4 mốc trên một branch (`feat/phase-5b-m1-spring-boot`); PR #70 đã merge sau khi toàn bộ CI xanh (`validate`, `scaffold-e2e` gồm scaffold, deploy A5b, terraform và A5c). Lỗi CI duy nhất: Git đổi CRLF của `mvnw.cmd` thành LF nên hash snapshot lệch; đã thêm `.gitattributes` (`-text`). Version 0.12.0 chuẩn bị trong PR riêng.

### Đã làm

- **M1:** pack `java-spring` (pom Boot 4.2.0, Java 25, Maven Wrapper only-script, Dockerfile Temurin 25 JDK → JRE alpine, Spotless palantir, JaCoCo) + `pg-jpa-flyway` (entity/repository/controller `items`, `/api/health` tự viết, `DatabaseUrl` + `EnvironmentPostProcessor` tách `DATABASE_URL`, profile `dev`/`migrate`/`e2e`, `V1__init.sql`, ITs); mục `BACKENDS['spring-boot']`; preset `spring-next-pg`; catalog (`java`, `spring-boot`, `hibernate`, `junit` T1, `java` implies `spring-boot`); `doctor` và `scaffold` kiểm `javac` ≥ 25; placeholder `API_SENTRY_DEPENDENCY` (thay `PY_SENTRY_DEPENDENCY`), `JAVA_VERSION`, `TEMURIN_VERSION`, `COVERAGE_RATIO`, `API_MEMORY`; `pack.json` có khoá `verbatim` (file không điền placeholder: `mvnw`, `mvnw.cmd` chứa `__MVNW_CMD__`); rule `detect` JUnit nhận starter test tách module của Boot 4.
- **M2:** `ci/deploy-e2e.sh` nhận Flyway (phiên bản đã áp dụng, migration lỗi tự rollback nên không cần `repair`); runbook vi/en (VPS và AWS) thêm đoạn Flyway; `api_memory` theo backend (1024 cho Spring); `scaffold-e2e.yml` thêm Spring vào matrix scaffold, deploy (A5b) và terraform (`spring-vite-aws`, kèm A5c).
- **M3:** `sentry-spring` (`sentry-spring-boot-4` 8.68.0, cấu hình riêng tư ở `config/application.yml`, bỏ qua lỗi 400), `cors-spring`, `ownership.json` (`mvnw`, `mvnw.cmd`, `.mvn/wrapper/**` là tracked), dependabot theo từng thư mục app (10.7), test `add`/`update`/render-matrix cho Spring, biến thể `spring-vite-sentry` và `spring-vue-expo-sentry` trong `scaffold-e2e.yml`.
- **M4:** skill `scaffold`, `dev-project-setup/references/stacks.md`, `infra/references/{vps-compose,aws-ecs}.md`; 3 eval (`scaffold-spring-preset`, `dev-project-setup-java-api`, `infra-spring-migrate`); README hai bản, CHANGELOG; round 2 (Claude in Chrome) và round 3 (Playwright MCP); `scripts/stacks-check.mjs` bỏ qua pin không phải gói npm.

### Khác với plan

- Package Java cố định `com.example.api` (đường dẫn file overlay không dùng được placeholder), không lấy từ tên dự án; C-PL-06 kiểm điều đó.
- `actions/setup-java@v6` (tag chính, như `setup-node`), không ghim SHA: khác `setup-uv` vì action này có tag major. CI của dự án sinh ra bật `cache: maven`; job `scaffold-e2e` của repo này không cache (dự án sinh ở thư mục tạm, `cache-dependency-path` chưa tồn tại lúc setup).
- Jackson 3 vẫn ép số/bool thành chuỗi dù tắt `allow-coercion-of-scalars`; dùng `StrictStringDeserializer` trên `title` (C-API-03).
- `/api/docs` chuyển hướng (302) tới `/api/swagger-ui/index.html`, vẫn nằm dưới `/api` nên qua proxy web được; trả 200 sau khi theo chuyển hướng.
- Thêm `connectTimeout=3` cho JDBC, nếu không `/api/health` treo khi DB không trả lời (kiểm khi DB bị `pause`; `stop` thì 503 ngay).
- `.mvn/jvm.config` (`--sun-misc-unsafe-memory-access=allow`) tắt cảnh báo Unsafe của Maven trên JDK 25.
- Không thêm fixture `detect` riêng: C-DET-01 chạy trên dự án sinh bằng `scaffold` (`scaffold-spring.test.ts`).
- Dependabot Python đổi từ `pip` sang `uv` ở `/apps/api` (đúng với `pyproject.toml` + `uv.lock`).
- Golden C-PL-01: hash của `docs/runbook-deploy.md` đổi ở mọi preset VPS (thêm đoạn Flyway, soát diff: 27 dòng, chỉ hash này); `dependabot.yml` không nằm trong golden vì `dependencyBot: none`.

### Kiểm thử

| Lớp | Kết quả |
|---|---|
| CLI (`cli/`, vitest) | **981/981 pass (100%)**; coverage 97,01% statements, 92,9% branches, 98,2% functions, 98,61% lines (giữ quanh 98/92); `tsc` và `eslint` sạch |
| Java sinh ra, unit (`pnpm test`) | 33 test (38 với Sentry + CORS), 0 lỗi; JaCoCo 97,7% lines (ngưỡng 80) |
| Java sinh ra, e2e (`pnpm test:e2e`) | 6 test pass (ApiIT 5, MigrateIT 1: DB trống, migration lỗi bị rollback, chạy lại không đổi gì; Hibernate `validate` bật) |
| `scaffold-e2e` chạy tay (cùng `ci/exercise-project.sh`) | `spring-next-pg` và `spring-vite-sentry`: install, lint, typecheck, test, build, `test:e2e`, Playwright 3/3, `docker compose up --wait`, health qua web, Playwright lần hai trên stack compose; turbo lần hai `FULL TURBO` cho `build` và `test` |
| A5b (VPS giả) với `spring-next-pg` | Pass trọn: deploy lần 1, lần 2, t2, rollback, backup, migration lỗi dừng và bản cũ vẫn chạy, rollback sau lỗi, deploy lại không cần `repair` |
| Round 2 (Claude in Chrome) | Ký tự đặc biệt/Unicode lưu đúng; rỗng, toàn khoảng trắng, số, bool, NUL, 201 ký tự, JSON hỏng → 400; `/api/docs` 200; OpenAPI có `/api/items`, `/api/health`; DB `stop` → 503 rồi hồi phục sau 4 s |
| Round 3 (Playwright MCP) | 360px không tràn ngang, tên dài 150 ký tự, double click chỉ thêm một item, chuỗi khoảng trắng bị từ chối có `alert`, reload giữ dữ liệu; không phát hiện bug mới |
| Eval (A6) | Đã viết 3 case; **chưa chạy** (cần môi trường eval) |

Docker image api: 290 MB; khởi động ≈ 3 s; ≈ 206 MiB RAM dưới giới hạn 512 MiB trong thử nghiệm.

### Chưa kiểm

- ~~Job `terraform` và A5c cho `spring-vite-aws`~~: đã xanh trên CI của PR #70 (máy dev không có Terraform).
- Biến thể `spring-vue-expo-sentry` (Expo, Vue) mới chạy ở mức unit; chưa chạy thật. `update` dự án sinh bằng bản rc chưa thử ở job `upgrade`.
- Eval A6, Windows, AWS thật, `0.12.0-rc.0`/`0.12.0` chưa phát hành.
- **Review độc lập (đã chạy, chỉ đọc, không chạy test)**: đã sửa `versionOf` (nhận `javac 25`/`javac 26` không có `.x`), thêm test `add deploy aws-ecs` cho Spring, test C-PL-04 kiểm đúng trường, hạ `MaxRAMPercentage` 75 → 60, `stacks-check` chỉ bỏ qua E404, sửa lệch tài liệu (cache Maven, `sh ./mvnw`). Còn mở: RAM JVM + sidecar trên Fargate và `mem_limit` trên VPS chưa đo (ghi chú ở trên); `mvnw` sinh ra không có bit thực thi (dùng `sh ./mvnw`); C-DET-01 chưa có round-trip `adopt`; A5c dùng task definition giả nên không kiểm lệnh Spring (chỉ unit); `ApiIT` chưa kiểm mô tả 400 trong OpenAPI.

### Điểm cần chú ý khi vận hành

- Máy dev cần JDK 25 (`javac -version`); Maven tự tải qua `mvnw` lần đầu (cần mạng). `.env` không có biến mới; `DATABASE_URL_TEST` dùng cho profile `e2e`.
- Windows: script gọi `sh ./mvnw`; dùng WSL/Git Bash. Git đổi CRLF của `mvnw.cmd` thành LF khi commit (cảnh báo khi thêm vào repo); chưa có `.gitattributes`.
- Sửa phiên bản Java/Temurin: `cli/assets/stacks/versions.json` (pom, Dockerfile, CI đọc từ đó); riêng `scaffold-e2e.yml` còn `java-version: '25'` ghi tay, giữ cùng.
- Người dùng `update` sẽ thấy `docs/runbook-deploy.md` đổi (đoạn Flyway) và `dependabot.yml` (nếu dùng) đổi thư mục theo từng app.


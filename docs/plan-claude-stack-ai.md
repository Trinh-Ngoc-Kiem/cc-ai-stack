# Plan: Claude-stack-AI — bộ skill, workflow, sub-agent cho dự án dùng AI coding agent

- **Trạng thái:** Giai đoạn 0 và 1 đã xong ([`plan-phase-1.md`](plan-phase-1.md)); giai đoạn 1b đã xong và phát hành 0.4.0 ([`plan-phase-1b.md`](plan-phase-1b.md)); giai đoạn 2 đã xong và phát hành 0.5.0 ([`plan-phase-2.md`](plan-phase-2.md)); giai đoạn 3 đã xong và phát hành 0.6.0 ([`plan-phase-3.md`](plan-phase-3.md)); giai đoạn 3b đã phát hành 0.7.0, còn deploy trên VPS thật ([`plan-phase-3b.md`](plan-phase-3b.md)); giai đoạn 3c đã phát hành 0.8.0 ([`plan-phase-3c.md`](plan-phase-3c.md)); giai đoạn 3d đã phát hành 0.9.0 ([`plan-phase-3d.md`](plan-phase-3d.md)); giai đoạn 4a đã xong 2026-12-11, phát hành qua GitHub Actions ([`plan-phase-4a.md`](plan-phase-4a.md)); giai đoạn 4b đã xong và phát hành 0.10.0 ([`plan-phase-4b.md`](plan-phase-4b.md)); giai đoạn 5a đã phát hành 0.11.0, chưa chạy trên AWS thật ([`plan-phase-5a.md`](plan-phase-5a.md)); giai đoạn 5b — Spring Boot đã merge (PR #70), phát hành 0.12.0, chưa chạy trên AWS thật ([`plan-phase-5b.md`](plan-phase-5b.md)); giai đoạn 5c — Go (Gin) đã merge (PR #72), phát hành 0.13.0 ([`plan-phase-5c.md`](plan-phase-5c.md))
- **Ngày tạo:** 2026-12-08
- **Cập nhật lần cuối:** 2026-12-12 (thêm plan giai đoạn 5b — Spring Boot, duyệt theo đề xuất). Trước đó: 2026-12-12 (thêm plan giai đoạn 5a — AWS ECS Fargate + Terraform, duyệt theo đề xuất). Trước đó: 2026-12-11 (thêm giai đoạn 4a — phát hành qua GitHub Actions, 4b — lệnh `add`/`update`, làm trước các stack AWS + Terraform, Spring Boot, Go; các stack đó chuyển sang giai đoạn 5, phần mở rộng còn lại sang giai đoạn 6; duyệt plan 4a, 4b theo đề xuất). Trước đó: 2026-12-08 (thêm mục 4b: CLI một lệnh `init`; chốt stack T1, mở rộng catalog lựa chọn, tên gói `cc-ai-stack`, public, song ngữ; thêm mục 8b chiến lược kiểm thử; chốt license MIT, infra T1, tài khoản publish; thêm mục 4c tích hợp dự án có sẵn `adopt`; thêm mục 6b gợi ý bước tiếp theo; gộp plugin thành `cc` (lệnh `/cc:<skill>`), rút gọn tên skill; tạo README.md + README.vi.md; duyệt mục 4c, 6b)

## 1. Mục tiêu

Một repo trên GitHub, cài vào máy hoặc dự án mới bằng một lệnh, để AI agent (trước hết là Claude Code) đi trọn vòng đời dự án:

```
Khám phá yêu cầu → Kiến trúc & infra → Dựng base code → Backlog/task → Plan → Code → Test → Review → Deploy → Vận hành
```

Tiêu chí "xong" của bản v1.0: áp dụng thành công cho **một dự án thật** từ repo trống đến bản deploy đầu tiên, mà không phải sửa tay skill giữa chừng.

## 2. Hiện trạng (đã khảo sát)

- Thư mục project đang trống (chỉ có `.idea/`), chưa `git init`.
- Đã có sẵn ở `~/.claude/` (là phần lõi tốt, nên dùng làm hạt giống):
  - Skills: `dev-workflow`, `dev-test-matrix`, `dev-implement`, `dev-review`, `dev-bugfix`, `dev-deploy` (+ `references/verification.md`), `dev-project-setup` (+ `references/stacks.md`), `dev-token-efficiency`, `webapp-testing`.
  - Agent: `independent-reviewer` (read-only, opus).
  - `~/.claude/CLAUDE.md` có quy tắc chung (plan trong `docs/`, test 3 round, commit tiếng Anh, không attribution).
- **Phần đã có** bao phủ vòng lặp *từng task*: phân tích → plan → implement → review → deploy.
- **Phần còn thiếu** là giai đoạn *đầu dự án* và *quản lý*: khám phá yêu cầu/PRD, tư vấn kiến trúc + ADR, tư vấn infra, scaffold base code, chia backlog thành task/issue, template CI/CD, hook an toàn, cơ chế cài đặt/phân phối, và cách kiểm thử chính các skill.

## 3. Nguyên tắc thiết kế

1. **Một nguồn sự thật.** Repo này là nơi duy nhất sửa skill; `~/.claude/` chỉ cài từ repo. Tránh 2 bản lệch nhau và trigger trùng.
2. **Lõi không phụ thuộc stack + "stack pack" tách riêng.** Skill quy trình không nhắc tên framework; kiến thức theo stack nằm trong `references/` hoặc pack riêng.
3. **Không lưu boilerplate lớn.** Scaffold = gọi generator chính chủ (`create-next-app`, `nest new`, `uv init`, `go mod init`...) rồi **phủ lớp overlay** của mình (lint, test, Docker, CI, `CLAUDE.md`, `docs/`). Boilerplate tự viết sẽ lỗi thời rất nhanh.
4. **Cổng duyệt của con người** ở các điểm quyết định: PRD, kiến trúc, plan, deploy production.
5. **Ít skill, mỗi skill ngắn.** Mỗi skill tốn context qua `description` ở mọi phiên. Giữ `SKILL.md` < ~100 dòng, chi tiết đặt trong `references/` (progressive disclosure).
6. **Chuyển giao bằng file.** Mỗi giai đoạn sinh artifact trong `docs/` (PRD, ADR, backlog, plan, ma trận) để phiên sau / agent khác đọc lại, không phụ thuộc lịch sử chat.
7. **Skill cũng phải test được.** Có bộ eval (prompt mẫu + tiêu chí) để biết sửa skill có làm tệ đi không.

## 4. Phương án phân phối

| Phương án | Ưu | Nhược | Quyết định |
|---|---|---|---|
| **A. Claude Code plugin marketplace** (`/plugin marketplace add <user>/cc-ai-stack`) | Cài/cập nhật 1 lệnh, có version, gom skill + agent + hook + command; bật/tắt theo dự án | Tên skill có namespace (`core:dev-workflow`) | **Chọn làm kênh chính** |
| B. Script `install.sh` copy/symlink vào `~/.claude` hoặc `<project>/.claude` | Đơn giản, dùng được cả khi không dùng plugin; commit được vào repo dự án cho cả team | Cập nhật thủ công | **Giữ làm kênh phụ** (cho project-level, CI, máy không có plugin) |
| C. Git submodule trong từng dự án | Ghim version theo dự án | Phiền khi dùng, dễ quên update | Loại |

Ngoài ra sinh `AGENTS.md` trong template dự án để Codex/Cursor/agent khác cũng đọc được quy tắc chung (mức hỗ trợ "best effort", không phải mục tiêu chính).

## 4b. Điểm vào: một lệnh để khởi động dự án (yêu cầu bổ sung 2026-12-08)

Người dùng chạy **một lệnh**, trả lời các câu hỏi về stack, hạ tầng, quản lý task…, và nhận về một dự án đã cấu hình sẵn cho AI agent.

```bash
npx cc-ai-stack@latest init my-app      # lệnh chính (gói npm: cc-ai-stack)
npm create cc-ai-stack@latest my-app    # alias, cần publish thêm gói mỏng create-cc-ai-stack
# trước khi publish npm:  npx github:<user>/cc-ai-stack init my-app
```

Tên gói `cc-ai-stack` và `create-cc-ai-stack` đều **còn trống** trên npm registry (kiểm tra 2026-12-08, HTTP 404). Nên publish sớm một bản `0.0.1` để giữ tên. Repo GitHub đề xuất cùng tên: `cc-ai-stack`, **public**, license MIT.

### Luồng hai pha

| Pha | Ai làm | Việc | Lý do tách |
|---|---|---|---|
| **1. Hỏi & ghi cấu hình** | CLI (code thường, không gọi AI) | Kiểm tra công cụ cần có → hỏi câu hỏi → ghi `.claude-stack/project.yaml` → copy `CLAUDE.md`, `AGENTS.md`, `.claude/`, `docs/` template → `git init` → cài plugin | Nhanh, không tốn token, kết quả lặp lại được, chạy được cả không tương tác (`--preset`, `--yes`) |
| **2. Kickoff bằng AI** | CLI gọi `claude "/cc:kickoff"` (có hỏi trước khi chạy) | Skill `kickoff` đọc `project.yaml` → PRD → ADR → scaffold bằng generator chính chủ + overlay → CI → backlog/issue | Phần cần suy luận và cần duyệt của con người |

Với lựa chọn **"Chưa chắc, để AI đề xuất"**, CLI ghi giá trị `auto` và phase 2 dùng `architecture` / `infra` để đề xuất rồi hỏi lại người dùng (dùng `AskUserQuestion` trong Claude Code).

### Mức hỗ trợ của từng lựa chọn

| Mức | Ý nghĩa | Hiển thị trong CLI |
|---|---|---|
| **T1 — Stack pack đã kiểm thử** | Có overlay + preset, CI của repo chạy thử scaffold định kỳ | ★ Recommended |
| **T2 — Có trong lộ trình** | Có `references/` cho skill, overlay sẽ làm ở giai đoạn 3 | (beta) |
| **T3 — AI dẫn dắt** | Chọn được; skill `scaffold` dùng generator chính chủ theo tài liệu hiện hành, không có overlay riêng | (AI-guided) + cảnh báo ở màn tóm tắt |

**Stack T1 (v1):** TypeScript xuyên suốt — **NestJS** (backend) + **Next.js** *hoặc* **React + Vite** (frontend) + **PostgreSQL / Prisma**, monorepo **pnpm + Turborepo**, test **Jest/Vitest + Playwright**, deploy **Docker Compose trên VPS + GitHub Actions** (khớp với `dev-deploy` hiện có). Preset tương ứng: `nest-next-pg`, `nest-react-pg`.

### Bộ câu hỏi (v1)

Lựa chọn **in đậm** là T1, *in nghiêng* là T2, còn lại là T3. Mỗi câu đều có thêm "Để AI đề xuất" (ghi `auto`) và "Không dùng" khi hợp lý.

| Nhóm | Câu hỏi | Lựa chọn |
|---|---|---|
| Chung | Tên, mô tả, loại dự án | **Web app fullstack** / **Chỉ API** / **Chỉ frontend** / Web + mobile / SaaS multi-tenant / Tool nội bộ / CLI-library |
| | Cấu trúc repo | **Monorepo pnpm + Turborepo** / *Nx* / Polyrepo |
| | Package manager (JS) | **pnpm** / npm / Bun / Yarn |
| Backend | Ngôn ngữ + framework | **TypeScript: NestJS** / *TS: Fastify, Hono, Express* / *Python: FastAPI*, Django (+ DRF/Ninja) / *Go: Gin, Echo, chi* / *Java-Kotlin: Spring Boot* / C#: ASP.NET Core / PHP: Laravel / Rust: Axum / Ruby on Rails / Bun: Elysia |
| | Kiểu API | **REST + OpenAPI** / GraphQL / tRPC / gRPC / + WebSocket-SSE realtime |
| Frontend | Framework | **Next.js (App Router)** / **React + Vite** (+ TanStack Router) / *React Router v7 (Remix)* / *Vue + Vite*, *Nuxt* / Angular / SvelteKit / Astro |
| | UI & state | **Tailwind + shadcn/ui**, **TanStack Query**, Zustand / MUI / Ant Design / Chakra |
| Mobile | | Không / *Expo (React Native)* / Flutter / Native (Swift, Kotlin) / Kotlin Multiplatform |
| Dữ liệu | DB | **PostgreSQL** / MySQL-MariaDB / MongoDB / SQLite-libSQL / SQL Server; managed: Supabase, Neon |
| | ORM / query (lọc theo ngôn ngữ) | **Prisma** / *Drizzle* / TypeORM / MikroORM / Kysely · SQLAlchemy-SQLModel / Django ORM · GORM / sqlc / ent · JPA-Hibernate · EF Core · Eloquent |
| | Cache, queue, stream | **Redis/Valkey + BullMQ** / RabbitMQ / Kafka / NATS |
| | Search / vector (tuỳ chọn) | Meilisearch / OpenSearch-Elasticsearch / pgvector / Qdrant |
| | Lưu file | S3 / Cloudflare R2 / MinIO (self-host) / GCS |
| Auth | | **Tự làm (JWT + refresh / session)** / *Better Auth* / Auth.js / Keycloak / Clerk / Auth0 / Supabase Auth / Firebase Auth / AWS Cognito |
| AI trong sản phẩm (tuỳ chọn) | | Không / Claude API / OpenAI / Gemini / Model local (Ollama) · kèm vector store |
| Hạ tầng | Nơi chạy | **VPS + Docker Compose** (+ *Coolify/Dokploy*) / *AWS (ECS Fargate, Lambda, EKS)* / GCP (Cloud Run, GKE) / Azure (Container Apps, AKS) / Kubernetes tự quản (+ Helm, Argo CD) / Vercel / Netlify / Cloudflare (Workers, Pages) / Railway / Render / Fly.io / DigitalOcean |
| | IaC | Không / *Terraform-OpenTofu* / Pulumi / AWS CDK |
| | Môi trường | **dev + prod** / dev + staging + prod / + preview theo PR |
| | Observability | Không / **Sentry** / *OpenTelemetry + Grafana (Prometheus, Loki, Tempo)* / Datadog / New Relic |
| Quy trình | Git host + CI/CD | **GitHub + GitHub Actions** / GitLab + GitLab CI / Bitbucket Pipelines / Azure DevOps |
| | Quản lý task | **GitHub Issues + Projects** / *File `docs/backlog.md`* / GitLab Issues / Jira / Linear / ClickUp / Notion |
| | Test | Unit **Jest/Vitest** (pytest, go test… theo ngôn ngữ) + E2E **Playwright** / Cypress / không; load test k6 (tuỳ chọn); ngưỡng coverage (mặc định 80%) |
| | Chất lượng code | **ESLint + Prettier** / Biome; commit hook (lefthook/husky) + commitlint; Renovate/Dependabot |
| AI agent | Agent dùng | **Claude Code** / + Codex CLI, Cursor, Gemini CLI, GitHub Copilot, Windsurf (sinh `AGENTS.md` chuẩn chung) |
| | Ngôn ngữ trao đổi & tài liệu | Tiếng Việt / English (code, comment, commit, PR luôn tiếng Anh) |

Câu hỏi có điều kiện (không có backend thì bỏ ORM; chọn Python thì ORM chỉ hiện SQLAlchemy/Django ORM; chọn Vercel thì gợi ý DB managed), có nút quay lại câu trước, và màn tóm tắt cuối để xác nhận trước khi ghi file. Danh sách lựa chọn nằm trong một file dữ liệu (`cli/src/catalog.ts`) để thêm/bớt không phải sửa logic.

### Song ngữ (vi / en)

| Thành phần | Cách làm |
|---|---|
| CLI | i18n `vi` + `en`; tự nhận từ `LANG`, ghi đè bằng `--lang vi|en`; câu hỏi đầu tiên là chọn ngôn ngữ nếu không xác định được |
| README & docs của repo | `README.md` (EN, vì repo public) + `README.vi.md`; docs hướng dẫn có cả hai bản |
| Skill / agent | **Một bản tiếng Anh duy nhất** (tránh phải bảo trì 2 bản lệch nhau). `description` có thêm cụm từ trigger tiếng Việt ("lên plan", "triển khai", "fix giúp"…) để vẫn kích hoạt khi ra lệnh bằng tiếng Việt. Ngôn ngữ trả lời và viết tài liệu theo `ai.lang` trong manifest |
| Template sinh ra cho dự án | `CLAUDE.md`, PRD, ADR, plan… render theo `ai.lang` (2 bộ template vi/en) |

Hệ quả: 8 skill `dev-*` hiện viết tiếng Việt sẽ được **dịch sang tiếng Anh** ở giai đoạn 0, giữ nguyên nội dung và kiểm tra lại trigger.

### Manifest `.claude-stack/project.yaml`

Là **nguồn sự thật về stack** của dự án: mọi skill (`dev-project-setup`, `scaffold`, `dev-deploy`…) đọc file này thay vì đoán. Có `schemaVersion` để nâng cấp sau. Ví dụ:

```yaml
schemaVersion: 1
name: my-app
type: fullstack
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: typescript
backend: { framework: nestjs, api: [rest] }
frontend: { framework: nextjs, ui: [tailwind, shadcn], state: [tanstack-query] }   # hoặc react-vite
mobile: none
data: { db: postgres, orm: prisma, cache: redis, queue: bullmq, storage: none }
auth: self-jwt
aiFeatures: none
infra: { target: vps-compose, iac: none, envs: [dev, prod], observability: sentry }
workflow: { git: github, ci: github-actions, tasks: github-issues, unit: jest, e2e: playwright, coverage: 80, lint: eslint-prettier }
ai: { agents: [claude-code], lang: vi }
```

### Các lệnh của CLI

| Lệnh | Việc |
|---|---|
| `init [dir]` | Luồng ở trên (mặc định lệnh khi chạy `npm create`) |
| `init --preset <name>` / `--config project.yaml` / `--yes` | Không tương tác, dùng preset có sẵn (ví dụ `fullstack-ts`, `api-python`) |
| `doctor` | Kiểm tra `node`, `git`, `gh`, `docker`, `claude` và đăng nhập `gh` |
| `add <module>` | Thêm phần sau này (ví dụ thêm mobile, thêm e2e) → cập nhật manifest + chạy skill tương ứng |
| `update` | Cập nhật template/plugin lên version mới, hiển thị diff trước khi ghi; không đè file người dùng đã sửa (dựa vào `.claude-stack/managed.json`). Chi tiết: [`plan-phase-4b.md`](plan-phase-4b.md) |
| `adopt`, `detect`, `remove` | Cho dự án đang có, xem mục 4c |

### Công nghệ CLI

Node ≥ 20 + TypeScript, `@clack/prompts` (giao diện hỏi), `zod` (kiểm tra manifest), `yaml`, `execa`; build bằng `tsup`; test bằng `vitest`; publish npm tên `cc-ai-stack` (bin `cc-ai-stack`). Lý do: người dùng web đều có sẵn `node/npx`, và `npx`/`npm create` là cách khởi tạo quen thuộc nhất. Phương án loại: bash script (khó làm câu hỏi có điều kiện và test), Python (`uvx` chưa phổ biến bằng `npx` với dev web), chỉ dùng slash command `/kickoff` (tốn token cho phần hỏi đáp, kết quả không lặp lại được, phải có Claude Code mới bắt đầu được).

**Stack chưa có stack pack:** vẫn cho chọn. Phase 2 sẽ scaffold "do AI dẫn dắt" (gọi generator chính chủ theo tài liệu hiện hành), có ghi cảnh báo trong tóm tắt. Stack có pack thì được overlay đã kiểm thử.

## 4c. Tích hợp vào dự án đang có (`adopt`) (yêu cầu bổ sung 2026-12-08)

Với repo đã có code, **không scaffold** và **không sửa code ứng dụng**. Chỉ thêm lớp cấu hình cho AI agent, ghép vào thứ đang có.

```bash
cd existing-repo
npx cc-ai-stack@latest adopt            # mặc định: xem trước (dry-run), hỏi xác nhận rồi mới ghi
npx cc-ai-stack@latest adopt --level 0  # chỉ bật plugin + khối CLAUDE.md
```

### Nguyên tắc an toàn

1. **Không ghi đè nội dung của người dùng.** File đã có thì ghép (merge), không thay thế. `CLAUDE.md`, `AGENTS.md` chỉ chèn/cập nhật một khối được đánh dấu `<!-- cc-ai-stack:begin -->` … `<!-- cc-ai-stack:end -->`. `.claude/settings.json` được deep-merge (permissions, hooks, plugin), không xoá khoá có sẵn.
2. **Xem trước mọi thay đổi.** Luôn in danh sách file tạo/sửa + diff trước khi ghi; `--dry-run` chỉ in, không ghi.
3. **Làm trên nhánh riêng.** Yêu cầu là git repo; nếu working tree bẩn thì dừng và báo. Tạo nhánh `chore/adopt-cc-ai-stack`, người dùng tự review/merge như một PR bình thường.
4. **Gỡ được.** Mọi file/khối do tool tạo được ghi vào `.claude-stack/managed.json` (đường dẫn + hash). `cc-ai-stack remove` gỡ đúng những thứ đó; file người dùng đã sửa sau đó thì hỏi trước. Cùng cơ chế này giúp `update` không đè lên chỗ người dùng đã chỉnh.
5. **Quy tắc của dự án được ưu tiên.** Rule có sẵn trong `CLAUDE.md`/`.cursorrules`/`.github/copilot-instructions.md` được giữ nguyên và được tham chiếu, không bị viết lại.

### Luồng hai pha (giống `init`)

| Pha | Ai làm | Việc |
|---|---|---|
| **1. Nhận diện & ghi cấu hình** | CLI, không gọi AI | Quét file đánh dấu (bảng dưới) → đoán manifest kèm **bằng chứng** và **độ tin cậy** cho từng trường → chỉ hỏi những gì không đoán được hoặc tin cậy thấp (câu hỏi được điền sẵn giá trị đoán) → tóm tắt + diff → ghi |
| **2. Onboard bằng AI** (tuỳ chọn) | `claude "/cc:onboard"` → skill `onboard` | Đọc codebase có chọn lọc → điền "Hồ sơ dự án" trong `CLAUDE.md` (tái dùng `dev-project-setup`) → `docs/architecture.md` mô tả kiến trúc **hiện trạng** (C4/mermaid) → `docs/adr/0000-existing-decisions.md` ghi lại các quyết định đã có → **chạy test hiện có để lấy baseline** (số test, tỉ lệ pass, coverage) → `docs/adoption-report.md`: lỗ hổng theo mức ưu tiên (không có test, không CI, không e2e, secret trong repo, thiếu `.env.example`…) → (tuỳ chọn) tạo backlog cải thiện qua `backlog`. **Không sửa code ứng dụng** ở pha này |

### Nhận diện tự động (pha 1)

| Thông tin | Dấu hiệu |
|---|---|
| Ngôn ngữ, package manager | `package.json` + lockfile (`pnpm-lock.yaml`, `yarn.lock`, `package-lock.json`, `bun.lockb`), `tsconfig.json`, `pyproject.toml`/`requirements*.txt`, `go.mod`, `pom.xml`/`build.gradle*`, `*.csproj`, `composer.json`, `Gemfile`, `Cargo.toml` |
| Monorepo | `pnpm-workspace.yaml`, `turbo.json`, `nx.json`, `workspaces` trong `package.json`; nhiều app → manifest dạng `apps: [...]`, mỗi app một stack |
| Framework | dependency + file cấu hình: `nest-cli.json`, `next.config.*`, `vite.config.*`, `nuxt.config.*`, `angular.json`, `svelte.config.*`, FastAPI/Django trong dependency, `manage.py`, `artisan`… |
| Dữ liệu | `prisma/schema.prisma`, `drizzle.config.*`, `ormconfig*`, `alembic.ini`, image DB trong `docker-compose*.yml` |
| Test | `jest.config.*`, `vitest.config.*`, `playwright.config.*`, `cypress.config.*`, `pytest.ini`/`[tool.pytest]`, thư mục `test/`, `__tests__/`, script `test` |
| Chất lượng code | ESLint/Prettier/Biome config, husky/lefthook, commitlint |
| CI/CD & infra | `.github/workflows/*`, `.gitlab-ci.yml`, `bitbucket-pipelines.yml`, `Dockerfile*`, `docker-compose*`, `k8s/`, `helm/`, `*.tf`, `vercel.json`, `netlify.toml`, `wrangler.toml`, `fly.toml` |
| Git host, task | `git remote` (GitHub/GitLab/Bitbucket); task management **luôn hỏi** (không đoán được) |
| AI agent hiện có | `CLAUDE.md`, `.claude/`, `AGENTS.md`, `.cursorrules`/`.cursor/rules`, `.github/copilot-instructions.md` |

Stack không có trong catalog → ghi `other` + mô tả tự do; skill lõi vẫn chạy vì không phụ thuộc stack.

### Mức tích hợp (chọn được, nâng dần)

| Mức | Thêm vào repo | Phù hợp khi |
|---|---|---|
| **L0 — Tối thiểu** | Bật plugin ở phạm vi project (`.claude/settings.json`), khối cc-ai-stack trong `CLAUDE.md` | Muốn thử, đụng chạm ít nhất. Thực tế dùng được ngay sau **giai đoạn 0** (chỉ cần plugin) |
| **L1 — Chuẩn** (mặc định) | L0 + `.claude-stack/project.yaml`, `AGENTS.md` (nếu chọn agent khác), template `docs/` (chỉ tạo file chưa có), `.claude/test-checklist.md`, hooks an toàn | Dùng hằng ngày với AI agent |
| **L2 — Đầy đủ** | L1 + pha 2 onboard + backlog cải thiện. Các thay đổi chạm code (thêm CI, thêm khung test, Playwright…) **đi qua `dev-workflow` như task bình thường**, mỗi việc một PR | Muốn đưa dự án về cùng chuẩn với dự án tạo mới |

### Lệnh CLI bổ sung

| Lệnh | Việc |
|---|---|
| `adopt [dir]` | Luồng ở trên; cờ `--level 0|1|2`, `--dry-run`, `--yes`, `--lang`, `--no-branch` |
| `detect [dir]` | Chỉ in manifest đoán được + bằng chứng (không ghi gì) — tiện để kiểm tra/debug |
| `remove` | Gỡ mọi thứ trong `managed.json` (hỏi với file đã bị sửa) |

## 5. Cấu trúc repo đề xuất

```
cc-ai-stack/
├── cli/                           # gói npm cc-ai-stack: init / adopt / detect / doctor / add / update / remove
│   ├── src/ (catalog.ts, questions/, i18n/{vi,en}.json, manifest schema, generators/,
│   │         detect/ (bộ nhận diện stack), merge/ (ghép CLAUDE.md, settings.json, managed.json))
│   └── test/
├── packages/create-cc-ai-stack/   # gói mỏng để `npm create cc-ai-stack` gọi sang cli
├── presets/                       # nest-next-pg.yaml, nest-react-pg.yaml, ...
├── .claude-plugin/
│   └── marketplace.json           # khai báo các plugin bên dưới
├── plugins/
│   ├── cc/                        # plugin chính → lệnh dạng /cc:<skill>
│   │   ├── .claude-plugin/plugin.json
│   │   ├── skills/
│   │   │   ├── vòng lặp từng task (chuyển từ ~/.claude): dev-workflow, dev-test-matrix, dev-implement,
│   │   │   │     dev-review, dev-bugfix, dev-deploy, dev-project-setup, dev-token-efficiency
│   │   │   ├── đầu dự án: kickoff (điều phối), discovery (→ PRD), architecture (→ ADR, C4),
│   │   │   │     infra (môi trường, hosting, CI/CD, observability, chi phí),
│   │   │   │     scaffold (generator chính chủ + overlay), backlog (epic/story/task S/M/L, issues)
│   │   │   ├── dự án có sẵn: onboard
│   │   │   └── điều hướng: next (+ references/transitions.md — bảng chuyển bước mục 6b)
│   │   ├── agents/  independent-reviewer.md, architect.md (read-only, opus), infra-reviewer.md
│   │   └── hooks/   hooks.json (+ scripts/)   # chặn lệnh nguy hiểm, bảo vệ .env, format, SessionStart
│   ├── cc-quality/                # (giai đoạn sau) security-review, perf, a11y, dependency audit
│   └── stacks/                    # stack pack: mỗi stack 1 thư mục references + overlay
│       ├── T1: ts-nestjs/  ts-nextjs/  ts-react-vite/  pg-prisma/  infra-vps-compose/
│       └── T2: python-fastapi/  go/  spring-boot/  vue-nuxt/  expo/  aws/  terraform/ ...
├── templates/
│   ├── project/        CLAUDE.md.tpl, AGENTS.md.tpl, .claude/settings.json, .gitignore, .editorconfig
│   ├── docs/           prd.md, adr.md, plan.md, test-matrix.md, runbook.md, postmortem.md
│   ├── ci/github/      ci.yml (lint+test+build), deploy.yml, pr-template.md, issue templates
│   └── infra/          Dockerfile.*, docker-compose.yml, (tuỳ chọn) terraform/ skeleton
├── scripts/
│   ├── install.sh      # --user | --project <path>, symlink hoặc copy
│   ├── validate.sh     # kiểm tra frontmatter, độ dài SKILL.md, link references, JSON hợp lệ
│   └── new-skill.sh    # tạo skill mới theo khuôn
├── evals/              # mỗi skill: prompts.yaml + tiêu chí đạt; chạy thủ công hoặc CI
├── docs/               # plan này, kiến trúc repo, hướng dẫn đóng góp, quyết định (ADR của chính repo)
├── .github/workflows/validate.yml
├── README.md  CHANGELOG.md  LICENSE
```

## 6. Ánh xạ vòng đời → skill / agent / artifact

| Giai đoạn | Skill | Sub-agent | Artifact sinh ra | Cổng duyệt |
|---|---|---|---|---|
| (Dự án có sẵn) Onboard | `onboard` (+ `dev-project-setup`) | — | `docs/architecture.md` hiện trạng, `docs/adr/0000-*`, `docs/adoption-report.md`, baseline test | **Duyệt báo cáo** |
| 0. Khám phá yêu cầu | `discovery` | — | `docs/prd.md` | **Duyệt PRD** |
| 1. `git init`, `.gitignore`, LICENSE, CHANGELOG | Xong |
| 2. Infra | `infra` | `infra-reviewer` | `docs/infra.md`, ước tính chi phí, ma trận môi trường | **Duyệt** |
| 3. Dựng base code | `scaffold` + stack pack | — | Monorepo/polyrepo chạy được, lint/test/CI xanh, `CLAUDE.md` có "Hồ sơ dự án" | Xem demo chạy |
| 4. Backlog | `backlog` | — | `docs/backlog.md` + GitHub issues/milestones (qua `gh`) | **Duyệt backlog** |
| 5. Repo GitHub public + publish `cc-ai-stack@0.0.1` | Repo `kiemtn-98/cc-ai-stack` đã push; `cc-ai-stack@0.0.1` đã publish (tài khoản npm `kiemtn`) |
| 6. Gỡ bản cũ ở `~/.claude`, cài qua plugin, sửa `~/.claude/CLAUDE.md` | Xong; bản cũ lưu ở `~/.claude/backups/pre-cc-plugin-2026-12-08/` |
| 7. Deploy | `dev-deploy` | — | log deploy, kết quả kiểm tra sau deploy | **Từng cổng** |
| 8. Vận hành (sau) | `incident` / `postmortem` | — | `docs/postmortem-*.md` | — |
| Xuyên suốt | `dev-bugfix`, `dev-token-efficiency` | — | test tái hiện, `.claude/test-checklist.md` | — |

Thêm một skill điều phối mỏng `kickoff` (hoặc mở rộng `dev-workflow`) để chạy chuỗi 0→4 cho dự án mới, tương tự cách `dev-workflow` điều phối 5→7.

## 6b. Gợi ý bước tiếp theo (yêu cầu bổ sung 2026-12-08)

Mỗi bước kết thúc bằng **một khối "Bước tiếp theo" theo khuôn chung**, để người dùng không phải nhớ quy trình: chọn model nào, có nên `/clear` không, chạy lệnh gì, mang theo file nào.

### Khuôn hiển thị (theo `ai.lang`)

```
── Bước tiếp theo ─────────────────────────────
✔ Xong:     Plan đã duyệt → docs/plan-login.md
→ Tiếp:     Implement theo plan
  Model:    /model sonnet
  Session:  /clear  (plan + ma trận đã lưu trong docs/, không cần lịch sử chat)
  Lệnh:     /cc:dev-implement docs/plan-login.md
  Đọc lại:  docs/plan-login.md, docs/test-matrix-login.md
  Lưu ý:    Đây là bước sửa code; chỉ chạy khi bạn đã đồng ý triển khai
───────────────────────────────────────────────
```

Quy ước: model ghi bằng alias (`opus`, `sonnet`, `haiku`) để không lỗi thời khi ra model mới. Skill **không tự đổi model hay tự `/clear`** (không làm được và không nên) — chỉ gợi ý, người dùng quyết định.

### Bảng chuyển bước (nguồn duy nhất: `plugins/cc/skills/next/references/transitions.md`)

| Vừa xong | Bước tiếp | Model | `/clear`? | Lệnh |
|---|---|---|---|---|
| `cc-ai-stack init` (CLI) | Kickoff | opus | — (phiên mới) | `claude` → `/cc:kickoff` |
| `cc-ai-stack adopt` (CLI) | Onboard (nếu chọn L2) | opus | — (phiên mới) | `claude` → `/cc:onboard` |
| Onboard → `adoption-report.md` đã duyệt | Backlog cải thiện | opus | Có | `/cc:backlog` |
| PRD đã duyệt | Kiến trúc + ADR | opus | Có | `/cc:architecture` |
| ADR đã duyệt | Infra | opus | Không (cùng mạch) | `/cc:infra` |
| Infra đã duyệt | Dựng base code | sonnet | Có | `/cc:scaffold` |
| Scaffold chạy được, CI xanh | Backlog | opus | Có | `/cc:backlog` |
| Backlog đã duyệt | Task đầu tiên | opus | Có | `/cc:dev-workflow #<issue>` |
| Ma trận case + plan đã duyệt | Implement | **sonnet** | **Có** | `/cc:dev-implement docs/plan-<x>.md` |
| Implement xong, test xanh | Review độc lập (task M/L hoặc chạm rủi ro) | sonnet (subagent tự chạy opus) | Không | `/cc:dev-review` |
| Review xong / task S | Test thăm dò trình duyệt → PR | sonnet | Không | `/cc:dev-implement` (bước thăm dò) → tạo PR |
| PR đã merge | Deploy | sonnet | Có | `/cc:dev-deploy dev` |
| Deploy xong | Task kế tiếp | opus | Có | `/cc:next` hoặc `/cc:dev-workflow #<issue>` |
| Gặp bug bất kỳ lúc nào | Bugfix | sonnet (opus nếu chưa rõ nguyên nhân) | Tuỳ | `/cc:dev-bugfix` |
| Phiên dài, context gần đầy | Chuyển giao | giữ nguyên | Có, sau khi cập nhật plan | `/cc:dev-token-efficiency` |

Lý do chung: **opus** cho việc cần suy luận và quyết định (yêu cầu, kiến trúc, ma trận, plan, review); **sonnet** cho việc làm theo plan đã rõ (code, test, deploy) — rẻ và nhanh hơn. **`/clear` ở ranh giới đã có artifact trong `docs/`** vì mọi thứ cần mang theo đã nằm trong file; đổi model cùng lúc với `/clear` để không mất cache giữa chừng.

### Cơ chế

| Thành phần | Việc |
|---|---|
| Footer trong mỗi skill | Mỗi skill có mục "Kết thúc" in khối trên, lấy dữ liệu từ bảng chuyển bước (tham chiếu, không chép lại) |
| Trạng thái | Đọc từ header `Trạng thái` của file plan/PRD/ADR trong `docs/` (skill cập nhật header khi xong bước) + `git` (nhánh, PR). Không thêm file trạng thái riêng |
| Skill `/cc:next` | Hỏi "giờ làm gì?" bất kỳ lúc nào: đọc trạng thái → in khối "Bước tiếp theo". Dùng nhiều nhất ngay sau `/clear` |
| Hook `SessionStart` (giai đoạn 2) | Khi phiên mới bắt đầu hoặc sau `/clear`, in 1–3 dòng: đang ở bước nào, file nào cần đọc, gợi ý `/cc:next`. Ngắn để không tốn context |
| CLI | Kết thúc `init`/`adopt` in khối tương tự (lệnh `claude`, model gợi ý) |
| Statusline (giai đoạn 6, tuỳ chọn) | Hiện bước hiện tại + model gợi ý trên thanh trạng thái |

Kiểm thử: eval A6 kiểm tra mỗi skill kết thúc bằng khối đúng khuôn, đúng bước tiếp theo theo bảng, đúng ngôn ngữ; unit test hook `SessionStart` với các trạng thái mẫu.

## 7. Lộ trình triển khai

Mỗi giai đoạn chỉ coi là xong khi **README.md + README.vi.md được cập nhật** đúng với lệnh/skill đã có thật (đánh dấu rõ cái nào còn "planned").

### Giai đoạn 0 — Nền móng (≈1 ngày)
1. `git init`, `.gitignore` (bỏ `.idea/`), LICENSE MIT, CHANGELOG. `README.md` + `README.vi.md` đã có bản nháp (2026-12-08), chỉ cần thay `<github-user>` và cập nhật trạng thái.
2. Chuyển 8 skill `dev-*` + `independent-reviewer` từ `~/.claude` vào `plugins/cc/`, **dịch sang tiếng Anh**, thêm cụm trigger tiếng Việt vào `description`.
3. Thêm skill `next` + bảng chuyển bước (mục 6b), thêm mục "Kết thúc" (khối Bước tiếp theo) vào 8 skill `dev-*`.
4. Viết `plugin.json`, `marketplace.json`; `scripts/validate.sh` (gồm quét secret bằng gitleaks vì repo public); CI `validate.yml`.
5. Tạo repo GitHub **public** `cc-ai-stack`, push. Publish `cc-ai-stack@0.0.1` (placeholder) để giữ tên trên npm.
6. Gỡ bản cũ ở `~/.claude/skills/dev-*` và cài lại qua plugin → kiểm tra skill vẫn trigger. Cập nhật `~/.claude/CLAUDE.md` nếu tên skill đổi namespace.

### Giai đoạn 1 — CLI `init` + kickoff tối thiểu (≈1 tuần)
Plan chi tiết: [`plan-phase-1.md`](plan-phase-1.md).
1. CLI: `catalog.ts` (toàn bộ lựa chọn ở bảng 4b, gắn mức T1/T2/T3), schema manifest (zod), câu hỏi có điều kiện, i18n vi/en, màn tóm tắt, ghi `project.yaml`; `doctor`; `--preset/--yes/--lang`. Unit test cho logic câu hỏi và sinh file.
2. `templates/docs/*` (PRD, ADR, plan, test-matrix, runbook) và template `CLAUDE.md`/`AGENTS.md`, mỗi loại 2 bản vi/en, render từ manifest.
3. Skill `kickoff` (đọc manifest, điều phối), `discovery`, `architecture` + agent `architect`.
4. Skill `scaffold` + **stack pack T1**: NestJS + Next.js / React + Vite + PostgreSQL/Prisma (TypeScript, pnpm + Turborepo), overlay lint/test/Docker Compose/GitHub Actions. Preset `nest-next-pg`, `nest-react-pg`.
5. Chạy được qua `npx github:<user>/cc-ai-stack init`. **Pilot:** dựng một dự án nhỏ thật từ đầu bằng preset T1, ghi lại chỗ hỏng → sửa.

### Giai đoạn 1b — Tích hợp dự án có sẵn `adopt` (≈4–5 ngày)
Tái dùng manifest, template, i18n của giai đoạn 1. Plan chi tiết: [`plan-phase-1b.md`](plan-phase-1b.md).
1. `detect/`: bộ nhận diện theo bảng 4c, trả về manifest + bằng chứng + độ tin cậy; lệnh `detect`.
2. `merge/`: ghép khối đánh dấu vào `CLAUDE.md`/`AGENTS.md`, deep-merge `.claude/settings.json`, ghi `managed.json`; lệnh `remove`.
3. Lệnh `adopt` (L0/L1, dry-run, nhánh riêng, tóm tắt + diff).
4. Skill `onboard` (pha 2, L2) + template `adoption-report.md`.
5. **Pilot:** chạy `adopt` trên 1–2 dự án đang có của bạn, ghi lại chỗ nhận diện sai → sửa và thêm fixture.

### Giai đoạn 2 — Quản lý task & CI (≈3 ngày)
Plan chi tiết: [`plan-phase-2.md`](plan-phase-2.md) (đã duyệt 2026-12-09, ước lượng lại ≈5 ngày). CI template đã có từ giai đoạn 1; deploy thật chuyển sang giai đoạn 3; đồng bộ issue bằng lệnh `cc-ai-stack backlog sync`.
1. Skill `backlog` (tạo issue/milestone/label qua `gh`, mỗi issue có cỡ S/M/L và tiêu chí chấp nhận).
2. Template GitHub Actions (CI, deploy), PR template, issue template.
3. Hooks trong `plugins/cc/hooks`: chặn `rm -rf /`, `git push --force` lên nhánh chính, đọc/ghi `.env*`; tự format sau Edit; `SessionStart` nhắc bước hiện tại (mục 6b).

### Giai đoạn 3 — Infra & chất lượng (≈1 tuần, có thể rải rác)
Plan chi tiết: [`plan-phase-3.md`](plan-phase-3.md) (đã duyệt 2026-12-09, ≈8 ngày). Mục 3 (nâng T2 → T1) tách sang **giai đoạn 3b**; Terraform skeleton đi cùng AWS ở 3b.
1. `infra` + `infra-reviewer`, template Docker/compose, `deploy.yml` thật (chuyển từ giai đoạn 2), (tuỳ chọn) Terraform skeleton.
2. Plugin `quality`: security review, dependency audit, a11y/perf cho FE.
3. Nâng các lựa chọn T2 lên T1 theo thứ tự ưu tiên: FastAPI, Expo, Vue/Nuxt, AWS + Terraform, Spring Boot, Go.
4. `evals/` cho các skill chính + chạy trong CI (ít nhất kiểm tra cấu trúc; đánh giá hành vi chạy tay định kỳ).

### Giai đoạn 3b — FastAPI lên T1, Sentry, deploy VPS thật (≈7,5 ngày)
Plan chi tiết: [`plan-phase-3b.md`](plan-phase-3b.md) (đã duyệt 2026-12-10). Các stack còn lại mỗi stack một giai đoạn sau, dùng bảng pack làm ở 3b: Expo (3c), Vue/Nuxt (3d), còn AWS + Terraform, Spring Boot, Go chuyển sang giai đoạn 5 (sau 4a, 4b).

### Giai đoạn 3c — Expo (React Native) lên T1 (≈6 ngày)
Plan chi tiết: [`plan-phase-3c.md`](plan-phase-3c.md) (đã duyệt 2026-12-10).

### Giai đoạn 3d — Vue + Vite và Nuxt lên T1 (≈6 ngày)
Plan chi tiết: [`plan-phase-3d.md`](plan-phase-3d.md) (đã duyệt 2026-12-10).

### Giai đoạn 4a — Phát hành qua GitHub Actions (≈2 ngày)
Plan chi tiết: [`plan-phase-4a.md`](plan-phase-4a.md) (đã duyệt 2026-12-11). Làm trước giai đoạn 5 vì mọi bản phát hành sau (kể cả 4b) đi qua đường ống này.
1. Workflow `release.yml` (`workflow_dispatch` trên `main`, `dry_run` mặc định, environment `npm` cần người dùng duyệt), npm trusted publishing (OIDC) + provenance, publish đúng gói đã test, smoke test từ registry, tag `cli--v<version>` + tag plugin + GitHub Release từ CHANGELOG.
2. Gói alias `create-cc-ai-stack` (`npm create cc-ai-stack`), ghim đúng version CLI.
3. `scripts/release-check.mjs` (version khớp, CHANGELOG có mục, chưa publish). Thử đường ống bằng `0.10.0-rc.0` lên `next`.

### Giai đoạn 4b — Lệnh `update` và `add <module>` (≈6,5 ngày)
Plan chi tiết: [`plan-phase-4b.md`](plan-phase-4b.md) (đã duyệt 2026-12-11). Làm trước giai đoạn 5 để dự án đã tạo nhận được bản sửa và stack mới về sau.
1. Bộ máy chung: render tập file tool quản lý từ manifest (không chạy generator), tìm bản gốc theo hash `managed.json` trong lịch sử git, ghép 3 chiều, nhánh riêng, dry-run + diff; `managed.json` ghi `generator.version`.
2. `update`: chỉ file hạ tầng (`tracked`: CI, deploy script, compose, Dockerfile, settings…), không đụng file đã thành của người dùng (`seed`: docs, `CLAUDE.md`, code mẫu).
3. `add sentry`, `add mobile expo`, `add agent <id>`, `add dependency-bot <id>`.
4. Phát hành CLI + `cc` `0.10.0` qua workflow 4a.

### Giai đoạn 5 — Các stack T2 còn lại lên T1
Mỗi stack một plan riêng, theo thứ tự ưu tiên, dùng bảng pack làm ở 3b; mỗi stack mới phải `update`/`add` được như 4b.
- 5a — AWS (ECS Fargate) + Terraform (kèm Terraform skeleton chuyển từ giai đoạn 3). Plan chi tiết: [`plan-phase-5a.md`](plan-phase-5a.md) (đã duyệt 2026-12-12 theo đề xuất, ≈7,5 ngày).
- 5b — Spring Boot (Java, Maven, JPA + Flyway). Plan chi tiết: [`plan-phase-5b.md`](plan-phase-5b.md) (đã duyệt 2026-12-12 theo đề xuất, ≈6,5 ngày).
- 5c — Go (Gin, GORM + goose). Plan chi tiết: [`plan-phase-5c.md`](plan-phase-5c.md) (đã duyệt 2026-12-12 theo đề xuất, ≈5,5 ngày). Đã phát hành `0.13.0` 2026-12-12 (chưa chạy eval A6 mới, job `upgrade` với dự án Go, `adopt` thật).

### Giai đoạn 6 — Mở rộng (khi cần)
- Statusline hiện bước hiện tại + model gợi ý.
- Điều phối nhiều agent song song (worktree, phân vùng cổng/DB), skill `incident`/`postmortem`, số liệu (thời gian/task, tỉ lệ bug quay lại), hỗ trợ sâu hơn cho Codex/Cursor qua `AGENTS.md`.
- `add` cho các module chưa có stack pack (auth, cache, queue…) và deploy cho dự án `adopt`.
- Tag `v1.0` khi pilot (A7) thành công.

## 8. Quy ước viết skill (áp dụng cho mọi skill mới)

- Frontmatter: `name` kebab-case, `description` nói rõ **khi nào dùng** và cụm từ người dùng hay nói (đây là thứ quyết định trigger).
- Thân: mục tiêu → bước làm → cổng duyệt → artifact đầu ra → điều kiện dừng → **Kết thúc: khối "Bước tiếp theo"** (mục 6b). Không lặp lại nội dung skill khác, chỉ tham chiếu.
- Sub-agent: giới hạn `tools` tối thiểu, ghi rõ read-only nếu chỉ review, giới hạn độ dài báo cáo trả về.
- Mỗi skill mới phải có ≥3 prompt trong `evals/` (1 nên trigger, 1 không nên trigger, 1 ca biên).

## 8b. Chiến lược kiểm thử

Có hai phạm vi tách biệt: **(A)** test chính repo `cc-ai-stack`, và **(B)** khung test được cài sẵn vào dự án sinh ra.

### A. Test repo `cc-ai-stack`

| Lớp | Phạm vi | Công cụ | Chạy khi | Tiêu chí đạt |
|---|---|---|---|---|
| A1. Unit CLI | Engine câu hỏi có điều kiện (hàm thuần: câu trả lời → câu hỏi kế tiếp / lựa chọn hiển thị); schema manifest (hợp lệ, thiếu trường, giá trị lạ, `auto`); render template (snapshot, cả vi và en); parity key i18n vi/en; tính nhất quán `catalog.ts` (mọi lựa chọn có nhãn 2 ngôn ngữ, có mức T1/T2/T3, lựa chọn phụ thuộc trỏ tới id tồn tại) | Vitest | Mỗi PR | 100% pass, coverage `cli/` ≥ 80% (lines + branches) |
| A2. Integration CLI | Chạy binary thật: `init --preset <p> --yes` vào thư mục tạm → kiểm tra cây file, `project.yaml`, `CLAUDE.md`/`AGENTS.md`, `.claude/`; chạy lại `init` trên thư mục đã có (không ghi đè khi chưa xác nhận); `doctor` khi thiếu công cụ (giả lập `PATH`); `--lang`; cờ sai → thông báo lỗi rõ. Không gọi mạng, không gọi AI | Vitest + execa | Mỗi PR | 100% pass |
| A2b. `adopt` / `detect` / `remove` | Repo fixture trong `cli/test/fixtures/repos/` (NestJS + Next monorepo; Express JS không test; FastAPI; repo đã có `CLAUDE.md` + `.claude/settings.json` + `.cursorrules`; repo stack lạ): `detect` khớp manifest "golden"; `adopt` **không đổi byte nào** ngoài khối đánh dấu và file mới; chạy `adopt` 2 lần = không có diff (idempotent); `adopt` rồi `remove` → `git diff` rỗng (round-trip); working tree bẩn → dừng; `--dry-run` không ghi file | Vitest + execa | Mỗi PR | 100% pass; mỗi fixture có ≥1 golden |
| A3. Cấu trúc plugin/skill | Frontmatter, độ dài `SKILL.md`, link `references/`, `plugin.json`/`marketplace.json` hợp lệ, không có secret | `scripts/validate.sh`, `claude plugin validate`, gitleaks | Mỗi PR | Không lỗi |
| A4. Hook | Đưa JSON tool-call giả vào script hook: lệnh nguy hiểm (`rm -rf /`, `git push --force` lên nhánh chính, ghi `.env*`) bị chặn; lệnh thường đi qua | Vitest (hoặc bats nếu hook viết bằng shell) | Mỗi PR | 100% pass, mỗi luật chặn có ≥1 case chặn và ≥1 case cho qua |
| A5. Scaffold E2E (T1) | Với mỗi preset T1 (`nest-next-pg`, `nest-react-pg`): sinh dự án → `pnpm install` → lint → unit → build → `docker compose up` → healthcheck API → Playwright smoke trên FE → `docker compose down -v` | GitHub Actions, matrix theo preset | **Hằng đêm**, trước release, và trên PR có sửa `plugins/stacks/**` hoặc `templates/**` | Mọi bước xanh; fail → tự mở issue kèm log |
| A6. Eval hành vi skill | Chạy `claude -p` trên repo fixture: skill đúng được gọi / không gọi nhầm; artifact đúng chỗ (`docs/plan-*.md`, ADR…); **không sửa code trước khi được duyệt**; dừng đúng cổng duyệt | `claude plugin eval` (prompts trong `evals/`), chấm bằng script + LLM-judge | Chạy tay khi sửa skill, và trước mỗi release (tốn token nên không chạy mỗi PR) | ≥ 90% case đạt; không case nào vi phạm cổng duyệt |
| A7. Pilot thực tế | Một dự án thật từ repo trống → deploy đầu tiên bằng preset T1 | Thủ công | Trước `v1.0` | Không phải sửa tay skill giữa chừng; mọi lỗi gặp được chuyển thành test A1–A6 |

**Mức T2/T3 chỉ được test tới A1–A2** (manifest, câu hỏi, template). Muốn lên T1 phải có job A5 xanh liên tục ≥ 1 tuần.

**Áp dụng quy tắc test 3 round** (theo `~/.claude/CLAUDE.md`) khi hoàn thành mỗi giai đoạn:

| Round | Với repo này |
|---|---|
| 1 — Unit | A1–A4 |
| 2 — Claude in Chrome | Trên dự án T1 vừa sinh: mở FE, đi luồng cơ bản, xem console/network |
| 3 — Playwright MCP | Trên dự án T1 vừa sinh: test sâu hơn (form, lỗi API, responsive) |

Bug tìm được ở round 2–3 → viết test tái hiện vào A5 (Playwright smoke của template) hoặc A1–A2, fix, chạy lại.

**Fixture cho test:** `cli/test/fixtures/` (manifest mẫu hợp lệ/không hợp lệ), `evals/fixtures/` (repo nhỏ để chạy eval skill: một repo trống, một repo NestJS có sẵn bug đã biết).

### B. Khung test cài sẵn trong dự án sinh ra (stack T1)

| Phần | Cài sẵn |
|---|---|
| Backend NestJS | Jest unit; e2e API bằng Supertest trên **DB test riêng** (service `db-test` trong compose hoặc Testcontainers), Prisma `migrate reset` + seed trước khi chạy; không bao giờ trỏ tới DB dev |
| Frontend Next.js / React + Vite | Vitest + Testing Library; Playwright với `webServer` tự bật app, 1 smoke test sẵn (mở trang chủ, đăng nhập nếu có auth) |
| Coverage | Ngưỡng lấy từ `workflow.coverage` trong manifest (mặc định 80%), dưới ngưỡng thì CI fail |
| CI (GitHub Actions) | lint → unit → build → e2e (có Postgres service), chạy mỗi PR; upload báo cáo Playwright khi fail |
| `CLAUDE.md` — Hồ sơ dự án | Điền sẵn lệnh test, lệnh coverage, cách dựng DB test → `dev-project-setup` không phải đoán |
| `.claude/test-checklist.md` | File khởi đầu rỗng có khuôn; `dev-bugfix` ghi thêm loại case bị bỏ sót |

Vòng test cho từng task trong dự án đi theo các skill đã có: `dev-test-matrix` (liệt kê case, người dùng duyệt) → `dev-implement` (test trước, implement tới khi pass, test thăm dò trình duyệt, bug thành test) → `dev-review` (subagent `independent-reviewer` tìm case thiếu, test giả) → `dev-bugfix` (test tái hiện trước khi sửa).

### Báo cáo kết quả

Khi hoàn thành mỗi giai đoạn, ghi vào mục 11: số test theo từng lớp A1–A6, tỉ lệ pass (%), coverage `cli/` (%), kết quả job A5 gần nhất, và **phần chưa được test**.

## 9. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Quá nhiều skill → tốn context, trigger nhầm | Gộp skill, kiểm tra trigger bằng eval, tắt plugin không dùng theo dự án |
| Template/scaffold lỗi thời | Dùng generator chính chủ, overlay mỏng, ghim version trong stack pack, CI chạy thử scaffold định kỳ |
| Lệch giữa bản trong repo và `~/.claude` | Chỉ cài qua plugin/symlink, không sửa trực tiếp ở `~/.claude` |
| Đưa thông tin nhạy cảm lên GitHub | Repo private ban đầu, `validate.sh` quét secret (ví dụ gitleaks), không commit `settings.local.json` |
| `adopt` làm hỏng/ghi đè cấu hình của dự án có sẵn | Chỉ ghép khối đánh dấu, dry-run + diff, nhánh riêng, `managed.json` + `remove`, test round-trip A2b |
| Nhận diện stack sai | Mỗi trường có bằng chứng + độ tin cậy, trường tin cậy thấp luôn hỏi lại; lỗi nhận diện từ pilot thành fixture mới |
| Tính năng plugin của Claude Code thay đổi | Giữ `install.sh` làm đường lui, theo dõi CHANGELOG của Claude Code |

## 10. Câu hỏi cần bạn quyết định

**Đã chốt (2026-12-08) — mọi câu hỏi đã có quyết định:**

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | Stack pack đầu tiên | TypeScript: NestJS + Next.js / React + Vite + PostgreSQL/Prisma |
| 2 | Danh sách lựa chọn | Mở rộng theo các ngôn ngữ/framework/infra thịnh hành (bảng 4b), chia mức T1/T2/T3 |
| 3 | Tên gói | `cc-ai-stack` (+ alias `create-cc-ai-stack`); tên repo cùng tên |
| 4 | Public/private | Public |
| 5 | Ngôn ngữ | Song ngữ vi/en: CLI, README, template; skill viết một bản tiếng Anh + trigger tiếng Việt |
| 6 | License | MIT |
| 7 | Infra T1 | VPS + Docker Compose + GitHub Actions |
| 8 | Tài khoản publish | Tài khoản GitHub và npm của người dùng; người dùng tự chạy `gh auth login` và `npm login` khi tới bước push/publish |
| 9 | Tích hợp dự án có sẵn (mục 4c) | Duyệt: lệnh `adopt`/`detect`/`remove`, 3 mức L0–L2, giai đoạn 1b |
| 10 | Gợi ý bước tiếp theo (mục 6b) | Duyệt: khối "Bước tiếp theo" ở cuối mỗi skill, `/cc:next`, hook `SessionStart`; plugin gộp thành `cc`, tên skill rút gọn |

**Còn mở:** không.

## 11. Kết quả triển khai

### Giai đoạn 0 (2026-12-08) — hoàn thành

| Bước | Trạng thái |
|---|---|
| 1. `git init`, `.gitignore`, LICENSE, CHANGELOG | Xong |
| 2. Chuyển 8 skill `dev-*` + `independent-reviewer`, dịch tiếng Anh, trigger tiếng Việt | Xong |
| 3. Skill `next` + `transitions.md`, mục "Wrap up" | Xong |
| 4. `plugin.json`, `marketplace.json`, `validate.sh`, CI | Xong, CI xanh |
| 5. Repo GitHub public + publish `cc-ai-stack@0.0.1` | Repo `kiemtn-98/cc-ai-stack` đã push; `cc-ai-stack@0.0.1` đã publish (tài khoản npm `kiemtn`) |
| 6. Gỡ bản cũ ở `~/.claude`, cài qua plugin, sửa `~/.claude/CLAUDE.md` | Xong; bản cũ lưu ở `~/.claude/backups/pre-cc-plugin-2026-12-08/` |

**Kiểm thử:**

- Unit validator: 10/10 pass (100%). Chưa đo coverage (chưa có `cli/` để áp ngưỡng 80%).
- `claude plugin validate --strict`: pass (1 cảnh báo của plugin directory: chưa có icon, không chặn).
- Trigger (A6 thủ công, `claude -p`, model sonnet, chỉ tool `Skill`): 8/8 đúng (7 prompt nên trigger, 1 không nên).
- CI trên GitHub: xanh (unit test, `validate`, gitleaks).
- Sau khi cài từ GitHub: 3/3 prompt gọi đúng skill `cc:*`; chi phí thường trực của plugin khoảng 1.445 token/phiên (ước tính của `claude plugin details`).
- **Chưa test:** hành vi đầy đủ của skill (khối "Bước tiếp theo", cổng duyệt); round 2–3 (trình duyệt) không áp dụng vì giai đoạn này chưa có giao diện web.

**Lưu ý vận hành:** publish npm cần bật 2FA và xác nhận trên trình duyệt, chạy trong terminal riêng; luôn dùng registry `https`. sửa skill trong repo → push → tăng `version` trong `plugin.json` → `claude plugin update cc@cc-ai-stack`. CI còn cảnh báo `actions/checkout@v4`, `setup-node@v4` dùng Node 20 đã deprecated. skill project-level chưa có (`kickoff`, `onboard`…) được đánh dấu _planned_ trong `transitions.md` để `/cc:next` không gợi ý lệnh không tồn tại; khi thêm skill nào thì chuyển dòng tương ứng lên bảng chính.

### Giai đoạn 1 → 3d — kết quả ghi ở plan từng giai đoạn

Xem mục "Kết quả triển khai" trong `plan-phase-1.md`, `1b`, `2`, `3`, `3b`, `3c`, `3d`.

### Giai đoạn 4a (2026-12-11) — hoàn thành

- Đã làm: workflow `release.yml` với trusted publishing (OIDC) và provenance, gói `create-cc-ai-stack`, `scripts/release-check.mjs`, `docs/releasing.md`. Thử bằng `0.10.0-rc.0` trên `next`.
- Người dùng xác nhận đã tắt publish bằng token và thu hồi token cũ (không kiểm được từ repo).
- Test ở M1: CLI 678/678 (97,89% line), script release 22/22 (77,25% line), hook 267/267. Chi tiết: [`plan-phase-4a.md`](plan-phase-4a.md) mục 11.
- Vận hành: mỗi lần phát hành, người dùng phê duyệt job `publish` (environment `npm`); tăng version xong phải chạy `pnpm install`.

### Giai đoạn 4b (2026-12-11) — hoàn thành

- Đã làm: lệnh `update` và `add <module>`, skill và eval liên quan (M1–M4). Phát hành CLI, `create-cc-ai-stack` và plugin `cc` `0.10.0` (`latest`).
- Test: CLI 868/868 (100%), coverage 96,98% statements, 92,72% branches, 98,58% lines.
- Vận hành: dự án đã tạo chạy `npx cc-ai-stack@latest update --dry-run` trên working tree sạch; cập nhật plugin bằng `claude plugin update cc@cc-ai-stack`.
- Còn mở: một số eval yếu của `dev-project-setup`, `dev-workflow`, `next` chưa đạt mục tiêu ≥ 90%; chưa thử `add` với FastAPI bằng toolchain thật và Windows `core.autocrlf=true`. Chi tiết: [`plan-phase-4b.md`](plan-phase-4b.md) mục 11.

### Việc còn mở từ các giai đoạn trước

- 3b: chưa deploy lên VPS thật.
- 3c: chưa build thử trên EAS.
- 5a: chưa chạy trên AWS thật (theo `docs/aws-sandbox-checklist.md`).


# Plan: Giai đoạn 3b — FastAPI lên T1, Sentry, deploy VPS thật

- **Trạng thái:** Đã phát hành 2026-12-10 (CLI 0.7.0, cc 0.7.0). Còn mở: deploy trên VPS thật
- **Ngày tạo:** 2026-12-10
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 4b bảng mức hỗ trợ, mục 7 giai đoạn 3 ý 3)
- **Plan trước:** [`plan-phase-3.md`](plan-phase-3.md) (CLI 0.6.0, cc 0.6.1, cc-quality 0.1.0), quyết định 10.7 và 10.8
- **Cỡ task:** L, chia 5 mốc, mỗi mốc một PR. Chạm deploy nên mọi mốc M3, M5 phải qua review độc lập.

## 1. Mục tiêu

Plan tổng xếp thứ tự nâng T2 lên T1: FastAPI, Expo, Vue/Nuxt, AWS + Terraform, Spring Boot, Go. Mỗi stack cần overlay, preset, CI e2e hằng đêm và pipeline deploy, nên làm hết trong một giai đoạn là quá rộng. **Phạm vi 3b** (quyết định 10.1):

1. **Tách `planScaffold` thành bảng pack theo backend/frontend**, để thêm stack sau này chỉ là thêm dữ liệu và overlay, không sửa logic.
2. **FastAPI lên T1**: preset `fastapi-next-pg` (FastAPI + Vite vẫn là T1 khi chọn qua `init`, không có preset riêng, quyết định 10.2), backend Python trong monorepo pnpm + Turborepo, PostgreSQL qua SQLAlchemy 2 + Alembic, test pytest. Deploy `vps-compose` chạy được như stack NestJS.
3. **Sentry tối thiểu** (nợ từ quyết định 10.8 của phase 3): SDK ở api (NestJS, FastAPI) và web (Next.js, Vite), `SENTRY_DSN` rỗng thì tắt.
4. **Deploy thật lên VPS** (nợ từ mục 1.3 của phase 3), chạy cho cả preset NestJS và FastAPI.

Expo, Vue/Nuxt, AWS + Terraform, Spring Boot, Go chuyển sang các giai đoạn sau, mỗi giai đoạn một stack, dùng lại bảng pack ở ý 1.

Luồng người dùng sau 3b:

```bash
npx cc-ai-stack init my-app --preset fastapi-next-pg
cd my-app && claude "/cc:kickoff"     # PRD → ADR → infra → scaffold
pnpm install && pnpm lint && pnpm typecheck && pnpm test && pnpm build   # lệnh gốc giống preset NestJS
pnpm db:up && pnpm test:e2e && pnpm e2e
```

**Xong khi:**

1. `init` hiện FastAPI, SQLAlchemy, pytest với nhãn ★ (T1); `scaffold` không còn báo `unsupported` cho tổ hợp FastAPI + Next.js/Vite + PostgreSQL + SQLAlchemy.
2. `scaffold-e2e` hằng đêm xanh cho 3 preset (`nest-next-pg`, `nest-react-pg`, `fastapi-next-pg`): lint, typecheck, test, build, `test:e2e`, Playwright, compose up, healthcheck qua web.
3. Job A5b (VPS giả) xanh cho cả `nest-next-pg` và `fastapi-next-pg`: deploy, deploy lần 2, rollback; migrate chạy bằng Alembic với FastAPI.
4. Khi `observability: sentry`: dự án sinh ra build được, không gửi gì khi DSN rỗng, gửi được một lỗi thử khi có DSN (kiểm bằng unit test với transport giả, không cần tài khoản Sentry thật).
5. Một lần deploy thật lên VPS từ GitHub Actions cho mỗi backend (hoặc ghi rõ "chưa test trên VPS thật" nếu chưa có VPS, như quyết định 10.2 của phase 3).
6. Unit test `cli/` 100% pass, coverage giữ quanh 97% lines / 90% branches; README hai bản, CHANGELOG, mục 11 đúng thực tế; phát hành CLI `0.7.0` và plugin `cc` `0.7.0`.

**Ngoài phạm vi:** Expo, Vue/Nuxt, AWS + Terraform, Spring Boot, Go; Django; tổ hợp FastAPI với ORM khác SQLAlchemy (SQLModel giữ T2); OpenTelemetry/Grafana; 4 case eval bị judge chấm fail và kiểm hook trên Windows/macOS (việc nhỏ riêng, không chặn 3b).

## 2. Hiện trạng (đã khảo sát 2026-12-10)

| Thành phần | Hiện có | Phải đổi |
|---|---|---|
| `cli/src/scaffold/plan.ts` (112 dòng) | Danh sách `required` cứng: `language = typescript`, `backend = nestjs`, `orm = prisma`, `unit = jest`, `lint = eslint-prettier`. Bước generator cứng (`@nestjs/cli new`, `create-next-app`/`create-vite`). Thứ tự pack cứng | Bảng `BACKENDS` / `WEBS` (mục 3.1) |
| `cli/src/scaffold/overlay.ts` | Pack = xoá file, chép overlay có placeholder `__X__`, patch `package.json` | Giữ nguyên. Python không cần patch `pyproject.toml`: overlay ghi trọn file vì FastAPI không có generator |
| Stack pack | `monorepo-turbo`, `ts-nestjs`, `pg-prisma`, `ts-nextjs`, `ts-react-vite`, `web-common`, `infra-vps-compose`, `deploy-vps-compose`, `ci-github`, `deploy-github-vps` | Thêm `py-fastapi`, `pg-sqlalchemy`; `infra-vps-compose` và `deploy-vps-compose` đang gắn với Prisma/Node (xem dưới) |
| `infra-vps-compose/overlay` | `apps/api/Dockerfile` là Dockerfile Node; compose dev đúng cho mọi backend (cổng 3001, `/api/health`) | Dockerfile api chuyển vào pack backend |
| `deploy-vps-compose` | `docker-compose.prod.yml` service `migrate` chạy `node_modules/.bin/prisma migrate deploy`; đã truyền `SENTRY_DSN` | Lệnh migrate thành placeholder `__MIGRATE_COMMAND__` |
| `ci-github/.../ci.yml` | Chỉ setup pnpm + Node | Thêm bước setup `uv` + Python khi backend là Python (placeholder khối) |
| Catalog | `fastapi`, `drizzle`, `expo`, `vue-vite`, `nuxt`, `aws-*`, `otel-grafana` là T2; `sentry` đã T1 nhưng chưa sinh gì; `sqlalchemy`, `pytest` là T3 | `fastapi`, `sqlalchemy`, `pytest` lên T1 |
| Manifest | Một trường `language`, một `workflow.unit`, một `workflow.lint` | Không đổi schema (giữ `schemaVersion: 1`): `language: python`, `unit: pytest` mô tả backend; frontend luôn TS + Vitest; lint Python cố định là Ruff (quyết định 10.3) |
| `detect` | Đã nhận `fastapi` (rules.ts:47), `sentry-sdk` | Thêm `sqlalchemy`, `alembic`, `pytest`, `uv.lock` nếu thiếu (kiểm ở M2) |
| `doctor` | Kiểm Node, pnpm, git, Docker | Kiểm `uv` khi backend là Python |
| Contract API mẫu | Web gọi `/api/items` (GET, POST `{title}`), `/api/health` trả `{status:'ok', database:'up'}`; e2e Nest mong đợi 201 khi tạo, **400** khi dữ liệu sai, `title` được trim, tối đa 200 ký tự | FastAPI mặc định trả **422**, phải đổi thành 400 để `web-common` và Playwright dùng chung |
| Skill | `scaffold` (T1 chỉ TS), `dev-project-setup/references/stacks.md`, `infra/references/vps-compose.md`, template `CLAUDE.md` Hồ sơ dự án | Thêm phần Python/FastAPI |
| CI repo | `scaffold-e2e.yml` matrix 2 preset + job `deploy` (A5b) 1 preset | Matrix thêm preset FastAPI; job `deploy` thành matrix 2 backend |

**Mức độ ảnh hưởng:**

- Chạm code cũ: `plan.ts` (refactor), `deploy-vps-compose`, `ci-github`, `infra-vps-compose`, `ts-nestjs` (Sentry hook file), `ts-nextjs`, `ts-react-vite`, catalog, preset, `doctor`. Snapshot `init`/`scaffold` của preset NestJS sẽ đổi có chủ đích (Dockerfile chuyển pack, file `instrument`); phải soát diff snapshot từng dòng.
- **Rủi ro lớn nhất vẫn là pipeline deploy** sinh cho dự án người dùng: đổi lệnh migrate sai là hỏng dữ liệu production. Giữ các nguyên tắc của phase 3: backup trước migrate, không `down -v`, A5b chạy mỗi PR chạm pack deploy.
- Không migration cho CLI, manifest không đổi phiên bản. Dự án đã sinh bằng 0.6.0 không bị ảnh hưởng (chưa có lệnh `update`).

## 3. Quyết định thiết kế

### 3.1 Bảng pack trong `planScaffold`

```ts
type BackendPack = {
  id: 'nestjs' | 'fastapi';
  language: 'typescript' | 'python';
  orm: string;              // 'prisma' | 'sqlalchemy'
  unit: string;             // 'jest' | 'pytest'
  steps: Step[];            // generator chính chủ; FastAPI: []
  packs: string[];          // ['ts-nestjs', 'pg-prisma'] | ['py-fastapi', 'pg-sqlalchemy']
  values: { MIGRATE_COMMAND: string; CI_BACKEND_SETUP: string };
  sentryPack: string;       // 'sentry-nestjs' | 'sentry-fastapi'
};
```

- `required` tính từ backend được chọn: `language`, `data.orm`, `workflow.unit` phải khớp với backend đó; các trường chung (monorepo, turborepo, pnpm, postgres, rest, playwright) giữ như cũ. `workflow.lint` chỉ áp cho frontend.
- Thứ tự pack: `monorepo-turbo` → pack backend → pack frontend → `web-common` → `infra-vps-compose` → (`sentry-*` khi bật) → deploy/CI như cũ.
- Bảng nằm trong `cli/src/scaffold/stacks.ts`, `plan.ts` chỉ còn logic chung. Test: mọi tổ hợp backend × frontend sinh ra đúng danh sách pack và bước (C-PL-*).

### 3.2 Pack `py-fastapi` + `pg-sqlalchemy`

Cấu trúc `apps/api` (overlay ghi trọn, không có generator):

```
apps/api/
  package.json            # scripts gọi uv, để turbo chạy được: dev, lint, typecheck, test, test:e2e, build
  pyproject.toml          # Python 3.13, phiên bản pin chính xác, cấu hình ruff, mypy, pytest, coverage ≥ 80
  uv.lock                 # sinh bằng bước `uv lock` trong scaffold
  Dockerfile              # multi-stage, uv, user không phải root
  alembic.ini, migrations/ (revision 0001 tạo bảng items giống migration Prisma)
  src/app/main.py, config.py (pydantic-settings), db.py, health.py, items.py, errors.py
  tests/unit/*, tests/e2e/* (e2e dùng db-test như Nest)
```

- Script trong `apps/api/package.json`: `dev = uv run fastapi dev src/app/main.py --port 3001`, `lint = uv run ruff check . && uv run ruff format --check .`, `typecheck = uv run mypy src`, `test = uv run pytest tests/unit --cov`, `test:e2e = uv run pytest tests/e2e`, `build = uv sync --locked` (Python không có bước build; giữ tên để `pnpm build` ở gốc không đổi), `db:migrate = uv run alembic upgrade head`.
- Driver: SQLAlchemy 2 đồng bộ + `psycopg` 3 (đơn giản, đủ cho app mẫu; async ghi vào ADR mẫu như hướng nâng cấp).
- Contract giống NestJS (C-API-*): `/api/health` → `{status:'ok', database:'up'}`; POST `/api/items` → 201; `title` trim, rỗng hoặc > 200 ký tự → **400** (handler cho `RequestValidationError`); OpenAPI ở `/api/docs`.
- Bước scaffold: `uv lock` chạy trong `apps/api` (cần mạng, như các generator npx). `versions.json` thêm phiên bản `uv` tối thiểu; phiên bản thư viện Python pin trong `pyproject.toml`.
- `doctor`: khi `backend.framework = fastapi` thì kiểm `uv` (≥ phiên bản pin), báo cách cài nếu thiếu. Python do `uv` tự tải, không bắt người dùng cài.

### 3.3 Deploy và CI

- `deploy-vps-compose/docker-compose.prod.yml`: `command` của `migrate` lấy từ `__MIGRATE_COMMAND__` (Nest: `['node_modules/.bin/prisma','migrate','deploy']`, FastAPI: `['alembic','upgrade','head']`). `deploy.sh`, `backup.sh`, `rollback.sh` không đổi (không phụ thuộc backend).
- `infra-vps-compose`: bỏ `apps/api/Dockerfile` khỏi pack chung, chuyển vào `ts-nestjs` và `py-fastapi`.
- `ci-github/ci.yml`: thêm khối `__CI_BACKEND_SETUP__` (rỗng với Nest; với FastAPI là `astral-sh/setup-uv` pin theo SHA/tag và cache). Lệnh test giữ nguyên vì đều qua `pnpm`.
- `scaffold-e2e.yml`: matrix preset thêm `fastapi-next-pg`; job `deploy` thành matrix `[nest-next-pg, fastapi-next-pg]`; `paths` thêm các pack mới.

### 3.4 Sentry (khi `infra.observability: sentry`)

Mẫu "file móc": pack nền luôn có một file khởi tạo rỗng mà code chính đã import; pack `sentry-*` ghi đè file đó và thêm dependency. Không phải chép lại `main.ts`.

| Điểm | File móc (pack nền) | Pack Sentry |
|---|---|---|
| NestJS | `src/instrument.ts` (rỗng), `main.ts` import đầu tiên | `sentry-nestjs`: `@sentry/nestjs`, `Sentry.init` khi có `SENTRY_DSN` |
| FastAPI | `src/app/observability.py` với `init()` không làm gì | `sentry-fastapi`: `sentry-sdk[fastapi]` |
| Next.js | `src/instrumentation.ts` (Next gọi sẵn) | `sentry-nextjs`: `@sentry/nextjs`, DSN public qua `NEXT_PUBLIC_SENTRY_DSN` |
| Vite | `src/observability.ts`, `main.tsx` import | `sentry-react-vite`: `@sentry/react`, `VITE_SENTRY_DSN` lúc build |

- DSN rỗng thì không gọi `init` (C-SEN-01). Không upload source map ở 3b (cần auth token, ghi vào `infra.md` như bước tuỳ chọn).
- `.env.example`, `_env.prod.example`, `deploy.yml` (build arg cho DSN web) cập nhật; `infra` skill reference thêm mục Sentry.
- `later` thôi báo `infra.observability: sentry`.

### 3.5 Deploy thật lên VPS

- Dùng repo sandbox `cc-ai-stack-sandbox` và VPS người dùng cấp (Ubuntu LTS, 2 GB RAM) như quyết định 10.2 phase 3.
- Chạy theo runbook sinh ra: `nest-next-pg` trước, rồi `fastapi-next-pg` trên cùng VPS (thư mục và cổng riêng, hoặc lần lượt). Kiểm: deploy dev qua `push main`, backup trước migrate, healthcheck qua Caddy TLS, rollback, deploy prod qua Environment có người duyệt.
- Agent không giữ khoá production; mọi bước chạm VPS qua `dev-deploy`, người dùng xác nhận từng cổng.

## 4. Các mốc

| Mốc | Nội dung | Phát hành | Ước lượng |
|---|---|---|---|
| **M1** | Refactor `plan.ts` sang bảng pack (3.1), chuyển Dockerfile api vào `ts-nestjs`, placeholder migrate và CI. Không đổi hành vi: snapshot NestJS chỉ đổi vị trí nguồn, nội dung file sinh ra giống hệt | — | 1 ngày |
| **M2** | Pack `py-fastapi` + `pg-sqlalchemy`, `doctor` kiểm `uv`, catalog T1, preset `fastapi-next-pg`, `detect` bổ sung, `scaffold-e2e` matrix | CLI `0.7.0-rc.1` | 2,5 ngày |
| **M3** | Deploy FastAPI: Dockerfile, migrate Alembic, A5b matrix 2 backend; sửa skill `scaffold`, `dev-project-setup`, `infra`, template Hồ sơ dự án; eval mới (mục 4, "M3 — eval mới"). **Review độc lập** | — | 1,5 ngày |
| **M4** | Sentry (3.4) cho 4 điểm, A1 + build thật trong `scaffold-e2e` với một biến thể bật Sentry | — | 1,5 ngày |
| **M5** | Deploy VPS thật (3.5), README/CHANGELOG/mục 11, phát hành `0.7.0`. **Review độc lập** | CLI + `cc` `0.7.0` | 1 ngày (+ thời gian chờ VPS) |

Tổng ≈ 7,5 ngày.

### M3 — eval mới

- `scaffold-fastapi-preset`: manifest FastAPI → skill chạy `cc-ai-stack scaffold`, không tự viết tay overlay, báo đúng lệnh `pnpm` trong Hồ sơ dự án.
- `dev-project-setup-python-api`: monorepo có `apps/api/pyproject.toml` → Hồ sơ ghi lệnh test qua `pnpm`/`uv`, không đề xuất cài `pip` toàn cục.
- `infra-fastapi-migrate`: `infra.md` ghi bước migrate là Alembic, backup trước migrate.

## 5. Kiểm thử — ma trận case

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-PL-01 | Manifest preset NestJS sau refactor | A1 | Danh sách pack, bước, file sinh ra **giống hệt** 0.6.0 (golden) |
| C-PL-02 | `fastapi` + `nextjs` / `react-vite` | A1 | `unsupported` rỗng, pack đúng thứ tự, không có bước generator api, có bước `uv lock` |
| C-PL-03 | `fastapi` + `language: typescript` hoặc `orm: prisma` hoặc `unit: jest` | A1 | `unsupported` nêu đúng trường lệch |
| C-PL-04 | `fastapi` + `orm: sqlmodel` | A1 | `unsupported` (T2), thông báo gợi ý `sqlalchemy` |
| C-PL-05 | `infra.target` khác `vps-compose` với FastAPI | A1 | Không có pack deploy, `later` báo như NestJS |
| C-PL-06 | Placeholder thiếu giá trị (`__MIGRATE_COMMAND__`) | A1 | Lỗi `Unknown placeholder`, không ghi file dở |
| C-CAT-01 | Catalog: `fastapi`, `sqlalchemy`, `pytest` là T1; Expo, Vue/Nuxt, AWS vẫn T2 | A1 | Nhãn ★ đúng ở vi và en |
| C-CAT-02 | Chọn Python → câu ORM chỉ hiện SQLAlchemy/SQLModel/Django ORM, câu unit mặc định pytest | A1 | Đúng lọc có điều kiện |
| C-DOC-01 | `doctor` với FastAPI khi thiếu `uv` / `uv` cũ / đủ | A1 | Báo lỗi kèm cách cài / cảnh báo phiên bản / OK; NestJS không kiểm `uv` |
| C-DET-01 | `detect` trên repo FastAPI có `pyproject.toml`, `alembic.ini`, `uv.lock` | A1 | `backend.framework: fastapi`, `orm: sqlalchemy`, `unit: pytest` kèm bằng chứng |
| C-API-01 | `GET /api/health` khi DB lên / DB xuống | pytest sinh ra | 200 `{status:'ok',database:'up'}` / 503 |
| C-API-02 | `POST /api/items` với `"  first  "` | pytest e2e | 201, lưu `first` |
| C-API-03 | `title` rỗng, toàn khoảng trắng, thiếu, không phải chuỗi, 201 ký tự | pytest e2e | 400 (không phải 422) |
| C-API-04 | `GET /api/items` sau khi tạo | pytest e2e + Playwright `web-common` | Danh sách có item, web hiển thị |
| C-API-05 | `/api/docs` | pytest | OpenAPI có `/api/items` |
| C-E2E-01 | `scaffold-e2e` preset `fastapi-next-pg` | A5 | lint, typecheck, test (cov ≥ 80), build, test:e2e, e2e, compose up, healthcheck qua web |
| C-E2E-02 | `scaffold-e2e` 2 preset NestJS sau refactor | A5 | Vẫn xanh |
| C-DEP-01 | A5b FastAPI: deploy lần 1 | A5b | Backup chạy, `alembic upgrade head` chạy, healthcheck qua Caddy |
| C-DEP-02 | A5b FastAPI: deploy lần 2 không đổi gì | A5b | Idempotent, migrate không lỗi |
| C-DEP-03 | A5b FastAPI: migrate lỗi (revision hỏng trong fixture) | A5b | Dừng, giữ image cũ chạy, có backup |
| C-DEP-04 | A5b FastAPI: rollback | A5b | Về image trước, health OK |
| C-DEP-05 | A5b NestJS sau đổi placeholder migrate | A5b | Vẫn xanh |
| C-SEN-01 | Sentry bật, DSN rỗng (4 điểm) | A1 + test sinh ra | Không gọi `init`, app chạy bình thường |
| C-SEN-02 | Sentry bật, DSN có, transport giả | test sinh ra | Lỗi thử được gửi một lần, không lộ DSN trong log |
| C-SEN-03 | Sentry tắt | A1 | Không có dependency `@sentry/*`/`sentry-sdk`, file móc rỗng |
| C-SEN-04 | Biến thể FastAPI + Vite + Sentry trong `scaffold-e2e` (manifest dựng trong CI, không phải preset) | A5 | Build và test xanh |
| C-EVAL-01..03 | Eval ở mục 4 "M3 — eval mới" | A6 | Pass, không vượt cổng duyệt |
| C-VPS-01 | Deploy thật `nest-next-pg` và `fastapi-next-pg` | A7 thủ công | Theo runbook, kết quả ghi ở mục 11 |

Round 2 (Claude in Chrome) và round 3 (Playwright MCP) theo `CLAUDE.md`: chạy trên dự án `fastapi-next-pg` sinh ra (local compose và bản deploy VPS): thêm item, dữ liệu sai, reload, `/api/docs`. Bug tìm được → test trong overlay (pytest hoặc Playwright `web-common`) hoặc A1.

## 6. File bị ảnh hưởng

- Mới: `cli/src/scaffold/stacks.ts`; `cli/assets/stacks/{py-fastapi,pg-sqlalchemy,sentry-nestjs,sentry-fastapi,sentry-nextjs,sentry-react-vite}/`; `cli/assets/presets/fastapi-next-pg.yaml`; 3 thư mục eval; fixture migrate hỏng cho A5b.
- Sửa: `cli/src/scaffold/{plan,run}.ts`, `cli/src/presets.ts`, `cli/src/catalog/catalog.ts`, `cli/src/commands/doctor.ts`, `cli/src/detect/rules.ts`; `cli/assets/stacks/{infra-vps-compose,deploy-vps-compose,ci-github,deploy-github-vps,ts-nestjs,ts-nextjs,ts-react-vite}/`; `cli/assets/stacks/versions.json`; `.github/workflows/scaffold-e2e.yml`, `ci/deploy-e2e.sh`; skill `scaffold`, `dev-project-setup/references/stacks.md`, `infra/references/vps-compose.md`; template `CLAUDE.md`/`AGENTS.md` Hồ sơ dự án; README hai bản, CHANGELOG, plan tổng mục 7 và 11.

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Refactor M1 làm đổi ngầm output NestJS | M1 không đổi hành vi, golden test so từng file với 0.6.0 |
| Lệnh migrate sai trong compose prod → mất dữ liệu | Backup trước migrate có sẵn; C-DEP-03 kiểm migrate lỗi; A5b mỗi PR chạm pack deploy; review độc lập M3 |
| `uv`/Python chưa có trên máy người dùng | `doctor` báo trước khi scaffold; `uv` tự quản Python |
| Turborepo cache sai với gói Python (không có `dist/`) | Khai báo `inputs`/`outputs` riêng cho `apps/api` trong `turbo.json` (kiểm ở C-E2E-01, chạy 2 lần liên tiếp) |
| Contract 400/422 lệch làm web và e2e chung hỏng | C-API-03; Playwright `web-common` chạy với cả hai backend |
| SDK Sentry đổi API giữa các bản | Pin phiên bản, build thật trong `scaffold-e2e` (C-SEN-04) |
| Chưa có VPS khi tới M5 | Như phase 3: chỉ A5b, ghi rõ "chưa test trên VPS thật" |
| Thời gian CI hằng đêm tăng (thêm 1 preset + 1 job deploy) | Chạy song song theo matrix; chấp nhận ≈ +10 phút |

**Rollback:** mỗi mốc là một PR, revert được độc lập. Bản `0.6.0` trên npm không đổi; người dùng ghim được phiên bản cũ.

## 8. Lưu ý triển khai / vận hành

- Máy dev và CI chạy `scaffold-e2e` cần `uv` (CI dùng `astral-sh/setup-uv`).
- Dự án FastAPI sinh ra: `.env` trên server không đổi so với NestJS (thêm `SENTRY_DSN` nếu dùng); image api là Python nên kích thước khác, không ảnh hưởng `deploy.sh`.
- Dự án web Vite + Sentry: DSN web được nhúng lúc build, `deploy.yml` truyền build arg từ variable `VITE_SENTRY_DSN` của GitHub Environment.

## 9. Phương án đã cân nhắc, không chọn

| Phương án | Lý do không chọn |
|---|---|
| Làm cả 6 stack trong 3b | Mỗi stack ≈ 3–5 ngày kèm CI và deploy; một giai đoạn quá dài, khó review |
| Repo FastAPI riêng, không đưa vào monorepo pnpm | Mất lệnh gốc chung `pnpm test`, phải làm lại CI/deploy; monorepo đa ngôn ngữ qua script `package.json` đơn giản hơn |
| Poetry thay `uv` | `uv` nhanh hơn, tự quản Python, lockfile chuẩn; Poetry chậm trong CI |
| Async SQLAlchemy + asyncpg | Phức tạp hơn cho app mẫu; ghi trong ADR như hướng nâng cấp |
| Mở rộng `overlay.ts` để patch `pyproject.toml` | Không có generator FastAPI nên không có file để patch; overlay ghi trọn file là đủ |
| Chép lại `main.ts` trong pack Sentry | Hai bản `main.ts` lệch nhau theo thời gian; file móc tránh được |

## 10. Quyết định (đã chốt 2026-12-10)

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | Phạm vi 3b: chỉ FastAPI + Sentry + VPS thật, các stack còn lại sang 3c, 3d…? | **Chỉ FastAPI + Sentry + VPS thật.** Expo, Vue/Nuxt, AWS + Terraform, Spring Boot, Go mỗi stack một giai đoạn sau (3c, 3d…) theo thứ tự plan tổng |
| 2 | Preset FastAPI: chỉ `fastapi-next-pg`, hay thêm `fastapi-react-pg`? | **Chỉ `fastapi-next-pg`** là preset; tổ hợp với Vite vẫn T1 qua `init` hỏi đáp, được kiểm qua biến thể Sentry C-SEN-04 |
| 3 | Lint/format Python | **Ruff** (lint + format), typecheck **mypy**; không thêm lựa chọn vào catalog |
| 4 | Sentry ở 3b hay dời tiếp? | **Làm ở M4** (đã hứa từ 10.8 phase 3); nếu M4 vượt 2 ngày thì tách PR riêng sau phát hành 0.7.0 |
| 5 | VPS cho M5 | **Dùng lại VPS và repo sandbox `cc-ai-stack-sandbox` của phase 3**; xác nhận VPS còn dùng được ở đầu M5 |

**Còn mở:** không.

## 11. Kết quả triển khai

### M1 — bảng pack (2026-12-10, nhánh `feat/phase3b-m1-pack-table`)

**Đã làm:**

- `cli/src/scaffold/stacks.ts` (mới): bảng `BACKENDS` (hiện chỉ `nestjs`) và `WEBS` (`nextjs`, `react-vite`). `plan.ts` không còn tên stack nào, trừ giá trị dự phòng `nestjs`/`nextjs` khi framework chưa hỗ trợ (giữ thông báo `unsupported` như cũ).
- `plan.ts` trả thêm `values` (`MIGRATE_COMMAND`, `CI_BACKEND_SETUP`, `WEB_CONTAINER_PORT`), `run.ts` dùng lại.
- `apps/api/Dockerfile` chuyển từ `infra-vps-compose` sang `ts-nestjs` (nội dung giữ nguyên).
- `docker-compose.prod.yml` dùng `__MIGRATE_COMMAND__`, `ci.yml` dùng `__CI_BACKEND_SETUP__`.

**Lệch so với mục 3.1:** `BackendPack` dùng `generators` (tên + tham số, `plan.ts` ghim phiên bản) thay cho `steps`; chưa có `id` (là khoá của bảng) và `sentryPack` (thêm ở M4). M2 cần thêm loại bước cho `uv lock`.

**Kiểm thử:**

- 534/534 test pass (100%, 28 file). Coverage `cli/`: lines 97,64%, branches 90,41%; `src/scaffold` lines 98,93%, branches 93,5%.
- `typecheck`, `lint` sạch; `scripts/validate.sh`: structure OK, bỏ qua bước cần `claude` và `gitleaks` (không có trên PATH của shell chạy test).
- C-PL-01: golden test `test/unit/scaffold-golden.test.ts` chụp snapshot **trên code trước refactor** (preset `nest-next-pg`, `nest-react-pg`, và `nest-next-pg` không có deploy target), sau refactor khớp: cùng pack, bước và hash từng file. **Pass.**
- C-PL-06: thiếu `MIGRATE_COMMAND` hoặc `CI_BACKEND_SETUP` → `Unknown placeholder`, không ghi file nào. **Pass.**
- C-PL-02..05 thuộc M2 (cần FastAPI).
- Sau merge (PR #25): CI xanh, gồm `scaffold-e2e` 2 preset NestJS (C-E2E-02) và A5b (C-DEP-05).

**Chưa kiểm:**

- Golden test dùng generator giả; chưa chạy `scaffold` với generator thật, build Docker hay A5b ở máy local. `scaffold-e2e` chạy trên PR (khớp `paths`) sẽ kiểm C-E2E-02 và C-DEP-05.
- Không chạy round 2/3 trên trình duyệt: M1 không đổi file nào trong dự án sinh ra.

**Vận hành:** không có biến `.env`, config hay migration mới.

**Review độc lập:** không có lỗi chặn merge. Một ghi chú cho M2: giá trị `CI_BACKEND_SETUP` phải bắt đầu bằng `\n      - ` (đúng thụt lề của `steps`), và cần test parse `ci.yml` sinh ra thành YAML.

**Ghi chú cho M3:** `docker-compose.prod.yml` còn `command: ['node', 'dist/main']` và healthcheck dùng `wget` (image Python slim không có sẵn) — phải xử lý khi thêm FastAPI.

### M2 — FastAPI (2026-12-10, nhánh `feat/phase3b-m2-fastapi`)

**Đã làm:**

- Pack `py-fastapi` + `pg-sqlalchemy`, preset `fastapi-next-pg`, bảng `BACKENDS` thêm `fastapi`.
- Bước hậu xử lý `postSteps` (`uv lock`) chạy sau khi chép overlay; `scaffold` báo lỗi trước khi chạy generator nếu thiếu `uv`.
- `doctor` kiểm `uv` (thiếu: lỗi; cũ: cảnh báo). Catalog T1: Python, FastAPI, SQLAlchemy, pytest.
- Placeholder mới `API_COMMAND` (lệnh chạy api trong compose prod), `PRETTIER_IGNORES`. `versions.json` thêm `uv` 0.13.13.
- Thông báo `unsupported` ghi kèm giá trị đã kiểm thử. `scaffold-e2e` thêm preset FastAPI. README hai bản, CHANGELOG, phiên bản `0.7.0-rc.1` (**chưa publish**).

**Lệch so với plan:**

- Nâng cả `language: python` lên T1 (nếu giữ T3, bản tóm tắt báo preset FastAPI là chưa hỗ trợ).
- Dockerfile FastAPI làm ở M2 (C-E2E-01 cần `compose up`); image `python:3.13-alpine` nên healthcheck `wget` dùng lại được.
- `dev` dùng `uvicorn --reload` thay cho `fastapi dev`; `start:prod` là `src/serve.py` (đọc `PORT`).
- Test viết sau phần code, không theo thứ tự test trước; lỗi tìm khi thử dự án thật thì có test đỏ trước khi sửa (trừ hai lỗi lint/mypy và lỗi migration do chính các lệnh đó phát hiện).
- Sửa 3 test cũ có chủ đích: ví dụ "stack chưa hỗ trợ" đổi `fastapi` → `fastify`, danh sách preset thêm `fastapi-next-pg`, regex `--version` nhận pre-release.

**Lỗi tìm được khi chạy dự án thật và đã sửa:** ruff (dòng quá dài, format), mypy (một module hai tên), migration (`TIMESTAMP(precision=)` phải dùng kiểu của dialect Postgres), `createdAt` thiếu múi giờ, OpenAPI ghi 422 thay vì 400, title chứa NUL trả 500.

**Kiểm thử:**

- `cli/`: 561/561 test pass (100%, 29 file). Coverage lines 97,86%, branches 91,12%. `typecheck`, `lint` sạch; `validate.sh` structure OK (bỏ qua `claude`, `gitleaks`).
- Dự án sinh thật (`fastapi-next-pg`): lint, typecheck, test (pytest 16/16 ở thư mục unit và 4/4 ở e2e, coverage api 100%; Vitest 5/5), build, `test:e2e`, Playwright 3/3 (local và qua Docker Compose). Turbo cache chạy lần hai: FULL TURBO.
- Round 2 (Claude in Chrome): thêm item có ký tự đặc biệt không bị render thành HTML, dữ liệu sai → 400. Round 3 (Playwright MCP): bàn phím, reload, màn 360px không tràn, dữ liệu sai → 400, `/api/docs`, console không lỗi; DB tắt → `/api/health` 503 rồi hồi phục.
- C-PL-02..05, C-CAT-01/02, C-DOC-01, C-DET-01, C-API-01..05: **pass**. C-E2E-01: pass ở local, và pass trên CI của PR #26 (cùng A5b NestJS).

**Review độc lập:** 5 phát hiện, đã sửa hết: model `title` là VARCHAR trong khi migration là TEXT (thêm e2e so model với migration); `scaffold` nay từ chối `uv` cũ hơn bản ghim; `.dockerignore` của FastAPI loại cache Python; test `uv` không còn rò trạng thái; `scaffold-e2e` chạy khi đổi `doctor.ts`.

**Chưa kiểm:** `docker-compose.prod.yml`, `deploy.yml`, A5b của FastAPI (M3); `ci.yml` sinh ra chưa chạy trên GitHub Actions; tổ hợp FastAPI + Vite chỉ kiểm ở unit test; Windows/macOS.

**Vận hành:**

- Dự án FastAPI cần `uv` ≥ 0.13.13; `.env` không có biến mới.
- Publish bản rc phải dùng `npm publish --tag next` để `latest` vẫn là 0.6.0.
- Đổi phiên bản `uv`: sửa cả `versions.json` và `scaffold-e2e.yml`.
- Docker Compose cũ (2.3.3 trên máy dev) không tự tạo lại container sau `--build`; cần `--force-recreate`.

**Còn lại:**

- M3: skill `scaffold`, `dev-project-setup`, `infra`, template Hồ sơ dự án vẫn chỉ nói về TypeScript.
- Cần kiểm: pack NestJS có thể cũng trả 500 với title chứa NUL (chưa thử).

### M3 — deploy FastAPI (2026-12-10, nhánh `feat/phase3b-m3-fastapi-deploy`)

**Đã làm:**

- `ci/deploy-e2e.sh` chạy cho cả hai backend: kiểm backup và migration đã áp dụng ở lần deploy đầu; thêm bản `t3` có migration lỗi (bản cũ vẫn chạy, có backup mới, dữ liệu và `.deploy/current` không đổi), rollback sau lỗi, rồi deploy lại được (Prisma phải `migrate resolve`, Alembic không cần).
- Job `deploy` trong `scaffold-e2e` thành matrix `nest-next-pg`, `fastapi-next-pg`.
- Runbook (vi/en) thêm mục "Khi migration lỗi"; A5b chạy đúng câu lệnh trích từ runbook tiếng Anh.
- `deploy.sh` báo riêng khi lỗi ở chính bước migrate.
- Skill `scaffold` (và troubleshooting), `dev-project-setup/references/stacks.md`, `infra/references/vps-compose.md` có FastAPI. 3 eval mới.

**Lệch so với plan:**

- Template Hồ sơ dự án (`CLAUDE.md`/`AGENTS.md`) không cần sửa: không phụ thuộc stack, dòng lệnh do `scaffold` điền (đã ghi `pytest` từ M2).
- Eval `scaffold-fastapi-preset` không chấm "lệnh `pnpm` trong Hồ sơ dự án": eval không chạy được lệnh nên Hồ sơ chưa được điền; phần đó đã có unit test ở M2.
- Sửa `deploy.sh` và runbook (ảnh hưởng cả NestJS): do case C-DEP-03 và review phát hiện.

**Kiểm thử:**

- `cli/`: 562/562 test pass (100%). Coverage lines 97,86%, branches 91,12%. `typecheck`, `lint` sạch; `validate.py` OK, `test_validate.py` 31/31 (`claude`, `gitleaks` bị `validate.sh` bỏ qua).
- C-DEP-01..05: **pass** ở local trên VPS giả, cả hai backend.
- C-EVAL-01..03: **pass** (judge `haiku`). `scaffold-fastapi-preset` 3/3 run; `dev-project-setup-python-api` và `infra-fastapi-migrate` 1 run. Lần chạy đầu 2 case fail do eval viết sai (fixture architecture còn ghi NestJS; tiêu chí đòi nội dung file mà judge không thấy), đã sửa eval, không sửa skill.
- Không chạy round 2/3 trên trình duyệt: M3 không đổi UI.

**Lỗi tìm được:** runbook không nói gì khi migration lỗi, trong khi Prisma chặn mọi lần deploy sau (`P3009`); câu lệnh `compose run migrate` gọi trực tiếp thiếu tên image (nằm trong `.deploy/env`).

**Review độc lập:** 8 phát hiện. Đã sửa 1–6 (thông báo lỗi migration, 3 assertion A5b không thể fail, trường hợp lần deploy đầu trong runbook, regex eval). Số 7 ghi ở "Lệch so với plan". Số 8 để lại cho M5.

**Chưa kiểm:** VPS thật, TLS, GHCR, `deploy.yml` trên GitHub Actions (M5); câu lệnh cho lần deploy đầu bị lỗi migration trong runbook; runbook tiếng Việt không được A5b chạy.

**Trên CI (PR #27):** lần đầu job `deploy` fail ở `shellcheck` (SC2016 do backtick trong nháy đơn, chủ ý); đã thêm chỉ thị disable. Máy local không có `shellcheck`; cài được bằng `pip install shellcheck-py` trong venv.

**Vận hành:**

- Không có biến `.env` mới.
- Dự án đã sinh trước đó không tự nhận `deploy.sh` và runbook mới.
- M5: skill `scaffold` gọi `npx cc-ai-stack@latest`, nên đường FastAPI chỉ chạy khi `0.7.0` đã publish (hoặc dùng `@next` sau khi publish bản rc); phát hành CLI trước hoặc cùng lúc với plugin `cc` 0.7.0.

### M4 — Sentry (2026-12-10, nhánh `feat/phase3b-m4-sentry`)

**Đã làm:**

- 4 pack `sentry-{nestjs,fastapi,nextjs,react-vite}`, được chọn khi `infra.observability: sentry` (mọi `infra.target`). Pack nền có file móc rỗng. `later` thôi báo Sentry.
- `.env.example`, compose local (env và build arg), Dockerfile web, `deploy.yml` truyền DSN qua placeholder; để trống khi không dùng Sentry.
- Mặc định riêng tư: không gửi body, header, cookie, thông tin người dùng, query của URL, biến cục bộ, breadcrumb. Message của lỗi vẫn gửi nguyên.
- SDK: `@sentry/{nestjs,nextjs,react}` 11.25.0, `sentry-sdk[fastapi]` 3.0.2.
- `scaffold-e2e`: thêm 2 biến thể bật Sentry. Skill `infra` (reference `vps-compose`), runbook vi/en, CHANGELOG.

**Lệch so với mục 3.4 và 5:**

- NestJS cần thêm file móc `observability.module.ts` (filter bắt lỗi chưa xử lý); `ReportingFilter` bọc `SentryGlobalFilter` để Nest 12 không cảnh báo lúc khởi động.
- DSN phía trình duyệt là **repository** variable, không phải Environment variable như mục 8: job `build` không có `environment`, nên dev và prod dùng chung DSN web.
- `scaffold-e2e` thêm 2 biến thể (plan ghi 1): `nest-next-sentry` và `fastapi-vite-sentry` phủ đủ 4 pack.

**Kiểm thử:**

- `cli/`: 579/579 pass (100%, 30 file). Coverage lines 97,86%, branches 91,16%. `typecheck`, `lint` sạch; `validate.sh` OK (bỏ qua `gitleaks`), `test_validate.py` 31/31.
- C-PL-01: snapshot NestJS đổi có chủ đích (`main.ts`, `app.module.ts`, `main.tsx`, file móc, runbook); đã soát diff.
- Dự án sinh thật, 2 biến thể Sentry: lint, typecheck, test, build, `test:e2e`, Playwright 3/3 đều pass. Test: nest api 8/8 và web 9/9; fastapi api 18/18 (coverage 100%) và web (Vite) 7/7. 3 dự án không bật Sentry (`fastapi-next-pg`, `nest-react-pg`, FastAPI + Vite): lint, typecheck, test, build pass.
- Mutation: bỏ cấu hình riêng tư thì test ở cả 4 điểm fail; bỏ global filter thì test NestJS fail.
- Docker Compose + ingest giả: lỗi 500 gửi đúng 1 event (NestJS, FastAPI, Next server), 400 không gửi, không lọt cookie/header/body/query, DSN không có trong log.
- Round 2 (Claude in Chrome, Next): item có thẻ HTML hiện dạng chữ; lỗi trình duyệt gửi 1 lần. Round 3 (Playwright MCP, Vite): throw và rejection được gửi, không còn dữ liệu đánh dấu, không có breadcrumb, màn 360px không tràn.
- C-SEN-01..04: **pass** ở local.

**Lỗi tìm được khi chạy thật và đã sửa:** SDK mặc định gửi console line thành breadcrumb; test NestJS ban đầu pass cả khi bỏ cấu hình riêng tư (test giả); cảnh báo khởi động của Nest; lỗi mypy và `tsc` trong code pack.

**Chưa kiểm:**

- Tài khoản Sentry thật; `scaffold-e2e` mới và A5b chưa chạy trên GitHub Actions; `deploy.yml` với build arg chưa chạy.
- `global-error.tsx` (lỗi render của Next) chưa có test.
- Khi một promise reject và một lỗi throw xảy ra trong cùng một tick, SDK trình duyệt chỉ gửi lỗi throw (cách nhau 500 ms thì gửi đủ). Chưa tìm nguyên nhân.
- Chưa review độc lập (plan chỉ yêu cầu ở M3, M5; M4 có sửa `deploy.yml`, nên đưa vào review của M5).

**Vận hành:**

- Biến mới khi bật Sentry: `SENTRY_DSN` (`.env` local và server), `NEXT_PUBLIC_SENTRY_DSN` hoặc `VITE_SENTRY_DSN` (`.env` cho compose; repository variable trên GitHub). Để trống là tắt.
- `pnpm build` ở local không đọc `.env` ở gốc: muốn nhúng DSN web thì `export` trong shell.
- Dự án đã sinh trước đó không tự nhận thay đổi.

### M5 — chuẩn bị phát hành (2026-12-10, nhánh `feat/phase3b-m5-release`)

**Đã làm:**

- Review độc lập (M4 và mức sẵn sàng của M5): không có lỗi chặn ở M4; 8 phát hiện về deploy và tài liệu.
- Đã sửa: runbook vi/en (mở cổng 80/443; `ssh-keyscan -p`; một server một stack, tên project Compose theo thư mục cuối của `DEPLOY_PATH`); `ci-deploy.sh` chép `.env.prod.example` lên server (A5b có assertion mới); skill `dev-deploy` (repository variable, `main` → dev, `v*` → prod).
- Sửa nghi vấn từ M2: NestJS trả 500 với `title` chứa NUL. Đã tái hiện bằng e2e trên dự án sinh thật (500), sửa bằng `@NotContains('\0')`, case lưu trong `test/app.e2e-spec.ts` của overlay.
- README hai bản (bảng mức hỗ trợ, Sentry, lộ trình), CHANGELOG, trạng thái plan tổng. Phiên bản CLI và plugin `cc` lên `0.7.0` (**chưa publish, chưa tag**).

**Không đổi có chủ đích:** không thêm `name:` vào `docker-compose.prod.yml`: server đã deploy bằng 0.6.0 mà nhận file mới sẽ đổi tên volume và chạy trên database rỗng.

**Kiểm thử:**

- `cli/`: 579/579 pass (100%, 30 file). Coverage lines 97,86%, branches 91,16%. `typecheck`, `lint` sạch; hook 267/267; `test_validate.py` 31/31; `validate.sh` OK (bỏ qua `gitleaks`). Snapshot đổi có chủ đích (DTO, e2e, runbook, `ci-deploy.sh`).
- Dự án `nest-next-pg` sinh thật: `test:e2e` 8/8, lint, typecheck, test, build pass.
- A5b ở local: pass cả `nest-next-pg` và `fastapi-next-pg`.

**Chưa làm / còn mở:**

- **Chưa test trên VPS thật** (2026-12-10: chưa có VPS, theo quyết định dự phòng ở mục 7): C-VPS-01, GHCR, DNS/TLS, `deploy.yml` trên GitHub Actions, round 2–3 trên bản deploy thật. M5 cũng không chạy round 2–3 ở local; UI không đổi.
- `deploy.yml`: `concurrency` chỉ ở job `deploy`, nên hai lần push liên tiếp có thể deploy bản cũ sau cùng nếu bản mới build xong trước (có từ 0.6.0).
- `global-error.tsx` chưa có test.

**Vận hành:** chạy deploy thật cho hai backend trên một VPS thì phải lần lượt (`docker compose down` **không** `-v`) và dùng `DEPLOY_PATH` có thư mục cuối khác nhau.

### Phát hành (2026-12-10)

- PR #29 merge vào `main`. npm `cc-ai-stack@0.7.0` (tag `latest`); tag `cc--v0.7.0`. Bản `0.7.0-rc.1` không publish.
- Kiểm bản trên npm trong thư mục tạm: `init` rồi `scaffold` cho `nest-next-pg` (69 file) và `fastapi-next-pg` (67 file), có đủ file deploy; bản NestJS có sửa lỗi NUL, bản FastAPI có `uv.lock`. Không chạy `pnpm install`/build ở bước này.
- Trước khi publish, test trên `main` pass 579/579. Lần chạy đầu fail 246 case vì `/tmp` hết inode (`node_modules` của các dự án test trong scratchpad); xoá rồi chạy lại thì pass.
- Publish cần xác thực hai lớp nên người dùng tự xác nhận trong terminal.
- Còn mở (không chặn phát hành): deploy trên VPS thật (C-VPS-01, GHCR, DNS/TLS), tài khoản Sentry thật, `concurrency` của `deploy.yml`, test cho `global-error.tsx`.

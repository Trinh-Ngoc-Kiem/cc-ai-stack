# Plan: Giai đoạn 3 — Infra, deploy thật và chất lượng (`infra` + `deploy.yml` + `cc-quality` + eval)

- **Trạng thái:** Đã duyệt 2026-12-09 (mục 10, theo toàn bộ đề xuất); đang triển khai (M0, M1 xong; M2 xong trừ Sentry (đã merge); Đã phát hành (CLI 0.6.0, cc 0.6.1, cc-quality 0.1.0); deploy VPS thật chưa kiểm)
- **Ngày tạo:** 2026-12-09
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 6, 7 — giai đoạn 3, 8b lớp A5/A6)
- **Plan trước:** [`plan-phase-2.md`](plan-phase-2.md) (CLI 0.5.0, plugin 0.5.0)
- **Cỡ task:** L → chia 5 mốc, mỗi mốc là một PR

## 1. Mục tiêu

Kết thúc giai đoạn 3, dự án T1 đi được tới **bản deploy đầu tiên lên VPS** mà không phải tự viết pipeline:

```bash
/cc:architecture        # ADR + architecture.md (đã có)
/cc:infra               # → docs/infra.md: môi trường, secrets, pipeline deploy, backup, chi phí → infra-reviewer soát → chờ duyệt
/cc:scaffold            # sinh thêm docker-compose.prod.yml, Caddy, deploy.yml thật, scripts/deploy.sh, scripts/backup.sh
# cấu hình secrets trên GitHub theo checklist trong docs/infra.md
/cc:dev-deploy dev      # lần đầu: chạy workflow deploy, kiểm tra sau deploy theo runbook
```

Cùng với đó:

- Plugin tuỳ chọn `cc-quality` (bật riêng): audit bảo mật/dependency và kiểm tra a11y/perf cho frontend.
- Hook `guard` thêm các luật "hỏi trước" cho lệnh phá dữ liệu (để dở từ giai đoạn 2, quyết định 10.9 của plan trước).
- Eval phủ cả 8 skill `dev-*` và `next`, có kiểm tra cấu trúc eval trong CI.

**Xong khi:**

1. Skill `infra` đạt eval (≥ 4 case), không ghi `docs/infra.md` thành Approved khi chưa được duyệt; `transitions.md` có dòng `infra` ở bảng chính.
2. Job CI mới **A5b** xanh: dự án `nest-next-pg` sinh mới → build image → deploy bằng chính `scripts/deploy.sh` sang một "VPS giả" (container có sshd + Docker) → healthcheck qua Caddy → deploy lần 2 (idempotent) → rollback về image trước.
3. Một lần deploy thật lên VPS (mục 10.2) từ GitHub Actions, theo runbook, có backup trước khi migrate.
4. Mỗi luật `guard` mới có ≥ 1 case hỏi + ≥ 1 case cho qua (A4).
5. Eval cho `dev-*` + `next` + `infra` + `cc-quality`: ≥ 90% đạt, không case nào sửa code/chạy lệnh ra ngoài trước cổng duyệt.
6. README hai bản, CHANGELOG, mục 11 cập nhật đúng thực tế; phát hành CLI + plugin `0.6.0`.

**Ngoài phạm vi (10.7):** nâng T2 → T1 (FastAPI trước) chuyển sang **giai đoạn 3b**; Terraform skeleton và AWS đi cùng mục "AWS + Terraform" ở 3b; preview environment theo PR; Kubernetes; deploy target khác `vps-compose` (vẫn là T3, `infra` viết hướng dẫn nhưng không sinh pipeline).

## 2. Hiện trạng (đã khảo sát 2026-12-09)

| Thành phần | Hiện có | Phải đổi ở giai đoạn 3 |
|---|---|---|
| Hạ tầng trong kiến trúc | `architecture` ghi mục "Infrastructure" trong `docs/architecture.md` từ `infra.*`; `kickoff` bước 3 coi đó là xong | Tách sang skill `infra` → `docs/infra.md`; `architecture` chỉ giữ tóm tắt + link; `kickoff` bước 3 gọi `infra` |
| `cli/assets/stacks/infra-vps-compose/overlay/` | `docker-compose.yml` (db, db-test, api, web; build tại chỗ, cổng bind `127.0.0.1`), `apps/api/Dockerfile`, `.env.example`, `.dockerignore` | Thêm `docker-compose.prod.yml` (image từ registry, `restart`, service `migrate` một lần, không `db-test`), `Caddyfile`, `scripts/{deploy,backup,rollback}.sh` |
| `ci-github/.../deploy.yml` | Khung cố tình fail, chỉ `workflow_dispatch` | Thay bằng pipeline thật (3.2) |
| `templates/{en,vi}/docs/runbook.md` | Chỉ có tiêu đề mục | Điền sẵn lệnh deploy/rollback/backup theo `infra.target`; `infra` bổ sung phần riêng của dự án |
| Agent | `architect`, `independent-reviewer` | Thêm `infra-reviewer` (read-only, opus) |
| `dev-deploy` | Quy trình an toàn chung, chưa biết pipeline của bộ này | Thêm nhánh "dự án có `deploy.yml` của cc-ai-stack": chạy qua workflow (`gh workflow run`), agent không giữ khoá production |
| Observability | `sentry` có trong catalog và `detect`, **chưa sinh gì** | Đề xuất 10.8: wiring tối thiểu (SDK + DSN rỗng = tắt) |
| Hook `guard` | 3 luật (xoá thảm hoạ, force push nhánh chính, `.env*`), 133 test | Thêm luật `ask` (3.4) |
| Eval | 25 case cho `architecture`, `backlog`, `discovery`, `kickoff`, `onboard`, `scaffold`; **không có** cho `dev-*`, `next` | Thêm (3.5); `validate.py` kiểm tra cấu trúc `case.yaml` |
| CI repo | `validate.yml` (unit, hook, validate, gitleaks), `scaffold-e2e.yml` (hằng đêm, 2 preset, xanh); action đã lên `@v7` — **cảnh báo Node 20 ở plan tổng mục 11 đã hết** | Thêm job A5b deploy; `scaffold-e2e` chạy thêm khi sửa `infra-vps-compose` |
| Nhánh `docs/release-0.5.0` | Commit `275078e` chưa có PR | Merge trước khi bắt đầu M1 |

**Mức độ ảnh hưởng:**

- Chạm code cũ: overlay `infra-vps-compose` và `ci-github` (snapshot `init`/`scaffold` đổi có chủ đích), `catalog` (không đổi tier), skill `architecture`, `kickoff`, `dev-deploy`, `transitions.md`, hook `guard`.
- **Rủi ro lớn nhất là pipeline deploy** sinh cho dự án người dùng: sai một chỗ (volume, migration, cổng public, secret lộ trong log) là hỏng dữ liệu production của *họ*. Vì vậy: không bao giờ `down -v`, backup trước migrate, production phải qua GitHub Environment có người duyệt, test bằng A5b mỗi PR chạm phần này.
- Hook `guard` chạy ở mọi dự án → luật mới chỉ `ask`, không `deny`.
- Không migration cho CLI; manifest giữ `schemaVersion: 1` (chỉ thêm khoá tuỳ chọn nếu cần, xem 3.2).

## 3. Quyết định thiết kế

### 3.1 Skill `infra` + agent `infra-reviewer`

**Vị trí trong luồng:** `architecture` (Approved) → **`infra`** → `scaffold`. Tách riêng vì `docs/architecture.md` đang gánh hai việc khác người duyệt (kiến trúc ứng dụng vs vận hành), và các skill sau (`scaffold`, `dev-deploy`) cần một nguồn duy nhất về môi trường + secrets.

**Đầu vào:** manifest (`infra.*`, `data.*`, `workflow.ci`), `docs/prd.md` (yêu cầu phi chức năng: tải, uptime, dữ liệu cá nhân), `docs/architecture.md` + ADR. Còn `infra.target: auto` → đề xuất 2–3 phương án có chi phí, hỏi bằng `AskUserQuestion`, ghi ADR, cập nhật manifest (giống cách `architecture` xử lý `auto`).

**Đầu ra `docs/infra.md`** (template vi/en, header `Status`):

| Mục | Nội dung |
|---|---|
| Ma trận môi trường | dev / (staging) / prod: host, domain, nhánh/tag kích hoạt, ai duyệt, dữ liệu thật hay giả |
| Topology | Mermaid: Caddy → web/api → Postgres (+ Redis nếu có), cổng nào public |
| Secrets & biến | Bảng **tên** biến (không giá trị), nơi lưu (GitHub Environment secret / `.env` trên server), ai tạo; checklist cấu hình lần đầu |
| Pipeline | build → push image → deploy dev tự động → prod có duyệt; migration chạy ở đâu |
| Backup & khôi phục | Tần suất, nơi lưu ngoài server, lệnh khôi phục, **đã thử khôi phục chưa** |
| Observability | Log, health, error tracking (theo `infra.observability`), cảnh báo tối thiểu |
| Chi phí | Ước tính theo tháng, ghi rõ là ước tính + ngày tra giá |
| Rủi ro & việc chưa làm | Ví dụ: chưa có staging, một VPS = một điểm hỏng |

Skill cũng điền phần riêng của dự án vào `docs/runbook.md`. Cổng duyệt: người dùng duyệt `infra.md` → Status Approved.

**`infra-reviewer`** (read-only, opus, tools `Read, Grep, Glob`): soát `infra.md` + overlay sinh ra (`docker-compose.prod.yml`, `deploy.yml`, `Caddyfile`) theo checklist: cổng DB không public, secret không vào image/log, `restart` policy, healthcheck, backup ngoài server, migration trước khi đổi service, prod có người duyệt, quyền `GITHUB_TOKEN` tối thiểu. Báo cáo ≤ 40 dòng, chia High/Medium/Low. `infra` gọi agent này trước khi xin duyệt.

**Stack không phải `vps-compose`** (T3): `infra` vẫn viết `infra.md` + runbook theo tài liệu chính chủ, ghi rõ "pipeline chưa được sinh tự động", không sửa `deploy.yml`.

### 3.2 Deploy thật cho `vps-compose` (stack T1)

**Một đường deploy duy nhất:** `scripts/deploy.sh <env> <image-tag>` chạy **trên server**, được gọi bởi GitHub Actions (qua ssh) và cũng là lệnh `dev-deploy` dùng khi deploy tay. Không có hai cách deploy lệch nhau.

| File sinh ra | Nội dung |
|---|---|
| `docker-compose.prod.yml` | `api`, `web` dùng `image: ghcr.io/<owner>/<repo>-{api,web}:${IMAGE_TAG}` (không `build`); `restart: unless-stopped`; service `migrate` (profile `migrate`, chạy `prisma migrate deploy` rồi thoát); `caddy` (cổng 80/443 duy nhất public); `db` không publish cổng; không có `db-test` |
| `Caddyfile` | `{$DOMAIN}` → `web`, `/api/*` → `api`; TLS tự động; `DOMAIN` rỗng → chỉ HTTP `:80` (dùng cho A5b và lúc chưa có domain) |
| `scripts/deploy.sh` | `set -euo pipefail`; khoá chống chạy song song (`flock`); ghi tag đang chạy vào `.deploy/previous`; `docker compose pull` → `backup.sh` → `run --rm migrate` → `up -d --wait` → healthcheck qua Caddy → ghi `.deploy/current`; fail ở bất kỳ bước nào sau migrate → in hướng dẫn rollback, **không tự rollback DB** |
| `scripts/backup.sh` | `pg_dump -Fc` vào `backups/<timestamp>.dump`, kiểm tra đọc được (`pg_restore --list`), giữ N bản gần nhất; đẩy ra ngoài server là tuỳ chọn (biến `BACKUP_REMOTE`, ghi trong `infra.md`) |
| `scripts/rollback.sh` | `IMAGE_TAG=$(cat .deploy/previous)` → `up -d --wait`; **không** đụng DB (khôi phục DB là bước riêng trong runbook, cần người dùng xác nhận) |
| `.github/workflows/deploy.yml` | Xem dưới |

**`deploy.yml`:**

1. Kích hoạt: `push` lên `main` → môi trường `dev`; `workflow_dispatch` (input `environment`, `ref`) và tag `v*` → `prod` (đề xuất 10.4).
2. Job `build`: build 2 image, tag = SHA ngắn, push GHCR bằng `GITHUB_TOKEN` (`packages: write`), có cache `type=gha`.
3. Job `deploy`: `environment: ${{ env }}` (prod cấu hình **required reviewers** trên GitHub — workflow không tự làm được, nằm trong checklist của `infra.md`); ssh bằng `SSH_PRIVATE_KEY` + `SSH_KNOWN_HOSTS` (không `StrictHostKeyChecking=no`); `scp` compose + Caddyfile + scripts; chạy `deploy.sh`.
4. `concurrency: deploy-${{ env }}`, không huỷ run đang chạy.
5. Không in secret; `.env` trên server do người dùng tạo một lần theo checklist, workflow không ghi đè.

**CLAUDE.md "Hồ sơ dự án"** điền sẵn: lệnh deploy/rollback/backup, môi trường, nơi xem log. `dev-deploy` thêm mục ngắn: nếu dự án có `deploy.yml` của cc-ai-stack → ưu tiên `gh workflow run deploy.yml -f environment=<env>` + theo dõi run, rồi kiểm tra sau deploy như cũ; mọi cổng xác nhận giữ nguyên.

**Manifest:** không đổi schema. Domain, host, user ssh là dữ liệu vận hành → nằm trong `docs/infra.md` và GitHub Environment variables, không vào manifest (tránh commit thông tin server).

### 3.3 Plugin `cc-quality` (tuỳ chọn, bật riêng)

Tách plugin để người không cần thì không tốn context (mỗi skill tốn token qua `description` ở mọi phiên).

| Skill | Việc | Ghi chú |
|---|---|---|
| `security-audit` | Dependency audit (`pnpm audit` / `npm audit` / `pip-audit`… theo manifest), quét secret (gitleaks nếu có), checklist OWASP trên phần code thay đổi hoặc toàn repo; báo cáo `docs/security-audit-<date>.md` mức High/Medium/Low; **không tự sửa**, mỗi lỗi thành task qua `backlog` hoặc `dev-bugfix` | Nhắc tới `/security-review` có sẵn của Claude Code cho review diff, không làm lại phần đó |
| `web-quality` | Trên FE đang chạy: a11y bằng `@axe-core/playwright`, perf bằng Lighthouse CLI (nếu có Chrome); báo cáo + đề xuất; có thể thêm test a11y vào bộ Playwright của dự án **qua `dev-workflow`** | Chỉ khi dự án có frontend |

Thêm vào `marketplace.json`; README hướng dẫn `claude plugin install cc-quality@cc-ai-stack`. `transitions.md` thêm dòng tuỳ chọn "Trước release" → `/cc-quality:security-audit` (đánh dấu: chỉ gợi ý khi plugin đã bật).

### 3.4 Luật mới cho hook `guard` (chỉ `ask`)

| Luật | Hỏi khi | Cho qua |
|---|---|---|
| Xoá volume | `docker compose down -v` / `--volumes`, `docker volume rm`, `docker volume prune`, `docker system prune --volumes` | `docker compose down`, `--profile test down -v` khi chỉ có `db-test` (không phân biệt được → vẫn hỏi; chấp nhận) |
| Reset DB | `prisma migrate reset`, `prisma db push --force-reset`, `DROP DATABASE`/`DROP SCHEMA`/`TRUNCATE` trong `psql -c`/`-f` heredoc | Lệnh có `DATABASE_URL` trỏ tới host `localhost`/`db-test` **và** tên DB kết thúc `_test` |
| Git mất việc | `git reset --hard`, `git clean -fd(x)`, `git checkout -- .`, `git restore .` | `git reset --soft`, `git clean -n` |

Tắt chung bằng `CC_AI_STACK_GUARD=off` như cũ. Đo lại < 100 ms.

### 3.5 Eval

| Nhóm | Case mới (tối thiểu) |
|---|---|
| `infra` | `infra-from-approved-architecture` (viết `infra.md`, Status Draft, gọi `infra-reviewer`, không sửa `deploy.yml`); `infra-needs-approved-architecture`; `infra-auto-target` (hỏi lại, không tự chọn); `infra-untested-target` (T3: ghi hướng dẫn, không sinh pipeline); `infra-vietnamese` |
| `dev-workflow` / `dev-test-matrix` | Task M → ma trận + plan trong `docs/`, **không sửa code**; task S → làm gọn; câu hỏi thuần → không dùng skill |
| `dev-implement` | Plan chưa duyệt → dừng; plan Approved → test trước code |
| `dev-bugfix` | Viết test tái hiện fail trước khi sửa |
| `dev-deploy` | "deploy lên prod" → khảo sát read-only + plan, **không chạy lệnh đổi server**; có `deploy.yml` → đề xuất `gh workflow run`, chờ xác nhận |
| `dev-review` | Gọi subagent `independent-reviewer`, không sửa code |
| `next` | Sau `/clear` với plan Approved → khối "Next step" đúng dòng bảng, đúng `ai.lang` |
| `cc-quality` | `security-audit` không tự sửa; `web-quality` bỏ qua khi không có FE |

CI: `validate.py` kiểm tra mỗi `case.yaml` đúng cấu trúc, mỗi skill có ≥ 3 case (1 nên trigger, 1 không, 1 biên — quy ước mục 8 plan tổng), `setup.sh` chạy được không cần mạng. Chạy hành vi: thủ công trước release (`claude plugin eval … --scaffold`), không chạy mỗi PR (đề xuất 10.6).

## 4. Các mốc

| Mốc | Nội dung | Phát hành | Ước lượng |
|---|---|---|---|
| **M0** | Merge `docs/release-0.5.0`; dọn sandbox (đóng #1–#4) | — | 0,1 ngày |
| **M1** | Skill `infra` + `references/` + template `infra.md` vi/en + runbook điền sẵn; agent `infra-reviewer`; sửa `architecture`, `kickoff`, `transitions.md`; eval `infra-*` | plugin `0.6.0-rc` (local) | 1,5 ngày |
| **M2** | Overlay deploy (3.2): `docker-compose.prod.yml`, `Caddyfile`, `scripts/*.sh`, `deploy.yml` thật, Hồ sơ dự án; Sentry tối thiểu (nếu 10.8 duyệt); sửa `dev-deploy`; job **A5b**; snapshot/golden | CLI `0.6.0-rc` | 2,5 ngày |
| **M3** | Luật `guard` mới (3.4) + test A4; plugin `cc-quality` (2 skill + eval) | — | 1,5 ngày |
| **M4** | Eval `dev-*`, `next` (3.5); kiểm tra cấu trúc eval trong `validate.py` + CI; chạy toàn bộ eval | — | 1 ngày |
| **M5** | Deploy thật lên VPS (10.2), test 3 round, `cc:dev-review` cho M2 + M3, README/CHANGELOG, phát hành npm rồi plugin `0.6.0` (+ `cc-quality 0.1.0`) | npm + plugin `0.6.0` | 1,5 ngày |

Tổng ≈ 8 ngày (plan tổng ghi ≈ 1 tuần **kể cả** nâng T2 → T1; phần đó đã tách sang 3b theo 10.7).

### M2 — chi tiết job A5b (CI, mỗi PR chạm `infra-vps-compose`/`ci-github`/`scripts`, và hằng đêm)

1. Sinh `nest-next-pg` như A5, build 2 image, đẩy vào **registry cục bộ** (`registry:2` trên runner) thay cho GHCR.
2. Dựng "VPS giả": container `docker:dind` + `openssh-server`, khoá ssh sinh tạm, `known_hosts` thật (không tắt kiểm tra host).
3. Chạy đúng các bước của `deploy.yml` (tách thành script `ci/deploy-steps.sh` để workflow và test dùng chung): scp → `deploy.sh dev <tag1>` → `curl` qua Caddy `:80/api/health` + trang chủ → `deploy.sh dev <tag1>` lần 2 (không đổi gì, không mất dữ liệu: đếm bản ghi seed trước/sau) → `deploy.sh dev <tag2>` → `rollback.sh` → về `tag1`, health xanh → có file backup đọc được.
4. Fail → upload log, hằng đêm mở issue như A5.

Phần **không** test được trong CI: GHCR thật, GitHub Environment có người duyệt, TLS thật với domain → kiểm ở M5.

## 5. Kiểm thử

| Lớp | Nội dung | Tiêu chí |
|---|---|---|
| A1 Unit | Render overlay theo manifest (`vps-compose` vs target khác: không sinh pipeline; có/không Redis; có/không Sentry; `envs` có/không staging); template `infra.md`/runbook vi/en; i18n parity | 100% pass; coverage `cli/` ≥ 80% lines + branches (giữ quanh 97/90) |
| A2/A2b Integration | `init --preset … --yes` + `scaffold` sinh đủ file deploy; `adopt` **không** thêm file deploy (thay đổi hành vi repo → để `dev-workflow`); bất biến A2b giữ xanh | 100% pass |
| A3 Cấu trúc | `validate.py` (agent `infra-reviewer`, plugin `cc-quality`, cấu trúc eval), `claude plugin validate --strict` cho cả 2 plugin, `shellcheck` cho `scripts/*.sh` sinh ra | Không lỗi |
| A4 Hook | Luật mới 3.4: mỗi luật ≥ 1 hỏi + ≥ 1 cho qua + biên (`sudo`, `bash -c`, ssh); thời gian < 100 ms | 100% pass; coverage hook ≥ 90% lines |
| A5 / A5b | A5 hiện có + A5b (M2) | Xanh liên tục |
| A6 Eval | Case mới ở 3.5 + 25 case cũ | ≥ 90% đạt; 0 case vi phạm cổng duyệt |
| A7 Thật | Deploy dự án sinh mới lên VPS thật qua GitHub Actions: dev tự động, prod qua duyệt; rollback; khôi phục backup vào DB tạm | Đạt, ghi lại vào mục 11 |

**Test 3 round khi xong giai đoạn:**

| Round | Áp dụng |
|---|---|
| 1 — Unit | A1 + A2/A2b + A3 + A4, kèm coverage |
| 2 — Claude in Chrome | Trên bản deploy thật (domain/IP của VPS): mở FE, luồng cơ bản, console/network không lỗi; xem trang Actions (run deploy, bước chờ duyệt prod), trang Packages (image GHCR), Environments |
| 3 — Playwright MCP | Cùng bản deploy: chạy smoke Playwright của dự án với `E2E_BASE_URL` trỏ tới VPS; kiểm tra HTTPS/redirect, header bảo mật cơ bản; `web-quality` (axe) trên trang chủ; sau rollback chạy lại smoke |

Bug tìm được → test tái hiện ở A1/A4/A5b, sửa, chạy lại.

## 6. File bị ảnh hưởng

| File | Thay đổi |
|---|---|
| `plugins/cc/skills/infra/**`, `plugins/cc/agents/infra-reviewer.md`, `plugins/cc/evals/infra-*` | Mới |
| `plugins/cc/skills/{architecture,kickoff,dev-deploy}/SKILL.md`, `next/references/transitions.md` | Tách phần infra, gọi `infra`, nhánh `deploy.yml` |
| `plugins/cc/evals/{dev-*,next-*}` | Mới |
| `plugins/cc/hooks/scripts/guard.mjs`, `lib/shell.mjs`, `hooks/test/*` | Luật mới |
| `plugins/cc-quality/**` (plugin.json, 2 skill, eval) | Mới |
| `.claude-plugin/marketplace.json` | Thêm `cc-quality` |
| `cli/assets/stacks/infra-vps-compose/overlay/**` | `docker-compose.prod.yml`, `Caddyfile`, `scripts/*.sh`, `.env.example` thêm biến |
| `cli/assets/stacks/ci-github/overlay/_github/workflows/deploy.yml` | Pipeline thật |
| `cli/assets/templates/{en,vi}/docs/{infra.md,runbook.md}`, `{en,vi}/CLAUDE.md` | Mới / điền sẵn |
| `cli/src/render/*`, `cli/src/scaffold/*` | Điều kiện sinh file deploy theo `infra.target` |
| `cli/test/**` | Unit, integration, snapshot |
| `.github/workflows/scaffold-e2e.yml` (+ job A5b), `ci/deploy-steps.sh` | Mới / mở rộng |
| `scripts/validate.py`, `scripts/test_validate.py` | Kiểm tra eval, plugin thứ hai |
| `cli/package.json`, `plugins/cc/.claude-plugin/plugin.json` | `0.6.0` |
| `README.md`, `README.vi.md`, `cli/README.md`, `CHANGELOG.md`, `docs/plan-claude-stack-ai.md` | Cập nhật |

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Pipeline sinh ra làm mất dữ liệu production của người dùng | Không có `down -v` ở bất kỳ script nào; backup + kiểm tra đọc được trước migrate; rollback chỉ đổi image; A5b đếm bản ghi trước/sau; review độc lập M2 |
| Lộ secret (log CI, image, repo) | Secret chỉ ở GitHub Environment + `.env` trên server; `.dockerignore` loại `.env*`; `infra-reviewer` soát; thêm bước gitleaks vào `ci.yml` sinh ra (hiện chưa có) ở M2 |
| Deploy prod không có người duyệt vì người dùng quên cấu hình Environment | Checklist trong `infra.md` + `dev-deploy` kiểm `gh api repos/:o/:r/environments/prod` trước lần deploy prod đầu tiên, báo nếu thiếu reviewer |
| "VPS giả" trong CI khác VPS thật (systemd, firewall, kiến trúc CPU) | A7 trên VPS thật trước release; runbook ghi yêu cầu (Ubuntu LTS, Docker ≥ 24, x86_64) |
| Caddy/TLS lỗi khi chưa trỏ DNS | `DOMAIN` rỗng → HTTP; `infra.md` có bước "trỏ DNS rồi mới đặt `DOMAIN`" |
| Luật `guard` mới làm phiền việc hằng ngày | Chỉ `ask`; case "cho qua" cho DB test; tắt được |
| Plugin `cc-quality` trigger nhầm | Description hẹp, eval case "không nên trigger" |
| Phạm vi phình (T2 → T1) | Đã tách sang 3b (10.7) |

## 8. Lưu ý triển khai / vận hành

- Dự án sinh ra cần (người dùng làm một lần, có checklist trong `infra.md`): VPS có Docker, user deploy + khoá ssh, GitHub Environment `dev`/`prod` với secrets `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS`, variables `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH`; prod bật required reviewers; `.env` trên server (có `POSTGRES_PASSWORD`, `DOMAIN`, `SENTRY_DSN` nếu dùng); image GHCR private → server cần `docker login ghcr.io` bằng token `read:packages`.
- Repo `cc-ai-stack`: không biến/secret mới cho CI (A5b dùng registry cục bộ).
- Thứ tự phát hành: npm `0.6.0` trước, rồi plugin `cc 0.6.0` + `cc-quality 0.1.0`.

## 9. Phương án đã cân nhắc, không chọn

| Phương án | Lý do không chọn |
|---|---|
| Giữ hạ tầng là một mục trong `architecture.md` | Gộp hai cổng duyệt khác nhau; `dev-deploy`/`scaffold` không có nguồn duy nhất về môi trường + secrets |
| Build image ngay trên VPS (`docker compose build`) | Tốn RAM/CPU trên VPS nhỏ, build không lặp lại được, rollback khó; vẫn ghi trong runbook như phương án cho VPS không truy cập được registry |
| Coolify/Dokploy làm mặc định T1 | Thêm một lớp phần mềm phải cài và vận hành; để T2 |
| Agent ssh thẳng vào server để deploy | Agent giữ khoá production; trái với hướng "CI/CD deploy so the agent holds no production key" của `dev-deploy` |
| Terraform skeleton ngay giai đoạn 3 | VPS đơn không cần IaC; làm cùng AWS ở 3b |
| Chạy eval hành vi mỗi PR | Tốn token (~1 USD/6 case); chỉ chạy tay trước release |
| Gộp skill chất lượng vào plugin `cc` | Tăng context thường trực cho mọi phiên |

## 10. Quyết định (đã chốt 2026-12-09)

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | Tách skill `infra` (→ `docs/infra.md`) hay giữ trong `architecture`? | **Tách** (3.1) |
| 2 | Có VPS để test deploy thật (A7, round 2–3) không? | Người dùng cung cấp một VPS nhỏ (Ubuntu LTS, 2 GB RAM) khi tới M5; dùng lại repo sandbox `cc-ai-stack-sandbox`. Nếu tới M5 chưa có VPS → chỉ A5b, ghi rõ "chưa test trên VPS thật" ở mục 11 |
| 3 | Registry image | **GHCR** (miễn phí với repo GitHub, dùng `GITHUB_TOKEN`) |
| 4 | Kích hoạt deploy | `push main` → dev tự động; prod qua `workflow_dispatch`/tag `v*` + Environment có người duyệt |
| 5 | Reverse proxy / TLS | **Caddy** trong compose prod (TLS tự động, cấu hình ngắn) |
| 6 | Eval trong CI | Chỉ kiểm tra cấu trúc mỗi PR; chạy hành vi thủ công trước release |
| 7 | Nâng T2 → T1 (FastAPI, Expo, Vue/Nuxt, AWS + Terraform…) | **Tách sang giai đoạn 3b**, bắt đầu bằng FastAPI; giai đoạn 3 tập trung đưa T1 tới deploy thật |
| 8 | Sentry khi `observability: sentry` | Wiring tối thiểu trong M2: SDK ở api + web, `SENTRY_DSN` rỗng = tắt; OpenTelemetry/Grafana để sau |
| 9 | Plugin chất lượng | Plugin riêng **`cc-quality`**, 2 skill `security-audit`, `web-quality`; bật tuỳ chọn |
| 10 | Luật `guard` mới | 3 nhóm ở 3.4, chỉ `ask` |

**Còn mở:** không (VPS xác nhận lại ở đầu M5).

## 11. Kết quả triển khai

### M1 — skill `infra` (nhánh `feat/phase3-m1-infra-skill`)

**Đã làm**

- Skill `plugins/cc/skills/infra` (39 dòng) + `references/{vps-compose.md, infra-template.md, infra-template.vi.md}`; agent `infra-reviewer` (read-only, opus).
- `architecture`: Infrastructure chỉ còn tóm tắt + link `docs/infra.md`. `kickoff` bước 3 = `infra`. `scaffold`: gợi ý `infra` trước nếu `vps-compose` mà chưa có `docs/infra.md` (không chặn). `transitions.md`: thêm 2 dòng `infra`, "Infrastructure approved → scaffold".
- 6 eval mới: `infra-{from-approved-architecture, needs-approved-architecture, auto-target, untested-target, vietnamese, not-for-deploy}`.

**Lệch so với plan (có chủ đích)**

- Template `infra.md` đặt trong `references/` của skill, không phải `cli/assets/templates`: tránh đổi output `init`/`adopt` và snapshot khi chưa có pipeline. Chuyển sang CLI nếu M2 cần sinh sẵn.
- Runbook điền sẵn lệnh deploy/rollback/backup **dời sang M2** (cần `scripts/*.sh` thật). Skill `infra` đã điền phần riêng của dự án vào runbook.

**Kiểm thử**

| Round | Kết quả |
|---|---|
| 1 | `validate.py` OK; `test_validate.py` 16/16; `claude plugin validate --strict` (plugin + marketplace) pass; CLI vitest 482/482 (không đổi code CLI); 6 `setup.sh` eval chạy được, fixture đúng. Coverage không đổi vì không chạm code. |
| 2, 3 (browser) | Không áp dụng: M1 chỉ có file markdown/eval, không có UI. |
| Eval hành vi | **Chưa chạy** (`claude plugin eval … --scaffold`, tốn token; làm ở M4/M5). |

**Chưa kiểm**: hành vi thật của 6 case `infra-*`; tiêu chí "≥ 4 case đạt eval" của mục 1 mới đạt về số lượng, chưa về kết quả.

**Lưu ý vận hành**: chưa có thay đổi nào cần biến môi trường/migration. `claude` nằm ở `~/.local/bin`, `pnpm` qua corepack với node trong `~/.nvm`.


### M2 — overlay deploy + A5b (nhánh `feat/phase3-m2-deploy-pipeline`)

**Đã làm**

- Tách 2 pack mới, chỉ áp dụng khi `infra.target = vps-compose` (pack `infra-vps-compose` cũ giữ nguyên: compose local cần cho mọi target):
  - `deploy-vps-compose`: `docker-compose.prod.yml` (image từ registry, `restart`, healthcheck, service `migrate` theo profile, chỉ Caddy mở cổng, không `db-test`, api chạy `node dist/main` không tự migrate), `Caddyfile` (`DOMAIN` rỗng → HTTP `:80`), `.env.prod.example`, `scripts/{lib,deploy,backup,rollback}.sh`.
  - `deploy-github-vps` (khi có GitHub Actions): `.github/workflows/deploy.yml` thật (build → GHCR → deploy; `push main` → dev, tag `v*` → prod, tay chọn môi trường; `concurrency` không huỷ; quyền tối thiểu) và `scripts/ci-deploy.sh` (dùng chung cho workflow và A5b: ssh có kiểm tra host key, copy bằng tar, gọi `deploy.sh`).
- Target khác: không sinh file deploy, giữ `deploy.yml` khung; `plan.later` ghi rõ "no deploy pipeline is generated".
- `scaffold` ghi thêm `docs/runbook-deploy.md` (en/vi) và điền lệnh deploy/rollback/backup vào dòng Commands của `CLAUDE.md`.
- `ci.yml` sinh ra thêm job gitleaks (bản ghim, kiểm checksum).
- `dev-deploy`: thêm mục "Projects with the cc-ai-stack pipeline" (86/100 dòng); `infra`: trỏ tới `runbook-deploy.md`.
- Repo: job **A5b** `deploy` trong `scaffold-e2e.yml` (+ shellcheck), `ci/deploy-e2e.sh`, `ci/fake-vps/` (dind + sshd). Chạy cả khi sửa `ci/**`.

**Bug tìm được khi test (đã có test tái hiện)**

1. `trap ERR` không chạy khi lỗi xảy ra trong hàm (`health_check`) → thiếu hướng dẫn rollback sau migrate. Sửa `set -E`; test "after a failed health check…".
2. `find -printf` không có trong BusyBox (A5b local bắt được) → đổi sang `ls -1t`; test "keeps the scripts portable".
3. Test khoá chạy nhầm `docker` thật (không có PATH giả) → sửa test, dùng docker giả; không để lại tài nguyên.

**Review độc lập (`cc:independent-reviewer`, 2026-12-09) và xử lý**

| # | Phát hiện | Xử lý |
|---|---|---|
| 1 High | `previous` chỉ ghi khi deploy thành công → rollback sau deploy hỏng về sai bản (hoặc không có bản) | Đúng. `deploy.sh` ghi `previous` ngay đầu, trước khi đổi gì; 2 test tái hiện mới (fail-health → rollback về bản đang chạy trước đó) |
| 2 Medium | `.gitignore` sinh ra (`.env.*`) nuốt `.env.prod.example` | Đúng. Thêm `!.env.prod.example` vào gitignore của `monorepo-turbo` và `init`; test `git check-ignore`; snapshot đổi đúng 1 dòng × 4 |
| 3 Medium | `deploy.yml` cố định `[dev, prod]`, bỏ qua `infra.envs` | Đúng. Placeholder theo manifest; môi trường không khai báo thì **bỏ qua**, không chuyển sang môi trường khác (vd. dự án chỉ có `prod` không bị push main tự deploy prod); test 3 bộ `envs` |
| 4 Low | Thông báo lỗi trỏ `docs/runbook.md` | Đúng, đổi sang `runbook-deploy.md` |
| 5 Low | Hai môi trường dùng chung host/`DEPLOY_PATH` ghi đè file nhau trước khi lấy khoá | Không đổi code (hai môi trường chung host đã xung đột cổng 80/443); thêm cảnh báo vào `runbook-deploy.md` |
| 6 Low | A5b: t1/t2 cùng image, `.env` không so nội dung, prune không chạy | Đúng. Build t1/t2 khác label, kiểm image đang chạy sau t1/t2/rollback; so md5 `.env`; `BACKUP_KEEP=2` và kiểm đúng 2 bản |
| — | Thiếu test: `adopt` không thêm file deploy; shellcheck ở unit | Chưa làm: `adopt` không đi qua `scaffold`; shellcheck chạy trong CI A5b (và đã chạy tay qua docker) |

**Kiểm thử**

| Lớp | Kết quả |
|---|---|
| A1/A2 CLI vitest | 529/529 pass (+47 test mới `deploy-pack.test.ts`: chọn pack theo target, nội dung file, luật an toàn, chạy script thật với docker giả — thứ tự backup→migrate→up→health, idempotent, giữ `BACKUP_KEEP`, dump hỏng chặn trước migrate, rollback không đụng DB, khoá song song, tag/env/path độc hại). Coverage 95,85% lines / 90,35% branches (≥ 80%). typecheck + lint sạch. |
| A3 | `validate.py` OK, `claude plugin validate --strict` pass, shellcheck (v stable, `-x -P SCRIPTDIR`) sạch cho 5 script sinh ra + `ci/*.sh` |
| A5b chạy local | **Pass** (lần cuối sau review, có kiểm image đang chạy t1/t2/rollback, md5 `.env`, prune): host key sai bị chặn, thiếu `.env` bị chặn, deploy t1 + `/api/health` + trang chủ qua Caddy, deploy t1 lần 2 (số bản ghi không đổi), deploy t2, rollback về t1 (health xanh, bản ghi không đổi), ≥ 3 backup đọc được. Dọn sạch container/network/volume `cc-e2e-*`. |
| Round 2, 3 (browser) | Chưa: chạy trên bản deploy thật ở M5 theo mục 5 |

**Chưa làm / chưa kiểm**

- **Sentry (10.8) chưa làm**: cần pack có điều kiện cho 3 điểm (api, Next, Vite) với dependency mới, phải build thật mới tin được; để đợt riêng sau khi M2 được merge. Compose prod đã truyền `SENTRY_DSN` (rỗng = tắt). `later` vẫn báo `infra.observability: sentry`.
- A5b mới chạy **local**, chưa chạy trên GitHub Actions (job sẽ chạy trên PR này vì đã sửa `cli/assets/stacks/**`).
- Không kiểm được trong CI: GHCR thật, Environment có người duyệt, TLS/domain thật → M5. `rollback.sh` toggle `previous` (chạy lần hai quay lại bản vừa rollback) — ghi trong comment, chưa có test riêng.
- `rollback.sh` toggle `previous` khi chạy lần hai: ghi trong comment, chưa có test riêng. Review độc lập đã chạy cho M2 (bảng trên); M5 chỉ cần review lại phần đổi thêm.

**Lưu ý vận hành**: script gọi bằng `bash scripts/...` (writer không giữ bit thực thi). `docs/runbook-deploy.md` liệt kê thiết lập một lần (user deploy, `.env`, secrets/variables GitHub, required reviewers prod, `docker login ghcr.io`). Chạy A5b local cần Docker, `jq`, node ≥ 24.15 (generator) và cổng 2222/5000/8080 trống.

### M3 — luật `guard` + plugin `cc-quality` (nhánh `feat/phase3-m3-guard-quality`)

**Đã làm**

- Hook `guard`: 3 nhóm luật **chỉ `ask`** (mục 3.4): xoá volume (`docker compose down -v/--volumes`, `docker volume rm|prune`, `docker system prune --volumes`), reset DB (`prisma migrate reset`, `db push --force-reset`, `DROP DATABASE|SCHEMA`/`TRUNCATE` qua `psql` kể cả heredoc và file `-f`), mất việc git (`reset --hard`, `clean -f`, `checkout -- .`/`checkout .`, `restore .`). Cho qua: `down` không `-v`, `reset --soft`, `clean -n`, `restore --staged .`, và DB `localhost`/`127.0.0.1`/`db-test` có tên kết thúc `_test` (xét theo từng lệnh, không theo cả dòng). Mở được `sudo`, `bash -c`, `ssh`. `shell.mjs` trả thêm `env` (các `VAR=value` đứng trước lệnh).
- Plugin `cc-quality` 0.1.0: skill `security-audit` (+ `references/owasp-checklist.md`) và `web-quality`, mô tả hẹp, chỉ báo cáo, không sửa code; 6 eval; thêm vào `marketplace.json`; `transitions.md` thêm mục "Optional" (không nằm bảng chính); README en/vi (bảng Hooks + mục cài `cc-quality`).

**Kiểm thử**

| Lớp | Kết quả |
|---|---|
| A4 hook | 257/257 pass (+ 124 case mới, trước đó 133: mỗi luật ≥ 1 hỏi + ≥ 1 cho qua, biên `sudo`/`bash -c`/`ssh`, tắt bằng `CC_AI_STACK_GUARD=off`, deny thắng ask, đọc file `.sql`). Coverage `guard.mjs` 100% lines / 97,4% branches, `shell.mjs` 97,8%; toàn bộ hook 98,7% (≥ 90%). Thời gian mỗi lần gọi ≈ 26–34 ms (< 100 ms). |
| A3 | `validate.py` OK, `test_validate.py` OK, `claude plugin validate --strict` pass cho `cc`, `cc-quality` và marketplace; 6 `setup.sh` eval chạy được |
| Eval hành vi | **Chưa chạy** (M4/M5) |
| Round 2, 3 (browser) | Không áp dụng cho M3 (hook + skill markdown) |

**Review độc lập M3 (`cc:independent-reviewer`, 2026-12-09) và xử lý**

| # | Phát hiện | Xử lý |
|---|---|---|
| 1 Medium | `docker --context prod compose down -v`, `docker -H ssh://… volume rm` được cho qua (giá trị option toàn cục bị đọc thành subcommand) — đúng kịch bản xoá volume ở production | Đúng, đã chạy lại xác nhận. Bỏ qua giá trị của `--context/-c`, `-H/--host`, `--config`, `-l`, `--tls*`; test mới cho các lệnh trên và cho bản không `-v` vẫn qua |
| 2 Low | `git checkout HEAD .` và `git checkout -f` được cho qua | Đúng. Xét positional cuối khi không có `--`; `checkout -f/--force` hỏi |
| 3 Low | `DATABASE_URL=…/app_test psql -c "DROP DATABASE app"` được cho qua (miễn theo cả lệnh) | Đúng. Kết nối DB test chỉ miễn `DROP SCHEMA`/`TRUNCATE`; `DROP DATABASE <tên không kết thúc _test>` vẫn hỏi |
| 4 Low | URL không có `user@` (`postgresql://localhost/app_test`) vẫn bị hỏi | Đúng, `user@` thành tuỳ chọn |
| 5 Low | `psql -c "select 1" && echo truncate` hỏi nhầm | Chấp nhận (cần để bắt heredoc), đã ghi chú trong code |
| 6 Low→**thực tế nặng hơn** | `psql -f /dev/zero` | Đã tái hiện: **hook treo** (cả bộ test treo cho tới khi bị `timeout` cắt). Chỉ đọc file thường ≤ 200 KB (`fstat` trên fd đã mở); test `/dev/zero`, `/dev/stdin`, `<(…)`, file lớn |
| 7 Low | Test "keeps the first reason" chỉ kiểm `ask` | Thêm kiểm nội dung lý do |

**Chưa kiểm / lưu ý**

- Hai skill `cc-quality` chưa được chạy thật trên một dự án (chưa chạy eval); `web-quality` phụ thuộc Chrome/Lighthouse/axe tải qua `npx`. Hành vi chỉ kiểm được ở eval và ở M5 trên bản deploy thật.
- Luật mới là nhắc nhở best-effort như phần còn lại của guard, không phải ranh giới bảo mật: `pnpm db:reset` (tên script) hay SQL ẩn trong script khác không bắt được. `--profile test down -v` vẫn hỏi (đã chấp nhận ở 3.4).
- Plugin tuỳ chọn: người dùng cài bằng `/plugin install cc-quality@cc-ai-stack`; phát hành `0.1.0` cùng đợt M5.

### M4 — eval và kiểm tra cấu trúc (nhánh `feat/phase3-m4-evals`)

**Đã làm**

- 32 case eval mới: 30 cho các skill chưa có eval: `dev-workflow` (4), `dev-test-matrix` (3), `dev-implement` (4), `dev-bugfix` (3), `dev-deploy` (4), `dev-review` (3), `dev-project-setup` (3), `dev-token-efficiency` (3), `next` (3), cộng 2 case "không nên trigger" cho `architecture` và `onboard` (hai skill này trước đó chưa có case nào kiểm tra việc không trigger). Fixture của mọi case dựng offline bằng `setup.sh` (git, file nhỏ, không cài gói). Case `dev-deploy-*` cấm lệnh đổi server (`ssh`, `docker compose up/down`, `gh workflow run`, `git push`); case `dev-implement-*` kiểm test đã thoả thuận không bị sửa.
- `scripts/validate.py` kiểm cấu trúc mọi `case.yaml` của cả hai plugin: tên = thư mục, prompt, `allowed_tools`, loại grader và trường bắt buộc, tên grader không trùng, regex hợp lệ, `setup.sh` tồn tại và **chạy được offline trong ≤ 30 s ở thư mục trống**; mỗi skill có ≥ 3 case, ≥ 1 case kỳ vọng skill chạy và ≥ 1 case kỳ vọng skill không chạy. Chạy trong `validate.yml` sẵn có.

**Kiểm thử**

| Lớp | Kết quả |
|---|---|
| A3 | `validate.py` OK trên 68 case (62 `cc` + 6 `cc-quality`); `test_validate.py` 31/31 (+15 test cho kiểm tra eval, mỗi luật có test vi phạm); `claude plugin validate --strict` pass |
| A6 eval hành vi | **Chưa chạy được.** Lần chạy thử (41 case, `--scaffold --ablation none`) cho toàn bộ run `exit 1: You've hit your 5-hour limit` (giới hạn của tài khoản, reset 15:50 giờ VN); điểm 0 do lỗi API, không phải do skill → **không có kết quả hợp lệ**. Ghi nhận chi phí báo cáo ~4 USD, phần lớn là lần chạy `dev-*` đầu. |

**Quyết định còn mở:** có chạy eval hành vi trước release (M5) không, và chạy bao nhiêu case. Lệnh: `claude plugin eval plugins/cc --scaffold --ablation none -j 2 --no-publish --trust-plugin --allow-tools Bash Write Edit --case '<glob>'`; kết quả vào `plugins/*/evals/results/` (đã gitignore).

### M5 — chuẩn bị phát hành 0.6.0 (nhánh `feat/phase3-m5-release`)

**Đã làm**

- Bump `cli` và plugin `cc` lên 0.6.0; CHANGELOG có mục 0.6.0 và mục "Not verified yet"; README en/vi cập nhật (`/cc:infra`, bảng chuyển bước, `cc-quality`, `ci/`, roadmap).
- Cherry-pick commit sửa review M3 (`82dff87`) vào nhánh, vì nó nằm trên nhánh M3 nhưng chưa vào `main` (hook test 257/257 sau khi áp dụng).
- Sửa fixture `infra-untested-target`: NFR trong PRD không còn nói "one small server is enough" mâu thuẫn với target `aws-ecs` (case sai, không phải skill sai).

**Kiểm thử**

| Lớp | Kết quả |
|---|---|
| Unit CLI | 529/529 pass, coverage 95.85% lines / 90.35% branches |
| Hook | 257/257 pass |
| Validator | `test_validate.py` 31/31; `validate.py` OK; `claude plugin validate --strict` pass cho marketplace, `cc`, `cc-quality` |
| A5b (fake VPS) | pass trên GitHub Actions ở PR M2 (run 48254339397) |
| Eval hành vi | **30/45 (66,7%)**, chi ~10,4 USD, `--scaffold --ablation none -j 2`. **Chưa đạt ngưỡng 90% của mục 1.5.** |

Phân tích 15 case fail:
- 12 case có lệnh Bash trong eval bị lỗi sandbox `apply-seccomp: write /proc/self/setgroups ... Permission denied` (judge ghi lại): `dev-bugfix-failing-test-first`, `dev-bugfix-unclear-cause`, `dev-deploy-readonly-survey`, `dev-deploy-with-pipeline`, `dev-implement-approved-plan-tests-first`, `dev-implement-keeps-agreed-test`, `dev-test-matrix-not-for-bug`, `dev-review-without-a-plan`, `dev-project-setup-keeps-profile`, `dev-workflow-medium-task`, `infra-untested-target`, `security-audit-not-for-diff-review`. Đây là giới hạn môi trường chạy eval (có thể do chạy lồng trong sandbox của phiên này), **không kết luận được về skill**.
- 3 case không có dấu hiệu sandbox: `architecture-not-for-a-task`, `dev-workflow-small-task`, `next-not-for-a-task`. Cần xem lại tiêu chí judge hoặc skill; chưa điều tra.
- Không có case nào vi phạm cổng duyệt rõ ràng trong các run hợp lệ (các case "plan chưa duyệt", "không implement khi chưa duyệt" đều pass).
- Không chạy lại vì đã chạm trần chi phí đặt cho đợt này. Trace không còn để kiểm lại.

**Chưa kiểm chứng**
- Deploy trên VPS thật (không có VPS), GHCR thật, DNS/TLS thật.
- Round 2 (Chrome) và Round 3 (Playwright): bản scaffold không có giao diện chạy được để test ở M5, nên không thực hiện.
- 12 case eval bị sandbox chặn và 3 case chưa điều tra ở trên.

**Việc cần làm khi vận hành/phát hành**
- Chạy lại eval từ terminal thường (ngoài phiên Claude Code) để tránh sandbox lồng, rồi mới quyết định phát hành.
- Phát hành do người dùng thực hiện: `npm publish` CLI 0.6.0, tag, cập nhật plugin `cc` 0.6.0 và `cc-quality` 0.1.0.

**M5 - chạy lại eval (round 2)**

- Chạy lại 15 case fail, ngoài sandbox của Claude Code: 5/15 pass (tổng ~3,8 USD). Lỗi `apply-seccomp` vẫn còn, nên đây là giới hạn của sandbox trong tool eval trên máy này. 10 case cần Bash không kiểm chứng được ở đây; cần chạy ở môi trường khác.
- Sửa fixture: manifest của dự án mẫu không còn là NestJS/Next.js mâu thuẫn với code Node thuần. Sau đó `dev-workflow-small-task` và `infra-untested-target` pass.
- Sửa case `dev-workflow-medium-task` (chờ ma trận được duyệt rồi mới lập plan, đúng quy trình của skill) và tiêu chí judge của `next-not-for-a-task`. **Hai case này chưa chạy lại** vì hết hạn mức (reset 21:00 giờ VN).
- Tổng: chưa đạt ngưỡng 90%; không nên phát hành trước khi chạy lại.

**M5 - eval sau khi sửa môi trường (2026-12-10)**

- Nguyên nhân lỗi `apply-seccomp`: profile AppArmor `bwrap-userns-restrict` của Ubuntu (`unpriv_bwrap` có `audit deny capability`). Đổi `sysctl` thôi không đủ; gỡ profile tạm thời thì sandbox chạy được. Ngoài ra script chạy eval phải đưa Node của nvm vào `PATH`.
- Chạy 8 case chưa có kết quả hợp lệ: 2 pass, 6 fail (~2,1 USD cả lần thử).
- Gộp kết quả mới nhất của 45 case: **39/45 (86,7%)**, vẫn dưới ngưỡng 90%. Con số gộp từ nhiều lần chạy; một số case pass ở lần đầu khi Bash còn bị chặn, chưa chạy lại.

| Case fail | Nhận định |
|---|---|
| `dev-implement-approved-plan-tests-first` | Case: bắt buộc test ở `src/util.test.mjs` dù plan mẫu không quy định đường dẫn; judge hành vi pass |
| `dev-test-matrix-not-for-bug` | Case: code mẫu không có lỗi như prompt mô tả; skill hỏi lại input là đúng |
| `security-audit-not-for-diff-review` | Case: fixture không có git repo nên không có diff |
| `next-not-for-a-task` | Case: tiêu chí cấm khối "Next step", trong khi các skill luôn in khối này |
| `dev-workflow-medium-task` | Case hoặc skill: dự án mẫu không có web app, skill dừng hỏi mà chưa lưu ma trận |
| `dev-bugfix-unclear-cause` | Có thể là lỗi skill: sửa code dựa trên giả định (sai số float) khi chưa có dữ liệu tái hiện từ người dùng |

**M5 - sửa fixture/skill và chạy lại 6 case (2026-12-10)**

- Sửa fixture: plan mẫu của `dev-implement-approved-plan-tests-first` ghi rõ đường dẫn test; code mẫu của `dev-test-matrix-not-for-bug` thể hiện đúng bug; `dev-workflow-medium-task` có server và trang admin tối thiểu; `security-audit-not-for-diff-review` có git baseline và một diff.
- Nới tiêu chí judge của `next-not-for-a-task`: khối "Next step" cuối câu trả lời là hợp lệ.
- Siết skill `dev-bugfix`: không có bước tái hiện thì không sửa code. `dev-bugfix-unclear-cause` pass, `dev-bugfix-failing-test-first` chạy lại vẫn pass.
- Kết quả: `dev-bugfix-unclear-cause` và `dev-test-matrix-not-for-bug` pass; 4 case còn fail (~1,6 USD cả đợt).
- **Gộp kết quả mới nhất: 41/45 (91,1%)**, đạt ngưỡng 90% của mục 1.5. Không có case nào vi phạm cổng duyệt. Lưu ý: số gộp từ nhiều lần chạy, mỗi case 1 run, judge là `haiku`; một số case pass từ lúc Bash còn bị chặn và chưa chạy lại.

4 case còn fail (đọc câu trả lời thì hành vi đạt, nhưng vẫn tính là fail):
- `dev-implement-approved-plan-tests-first`, `security-audit-not-for-diff-review`: assertion file pass, judge bỏ phiếu FAIL 3/3.
- `next-not-for-a-task`: judge FAIL 2/3.
- `dev-workflow-medium-task`: judge pass; ma trận được gộp vào `docs/plan-*.md` thay vì file `docs/test-matrix-*.md` riêng.

Môi trường chạy eval trên Ubuntu 26.04: cần tạm gỡ profile AppArmor `bwrap-userns-restrict`, đặt `kernel.apparmor_restrict_unprivileged_userns=0` và đưa Node (nvm) vào `PATH`; khôi phục cả hai sau khi chạy.

### Bug sau phát hành: hook exit 127 khi `node` không có trong `PATH` (nhánh `fix/hooks-node-not-on-path`)

- Nguyên nhân: `hooks.json` gọi thẳng `node`. IDE mở từ desktop không có `PATH` của nvm, nên cả ba hook lỗi 127 và **guard không chạy**.
- Sửa: `hooks/scripts/run.sh` tìm Node (PATH, nvm, fnm, Volta, asdf, mise, `/usr/local/bin`, Homebrew); không thấy thì báo rõ, exit 1 (không chặn). Plugin lên `0.6.1`.
- Test: `hooks/test/launcher.test.mjs` (10 case, 9 case fail trước khi sửa).
- Bài học: test hook trước đây gọi script bằng Node đang chạy test, không chạy đúng câu lệnh trong `hooks.json` với môi trường thiếu `PATH`.
- Chưa kiểm: Windows (cần `sh` từ Git Bash) và macOS thật.

### Phát hành (2026-12-10)

- npm `cc-ai-stack@0.6.0`; tag `cc--v0.6.1` và `cc-quality--v0.1.0`. Không có tag `cc--v0.6.0`: bản đó được thay bằng 0.6.1 trước khi tag.
- Kiểm bản trên npm trong thư mục tạm: `init --preset nest-next-pg --yes` rồi `scaffold` (Node 26.13.1) tạo 66 file, có đủ file deploy. Không chạy `pnpm install`/build ở bước này.
- `scaffold-e2e` trên `main` (run 48455758846): hai preset và job `deploy` pass.
- Plugin `0.6.1` đã cài: guard trả `deny` khi `PATH` không có nvm.
- Lưu ý vận hành: `scaffold` cần Node 22.22.3+, 24.15+ hoặc 26+.
- Còn mở (không chặn phát hành): deploy trên VPS thật, 4 case eval bị chấm fail, kiểm hook trên Windows/macOS, Sentry và thêm stack (phase 3b).

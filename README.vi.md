# cc-ai-stack

Tiếng Việt · [English](README.md)

> **Trạng thái: pre-alpha.** Hiện dùng được: CLI (`init`, `adopt`, `detect`, `remove`, `scaffold`, `update`, `add`, `backlog sync`, `doctor`) và plugin `cc` (`/cc:kickoff`, `/cc:onboard`,
> `/cc:discovery`, `/cc:architecture`, `/cc:scaffold`, `/cc:next`, `/cc:dev-*`). Mọi mục ghi _(planned)_ là thiết kế mục tiêu,
> chưa có (xem [`docs/plan-claude-stack-ai.md`](docs/plan-claude-stack-ai.md)).

Bộ **skill, workflow, sub-agent và template dự án** để vận hành dự án phần mềm với AI coding agent
(trước hết là [Claude Code](https://claude.com/claude-code)), từ ý tưởng tới production:

```
Khám phá yêu cầu → Kiến trúc & infra → Dựng base code → Backlog → Plan → Code → Test → Review → Deploy
```

- **Một lệnh** để tạo dự án mới, có câu hỏi về stack, hạ tầng, quản lý task.
- **Một lệnh** để tích hợp vào dự án đang có, không đụng vào code ứng dụng.
- **Gợi ý bước tiếp theo** sau mỗi bước: dùng model nào, khi nào `/clear`, chạy lệnh gì.
- **Cổng duyệt của con người** ở các quyết định quan trọng (yêu cầu, kiến trúc, plan, deploy production).
- **Song ngữ** (Tiếng Việt / English) cho CLI, template và tài liệu.

## Yêu cầu

| Công cụ | Dùng cho |
|---|---|
| Node.js ≥ 20.12 (`scaffold` và dự án sinh ra: 22.22.3+, 24.15+ hoặc 26+), pnpm qua `corepack enable` | CLI, stack TypeScript |
| Git | mọi thứ |
| [Claude Code](https://docs.claude.com/en/docs/claude-code) | các bước AI (lệnh `/cc:*`) |
| GitHub CLI `gh` (đã đăng nhập) | tạo repo, issue, PR |
| Docker + Docker Compose | DB local, test, deploy (stack T1) |
| [uv](https://docs.astral.sh/uv/) 0.13.13+ | Chỉ dự án FastAPI; `uv` tự tải Python |
| JDK 25 (ví dụ [Temurin](https://adoptium.net/)) | Chỉ dự án Spring Boot; Maven đi kèm dự án (`mvnw`) |
| [Go](https://go.dev/doc/install) 1.27.5+ | Chỉ dự án Gin; `go mod tidy` chạy lúc scaffold và cần mạng |

Chạy `npx cc-ai-stack doctor` để kiểm tra.

## Bắt đầu nhanh

### Dự án mới

```bash
npx cc-ai-stack@latest init my-app          # trả lời câu hỏi (stack, hạ tầng, task, ngôn ngữ…)
cd my-app
claude                                       # trong Claude Code:
/cc:kickoff                                  # PRD → kiến trúc (ADR) → infra → dựng base code → backlog
```

Không tương tác: `npx cc-ai-stack init my-app --preset nest-next-pg --yes`

`npm create cc-ai-stack@latest my-app` làm giống `init`; tuỳ chọn đặt sau `--`.

### Dự án đang có

```bash
cd existing-repo
npx cc-ai-stack@latest adopt --dry-run       # xem trước sẽ thêm gì
npx cc-ai-stack@latest adopt                 # làm trên nhánh chore/adopt-cc-ai-stack
claude
/cc:onboard                                  # tuỳ chọn: kiến trúc hiện trạng, baseline test, báo cáo lỗ hổng
```

`adopt` không ghi đè file của bạn: chỉ thêm một khối có đánh dấu vào `CLAUDE.md` / `AGENTS.md`, ghép
`.claude/settings.json`, và ghi mọi thứ vào `.claude-stack/managed.json` để `cc-ai-stack remove` gỡ được.
Cần git repo có working tree sạch; `adopt` commit trên nhánh riêng và không bao giờ push. Nếu bạn commit
`.claude/settings.json`, mỗi người trong team sẽ được hỏi tin cậy marketplace ở lần đầu mở `claude`.

### Cập nhật dự án, hoặc thêm phần mới sau này

```bash
npx cc-ai-stack@latest update --dry-run      # bản mới của CI, script deploy và các file tool quản lý
npx cc-ai-stack@latest add                   # liệt kê các module
npx cc-ai-stack@latest add sentry            # hoặc: add mobile expo | add agent codex | add dependency-bot renovate | add deploy aws-ecs
```

Cả hai cần working tree git sạch, làm trên nhánh riêng, ghép chỗ bạn đã sửa (để dấu xung đột và exit code `2`
khi chồng lấn) và không commit gì. File không ghép được thì giữ nguyên, bản mới nằm trong
`.claude-stack/pending/` để bạn tự ghép. `update` không đụng tới code và `package.json` của bạn; `add sentry` và
`add mobile expo` cần dự án tạo bằng `scaffold`, và chỉ đổi những gì module cần. Có từ 0.10.0.
Target AWS (0.11.0) chưa chạy trên tài khoản AWS thật: hãy thử trên sandbox trước (`docs/aws-sandbox-checklist.md`). `add deploy aws-ecs` (từ 0.11.0) chỉ chạy khi `infra.target` là `none` hoặc `auto`; dự án đang deploy lên VPS không bị chuyển. Sau `update`, chạy `terraform plan` ở từng môi trường trước khi `apply`: đổi module Terraform có thể thay thế tài nguyên như database. `infra/terraform/envs/**` là của bạn và không bao giờ bị ghi đè.

### Chỉ dùng plugin (không cần CLI)

```
/plugin marketplace add kiemtn-98/cc-ai-stack
/plugin install cc@cc-ai-stack
```

### Plugin chất lượng (tuỳ chọn)

`cc-quality` tách riêng để ai không cần thì không tốn context. Có hai skill chỉ đọc: `security-audit` (thư viện, secret, review code theo OWASP, báo cáo trong `docs/`) và `web-quality` (axe và Lighthouse trên frontend đang chạy). Cả hai không sửa code.

```
/plugin install cc-quality@cc-ai-stack
```

## Lệnh CLI

| Lệnh | Việc |
|---|---|
| `init [dir]` | Hỏi → ghi `.claude-stack/project.yaml`, `CLAUDE.md`, `AGENTS.md`, `.claude/`, `docs/` → `git init`; plugin được khai báo trong `.claude/settings.json` |
| `init --preset <name> \| --config <file> \| --yes \| --lang vi\|en` | Không tương tác / preset / ngôn ngữ |
| `adopt [dir]` | Tích hợp vào repo có sẵn. Cờ: `--level 0\|1\|2`, `--dry-run`, `--yes`, `--no-branch` |
| `detect [dir]` | In stack nhận diện được kèm bằng chứng, không ghi gì |
| `scaffold [--dry-run]` | Sinh base code cho stack khuyên dùng bằng generator đã ghim version và overlay đã kiểm thử |
| `backlog sync [--apply] [--repo owner/name]` | Tạo label, milestone và issue trên GitHub từ `docs/backlog.md` đã duyệt. Mặc định chạy thử; ghi số issue ngược vào file nên chạy lần hai không tạo trùng |
| `doctor` | Kiểm tra công cụ và đăng nhập cần thiết |
| `add [module] [id]` | Thêm Sentry, app Expo, agent khác hoặc dependency bot vào dự án đã có; không có module thì liệt kê. Cờ: `--dir`, `--dry-run`, `--yes`, `--no-branch` |
| `update [dir]` | Đưa file do tool quản lý lên version này, giữ chỗ bạn đã sửa. Cờ: `--dry-run`, `--yes`, `--no-branch` |
| `remove` | Gỡ mọi thứ cc-ai-stack đã thêm (hỏi với file bạn đã sửa) |

Preset: `nest-next-pg` (NestJS + Next.js + PostgreSQL/Prisma), `nest-react-pg` (NestJS + React/Vite + PostgreSQL/Prisma), `nest-nuxt-pg` và `nest-vue-pg` (`nest-react-pg` dùng Nuxt hoặc Vue + Vite), `fastapi-next-pg` (FastAPI + Next.js + PostgreSQL/SQLAlchemy), `spring-next-pg` (Spring Boot + Next.js + PostgreSQL/JPA + Flyway, cần JDK 25), `gin-next-pg` (Gin + Next.js + PostgreSQL/GORM + goose, cần Go 1.27.5), `nest-next-expo-pg` (`nest-next-pg` thêm app Expo ở `apps/mobile`), `nest-next-aws` (`nest-next-pg` deploy lên AWS ECS Fargate bằng Terraform).

## Lệnh trong Claude Code (`/cc:*`)

| Lệnh | Bước | Model gợi ý |
|---|---|---|
| `/cc:next` | "Giờ làm gì?" — đọc trạng thái dự án, in bước tiếp theo | bất kỳ |
| `/cc:kickoff` | Điều phối dự án mới: yêu cầu → kiến trúc → infra → base code → backlog | opus |
| `/cc:onboard` | Dự án có sẵn: kiến trúc hiện trạng, ADR-0000, baseline test, báo cáo | opus |
| `/cc:discovery` | Ý tưởng → `docs/prd.md` + câu hỏi mở | opus |
| `/cc:architecture` | PRD → phương án, ADR, sơ đồ C4 | opus |
| `/cc:infra` | Môi trường, secret, pipeline deploy, backup, chi phí trong `docs/infra.md`, được agent `infra-reviewer` soát | opus |
| `/cc:scaffold` | Generator chính chủ + overlay đã kiểm thử (lint, test, Docker, CI) | sonnet |
| `/cc:backlog` | Epic và task cỡ S/M/L kèm tiêu chí chấp nhận trong `docs/backlog.md`; sau khi bạn duyệt và xác nhận thì tạo GitHub issue | opus |
| `/cc:dev-workflow` | Quy trình cho từng task: xác định cỡ, chuyển sang các bước dưới | opus |
| `/cc:dev-test-matrix` | Ma trận case + điểm mơ hồ, chờ bạn duyệt | opus |
| `/cc:dev-implement` | Viết test trước, implement đến khi xanh, test thăm dò trình duyệt | sonnet |
| `/cc:dev-review` | Review độc lập, chỉ đọc (sub-agent) | sonnet (sub-agent dùng opus) |
| `/cc:dev-bugfix` | Test tái hiện (fail) → sửa → ghi lại loại case bị sót | sonnet |
| `/cc:dev-deploy` | Deploy an toàn dev → (staging) → prod, có cổng xác nhận | sonnet |
| `/cc:dev-project-setup` | Tạo "Hồ sơ dự án" trong `CLAUDE.md` | sonnet |
| `/cc:dev-token-efficiency` | Giữ context và chi phí thấp khi phiên dài | bất kỳ |

Skill cũng tự kích hoạt bằng câu nói tự nhiên (tiếng Việt hoặc tiếng Anh), ví dụ "lên plan cho REQ này", "fix giúp lỗi này".

## Luồng làm việc và gợi ý bước tiếp theo

Mỗi bước kết thúc bằng khối như sau:

```
── Bước tiếp theo ─────────────────────────────
✔ Xong:     Plan đã duyệt → docs/plan-login.md
→ Tiếp:     Implement theo plan
  Model:    /model sonnet
  Session:  /clear  (plan + ma trận đã lưu trong docs/)
  Lệnh:     /cc:dev-implement docs/plan-login.md
  Đọc lại:  docs/plan-login.md, docs/test-matrix-login.md
───────────────────────────────────────────────
```

| Vừa xong | Tiếp theo | Model | `/clear`? |
|---|---|---|---|
| `init` / `adopt` | `/cc:kickoff` / `/cc:onboard` | opus | phiên mới |
| PRD đã duyệt | `/cc:architecture` | opus | có |
| Kiến trúc đã duyệt | `/cc:infra` | opus | có |
| Hạ tầng đã duyệt | `/cc:scaffold` | sonnet | có |
| Base code chạy, CI xanh | `/cc:backlog` | opus | có |
| Backlog đã sync | `/cc:dev-workflow #<issue>` | opus | có |
| Ma trận + plan đã duyệt | `/cc:dev-implement` | **sonnet** | **có** |
| Implement xong, test xanh | `/cc:dev-review` → PR | sonnet | không |
| PR đã merge | `/cc:dev-deploy` | sonnet | có |
| Deploy xong | `/cc:next` (task kế tiếp) | opus | có |

Nguyên tắc: **opus** cho việc cần suy luận, quyết định (yêu cầu, kiến trúc, plan, review); **sonnet** cho việc làm theo
plan đã rõ. **`/clear` khi kết quả của bước đã lưu trong `docs/`**, và đổi model cùng lúc.

## Những gì được thêm vào dự án

```
.claude-stack/project.yaml     # manifest stack — nguồn sự thật cho mọi skill
.claude-stack/managed.json     # file/khối do cc-ai-stack quản lý (cho update/remove)
CLAUDE.md                      # quy tắc dự án + "Hồ sơ dự án" (khối cc-ai-stack có đánh dấu)
AGENTS.md                      # quy tắc chung cho Codex, Cursor, Gemini CLI, Copilot…
.claude/settings.json          # bật plugin ở phạm vi project (xem mục Hook bên dưới)
.claude/test-checklist.md      # các loại case từng bị bỏ sót
.github/                       # PR template, issue form (task, bug), cấu hình Dependabot/Renovate (dự án GitHub)
docs/                          # prd.md, adr/, architecture.md, plan-*.md, test-matrix-*.md, runbook.md
```

## Hook

Plugin `cc` có ba hook (cần Node ≥ 20). Hook dùng `node` trong `PATH`, nếu không có thì tìm trong nvm, fnm, Volta, asdf, mise, `/usr/local/bin` và Homebrew, vì IDE hay launcher trên desktop thường mở Claude Code mà không có `PATH` của shell. Không tìm thấy thì hook chỉ báo lỗi không chặn, **kể cả guard**.

| Hook | Chạy ở đâu | Làm gì |
|---|---|---|
| Guard | mọi dự án | Chặn `rm -r` nhắm vào `/` hoặc thư mục home, force push lên `main`/`master`/nhánh mặc định, và tool đọc/ghi file `.env*` (`.env.example` và tương tự được phép). Hỏi trước lệnh shell đọc hoặc ghi `.env*`, và trước các lệnh phá dữ liệu: `docker compose down -v` cùng các lệnh xoá volume khác, `prisma migrate reset` / `db push --force-reset`, `DROP DATABASE`/`DROP SCHEMA`/`TRUNCATE` qua `psql`, `git reset --hard`, `git clean -f`, `git checkout -- .`, `git restore .`. Database trên `localhost`/`db-test` có tên kết thúc `_test` được reset không cần hỏi. |
| Format | dự án có `.claude-stack/project.yaml` | Format file vừa sửa bằng Prettier hoặc Biome của chính dự án (không đụng Markdown). Bật sau `init`, tắt sau `adopt`; ghi đè bằng `ai.hooks.format: true` hoặc `false`. |
| Nhắc đầu phiên | như trên | Ba dòng khi mở phiên: nhánh, tài liệu đang dở, `/cc:next`. |

Guard chỉ là lớp nhắc nhở best-effort, **không phải ranh giới bảo mật**. Tắt bằng `"env": { "CC_AI_STACK_GUARD": "off" }`
trong `.claude/settings.local.json`.

## Stack hỗ trợ

Hiện chỉ T1 có overlay đã kiểm thử. Tài liệu tham chiếu cho T2 là _(planned)_; T2 và T3 dựng theo cách AI dẫn dắt.

| Mức | Ý nghĩa | Ví dụ |
|---|---|---|
| **T1** ★ | Overlay + preset đã kiểm thử, CI chạy thử scaffold hằng đêm | Python: FastAPI, PostgreSQL/SQLAlchemy + Alembic, pytest. Java 25: Spring Boot, PostgreSQL/JPA + Flyway, JUnit, Maven. Go 1.27: Gin, PostgreSQL/GORM + goose, go test, staticcheck. TypeScript: NestJS, Next.js, React + Vite, Nuxt, Vue + Vite, PostgreSQL/Prisma, pnpm + Turborepo, Docker Compose trên VPS (Caddy, GHCR, script deploy và rollback, workflow deploy trên GitHub Actions), AWS ECS Fargate + RDS bằng Terraform (workflow deploy OIDC, snapshot trước mỗi lần migrate, script rollback; đã kiểm chứng không cần tài khoản AWS, chưa chạy trên tài khoản thật), GitHub Actions, Expo (React Native) đi cùng web, có workflow build EAS chạy tay, Sentry (API, web và mobile) |
| **T2** (beta) | Có tài liệu tham chiếu cho skill; overlay đang làm | Echo/chi, Fastify/Hono, Drizzle, AWS Lambda, Pulumi |
| **T3** (AI dẫn dắt) | Chọn được; dựng bằng generator chính chủ | Django, ASP.NET Core, Laravel, Rails, Rust/Axum, Angular, SvelteKit, Flutter, Kubernetes, Cloud Run, Vercel, … |

## Cấu trúc repo

```
cli/                 # gói npm cc-ai-stack
  src/               # init, adopt, detect, remove, scaffold, doctor
  assets/            # stack pack, preset, template dự án (vi/en)
plugins/cc/          # plugin Claude Code: skills và agents
  evals/             # eval hành vi cho skill
plugins/cc-quality/  # plugin tuỳ chọn: security-audit, web-quality
ci/                  # test deploy end-to-end trên VPS giả (A5b)
scripts/             # validate.sh, validate.py, stacks-check.mjs
docs/                # plan và tài liệu thiết kế của repo
```

## Phát triển

```bash
pnpm install && pnpm lint && pnpm test    # CLI
pnpm test:hooks                            # test hook của plugin
python3 -m unittest discover -s scripts   # test cho validator
./scripts/validate.sh                      # cấu trúc skill/plugin, link, quét secret (cần gitleaks)
claude --plugin-dir plugins/cc             # chạy thử plugin từ bản đang sửa
```

Chiến lược kiểm thử (unit → integration → scaffold E2E hằng đêm → eval skill) nằm ở
[`docs/plan-claude-stack-ai.md`](docs/plan-claude-stack-ai.md) mục 8b.

## Lộ trình

- [x] Giai đoạn 0 — nền móng repo, plugin `cc` với các skill `dev-*` hiện có, `/cc:next`
- [x] Giai đoạn 1 — CLI `init`, các skill kickoff, stack pack T1
- [x] Giai đoạn 1b — CLI `adopt` / `detect` / `remove`, `/cc:onboard`
- [x] Giai đoạn 2 — backlog → GitHub Issues, template GitHub, hook an toàn
- [x] Giai đoạn 3 — `/cc:infra`, pipeline deploy VPS thật, plugin `cc-quality`, luật guard chống mất dữ liệu, eval cho mọi skill (Sentry và thêm stack chuyển sang giai đoạn 3b)
- [ ] Giai đoạn 3b — FastAPI lên T1, Sentry (đã xong), lần deploy đầu lên VPS thật (chưa làm)
- [x] Giai đoạn 3c — Expo lên T1 (phát hành ở 0.8.0; chưa build thử trên EAS)
- [x] Giai đoạn 3d — Vue + Vite và Nuxt lên T1 (từ 0.9.0)
- [ ] Giai đoạn 5a — AWS ECS Fargate + Terraform là target đã kiểm thử (code xong; chưa chạy thử trên tài khoản AWS thật)
- [x] Giai đoạn 5b — Spring Boot là stack đã kiểm thử (từ 0.12.0)
- [x] Giai đoạn 5c — Go với Gin, GORM và goose là stack đã kiểm thử (từ 0.13.0)
- [x] Giai đoạn 4a/4b — phát hành qua GitHub Actions, `add`/`update`
- [ ] Giai đoạn 6 — phát hành npm `v1.0`, agent song song

## Giấy phép

[MIT](LICENSE)

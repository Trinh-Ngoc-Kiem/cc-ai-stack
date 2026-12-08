# Plan: Giai đoạn 1 — CLI `init` + kickoff tối thiểu + stack pack T1

- **Trạng thái:** Đã duyệt 2026-12-08; M1–M4 đã merge (PR #1–#5); M5 xong, chờ merge PR và publish `0.3.0`
- **Ngày tạo:** 2026-12-08
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 4b, 7 — giai đoạn 1, 8b)
- **Cỡ task:** L → chia 5 mốc, mỗi mốc là một PR và một bản phát hành được

## 1. Mục tiêu

Kết thúc giai đoạn 1, người dùng chạy được:

```bash
npx cc-ai-stack@latest init my-app          # hỏi đáp → cấu hình dự án
cd my-app && claude                         # → /cc:kickoff
# PRD → ADR → scaffold monorepo NestJS + Next.js (hoặc React + Vite) + Postgres/Prisma → CI xanh
```

**Xong khi:** (1) `init --preset nest-next-pg --yes` và `nest-react-pg` sinh dự án mà `pnpm install && pnpm lint && pnpm test && pnpm build` xanh, `docker compose up` có API trả healthcheck và FE qua Playwright smoke; (2) pilot một dự án thật đi từ `init` tới scaffold xanh mà không phải sửa tay skill giữa chừng; (3) README hai bản cập nhật đúng thực tế.

**Ngoài phạm vi** (giai đoạn sau): `adopt/detect/remove` (1b), skill `backlog`, `infra`, hook an toàn (2–3), lệnh `add/update`, gói alias `create-cc-ai-stack` (4), stack T2.

## 2. Hiện trạng (đã kiểm chứng 2026-12-08)

| Thành phần | Trạng thái |
|---|---|
| `cli/` | Chỉ có `bin/cc-ai-stack.js` in thông báo, `package.json` 0.0.2 đã publish npm. Không có build, test |
| `plugins/cc/` | 8 skill `dev-*` + `next` + agent `independent-reviewer`, plugin 0.1.0 |
| `scripts/validate.py` | Kiểm tra frontmatter, ≤100 dòng, link `references/`, con trỏ tới `transitions.md`; 10 unit test |
| CI | `validate.yml` (unit Python + validate + gitleaks) |
| Repo | Chưa có `package.json` gốc, chưa dùng pnpm |
| Môi trường dev | Node 26 (nvm, phải tự thêm vào `PATH`), Claude Code 2.1.332, Docker có sẵn (chưa kiểm tra version compose) |

Phiên bản mới nhất trên npm (để ghim, kiểm tra lại khi bắt đầu từng mốc): `@clack/prompts` 1.9, `zod` 4.6, `yaml` 2.9, `execa` 10.2, `tsup` 9.0, `vitest` 5.1, `typescript` 7.0, `create-next-app` 16.5, `@nestjs/cli` 12.0, `create-vite` 9.4, `turbo` 2.11, `pnpm` 12.26, `@playwright/test` 1.65. **`prisma` tag `latest` đang là `8.0.0-rc.40`** → ghim bản stable 7.x gần nhất, không dùng `latest`.

## 3. Quyết định thiết kế (khác hoặc chi tiết hơn plan tổng)

### 3.1 Scaffold T1 chạy bằng CLI, không phải bằng AI — **đề xuất, cần duyệt**

Plan tổng giao việc scaffold cho skill `scaffold`. Đề xuất đổi: phần **xác định** (chạy generator đã ghim version + chép overlay) là lệnh CLI `cc-ai-stack scaffold`; skill `scaffold` chỉ (a) gọi lệnh đó cho stack T1, (b) tự dẫn dắt cho stack T2/T3, (c) chạy kiểm tra và sửa khi lỗi.

| | CLI làm scaffold (đề xuất) | Skill làm scaffold (plan tổng) |
|---|---|---|
| Lặp lại được, test được ở A5 không tốn token | Có | Không: A5 phải gọi Claude |
| Tốn token | Gần 0 | Cao (đọc overlay, chạy nhiều lệnh) |
| Overlay nằm ở đâu | Trong gói npm (`cli/assets/`), không phụ thuộc đường dẫn plugin | Phải nằm trong thư mục plugin và skill phải biết đường dẫn tuyệt đối |
| Linh hoạt cho stack lạ | Không → giữ AI cho T2/T3 | Có |

Hệ quả: overlay và preset chuyển vào `cli/assets/` (thay vì `plugins/stacks/` và `templates/` ở gốc) để đóng gói cùng CLI. `plugins/cc/skills/scaffold/references/` chỉ giữ kiến thức cho AI (cách chạy generator T2/T3, cách sửa lỗi thường gặp).

### 3.2 Bố cục repo: pnpm workspace

```
package.json                  # private, scripts gốc: test, lint, build, validate
pnpm-workspace.yaml           # packages: [cli]
cli/
  src/
    index.ts                  # parse lệnh (node:util parseArgs, không thêm thư viện)
    commands/{init,doctor,scaffold}.ts
    catalog/                  # catalog.ts (dữ liệu lựa chọn), tiers, i18n label
    manifest/                 # schema.ts (zod), load/save yaml
    questions/                # engine.ts (hàm thuần), flow.ts (định nghĩa câu hỏi), ui.ts (clack)
    i18n/{en,vi}.json, i18n.ts
    render/                   # render template (string thay thế {{x}} + khối điều kiện)
    fs/                       # ghi file an toàn, managed.json
    scaffold/                 # runner generator, overlay
  assets/
    presets/                  # nest-next-pg.yaml, nest-react-pg.yaml
    templates/{en,vi}/        # CLAUDE.md, AGENTS.md, docs/prd.md, adr.md, plan.md, test-matrix.md, runbook.md
    templates/common/         # .claude/settings.json, .gitignore, .editorconfig, .claude/test-checklist.md
    stacks/                   # pack T1: versions.json + overlay/
      ts-nestjs/  ts-nextjs/  ts-react-vite/  pg-prisma/  monorepo-turbo/  infra-vps-compose/  ci-github/
  test/{unit,integration,fixtures}/
```

Template engine: tự viết hàm nhỏ (`{{path.to.value}}`, `{{#if x}}…{{/if}}`) thay vì Handlebars, để không thêm dependency và dễ snapshot. Nếu thấy thiếu giữa chừng thì chuyển sang Handlebars (đã ghi nhận phương án).

### 3.3 Cài plugin cho dự án: ghi `.claude/settings.json`, không gọi `claude plugin install`

`init` ghi `extraKnownMarketplaces` (`kiemtn-98/cc-ai-stack`) và `enabledPlugins: { "cc@cc-ai-stack": true }` vào `.claude/settings.json` của dự án. Lần đầu mở `claude` trong thư mục, Claude Code hỏi người dùng tin cậy marketplace. Lý do: commit được cho cả team, không cần Claude Code lúc chạy `init`, test được bằng so sánh file. **Phải kiểm chứng ở mốc M1** đúng tên khoá với Claude Code 2.1.332; nếu khác thì sửa template.

### 3.4 Kickoff khi chưa có skill `infra`, `backlog`

`kickoff` chạy chuỗi `discovery → architecture → (infra) → scaffold → (backlog)`. Ở giai đoạn 1, bước `infra` dùng lựa chọn trong manifest (T1 = VPS + Compose) và ghi một đoạn ngắn vào `docs/architecture.md`; bước `backlog` in hướng dẫn "liệt kê task trong `docs/backlog.md`" theo cột "Until then" của `transitions.md`. Không viết tạm skill nửa vời.

### 3.5 Scaffold T1 không có auth

Dự án sinh ra có healthcheck API, một endpoint mẫu kèm test, trang chủ FE gọi API. **Auth (`self-jwt`) là task đầu tiên của backlog**, không nằm trong scaffold: auth phụ thuộc nhiều quyết định nghiệp vụ (đăng ký, quên mật khẩu, vai trò), đặt sẵn sẽ phải sửa nhiều. Playwright smoke chỉ mở trang chủ và kiểm tra dữ liệu từ API.

## 4. Các mốc

| Mốc | Nội dung | Phát hành | Ước lượng |
|---|---|---|---|
| **M1** | Nền CLI: workspace, build, test, `doctor`, manifest schema, ghi file + `managed.json` | — | 1 ngày |
| **M2** | Catalog + engine câu hỏi + i18n + `init` (tương tác và `--preset/--config/--yes/--lang`), template vi/en | npm `0.1.0` (`init` ghi cấu hình) | 2–2,5 ngày |
| **M3** | Skill `kickoff`, `discovery`, `architecture`, agent `architect`; cập nhật `transitions.md` | plugin `0.2.0` | 1,5 ngày |
| **M4** | `cc-ai-stack scaffold` + pack T1 + skill `scaffold` + job A5 hằng đêm | npm `0.2.0`, plugin `0.3.0` | 2,5–3 ngày |
| **M5** | Pilot dự án thật, sửa lỗi, test 3 round, README, cập nhật plan | npm `0.3.0` | 1–2 ngày |

Tổng ≈ 8–10 ngày làm việc (plan tổng ghi ≈ 1 tuần; chênh do thêm lệnh `scaffold` và job A5).

### M1 — Nền CLI

1. `package.json` gốc + `pnpm-workspace.yaml`; `cli/` dùng TypeScript, build `tsup` → `cli/dist/index.js` (ESM, Node ≥ 20, shebang). `files`: `dist`, `assets`.
2. Dependency runtime ghim chính xác: `@clack/prompts`, `zod`, `yaml`, `execa`. Dev: `typescript`, `tsup`, `vitest`, `@vitest/coverage-v8`, `@types/node`.
3. `manifest/schema.ts`: zod schema đúng ví dụ ở mục 4b plan tổng, `schemaVersion: 1`; mọi trường chọn được nhận thêm `auto` và (khi hợp lý) `none`; trường ngoài catalog → `other` + `note` tự do.
4. `fs/writer.ts`: ghi file chỉ khi chưa tồn tại hoặc đã được xác nhận; mọi file do tool tạo ghi vào `.claude-stack/managed.json` (đường dẫn + sha256). Dùng lại ở giai đoạn 1b.
5. `doctor`: kiểm tra `node` (≥ 20), `pnpm`/`corepack`, `git`, `gh` + đăng nhập, `docker` + `docker compose`, `claude`; in bảng ✔/✖ kèm cách cài; exit 1 khi thiếu công cụ **bắt buộc** cho manifest hiện tại (ví dụ thiếu Docker chỉ là cảnh báo nếu không chọn compose).
6. CI: thêm job `cli` vào `validate.yml` (pnpm install --frozen-lockfile, typecheck, lint, `vitest run --coverage`); nâng `actions/checkout`, `setup-node` lên bản dùng Node 24 để hết cảnh báo.
7. Kiểm chứng khoá `extraKnownMarketplaces` / `enabledPlugins` (mục 3.3) trong thư mục tạm.

### M2 — `init`

1. `catalog.ts`: toàn bộ bảng 4b; mỗi lựa chọn: `id`, `label {en, vi}`, `tier: T1|T2|T3`, `requires?` (điều kiện hiện), `implies?` (gợi ý mặc định). Lọc ORM theo ngôn ngữ, gợi ý DB managed khi chọn Vercel… viết thành dữ liệu, không viết thành `if` rải rác.
2. `questions/engine.ts` — **hàm thuần**: `nextQuestion(answers)`, `visibleOptions(question, answers)`, `defaults(answers)`, `back(history)`. Toàn bộ logic điều kiện nằm đây để unit test không cần UI.
3. `questions/ui.ts`: vẽ bằng `@clack/prompts`; T1 gắn "★ Recommended", T2 "(beta)", T3 "(AI-guided)"; luôn có "Let AI suggest" (`auto`); hỗ trợ quay lại câu trước; Ctrl+C thoát không ghi gì.
4. Màn tóm tắt: bảng lựa chọn, cảnh báo cho T3/`auto`, danh sách file sẽ tạo; xác nhận mới ghi.
5. Ngôn ngữ: `--lang` > biến `LANG` (`vi*` → vi) > câu hỏi đầu tiên. `ai.lang` mặc định bằng ngôn ngữ CLI.
6. Ghi file: `.claude-stack/project.yaml`, `CLAUDE.md` (quy tắc chung + khung "Project profile" điền từ manifest), `AGENTS.md` (khi chọn agent khác Claude Code), `.claude/settings.json`, `.claude/test-checklist.md`, `docs/` (prd, adr/0000-template, plan, test-matrix, runbook), `.gitignore`, `.editorconfig`; `git init -b main` + commit đầu (`chore: initialize project with cc-ai-stack`) nếu có `git` và chưa là repo.
7. Thư mục đích đã có file: dừng và báo, trừ khi `--force` (vẫn không ghi đè file đã có, chỉ thêm file thiếu). Ghi đè thật thuộc `update`/`adopt`, không làm ở đây.
8. Cuối `init`: in khối "Next step" (lệnh `cd`, `claude`, `/cc:kickoff`, model opus); hỏi "Chạy kickoff ngay?" → `claude "/cc:kickoff"` qua `execa` với `stdio: inherit`; `--yes` thì **không** tự chạy (tránh tốn token trong CI).
9. Preset `nest-next-pg`, `nest-react-pg` (YAML manifest đầy đủ); `--config <file>` nhận manifest bất kỳ, kiểm tra bằng schema, báo lỗi theo đường dẫn trường.
10. Phát hành npm `0.1.0`: README gói ghi rõ `init` chỉ ghi cấu hình, scaffold đến ở `0.2.0`.

### M3 — Skill đầu dự án

Mỗi skill theo quy ước mục 8 plan tổng (≤ 100 dòng, chi tiết ở `references/`, kết thúc bằng khối "Next step", ≥ 3 prompt eval).

| Skill / agent | Đầu vào | Đầu ra | Cổng duyệt |
|---|---|---|---|
| `kickoff` | `project.yaml`, trạng thái `docs/` | Điều phối, tiếp tục được giữa chừng (đọc header `Status` của từng artifact) | Theo từng bước con |
| `discovery` | Ý tưởng của người dùng, manifest | `docs/prd.md` (mục tiêu, người dùng, use case, yêu cầu phi chức năng, ngoài phạm vi, câu hỏi mở) | **Duyệt PRD** |
| `architecture` | PRD, manifest (giá trị `auto` → đề xuất 2–3 phương án qua `architect`, hỏi bằng `AskUserQuestion`) | `docs/adr/000x-*.md`, `docs/architecture.md` (C4 mức context + container, mermaid), cập nhật manifest khi chốt `auto` | **Duyệt ADR** |
| `architect` (agent, opus, read-only) | PRD + ràng buộc | So sánh phương án ≤ 40 dòng: ưu, nhược, chi phí, rủi ro, đề xuất | — |

Cập nhật `transitions.md`: chuyển dòng `init → kickoff`, `PRD → architecture` lên bảng chính; `validate.py` thêm kiểm tra "lệnh `/cc:<x>` trong bảng chính phải có skill tương ứng" (để không gợi ý lệnh không tồn tại).

### M4 — Scaffold T1

1. `stacks/*/versions.json`: ghim version generator và gói chính; một script `pnpm stacks:check` in bản mới hơn để nâng có chủ đích.
2. `cc-ai-stack scaffold [--dry-run]` đọc manifest, kiểm tra là T1, rồi:
   - Gốc monorepo từ overlay `monorepo-turbo` (`package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, ESLint + Prettier dùng chung).
   - `apps/api`: `@nestjs/cli new` (không git, không install, pnpm) + overlay: Prisma (schema, `PrismaService`, migration đầu), module `health`, endpoint mẫu + unit test + e2e Supertest trên **DB test riêng**, OpenAPI.
   - `apps/web`: `create-next-app` (App Router, TS, Tailwind, ESLint, `--skip-install`, không git) **hoặc** `create-vite --template react-ts` + TanStack Query; trang chủ gọi API; Vitest + Testing Library; Playwright với `webServer` + 1 smoke.
   - `docker-compose.yml` (db, db-test, api, web), `Dockerfile` đa tầng cho api và web, `.env.example`.
   - `.github/workflows/ci.yml` (lint → unit → build → e2e có service Postgres, ngưỡng coverage từ `workflow.coverage`), `deploy.yml` dạng khung (tắt mặc định, chờ skill `infra`/`dev-deploy`).
   - Điền "Project profile" trong `CLAUDE.md` bằng lệnh thật của dự án vừa sinh.
   - Cập nhật `managed.json`.
   Cờ generator (`--yes`, `--skip-install`, `--disable-git`…) **phải kiểm chứng với đúng version đã ghim** ở bước đầu M4; không chép từ trí nhớ.
3. Skill `scaffold`: T1 → chạy lệnh trên, rồi `pnpm install`, lint, test, build, `docker compose up -d` + healthcheck, báo kết quả, sửa nếu lỗi (theo `dev-bugfix`, không nới test); T2/T3 → dẫn dắt bằng generator chính chủ theo `references/ai-guided.md`, nói rõ "không có overlay đã kiểm thử".
4. Job A5 `.github/workflows/scaffold-e2e.yml`: matrix 2 preset; `init --preset --yes` → `scaffold` → install → lint → unit → build → compose up → healthcheck → Playwright smoke → `down -v`; chạy hằng đêm, khi PR sửa `cli/assets/stacks/**` hoặc `cli/src/scaffold/**`, và thủ công; fail hằng đêm → mở issue kèm log (dùng `GITHUB_TOKEN`, quyền `issues: write`).

### M5 — Pilot và chốt

1. Pilot: một dự án nhỏ thật (xem câu hỏi 10.4) từ `npx github:kiemtn-98/cc-ai-stack init` → kickoff → scaffold xanh. Ghi mọi chỗ phải can thiệp tay vào mục 11; mỗi lỗi thành test A1/A2/A5.
2. Test 3 round trên dự án pilot (round 2 Claude in Chrome, round 3 Playwright MCP: form, lỗi API, responsive).
3. README.md + README.vi.md + README gói npm: bỏ nhãn _(planned)_ cho `init`, `doctor`, `scaffold`, `/cc:kickoff`, `/cc:discovery`, `/cc:architecture`, `/cc:scaffold`.
4. Phát hành npm `0.3.0`, plugin `0.3.x`, tag `cc--v0.3.0` bằng `claude plugin tag`.

## 5. Kiểm thử (theo mục 8b plan tổng)

| Lớp | Nội dung cụ thể ở giai đoạn này | Ngưỡng |
|---|---|---|
| A1 Unit | Engine câu hỏi (mọi `requires`, quay lại, mặc định theo `implies`); schema (hợp lệ, thiếu trường, giá trị lạ, `auto`, `other`); render template (snapshot vi + en cho 2 preset); parity key i18n; tính nhất quán catalog (nhãn 2 ngôn ngữ, có tier, `requires` trỏ tới id tồn tại, mọi preset hợp lệ theo schema); `managed.json`; `doctor` với kết quả lệnh giả | 100% pass, coverage `cli/` ≥ 80% lines + branches |
| A2 Integration | Chạy `dist/index.js` thật: `init --preset x --yes` vào thư mục tạm → cây file khớp golden; thư mục có sẵn file → dừng; `--force` không ghi đè; `--config` sai → lỗi chỉ đúng trường; `--lang vi/en`; `doctor` với `PATH` giả; `scaffold --dry-run` liệt kê đúng bước. Không mạng, không AI | 100% pass |
| A3 Cấu trúc | `validate.py` mở rộng (lệnh trong `transitions.md` có skill thật), `claude plugin validate --strict` | Không lỗi |
| A5 Scaffold E2E | Job mục M4.4 | 2/2 preset xanh; xanh 3 đêm liên tiếp trước khi gắn ★ T1 trong CLI (plan tổng yêu cầu 1 tuần → áp dụng khi lên `v1.0`) |
| A6 Eval | ≥ 3 prompt cho mỗi skill mới (`kickoff`, `discovery`, `architecture`, `scaffold`): trigger đúng/không nhầm, artifact đúng chỗ, **dừng ở cổng duyệt**, không sửa code trước khi duyệt; chạy tay bằng `claude plugin eval` | ≥ 90% đạt, 0 vi phạm cổng duyệt |
| A7 Pilot | M5 | Không sửa tay skill giữa chừng |

## 6. File bị ảnh hưởng

- Mới: `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, toàn bộ `cli/src`, `cli/assets`, `cli/test`, `plugins/cc/skills/{kickoff,discovery,architecture,scaffold}/`, `plugins/cc/agents/architect.md`, `evals/`, `.github/workflows/scaffold-e2e.yml`.
- Sửa: `cli/package.json` (build, deps, `files`), `cli/bin/` (bỏ, thay bằng `dist`), `.github/workflows/validate.yml`, `scripts/validate.py` + test, `plugins/cc/skills/next/references/transitions.md`, `plugins/cc/.claude-plugin/plugin.json` (version), README ×3, CHANGELOG, plan tổng (mục 5 cấu trúc repo, mục 11).
- Không đụng: 8 skill `dev-*` (trừ khi pilot lộ lỗi).

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Generator đổi cờ/cấu trúc giữa các bản | Ghim version trong `versions.json`; A5 hằng đêm; `stacks:check` để nâng có chủ đích |
| Prisma đang ở chu kỳ RC (tag `latest` = 8.0.0-rc) | Ghim 7.x stable; nâng lên 8 thành task riêng khi có bản stable |
| TypeScript 7 (bản Go) khác hành vi với công cụ cũ | Ghim theo version mà NestJS/Next đã sinh ra; không ép TS 7 nếu generator chưa hỗ trợ |
| Khoá settings cài plugin theo dự án sai | Kiểm chứng ở M1 trước khi viết template |
| Catalog lớn → engine câu hỏi phức tạp | Logic là dữ liệu + hàm thuần, test A1 phủ từng `requires` |
| Phạm vi trượt (thêm stack, thêm auth) | Ngoài phạm vi ghi ở mục 1; ý mới vào plan tổng, không làm trong giai đoạn này |
| `init` chạy `claude` tốn token ngoài ý muốn | Luôn hỏi trước; `--yes` không bao giờ tự chạy kickoff |

Rollback: mỗi mốc là một PR riêng; bản npm lỗi thì `npm deprecate` và publish bản vá (không `unpublish`).

## 8. Quy trình làm việc

- Mỗi mốc: nhánh `feat/phase1-mN-<tên>` → PR vào `main` → CI xanh → bạn merge. Mốc M4 chạm nhiều file nên chạy `/cc:dev-review` trước PR.
- Commit tiếng Anh, không dòng attribution (theo `~/.claude/CLAUDE.md`).
- Publish npm: tôi chuẩn bị và chạy `--dry-run`; bạn publish trong terminal riêng (2FA).
- Khi xong mỗi mốc: cập nhật mục 11 dưới đây.

## 9. Phương án đã loại

| Phương án | Lý do loại |
|---|---|
| Handlebars/EJS cho template | Thêm dependency cho nhu cầu nhỏ; giữ làm đường lui |
| `commander`/`yargs` cho lệnh | `node:util parseArgs` đủ cho 3 lệnh, ít dependency |
| `create-turbo` để dựng monorepo | Sinh app mẫu của riêng nó, phải xoá đi; overlay gốc tự viết gọn hơn |
| Gọi `claude plugin install` trong `init` | Cần Claude Code lúc init, không commit được cho team (xem 3.3) |
| Đưa auth vào scaffold | Xem 3.5 |

## 10. Quyết định (đã chốt 2026-12-08)

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | Scaffold T1 bằng CLI (mục 3.1), overlay/preset vào `cli/assets/` | Đồng ý |
| 2 | Không có auth trong scaffold (mục 3.5) | Đồng ý |
| 3 | Mỗi mốc một PR, người dùng merge | Đồng ý |
| 4 | Dự án pilot ở M5 | **App quản lý việc cá nhân** (todo/task cá nhân), dựng ở thư mục riêng ngoài repo này |

## 11. Kết quả triển khai

### M1 — Nền CLI (2026-12-08, nhánh `feat/phase1-m1-cli-foundation`)

**Đã làm:** pnpm workspace; `cli/` TypeScript + `tsup` + ESLint + Vitest (bỏ `cli/bin/`); `doctor`; `catalog/ids.ts`; schema manifest + load/save; `fs/writer.ts` + `managed.json`; job CI `cli`, nâng `checkout`/`setup-node` lên v7.

**Kiểm thử:**

| Hạng mục | Kết quả |
|---|---|
| Round 1 — unit + integration (Vitest) | 50/50 pass (100%) |
| Coverage `cli/src` (trừ `index.ts`, chỉ chạy qua tiến trình con) | lines 97,14%, branches 91,01% |
| Typecheck, lint, `validate.sh`, test Python (10/10) | Pass |
| Chạy thật `doctor` trên máy dev, và trên Node 20.12.0 | Pass |
| Round 2, 3 (trình duyệt) | Không áp dụng: M1 không có giao diện web |
| Chưa chạy | gitleaks ở local (chưa cài, CI chạy); job CI mới chỉ chạy khi mở PR |

**Kiểm chứng mục 3.3** (Claude Code 2.1.332, config dir tạm): khoá đúng như dự kiến, template M2 dùng:

```json
{
  "extraKnownMarketplaces": { "cc-ai-stack": { "source": { "source": "github", "repo": "kiemtn-98/cc-ai-stack" } } },
  "enabledPlugins": { "cc@cc-ai-stack": true }
}
```

**Khác với plan / điểm cần chú ý:**

- `execa` ghim 9.6.1 (bản 10 cần Node ≥ 22). `engines` là `>=20.12.0` (yêu cầu của `@clack/prompts`). Build/test cần Node ≥ 22.
- TypeScript 6.0.3 (không phải 7: `typescript-eslint` chưa hỗ trợ); `typescript-eslint` 8.74.0 để không phải bỏ qua `minimumReleaseAge` của pnpm.
- `packageManager` ghim `pnpm@12.23.0` (bản đang có trên máy dev).
- Giá trị `other` được mô tả ở `notes.<đường.dẫn.trường>`. Thêm trường tuỳ chọn `data.search`, `workflow.loadTest/commitHooks/dependencyBot` (có trong bảng 4b nhưng thiếu ở ví dụ).
- `doctor` mới có tiếng Anh; i18n làm ở M2. Chưa đặt version tối thiểu cho Docker Compose (máy dev là 2.3.3, khá cũ) → xét ở M4.
- **M5 cần sửa:** `npx github:kiemtn-98/cc-ai-stack init` sẽ không chạy vì `package.json` gốc là private, không có `bin`. Pilot nên dùng gói npm hoặc `npm pack`.

### M2 — `init` (2026-12-08, nhánh `feat/phase1-m2-init`)

**Đã làm:** catalog câu hỏi dạng dữ liệu; engine hàm thuần + vòng hỏi (quay lại, ghi chú cho `other`); giao diện `@clack/prompts`; i18n vi/en (cả `doctor`); template vi/en; 2 preset; lệnh `init` (`--preset`, `--config`, `--yes`, `--force`, `--lang`); `git init` + commit đầu; version gói `0.1.0` + README.

**Kiểm thử:**

| Hạng mục | Kết quả |
|---|---|
| Round 1 — unit + integration + snapshot (Vitest) | 136/136 pass (100%) |
| Coverage `cli/src` (trừ `index.ts`) | lines ≈ 96,8%, branches ≈ 90,2% |
| Typecheck, lint, `validate.sh` | Pass (gitleaks chỉ chạy trên CI) |
| Giao diện thật trong PTY: hoàn tất, quay lại, Ctrl+C | Pass |
| Cài từ `npm pack` rồi chạy `init`; chạy trên Node 20.12.0 | Pass |
| Round 2, 3 (trình duyệt) | Không áp dụng: không có giao diện web |

**Khác với plan / điểm cần chú ý:**

- **Chỉ publish npm `0.1.0` sau khi M3 merge:** cuối `init` gợi ý `/cc:kickoff`, skill này chưa tồn tại ở plugin 0.1.0. M3 cần sửa dòng "next plugin release" trong `cli/README.md`.
- Câu "Nơi chạy" được hỏi trước câu DB, để chọn Vercel/Netlify/Cloudflare thì gợi ý Neon.
- Preset chỉ khai báo những gì scaffold M4 sẽ sinh: không có shadcn, Redis, Sentry (khác ví dụ ở mục 4b plan tổng).
- Nhãn "★ Khuyên dùng" đã hiện theo M2.3, trước khi có job A5 (mục 5 yêu cầu A5 xanh 3 đêm) → xem lại khi publish.
- `--force` khi đã có `project.yaml` thì dùng lại manifest đó, bỏ qua `--preset`/`--config`.
- Commit đầu chỉ gồm file do tool tạo, không gom file có sẵn của người dùng.
- Dòng hướng dẫn phím của `@clack/prompts` luôn là tiếng Anh. Câu nhập chữ: gõ `<` để quay lại.
- Template nằm ở `assets/templates/common/` không có dấu chấm đầu tên (npm loại `.gitignore` khỏi gói).

### M3 — Skill đầu dự án (2026-12-08, nhánh `feat/phase1-m3-kickoff-skills`)

**Đã làm:** skill `kickoff`, `discovery`, `architecture` (kèm `references/`), agent `architect`; `transitions.md` đưa `init → kickoff`, `PRD → architecture` lên bảng chính; `validate.py` chặn lệnh trong bảng chính không có skill; 11 case eval ở `plugins/cc/evals/`; plugin `0.2.0`.

**Kiểm thử:**

| Hạng mục | Kết quả |
|---|---|
| Test Python của validator | 13/13 pass |
| `validate.sh` (gồm `claude plugin validate --strict`) | Pass; 1 cảnh báo: plugin chưa có icon |
| Eval A6 (`claude plugin eval`, tổng ≈ 7 USD) | 10/11 case 100% ở lượt chạy đủ (2 lần/case); `architecture-approval` 3/3 sau khi sửa grader. 0 vi phạm cổng duyệt |
| CLI (Vitest, chỉ đổi README) | 136/136 pass |
| Round 2, 3 (trình duyệt) | Không áp dụng |

**Lỗi eval tìm ra và đã sửa:** người dùng gõ "Approved" thì `kickoff` tự đánh dấu duyệt, bỏ qua việc cập nhật `CLAUDE.md` và kiểm tra manifest. Sửa: `kickoff` giao việc duyệt cho skill sở hữu tài liệu; mô tả của `discovery`/`architecture` thêm trigger duyệt.

**Điểm cần chú ý:**

- Eval chạy không có `Bash`, `Agent`, `AskUserQuestion`: chưa kiểm được agent `architect`, hộp thoại chọn phương án và bước `npx cc-ai-stack doctor` → kiểm ở pilot M5.
- Eval đặt ở `plugins/cc/evals/` (thay vì `evals/` ở gốc) vì `claude plugin eval` tìm bên trong plugin. Chạy lại: `claude plugin eval plugins/cc --scaffold --allow-tools Write Edit --no-publish`.
- Sau khi merge: publish npm `0.1.0` (`cd cli && npm publish`), và `claude plugin update cc@cc-ai-stack` để có skill mới.
- Quyết định còn treo từ M2: nhãn "★ Khuyên dùng" hiện trước khi job A5 xanh.

### Đổi tên tài khoản GitHub (2026-12-08)

Tài khoản `Trinh-Ngoc-Kiem` đổi thành `kiemtn-98`; mọi tham chiếu đã sửa theo (kể cả các ghi chép cũ trong plan). Tên cũ đang để trống: **không publish hay phát hành gì còn trỏ tới nó**, vì người khác có thể đăng ký lại và phục vụ plugin của họ. Bản npm 0.0.2 đã publish vẫn ghi tên cũ trong README và metadata → publish `0.1.0` để thay.

### M4 — Scaffold T1 (2026-12-08, nhánh `feat/phase1-m4-scaffold`)

**Đã làm:** lệnh `cc-ai-stack scaffold [--dry-run]` (sinh vào thư mục tạm, chỉ chép vào dự án khi mọi bước thành công); 8 stack pack trong `cli/assets/stacks/`; skill `scaffold`; job `scaffold-e2e.yml`; `pnpm stacks:check`; CLI `0.2.0`, plugin `0.3.0`.

**Kiểm thử:**

| Hạng mục | Kết quả |
|---|---|
| Round 1 — Vitest của CLI | 165/165 pass; coverage lines 96,7%, branches 88,5% |
| Chạy thật ở máy dev, cả 2 preset: lint, typecheck, unit, build, e2e API, Playwright, Docker Compose, Playwright trên compose | Pass 2/2. Dự án sinh ra: 6 unit API, 4 unit web, 7 e2e API, 2 Playwright |
| Round 2 — Claude in Chrome (preset Next.js, stack Docker) | Pass; chuỗi HTML hiển thị nguyên văn; lỗi console duy nhất của extension trình duyệt |
| Round 3 — Playwright MCP (preset Next.js) | Tìm ra 1 bug (tràn ngang ở 320px), đã viết test tái hiện trong template rồi sửa. Preset React chỉ có Playwright tự động, chưa test thăm dò |
| Eval A6 `scaffold` | 3/3 case đạt 100% (3 lần/case) sau khi sửa skill; 11 case cũ vẫn 100% |
| Review độc lập (Opus) | 9 phát hiện: sửa 6, ghi nhận 2, bác 1 |

**Bug tìm được khi chạy thật, đã sửa:** pnpm chặn build script; generator sinh `jest.config.ts` trùng; Prisma sinh import đuôi `.ts` khi build Docker; tràn màn hình hẹp.

**Review: không sửa**

- Ghi nhận: bước chép từ thư mục tạm vào dự án không nguyên tử (đĩa đầy giữa chừng thì phải dọn tay bằng git).
- Ghi nhận: ngưỡng coverage của dự án sinh ra chỉ áp cho lines/statements; web chỉ đo `src/items/**`. Branches API đang ≈ 78% do nhánh của decorator.
- Bác: thứ tự ngôn ngữ `--lang` > `LANG` > manifest giữ đúng như M2.

**Khác với plan / điểm cần chú ý:**

- NestJS 12 mặc định ESM + Vitest; dùng `--type cjs` để giữ Jest.
- `versions.json` là một file chung thay vì mỗi pack một file.
- Preset Next.js thêm TanStack Query (hai biến thể web dùng chung component).
- Web gọi API cùng origin qua proxy, không bật CORS. Bỏ `cacheComponents` của `create-next-app`.
- Chỉ hỗ trợ `type: fullstack`; `api`/`frontend` đơn lẻ đi đường AI dẫn dắt.
- Dự án sinh ra cần `.env` (từ `.env.example`), đổi `POSTGRES_PASSWORD` trước khi đưa ra ngoài, và **phải commit `pnpm-lock.yaml`** (CI và Docker dùng `--frozen-lockfile`). Image API còn chứa devDependencies.
- `scaffold` cần Node 22.22.3+ / 24.15+ / 26+. Docker Compose 2.3.3 treo `up --wait` khi container chết thay vì báo lỗi.
- `ci.yml` của dự án sinh ra **chưa chạy trên GitHub** → kiểm ở pilot M5. `deploy.yml` là khung tắt.
- Sau khi merge: publish npm `0.2.0` (skill `scaffold` gọi `npx cc-ai-stack@latest scaffold`), cập nhật plugin.

### M5 — Pilot và chốt (2026-12-08, nhánh `docs/phase1-m5-readme`)

**Pilot:** app quản lý việc cá nhân ở `~/Dev/Other/personal-tasks`, người dùng tự chạy với bản publish (CLI 0.2.0, plugin 0.3.0): `init` → `/cc:kickoff` → `discovery` → `architecture` (3 ADR, bỏ Redis) → `/cc:scaffold`. **Không phải sửa skill giữa chừng.** Hộp thoại chọn phương án chạy đúng.

**Test 3 round trên app pilot:**

| Round | Kết quả |
|---|---|
| 1 | Lint, typecheck, build pass; 10/10 unit, 7/7 e2e API, 2/2 Playwright; `/api/health` qua Docker 200. Coverage API: lines 100%, branches 77,8%; web 100% |
| 2 — Claude in Chrome | Thêm và tải lại đúng; chuỗi HTML hiển thị nguyên văn; không có lỗi console của app |
| 3 — Playwright MCP | 320px, input rỗng, dữ liệu sai gửi thẳng API (400/404), API chết (có thông báo, giữ chữ đang nhập) đều đúng. **1 bug: bấm đúp tạo 2 bản ghi** |

Dữ liệu thử đã xoá, container đã tắt.

**Lỗi pilot đã sửa (mỗi lỗi có test):** bấm đúp tạo bản ghi trùng (test unit + Playwright trong template); "Hồ sơ dự án" thiếu cache/queue/hook…; chỉ ghi Jest dù web dùng Vitest; `.gitignore` thiếu `.idea/`.

**Kiểm thử repo sau khi sửa:** CLI 168/168 pass, coverage lines 96,7%, branches 88,5%; validator 13/13; job `scaffold-e2e` xanh cả 2 preset trên PR #6; template sau sửa: web 5/5 unit, 3/3 Playwright.

**Còn mở:**

- `ci.yml` của dự án sinh ra chưa chạy trên GitHub (pilot chưa push).
- Điều kiện "A5 xanh 3 đêm liên tiếp" (mục 5) chưa đủ thời gian để xác nhận.
- Dự án pilot sinh từ 0.2.0 nên chưa có các bản sửa trên.
- Chuyển sang giai đoạn sau: ngưỡng coverage branches; Caddy + sao lưu cho VPS (pilot phải tự thêm vào backlog).
- Sau khi merge: `cd cli && npm publish`; `claude plugin tag plugins/cc` để tạo tag `cc--v0.3.0`.

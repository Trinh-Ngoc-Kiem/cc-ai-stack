# Plan: Giai đoạn 1b — Tích hợp dự án có sẵn (`detect` / `adopt` / `remove` + skill `onboard`)

- **Trạng thái:** Đã duyệt 2026-12-08 (mục 10); Hoàn thành; M1 merge ở PR #7, M2–M5 ở PR #8; phát hành npm `0.4.0` và plugin `0.4.0` ngày 2026-12-09
- **Ngày tạo:** 2026-12-08
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 4c, 7 — giai đoạn 1b, 8b lớp A2b)
- **Plan trước:** [`plan-phase-1.md`](plan-phase-1.md) (CLI 0.3.0, plugin 0.3.0)
- **Cỡ task:** L → chia 5 mốc, mỗi mốc là một PR

## 1. Mục tiêu

Kết thúc giai đoạn 1b, người dùng có repo đang chạy sẽ làm được:

```bash
cd existing-repo
npx cc-ai-stack@latest detect           # chỉ in manifest đoán được + bằng chứng, không ghi gì
npx cc-ai-stack@latest adopt            # nhận diện → hỏi phần chưa chắc → xem trước diff → ghi trên nhánh riêng
claude "/cc:onboard"                    # (L2) mô tả hiện trạng, chạy test lấy baseline, báo cáo lỗ hổng
npx cc-ai-stack@latest remove           # gỡ đúng những gì tool đã thêm
```

**Xong khi:**

1. Mọi fixture ở mục 5 có golden cho `detect`, và qua được 4 bất biến: `adopt` không đổi byte nào ngoài khối đánh dấu và file mới; chạy `adopt` lần 2 không có diff; `adopt` → `remove` cho `git diff` rỗng; `--dry-run` không ghi file.
2. Pilot trên 1–2 repo thật của người dùng (mục 10.1): không làm hỏng file nào, mọi chỗ nhận diện sai đã thành fixture.
3. Skill `onboard` đạt eval (≥ 3 case) và không sửa code ứng dụng.
4. README hai bản cập nhật đúng thực tế.

**Ngoài phạm vi:** hook an toàn (giai đoạn 2, nên L1 ở 1b **chưa** cài hook), skill `backlog` (giai đoạn 2, onboard chỉ ghi `docs/backlog.md`), lệnh `add`/`update` (giai đoạn 4), manifest nhiều app `apps: [...]` (xem 3.2).

## 2. Hiện trạng (đã khảo sát 2026-12-08)

| Thành phần | Hiện có | Dùng lại / phải đổi ở 1b |
|---|---|---|
| `cli/src/index.ts` | `parseArgs`, lệnh `init`, `scaffold`, `doctor` | Thêm `detect`, `adopt`, `remove` và cờ `--level`, `--no-branch` |
| `fs/writer.ts` | Chặn path ngoài project và symlink; chỉ tạo file chưa có; `managed.json` = `{schemaVersion:1, files:{path: sha256}}` | **Phải mở rộng:** ghi khối và khoá JSON, không chỉ file nguyên vẹn (mục 3.3) |
| `manifest/schema.ts` | zod strict, mọi trường bắt buộc, nhận `auto`/`none`/`other` | `detect` ra giá trị `auto` cho trường không đoán được → không cần đổi schema bắt buộc; thêm trường tuỳ chọn `origin` (mục 3.1) |
| `catalog/ids.ts` | Toàn bộ id lựa chọn | Bảng dấu hiệu nhận diện map vào đúng id này |
| `questions/engine.ts`, `flow.ts`, `ui.ts` | Engine thuần + clack | Dùng lại để hỏi trường tin cậy thấp, câu hỏi điền sẵn giá trị đoán |
| `render/render.ts` | `{{x}}`, `{{#if}}` | Dùng cho template khối |
| `templates/{en,vi}/CLAUDE.md`, `AGENTS.md` | Bản cho dự án mới (có quy tắc + Hồ sơ dự án) | Cần bản **khối** riêng cho adopt, ngắn hơn, nhường quyền cho quy tắc có sẵn (mục 3.4) |
| `templates/common/claude/settings.json` | `extraKnownMarketplaces` + `enabledPlugins` | Nội dung deep-merge vào settings có sẵn |
| `init.ts` | Hàm `commit()` git, `isInUse` | Tách phần git ra `git/` dùng chung (nhánh, kiểm tra working tree, commit) |
| `plugins/cc/skills/next/references/transitions.md` | Dòng `adopt (L2) → /cc:onboard` đang ở bảng _planned_ | Chuyển lên bảng chính khi có skill `onboard` |
| `scripts/validate.py` | Kiểm tra lệnh `/cc:<x>` trong bảng chính phải có skill | Không đổi, tự bắt lỗi nếu quên tạo skill |
| Test | 168 test Vitest, coverage lines 96,7% / branches 88,5%; `vitest.config.ts` chỉ chạy `test/**/*.test.ts` | Fixture repo đặt trong `cli/test/fixtures/repos/` → phải loại khỏi ESLint, typecheck và tránh nhầm thành test |

**Mức độ ảnh hưởng:** chủ yếu là code mới (`detect/`, `merge/`, `git/`, 3 lệnh). Chỗ chạm code cũ có rủi ro: `writer.ts` + định dạng `managed.json` (init đang dùng) và tách `commit()` khỏi `init.ts`. Cả hai đã có test, chỉ cần giữ xanh. Template `init` không đổi.

## 3. Quyết định thiết kế

### 3.1 `detect` là hàm thuần trên một "repo ảo"

`detect(repo: RepoView): Detection`, trong đó `RepoView` chỉ có `list(glob)` và `read(path)` (giới hạn kích thước, bỏ qua `node_modules`, `.git`, `dist`, `vendor`, `.venv`…). Unit test truyền repo dựng trong bộ nhớ, integration test dùng fixture thật.

```ts
type Finding = { value: string | string[]; confidence: 'high' | 'medium' | 'low'; evidence: string[] };
type Detection = { fields: Record<FieldPath, Finding>; apps: AppFinding[]; existingAgents: string[]; warnings: string[] };
```

- Mỗi luật nhận diện là **dữ liệu** (bảng 4c của plan tổng): file đánh dấu / dependency / nội dung → `field = id` + độ tin cậy. Thêm stack mới = thêm dòng, không thêm `if`.
- Xung đột (ví dụ vừa `jest.config` vừa `vitest.config`) → chọn theo số bằng chứng, hạ độ tin cậy xuống `low`, ghi cảnh báo.
- Không đoán được → `auto` (tin cậy `low`). `workflow.tasks` luôn hỏi; `type` gần như luôn `low`.
- Stack ngoài catalog (ví dụ Godot, Elixir) → `other` + `notes` mô tả bằng chứng (`project.godot`) để manifest vẫn hợp lệ.
- Manifest ghi thêm trường tuỳ chọn `origin: adopt` (mặc định `init`) để `kickoff`/`onboard`/`next` biết đây là dự án có sẵn và **không** đề xuất scaffold. Đây là thay đổi tương thích ngược, giữ `schemaVersion: 1`.

### 3.2 Monorepo nhiều app: giữ một manifest, chưa làm `apps: [...]` (đã duyệt)

Schema hiện tại một backend + một frontend. Làm `apps: [...]` là đổi schema (v2), kéo theo template, catalog, engine câu hỏi, `scaffold`. Đề xuất cho 1b:

- `detect` vẫn liệt kê **mọi** app tìm được (`apps` trong kết quả, in ra ở `detect`).
- Manifest lấy một backend + một frontend chính (ưu tiên thư mục `apps/api`, `apps/web`, hoặc app có nhiều bằng chứng nhất); các app còn lại ghi vào `notes.layout` và vào khối `CLAUDE.md` để agent biết.
- Manifest nhiều app chuyển sang giai đoạn 3 khi có nhu cầu thật từ pilot.

### 3.3 `managed.json` ghi được cả khối và khoá JSON

Mở rộng nhưng vẫn đọc được bản cũ:

```json
{
  "schemaVersion": 1,
  "files":  { "docs/runbook.md": "<sha256>" },
  "blocks": { "CLAUDE.md": { "hash": "<sha256 của khối>", "createdFile": false } },
  "json":   { ".claude/settings.json": { "createdFile": false, "keys": { "enabledPlugins.cc@cc-ai-stack": true, "extraKnownMarketplaces.cc-ai-stack": { "...": "..." } } } }
}
```

- `files`: file do tool tạo nguyên vẹn (như `init`). `remove` xoá nếu hash còn khớp; đã bị sửa → hỏi (với `--yes`: giữ lại, báo).
- `blocks`: khối `<!-- cc-ai-stack:begin -->` … `<!-- cc-ai-stack:end -->` trong Markdown, `# cc-ai-stack:begin` … `# cc-ai-stack:end` trong `.gitignore`. `remove` gỡ khối và đúng một dòng trống tool đã chèn; nếu tool tạo cả file (`createdFile`) và sau khi gỡ file rỗng → xoá file.
- `json`: chỉ những khoá lá tool thêm, kèm giá trị đã ghi. `remove` chỉ xoá khoá khi giá trị còn đúng như đã ghi; khoá cha rỗng do tool tạo thì xoá. Không bao giờ ghi đè khoá người dùng đã có (khoá trùng có giá trị khác → bỏ qua và báo).
- Ghi JSON giữ thụt lề và dòng cuối của file gốc, khoá mới thêm vào cuối, để `adopt` → `remove` trả lại đúng byte với file định dạng chuẩn. File có định dạng lạ (thụt lề trộn, khoá trùng) → test ghi nhận là chỉ đảm bảo bằng nhau về **nội dung JSON**, không bằng nhau về byte; nói rõ trong tóm tắt trước khi ghi.

### 3.4 Nội dung thêm vào repo theo mức

| Mức | Tạo / sửa |
|---|---|
| **L0** | Khối trong `CLAUDE.md` (tạo file nếu chưa có); deep-merge `.claude/settings.json` (marketplace + `enabledPlugins`) |
| **L1** (mặc định) | L0 + `.claude-stack/project.yaml`; khối trong `AGENTS.md` khi chọn agent khác Claude Code; `.claude/test-checklist.md`; khối `.gitignore` (`.claude/settings.local.json`) nếu chưa bị ignore; template `docs/` **chỉ khi chưa có**: `adr/0000-template.md`, `plan.md`, `test-matrix.md`, `runbook.md` (không tạo `prd.md`: dự án có sẵn không bắt đầu từ PRD) |
| **L2** | L1 + khối "Next step" hướng tới `/cc:onboard`, hỏi có chạy `claude "/cc:onboard"` ngay không (như `init` hỏi kickoff; `--yes` thì không chạy) |

Khối `CLAUDE.md` cho adopt (template mới `templates/{en,vi}/adopt/claude-block.md`, ~20 dòng): trỏ tới `.claude-stack/project.yaml`; **"Quy tắc có sẵn trong file này, `AGENTS.md`, `.cursorrules`, `.cursor/rules/`, `.github/copilot-instructions.md` được ưu tiên"** (liệt kê đúng những file `detect` tìm thấy); quy trình `/cc:dev-workflow`; cổng duyệt; Hồ sơ dự án rút gọn ghi rõ "đã nhận diện, chưa kiểm chứng — chạy `/cc:onboard`". Ngôn ngữ khối theo `ai.lang`.

### 3.5 An toàn khi ghi

1. Phải là git repo; working tree bẩn (kể cả file chưa track, trừ file bị ignore) → dừng, báo, gợi ý commit/stash. Không có cờ vượt qua ở 1b.
2. Mặc định tạo nhánh `chore/adopt-cc-ai-stack` từ HEAD và **commit** trên nhánh đó (`chore: adopt cc-ai-stack`), không push; in gợi ý `gh pr create`. `--no-branch` → ghi trên nhánh hiện tại, không commit (mục 10.2). Nhánh đã tồn tại → dừng, báo.
3. Luôn in danh sách tạo/sửa + diff trước khi hỏi xác nhận. `--dry-run`: in rồi thoát 0, không đụng git. `--yes`: không hỏi, trường tin cậy thấp thành `auto`, `tasks` thành `auto`.
4. Mọi path đi qua `resolveTarget` (đã chặn symlink, `..`). Đọc file khi nhận diện cũng không đi theo symlink ra ngoài repo.
5. Diff: dùng gói `diff` (jsdiff, ghim version) thay vì tự viết LCS — ít rủi ro, nhỏ, không phụ thuộc phụ (đã duyệt).

### 3.6 Skill `onboard` (pha 2, không sửa code ứng dụng)

`plugins/cc/skills/onboard/SKILL.md` (≤ 100 dòng) + `references/report-template.md`, `references/gaps.md` (danh mục lỗ hổng và mức ưu tiên):

1. Đọc `project.yaml` (`origin: adopt`), khối `CLAUDE.md`, quy tắc có sẵn. Đọc codebase có chọn lọc theo `cc:dev-token-efficiency`.
2. Điền "Hồ sơ dự án" (gọi lại các bước của `cc:dev-project-setup`, không chép nội dung).
3. `docs/architecture.md` — kiến trúc **hiện trạng** (C4 context + container, mermaid); `docs/adr/0000-existing-decisions.md` — quyết định đã có, mỗi cái kèm bằng chứng.
4. Chạy test có sẵn để lấy baseline (số test, pass %, coverage). Không có lệnh test hoặc test cần DB thật → ghi "chưa chạy được" và lý do, **không** tự dựng hạ tầng. Không bao giờ trỏ test vào DB có dữ liệu thật.
5. `docs/adoption-report.md`: hiện trạng, baseline, lỗ hổng theo ưu tiên (secret trong repo, không có test, không CI, không e2e, thiếu `.env.example`, lỗi manifest so với code), đề xuất việc tiếp theo. **Cổng duyệt: duyệt báo cáo.**
6. Sửa `project.yaml` khi code cho thấy nhận diện sai (đổi trường `auto` thành giá trị thật), hỏi trước.
7. Kết thúc bằng khối "Next step" → backlog (đến giai đoạn 2 thì `/cc:backlog`, trước đó liệt kê trong `docs/backlog.md`).

Không thêm sub-agent mới: phần đọc rộng dùng `Explore` có sẵn, giới hạn độ dài báo cáo.

## 4. Các mốc

| Mốc | Nội dung | Phát hành | Ước lượng |
|---|---|---|---|
| **M1** | `detect/` + lệnh `detect` + fixture repo + golden | — | 1,5 ngày |
| **M2** | `merge/` (khối Markdown, khối `.gitignore`, deep-merge JSON), mở rộng `managed.json`, lệnh `remove` | — | 1 ngày |
| **M3** | `git/` dùng chung, lệnh `adopt` L0/L1/L2 (hỏi, tóm tắt + diff, nhánh, dry-run), template khối vi/en | npm `0.4.0` | 1,5 ngày |
| **M4** | Skill `onboard` + references + eval; `transitions.md`; `kickoff`/`next` nhận biết `origin: adopt` | plugin `0.4.0` | 1 ngày |
| **M5** | Pilot trên repo thật, sửa lỗi thành fixture, test 3 round, README, cập nhật plan | npm `0.4.x` | 1 ngày |

Tổng ≈ 6 ngày (plan tổng ghi 4–5 ngày; chênh do mở rộng `managed.json` cho khoá JSON và bộ bất biến round-trip).

### M1 — Nhận diện

1. `detect/repo.ts`: `RepoView` trên đĩa (bỏ thư mục rác, giới hạn 1.000 file liệt kê ở 4 cấp, đọc tối đa 256 KB/file, không theo symlink) và trong bộ nhớ (cho unit test).
2. `detect/rules.ts`: bảng luật theo plan tổng 4c — ngôn ngữ + package manager (lockfile), monorepo (`pnpm-workspace.yaml`, `turbo.json`, `nx.json`, `workspaces`), framework (dependency + file cấu hình), dữ liệu (`prisma/schema.prisma` → provider, `drizzle.config.*`, `alembic.ini`, image DB trong compose), test (config + script), lint, commit hook, dependency bot, CI/infra, git host (từ `git remote`, chạy ngoài hàm thuần), agent có sẵn.
3. `detect/detect.ts`: gộp kết quả, chấm độ tin cậy, chọn app chính (3.2), sinh manifest hợp lệ (đi qua `parseManifest`) + danh sách bằng chứng.
4. Lệnh `detect [dir] [--json]`: in bảng trường / giá trị / độ tin cậy / bằng chứng; `--json` cho debug và golden. Không ghi gì.
5. Fixture `cli/test/fixtures/repos/` (chỉ file đánh dấu, không có code thật, không có `node_modules`):
   - `ts-nest-next-monorepo` (pnpm + turbo, Prisma Postgres, Jest + Vitest + Playwright, GitHub Actions)
   - `js-express-no-tests` (npm, không test, không CI, có file `.env` bị commit → cảnh báo)
   - `py-fastapi` (uv/`pyproject.toml`, SQLAlchemy + Alembic, pytest, GitLab CI)
   - `existing-agents` (đã có `CLAUDE.md` có quy tắc, `.claude/settings.json` có `permissions` + `hooks`, `.cursorrules`, `AGENTS.md`)
   - `unknown-stack` (Godot `project.godot`) → `other` + `notes`
   - `conflicting-signals` (vừa Jest vừa Vitest, hai lockfile) → độ tin cậy thấp + cảnh báo
6. Loại `test/fixtures/repos/**` khỏi ESLint, `tsc`, Vitest `include`; chặn fixture chứa `.git` (test tự `git init` trong thư mục tạm).

### M2 — Ghép và gỡ

1. `merge/markdown-block.ts`: `upsertBlock(text, block, style)` / `removeBlock(text)`; khối đã có → thay nội dung; có nhiều khối hoặc thiếu dấu kết thúc → lỗi rõ ràng, không ghi.
2. `merge/json.ts`: `mergeJson(text, patch)` → `{text, addedKeys, conflicts}`; `unmergeJson(text, addedKeys)`; giữ thụt lề + dòng cuối; JSON hỏng → dừng, không ghi.
3. `fs/writer.ts` + `managed.json`: thêm `blocks`, `json`; đọc được file cũ chỉ có `files`. Init vẫn ghi như cũ.
4. Lệnh `remove [--dir] [--yes] [--dry-run]`: đọc `managed.json`, gỡ khối / khoá / file theo 3.3, in danh sách trước khi làm; file hoặc khối đã bị người dùng sửa → hỏi từng cái (`--yes` giữ lại). Cuối cùng xoá `managed.json` và `.claude-stack/` nếu rỗng. Dùng được cho cả dự án sinh từ `init`.

### M3 — `adopt`

1. Tách `git/` từ `init.ts`: `isRepo`, `isClean`, `createBranch`, `commit`. `init` dùng lại, test cũ phải xanh không sửa.
2. `commands/adopt.ts`: kiểm tra git sạch → `detect` → (tương tác) hỏi trường `low` + `workflow.tasks` + mức L0/L1/L2 + ngôn ngữ, câu hỏi điền sẵn giá trị đoán, dùng lại engine/ui → kế hoạch ghi (danh sách file tạo/sửa + diff) → xác nhận → nhánh → ghi → commit → khối "Next step".
3. Đã có `.claude-stack/project.yaml` → dùng lại manifest, không hỏi lại; chỉ cập nhật khối nếu khác (bất biến idempotent).
4. Cờ: `--level 0|1|2` (mặc định 1), `--dry-run`, `--yes`, `--lang`, `--no-branch`, `--dir`.
5. Template `templates/{en,vi}/adopt/claude-block.md`, `agents-block.md`; i18n các chuỗi mới (parity vi/en được test sẵn bắt).
6. Phát hành npm `0.4.0`.

### M4 — Skill `onboard`

1. Skill + references theo 3.6; khối "Next step" đúng khuôn.
2. Eval trong `plugins/cc/evals/` (fixture là bản sao một repo M1 đã chạy `adopt --yes`):
   - `onboard-adopted-repo`: nên trigger; tạo đủ 3 artifact, không sửa file ngoài `docs/`, `CLAUDE.md`, `.claude-stack/`
   - `onboard-not-for-new-project`: repo `origin: init` chưa scaffold → không dùng onboard, gợi ý `kickoff`
   - `onboard-no-test-command`: không có test → báo cáo ghi "chưa chạy được baseline", không tự cài framework test
   - `onboard-vietnamese`: prompt tiếng Việt, artifact tiếng Việt
3. `transitions.md`: chuyển dòng `adopt (L2) → onboard` lên bảng chính; thêm dòng `adopt (L0/L1) → /cc:dev-project-setup hoặc /cc:onboard`. `kickoff` gặp `origin: adopt` → chuyển sang `onboard`, không scaffold.
4. Phát hành plugin `0.4.0`.

### M5 — Pilot và chốt

1. Mỗi repo pilot (mục 10.1): `detect` → so với thực tế, ghi sai lệch → `adopt --dry-run` → `adopt` (L2) trên nhánh → `/cc:onboard` → `remove` trên một bản sao để thử round-trip. Không push, không merge vào nhánh chính của repo pilot trừ khi người dùng tự làm.
2. Mỗi chỗ nhận diện sai → fixture mới + golden, sửa luật.
3. Test 3 round (mục 5), README.md + README.vi.md (lệnh `adopt`/`detect`/`remove`, bỏ "planned"), CHANGELOG, mục 11.

## 5. Kiểm thử

| Lớp | Nội dung | Tiêu chí |
|---|---|---|
| A1 Unit | Từng luật nhận diện (khớp, không khớp, xung đột); chấm độ tin cậy; chọn app chính; manifest sinh ra luôn hợp lệ theo schema; `upsertBlock`/`removeBlock` (chưa có, đã có, nhiều khối, thiếu dấu kết thúc, CRLF); `mergeJson`/`unmergeJson` (khoá trùng giá trị khác, mảng, thụt lề 2/4/tab, JSON hỏng); `managed.json` bản cũ; snapshot khối vi/en | 100% pass; coverage `cli/` ≥ 80% lines + branches (giữ quanh mức hiện tại ~96/88) |
| A2b Integration | Chạy `dist/index.js` trên bản sao từng fixture đã `git init` + commit: `detect --json` = golden; `adopt --yes` chỉ đổi khối + file mới (so byte từng file cũ ngoài khối); `adopt` lần 2 = không diff; `adopt` → `remove --yes` → `git status --porcelain` rỗng; `--dry-run` không đổi gì (kể cả nhánh); working tree bẩn → exit 1, không đổi gì; `--no-branch`; `--level 0/1/2` đúng tập file; nhánh đã tồn tại → dừng; `remove` khi người dùng sửa khối → giữ lại | 100% pass; mỗi fixture ≥ 1 golden |
| A2 Integration (cũ) | `init` sau khi tách `git/` | Không đổi, 100% pass |
| A3 Cấu trúc | `validate.py`, `claude plugin validate --strict` với skill `onboard` và `transitions.md` mới | Không lỗi |
| A6 Eval | 4 case `onboard` (M4.2) + 15 case cũ | ≥ 90% đạt; không case nào sửa code ứng dụng |
| A7 Pilot | M5 | Không hỏng file, sai lệch nhận diện đều thành fixture |

**Test 3 round khi xong giai đoạn:**

| Round | Áp dụng |
|---|---|
| 1 — Unit | A1 + A2/A2b + A3 như trên, kèm coverage |
| 2 — Claude in Chrome | Giai đoạn này không có giao diện web. Thay bằng (đã duyệt): chạy `adopt` tương tác thật trong terminal trên repo pilot (hỏi, quay lại, Ctrl+C không ghi gì), và nếu repo pilot có web app thì mở app qua Chrome để xác nhận `adopt` không làm hỏng chạy app |
| 3 — Playwright MCP | Như trên: nếu repo pilot có e2e/web, chạy e2e có sẵn của repo trước và sau `adopt` → kết quả phải như nhau. Không có web → ghi "không áp dụng" |

Bug tìm được → test tái hiện trong A1/A2b (fixture mới nếu do repo lạ), sửa, chạy lại.

## 6. File bị ảnh hưởng

| File | Thay đổi |
|---|---|
| `cli/src/index.ts` | Thêm 3 lệnh, cờ, help |
| `cli/src/detect/{repo,rules,detect,format}.ts` | Mới |
| `cli/src/merge/{markdown-block,json}.ts` | Mới |
| `cli/src/git/git.ts` | Mới, tách từ `init.ts` |
| `cli/src/commands/{detect,adopt,remove}.ts` | Mới |
| `cli/src/commands/init.ts` | Dùng `git/` (không đổi hành vi) |
| `cli/src/fs/writer.ts` | `managed.json` thêm `blocks`, `json`; hàm ghi khối / khoá |
| `cli/src/manifest/schema.ts` | Thêm `origin` tuỳ chọn |
| `cli/src/i18n/{en,vi}.json` | Chuỗi mới |
| `cli/assets/templates/{en,vi}/adopt/*` | Mới |
| `cli/test/{unit,integration}/*`, `cli/test/fixtures/repos/**`, golden | Mới |
| `cli/eslint.config.js`, `cli/tsconfig.json`, `cli/vitest.config.ts` | Bỏ qua fixture repo |
| `cli/package.json` | Dependency `diff`, version `0.4.0` |
| `plugins/cc/skills/onboard/**`, `plugins/cc/evals/onboard-*` | Mới |
| `plugins/cc/skills/kickoff/SKILL.md`, `next/references/transitions.md` | Nhận biết `origin: adopt`, chuyển dòng planned |
| `plugins/cc/.claude-plugin/plugin.json` | `0.4.0`, mô tả thêm onboard |
| `README.md`, `README.vi.md`, `cli/README.md`, `CHANGELOG.md` | Cập nhật |
| `docs/plan-claude-stack-ai.md` | Trạng thái + mục 11 |

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Làm hỏng cấu hình có sẵn của người dùng | Chỉ khối đánh dấu + khoá JSON mới, không ghi đè khoá trùng; bất biến byte A2b; nhánh riêng; dry-run + diff; `remove` |
| Round-trip JSON không giữ đúng byte với định dạng lạ | Giữ thụt lề + dòng cuối; với định dạng lạ thì báo trước và test bằng nhau về nội dung |
| Nhận diện sai trên repo thật | Bằng chứng + độ tin cậy; trường `low` luôn hỏi; `--yes` dùng `auto` thay vì đoán; pilot → fixture |
| Quét repo lớn chậm / đọc file nhạy cảm | Bỏ thư mục rác, giới hạn số file + kích thước; **không đọc nội dung `.env*`**, chỉ ghi nhận sự tồn tại |
| `onboard` chạy test chạm DB thật | Skill cấm rõ; chỉ chạy lệnh test đã xác định là an toàn, hỏi khi không chắc; eval kiểm tra |
| Tách `git/` làm vỡ `init` | Test `init` giữ nguyên, phải xanh trước khi thêm `adopt` |
| Fixture repo bị công cụ của chính repo này đọc nhầm (ESLint, pnpm, Claude Code đọc `CLAUDE.md` lồng) | Loại khỏi config; fixture `CLAUDE.md` chỉ chứa nội dung giả vô hại |

## 8. Lưu ý triển khai / vận hành

- Dependency mới: `diff` ghim bản chính xác, kiểm tra version mới nhất khi bắt đầu M3.
- Không cần biến `.env` hay migration.
- Sau merge M3: `cd cli && npm publish` (`0.4.0`). Sau merge M4: tăng `plugin.json`, `claude plugin tag plugins/cc`, `claude plugin update cc@cc-ai-stack`.
- Người dùng adopt repo có `.claude/settings.json` commit chung team: lần đầu mở `claude`, cả team được hỏi tin cậy marketplace — ghi vào README.

## 9. Phương án đã cân nhắc, không chọn

| Phương án | Lý do không chọn |
|---|---|
| `adopt` ghi đè `CLAUDE.md` bằng template `init` | Vi phạm nguyên tắc 4c.1 |
| Lưu bản sao file gốc trong `managed.json` để `remove` khôi phục | Có thể chép secret/nội dung lớn vào repo; khoá JSON + khối là đủ |
| Nhận diện bằng AI ngay trong CLI | Tốn token, không test lặp lại được; AI để cho `onboard` |
| Làm manifest nhiều app ngay ở 1b | Đổi schema lan rộng; chờ nhu cầu thật (3.2) |

## 10. Quyết định (đã chốt 2026-12-08)

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | Repo pilot ở M5 | `~/Dev/Other/BlockPuzzle` (Godot, thử stack ngoài catalog) + một repo web có sẵn mà người dùng được phép thử (trong `~/Dev/Hypertek` hoặc `~/Dev/TQA`, chọn cụ thể khi tới M5). Chỉ chạy trên nhánh local, không push |
| 2 | `adopt` có tự commit trên nhánh `chore/adopt-cc-ai-stack` không | Có (giống `init`), không push; `--no-branch` thì không commit |
| 3 | Monorepo nhiều app (3.2) | Giữ một manifest ở 1b, app phụ ghi vào `notes`; `apps: [...]` để giai đoạn 3 |
| 4 | Dependency `diff` cho phần xem trước (3.5) | Dùng `diff` |
| 5 | Round 2–3 (mục 5) | Thay bằng test tương tác trong terminal + chạy e2e có sẵn của repo pilot trước/sau `adopt`; repo có web thì mở app qua Chrome để xác nhận không hỏng |

## 11. Kết quả triển khai

### M1 — Nhận diện (2026-12-08, nhánh `feat/phase1b-m1-detect`)

**Đã làm:** `detect/{repo,rules,packages,detect}.ts`, `commands/detect.ts`, lệnh `detect [dir] [--json] [--lang]`, trường manifest tuỳ chọn `origin`, chuỗi i18n, 6 fixture repo + golden, loại `test/fixtures` khỏi ESLint và `tsc`.

**Khác so với plan:**

- Tách thêm `detect/packages.ts` (đọc dependency); phần định dạng nằm trong `commands/detect.ts` thay vì `detect/format.ts`.
- Thành phần tuỳ chọn không thấy dấu hiệu (cache, queue, CI, unit, e2e, lint…) ghi `none` với độ tin cậy `medium`, không ghi `auto`, để `adopt` không phải hỏi quá nhiều. `db`, `orm`, `auth`, hạ tầng, `tasks` vẫn là `auto` / `low`.
- Bỏ qua thư mục `fixtures/`, `__fixtures__/`; chạy `git` với `core.fsmonitor=false`; không đọc nội dung `.env*` và không in URL remote.

**Kiểm thử:**

| Hạng mục | Kết quả |
|---|---|
| Round 1 — Vitest toàn bộ CLI | 239/239 pass (100%), trong đó 71 test mới |
| Coverage `cli/src` (trừ `index.ts`) | lines 97,71%, branches 90,01%; `src/detect` lines 99,29%, branches 93,18% |
| Typecheck, lint, `validate.sh` | Pass (gitleaks chưa cài ở local, CI chạy) |
| Chạy thật `detect` trên repo này, `personal-tasks`, `BlockPuzzle` | Kết quả đúng với stack thực tế |
| Round 2, 3 | Không áp dụng cho M1 (lệnh chỉ đọc, không có giao diện web) |

**Chưa làm / giới hạn:**

- Chỉ quét 4 cấp thư mục: file đánh dấu nằm sâu hơn không được thấy.
- Unit test chỉ nhận diện qua dependency / file cấu hình; dự án dùng test runner có sẵn (`node --test`) sẽ ra `none`.
- Luật cho Java, C#, PHP, Ruby, Rust mới được test bằng repo trong bộ nhớ, chưa thử trên repo thật.

**Review độc lập (Opus, 2026-12-08):** 12 phát hiện; sửa 10 (test tái hiện ở `cli/test/unit/detect-review.test.ts`), bác 2.

- Đã sửa: regex bị treo trên file cố ý dựng (tới 45 giây); tên file chứa mã điều khiển terminal được in thẳng; sai ngôn ngữ khi dự án Python có `package.json` cho asset; `pyproject.toml` coi mọi chuỗi là dependency; không đọc `requirements/*.txt`; Java bị nhận là Kotlin; Elixir (Phoenix) không được nêu tên; `package.json` có BOM; thiếu `cargo-test` và Eloquent; file khai báo quá lớn bị bỏ qua im lặng. Kèm theo: golden thiếu thì test fail thay vì tự sinh.
- Bác: thư mục con lấy remote của repo cha (đúng là cùng repo đó); các package dùng test runner khác nhau không cảnh báo (monorepo Jest + Vitest là bình thường, package chính quyết định).
- Chưa làm: mới có khoảng 30 trên 130 luật được test riêng.

### M2–M4 — Ghép/gỡ, `adopt`, skill `onboard` (2026-12-09, nhánh `feat/phase1b-m2-m4-adopt`)

**Đã làm:**

- M2: `merge/{markdown-block,json}.ts`, `managed.json` thêm `blocks` và `json`, lệnh `remove`.
- M3: `git/git.ts` (init dùng lại, test `init` không sửa), `adopt/plan.ts`, lệnh `adopt` với `--level`, `--dry-run`, `--yes`, `--no-branch`, template khối vi/en, dependency `diff@9.0.0`, CLI `0.4.0`.
- M4: skill `onboard` + 2 references + 4 eval, `transitions.md`, `kickoff`/`scaffold` nhận biết `origin: adopt`, plugin `0.4.0`.
- README hai bản, `cli/README.md`, CHANGELOG.

**Khác so với plan:**

- JSON được chèn/gỡ trực tiếp trên text, không ghi lại cả file bằng `JSON.stringify`. Round-trip giữ đúng byte (kể cả mảng một dòng, tab, CRLF, BOM, object rỗng có khoảng trắng sau khi sửa theo review), nên không cần cảnh báo "định dạng lạ" ở 3.3. `managed.json` lưu khoá dạng `{path: [cha, con], value}` kèm danh sách `parents` do tool tạo.
- `adopt` lần sau giữ nguyên khối đã bị sửa (không ghi đè), thay vì cập nhật mọi khối khác biệt.
- `CLAUDE.md` / `AGENTS.md` là symlink → bỏ qua và báo. File không phải UTF-8 → dừng, không ghi.
- File bị git ignore được ghi nhưng không commit, có thông báo.
- Dự án tạo bằng `init` → `adopt` không làm gì.
- `remove` giữ bản ghi của những mục được giữ lại để chạy lại được.
- `scripts/test_validate.py`: ví dụ "lệnh planned" đổi từ `/cc:onboard` sang `/cc:backlog`.

**Kiểm thử:**

| Hạng mục | Kết quả |
|---|---|
| Round 1 — Vitest toàn bộ CLI | 309/309 pass (100%) |
| Coverage `cli/src` (trừ `index.ts`) | lines 97,14%, branches 89,3% |
| Typecheck, lint, `validate.sh`, `test_validate.py` (13/13) | Pass (gitleaks chưa cài ở local) |
| Eval `onboard` (4 case, 1 lần) | 3/4 pass, điểm 93,75%. `onboard-adopted-repo` fail vì sandbox eval trên máy này chặn Bash nên không lấy được baseline |
| Chạy `onboard` headless ngoài sandbox, cùng fixture | Đủ 3 artifact, baseline `node --test` 1/1, chỉ đổi `CLAUDE.md` và `docs/` |
| Eval `kickoff` (3 case) | 3/3 pass |
| Eval `scaffold` (3 case) | `tested-stack` pass; `untested-stack` 0,67 do sandbox (HEAD cũng vậy); `not-for-features` fail 1 lần, chạy lại 3/3 pass |
| Eval `discovery`, `architecture` (9 case) | Chưa chạy lại (skill không đổi) |
| `adopt` tương tác trong terminal giả (pty) | Nhận mặc định → commit trên nhánh, tree sạch; Ctrl+C → không ghi gì |
| Pilot trên **bản sao** `BlockPuzzle` | `adopt` L2 chỉ thêm; lần 2 không diff; `remove` → không còn khác biệt. Sửa 1 lỗi hiển thị (test `[A-12]`) |
| Round 2, 3 (Chrome, Playwright) | Chưa làm: cần repo web pilot |

**Còn lại:**

- M5: chọn repo web pilot; `~/Dev/Other/BlockPuzzle` **không phải git repo** nên muốn adopt thật phải `git init` trước.
- Review độc lập (`/cc:dev-review`) trước khi tạo PR.
- Phát hành npm `0.4.0` và plugin `0.4.0` (người dùng làm sau khi merge).

**Vận hành:** không thêm biến `.env`, không migration. `pnpm-lock.yaml` thay đổi do thêm `diff`.

### Review độc lập và pilot M5 (2026-12-09)

Số liệu ở bảng M2–M4 là trước review. Phần này là kết quả cuối.

**Review độc lập (Opus):** 5 phát hiện, đúng cả 5, đã sửa kèm test tái hiện (`[M-10]`, `[R-02]`–`[R-07]`):

- Object JSON rỗng có khoảng trắng (`{ }`) không được khôi phục đúng byte sau `remove`.
- Mọi file đều bị git ignore → commit thất bại; giờ báo "chưa commit".
- Nhánh đã tồn tại chỉ bị phát hiện sau khi hỏi xong.
- `managed.json` sai cấu trúc gây TypeError.
- Biến `GIT_CONFIG_*` của người dùng bị đè.

Chưa xử lý: nếu ghi file lỗi giữa chừng (ví dụ không có quyền) sau khi tạo nhánh thì phải dọn tay.

**Pilot trên bản sao `~/Dev/TQA/facelive-landing`** (thư mục thật không phải git repo, không bị đụng tới):

| Hạng mục | Kết quả |
|---|---|
| `detect` | Sai: web tĩnh không có `package.json` ra toàn `auto`. Đã sửa, thêm fixture `static-site` + golden |
| `adopt` L2, chạy lại, `remove` | Chỉ thêm file; lần 2 không diff; `remove` không còn khác biệt |
| Script kiểm tra của project, trước và sau `adopt` | Giống hệt: `verify-duel` pass; `verify`, `verify-sections` fail sẵn (thiếu `index.html`) |
| Round 2 — Claude in Chrome | `new.html` tải được, không có ảnh hỏng |
| Round 3 — Playwright MCP | Không có anchor hỏng, request lỗi, lỗi console; không tràn ngang ở desktop và 375px. Chạy trên bản đã `remove`; file web không đổi qua `adopt` |
| `/cc:onboard` | Chỉ ghi `docs/` và `CLAUDE.md`; baseline 1/3 script, báo rõ phần chưa chạy |

**Kiểm thử cuối:** Vitest 327/327 pass (100%); coverage lines 97,37%, branches 90,13%.

### Phát hành (2026-12-09)

- PR #8 đã merge, CI pass. Thay cho mục "Còn lại" ở phần M2–M4.
- npm `cc-ai-stack@0.4.0` là `latest`, đã chạy thử từ registry. Tag `cc--v0.4.0` đã push.
- Registry cập nhật chậm vài phút sau `npm publish`.

**Chưa làm so với tiêu chí ở mục 1 và 5:**

- Pilot chạy trên **bản sao** `BlockPuzzle` và `facelive-landing` (cả hai chưa phải git repo), chưa chạy trên repo thật.
- Eval `discovery` và `architecture` chưa chạy lại; hai case eval cần shell không chạy được trong sandbox ở máy local.

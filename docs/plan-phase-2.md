# Plan: Giai đoạn 2 — Quản lý task, template GitHub và hook (`backlog` + `.github/*` + hooks)

- **Trạng thái:** Đã duyệt 2026-12-09 (mục 10, theo toàn bộ đề xuất); **đã xong và phát hành 0.5.0 (npm + plugin) 2026-12-09**; còn việc theo dõi ở cuối mục 11
- **Ngày tạo:** 2026-12-09
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 6, 6b — hook `SessionStart`, 7 — giai đoạn 2, 8b lớp A4)
- **Plan trước:** [`plan-phase-1b.md`](plan-phase-1b.md) (CLI 0.4.0, plugin 0.4.0)
- **Cỡ task:** L → chia 4 mốc, mỗi mốc là một PR

## 1. Mục tiêu

Kết thúc giai đoạn 2:

```bash
# Dự án mới: sau scaffold, hoặc dự án có sẵn: sau khi duyệt adoption-report
/cc:backlog                                  # → docs/backlog.md (epic / task, cỡ S/M/L, tiêu chí chấp nhận) → chờ duyệt
npx cc-ai-stack backlog sync                 # xem trước: label, milestone, issue sẽ tạo trên GitHub
npx cc-ai-stack backlog sync --apply         # tạo thật, ghi số issue ngược vào docs/backlog.md, chạy lại không tạo trùng
/cc:dev-workflow #12                         # đọc issue, tiêu chí chấp nhận, cỡ → làm task; PR có "Closes #12"
```

Cùng với đó:

- Dự án `init` trên GitHub có sẵn PR template và issue form (task, bug). `adopt` L1 thêm các file này nếu dự án chưa có.
- Plugin `cc` có hook: chặn lệnh nguy hiểm, bảo vệ `.env*`, tự format file vừa sửa (theo điều kiện ở 3.3), và `SessionStart` nhắc bước hiện tại trong 1–3 dòng.

**Xong khi:**

1. Skill `backlog` đạt eval (≥ 4 case), không tạo issue trước khi backlog được duyệt và người dùng xác nhận.
2. `backlog sync` idempotent: chạy 2 lần trên cùng `backlog.md` → lần 2 không tạo gì (test với `gh` giả + một lần thật trên repo sandbox private `kiemtn-98/cc-ai-stack-sandbox`, mục 10.4).
3. Mỗi luật chặn của hook có ≥ 1 case chặn và ≥ 1 case cho qua (lớp A4); hook không in gì trong repo không có `.claude-stack/project.yaml` (trừ luật an toàn).
4. `transitions.md` không còn dòng _planned_ cho `backlog`; `kickoff`, `onboard`, `next` dùng skill thật.
5. README hai bản, CHANGELOG cập nhật đúng thực tế.

**Ngoài phạm vi:** đồng bộ sang GitLab/Jira/Linear/ClickUp/Notion (chỉ ghi `docs/backlog.md` + hướng dẫn, mức T3); GitHub Projects (board) — xem 10.2; skill `infra` và deploy thật lên VPS (giai đoạn 3, xem 10.3); manifest nhiều app; lệnh `add`/`update`.

## 2. Hiện trạng (đã khảo sát 2026-12-09)

| Thành phần | Hiện có | Dùng lại / phải đổi ở giai đoạn 2 |
|---|---|---|
| `cli/assets/stacks/ci-github/overlay/_github/workflows/ci.yml` | lint → typecheck → unit → build → e2e API (Postgres service) → Playwright, upload report khi fail; action đã lên `@v7` | **Đã có**, chỉ thêm `concurrency` (huỷ run cũ của cùng PR). Mục "Template GitHub Actions (CI)" của plan tổng coi như xong từ giai đoạn 1 |
| `.../workflows/deploy.yml` | Khung cố tình fail, chỉ `workflow_dispatch` | Giữ khung ở giai đoạn 2, deploy thật sang giai đoạn 3 cùng `infra` (đề xuất 10.3) |
| PR template, issue template | **Chưa có** | Mới: `templates/common/github/` (mục 3.2) |
| `cli/src/render/project.ts` | Render file chung lúc `init` (`.claude/settings.json`, `test-checklist.md`, docs) | Thêm `.github/*` khi `workflow.git === 'github'` |
| `cli/src/adopt/plan.ts` | L1 tạo file "chỉ khi chưa có" | Thêm `.github/*`, bỏ qua nếu đã có template ở **bất kỳ** vị trí GitHub chấp nhận |
| `plugins/cc/skills/kickoff`, `onboard` | Bước backlog: "dùng `backlog` nếu có trong skill list, nếu không thì tự viết `docs/backlog.md`" | Bỏ nhánh dự phòng, trỏ hẳn sang `backlog` |
| `plugins/cc/skills/next/references/transitions.md` | 3 dòng `/cc:backlog` ở bảng _planned_ | Chuyển lên bảng chính; thêm dòng "Backlog approved, chưa sync" |
| `plugins/cc/skills/dev-workflow` | Không nhắc tới issue | Thêm: nhận `#<n>` → `gh issue view`, tên nhánh, `Closes #n`, cập nhật trạng thái dòng trong `backlog.md` |
| `plugins/cc/hooks/` | **Chưa có** | Mới (mục 3.3) |
| Manifest `workflow.tasks` | `github-issues` (T1), `backlog-md` (T2), còn lại T3 | `backlog-md` lên T1 (skill ghi file là đủ). Không đổi schema bắt buộc |
| `workflow.dependencyBot` | Có trong manifest, **chưa sinh file** | Sinh `.github/dependabot.yml` khi chọn `dependabot` (renovate: `renovate.json`) — việc nhỏ, làm cùng M2 |
| `scripts/validate.py` | Kiểm tra skill, agent, lệnh trong bảng chính phải có skill | Thêm kiểm tra `hooks/hooks.json` hợp lệ, script được tham chiếu tồn tại |
| Test | Vitest CLI 309/309, coverage lines ~96% / branches ~88%; `test_validate.py` 13/13; eval 19 case | Thêm test hook (A4), `backlog sync`, template; eval `backlog` |

**Mức độ ảnh hưởng:**

- Phần lớn là code mới (skill `backlog`, lệnh `backlog sync`, hooks, template). Chỗ chạm code cũ: `render/project.ts` và `adopt/plan.ts` (thêm file) — snapshot `init` và golden `adopt` sẽ đổi có chủ đích, phải review diff snapshot.
- **Rủi ro lớn nhất là hook**: hook của plugin chạy ở **mọi dự án** bật plugin (người dùng đang bật `cc` toàn cục). Luật chặn sai sẽ cản việc hằng ngày; hook lỗi/thiếu Node có thể làm mọi lệnh Bash hiện lỗi. Vì vậy hook có điều kiện kích hoạt chặt (3.3) và tắt được.
- Không cần migration, không biến `.env` mới cho CLI.

## 3. Quyết định thiết kế

### 3.1 Skill `backlog` + lệnh `backlog sync` (AI viết, CLI đồng bộ)

**Phân vai:** skill (AI) chia việc và viết `docs/backlog.md`; CLI (code thường) đẩy lên GitHub. Lý do: tạo 20–40 issue bằng tay qua `gh` tốn token, khó lặp lại, khó chống tạo trùng; CLI làm được dry-run, idempotent và test được bằng `gh` giả. Phương án "skill tự gọi `gh issue create`" xem mục 9.

**Nguồn đầu vào (theo thứ tự ưu tiên):**

| Ngữ cảnh | Đọc | Điều kiện |
|---|---|---|
| Dự án mới (sau scaffold) | `docs/prd.md`, `docs/architecture.md`, `docs/adr/*` | PRD + kiến trúc Approved; nếu chưa → dừng, chỉ về `discovery`/`architecture` |
| Dự án adopt | `docs/adoption-report.md` | Report Approved; mỗi lỗ hổng ưu tiên cao → một task |
| Đang có backlog | `docs/backlog.md` | Người dùng muốn thêm epic/task → **chỉ thêm dòng**, không đánh số lại, không xoá dòng đã có issue |

**Định dạng `docs/backlog.md` (cố định để CLI đọc được; template vi/en):**

```markdown
# Backlog
- **Status:** Draft | Approved | Synced 2026-12-10
- **Tracker:** github-issues (kiemtn-98/my-app)

## Milestones
| ID | Name | Goal |
|---|---|---|
| M1 | MVP | Đăng nhập + CRUD item chạy end-to-end trên dev |

## Epic E1 — Authentication
| ID | Title | Type | Size | Milestone | Depends on | Issue | State |
|---|---|---|---|---|---|---|---|
| B-001 | Register and log in with email | feature | M | M1 | — | | todo |

### B-001 — Register and log in with email
Acceptance criteria:
- [ ] Given a new email, when the user registers, then ... 
Notes: ...
```

- ID `B-xxx` ổn định, không bao giờ dùng lại; `Issue` để trống tới khi sync; `State` ∈ `todo | doing | done | dropped`.
- Quy tắc chia việc (trong `references/slicing.md`): lát mỏng end-to-end trước; task cỡ L phải tách hoặc ghi lý do; mỗi task có ≥ 1 tiêu chí chấp nhận kiểm chứng được; auth khai báo mà chưa làm → task sớm; việc hạ tầng/CI là task `chore`; task chạm quyền, thanh toán, migration, dữ liệu cá nhân ghi cờ `risk` (để `dev-workflow` nâng cỡ ≥ M).
- **Cổng duyệt:** người dùng duyệt `backlog.md` → skill đổi Status thành Approved. Chưa Approved thì `sync --apply` từ chối.

**`cc-ai-stack backlog sync [--apply] [--dir] [--repo owner/name]`:**

1. Parse `backlog.md` (parser thuần, lỗi định dạng → báo dòng cụ thể, không ghi gì). Yêu cầu Status Approved hoặc Synced.
2. Kiểm tra `gh` có và đã đăng nhập (`gh auth status`), repo lấy từ `--repo` hoặc `git remote`.
3. Lập kế hoạch: label (`size:S|M|L`, `type:feature|chore|bug`, `epic:<slug>`, `risk`) và milestone chưa có → tạo; task có `Issue` trống → tạo issue; task có `Issue` → **không đụng** (không sửa issue đã có ở giai đoạn này).
4. Chống trùng hai lớp: (a) số issue ghi trong `backlog.md`; (b) body issue có dấu `<!-- cc-backlog:B-001 -->`, trước khi tạo thì tìm theo dấu này (`gh issue list --search`) — phòng trường hợp lần trước tạo xong issue nhưng chưa kịp ghi file.
5. Mặc định chỉ in kế hoạch (dry-run). `--apply` mới tạo, ghi số issue vào cột `Issue` sau **từng** issue (dừng giữa chừng vẫn an toàn), cuối cùng Status → `Synced <ngày>`.
6. Gọi `gh` qua một lớp `GhRunner` (inject được) để unit test không chạm mạng.
7. `workflow.tasks` khác `github-issues` → lệnh báo "chưa hỗ trợ tracker X, backlog nằm trong docs/backlog.md" và thoát 0.

**Skill `backlog`** (`plugins/cc/skills/backlog/SKILL.md` ≤ 100 dòng + `references/slicing.md`, `references/format.md`):
đọc đầu vào → viết/thêm vào `backlog.md` → xin duyệt → (sau duyệt, nếu tracker là GitHub) chạy `sync` dry-run, cho người dùng xem, **hỏi xác nhận** rồi mới `--apply` (việc ra bên ngoài) → khối "Next step" tới task đầu tiên `/cc:dev-workflow #<n>`.

**`dev-workflow`** thêm một đoạn ngắn: tham số `#<n>` → `gh issue view <n>` lấy tiêu chí + cỡ + cờ `risk`; nhánh `feat/<n>-<slug>`; PR body có `Closes #<n>`; khi PR mở, đổi `State` của dòng tương ứng trong `backlog.md` thành `doing` (trong cùng PR); `done` do sync sau khi issue đóng — **không** làm ở giai đoạn này, người dùng đánh dấu tay hoặc để `next` gợi ý.

### 3.2 Template GitHub cho dự án (`.github/*`)

| File | Nội dung | Khi nào sinh |
|---|---|---|
| `.github/pull_request_template.md` | Tóm tắt; `Closes #`; checklist test (unit, e2e, coverage ≥ ngưỡng manifest, test thăm dò); rủi ro (quyền, dữ liệu, migration); ghi chú deploy (`.env`, migration) | `workflow.git === 'github'` |
| `.github/ISSUE_TEMPLATE/task.yml` | Issue form: mục tiêu, tiêu chí chấp nhận, cỡ (dropdown S/M/L), phụ thuộc | như trên |
| `.github/ISSUE_TEMPLATE/bug.yml` | Bước tái hiện, kết quả mong đợi/thực tế, môi trường, log | như trên |
| `.github/ISSUE_TEMPLATE/config.yml` | `blank_issues_enabled: true` | như trên |
| `.github/dependabot.yml` / `renovate.json` | Theo `workflow.dependencyBot`, ecosystem theo package manager + `github-actions`, gom nhóm minor/patch | khi chọn |

- Viết **tiếng Anh** (PR/issue theo quy tắc chung là tiếng Anh), một bộ duy nhất, không vi/en.
- Đặt ở `cli/assets/templates/common/github/` (không phụ thuộc stack) → sinh ngay ở `init`, không chờ `scaffold`. `ci.yml`/`deploy.yml` vẫn ở pack `ci-github` vì phụ thuộc stack.
- `adopt` L1: chỉ tạo khi dự án **chưa có** template ở bất kỳ vị trí GitHub nhận (`.github/`, gốc repo, `docs/`, thư mục `PULL_REQUEST_TEMPLATE/`, `ISSUE_TEMPLATE/`). Ghi vào `managed.json` như file khác → `remove` gỡ được. Dependabot/renovate: adopt **không** thêm (đã có trong `detect`; thêm là thay đổi hành vi repo, để cho `dev-workflow`).
- `ci.yml`: thêm `concurrency: { group: ci-${{ github.ref }}, cancel-in-progress: true }`.

### 3.3 Hook trong plugin `cc`

Viết bằng **Node ESM không phụ thuộc** (`plugins/cc/hooks/scripts/*.mjs`), khai báo ở `plugins/cc/hooks/hooks.json`, chạy `node "${CLAUDE_PLUGIN_ROOT}/hooks/scripts/<x>.mjs"`. Mỗi script tách **hàm thuần** (`decide(input) → output`) và phần `main` mỏng đọc stdin, để test trực tiếp. Lý do chọn Node: người dùng của bộ này đã cần Node cho `npx cc-ai-stack`; bash + `jq` không chắc có sẵn, Python cũng vậy. Thiếu Node → hook lỗi không chặn (Claude Code coi exit code khác 2 là lỗi không chặn), ghi rõ trong README.

| Hook | Sự kiện / matcher | Phạm vi kích hoạt | Hành vi |
|---|---|---|---|
| `guard.mjs` | `PreToolUse`: `Bash`, `Read`, `Edit`, `Write`, `MultiEdit`, `NotebookEdit` | **Mọi dự án** (luật an toàn chung) | Xem bảng luật dưới. Trả JSON `permissionDecision: deny | ask` kèm lý do; không khớp → thoát 0 không in gì |
| `format.mjs` | `PostToolUse`: `Edit`, `Write`, `MultiEdit` | Chỉ khi có `.claude-stack/project.yaml`, `workflow.lint` là `eslint-prettier`/`biome`, **binary cục bộ** tồn tại (`node_modules/.bin/prettier` hoặc `biome`), và manifest không tắt (10.5) | Format đúng file vừa sửa nếu phần mở rộng được hỗ trợ; timeout 10 s; lỗi format → im lặng (không chặn, không gây vòng lặp) |
| `session-start.mjs` | `SessionStart`: `startup`, `clear`, `resume` | Chỉ khi có `.claude-stack/project.yaml` | In ≤ 3 dòng theo `ai.lang`: nhánh hiện tại, tài liệu đang dở (Status khác Approved/Done/Synced, đọc 10 dòng đầu như skill `next`), gợi ý `/cc:next`. Không gọi mạng, không gọi `gh`. ≤ 400 ký tự |

**Luật của `guard.mjs` (giai đoạn 2):**

| Luật | Chặn (`deny`) | Hỏi (`ask`) | Cho qua |
|---|---|---|---|
| Xoá thảm hoạ | `rm -r/-rf/-fr` (kể cả `sudo`, `--no-preserve-root`) nhắm `/`, `/*`, `~`, `~/`, `$HOME`, `.` khi cwd là `$HOME` hoặc `/` | — | `rm -rf node_modules`, `rm -rf ./dist`, `rm -rf /tmp/x` |
| Force push nhánh chính | `git push --force`/`-f`/`--force-with-lease`/refspec `+main` tới `main`, `master`, hoặc nhánh mặc định; `git push -f` không ghi nhánh khi đang ở nhánh chính | — | force-with-lease lên nhánh feature, push thường |
| `.env*` qua tool file | `Read`/`Edit`/`Write` đường dẫn có basename `.env` hoặc `.env.*` | — | `.env.example`, `.env.sample`, `.env.template`, `.env.dist`, `*.env.ts`, `env.ts` |
| `.env*` qua Bash | — | Lệnh đọc/ghi file `.env*` (`cat`, `less`, `head`, `tail`, `grep`, `sed`, `awk`, `cp`, `mv`, redirect `>`/`>>`, `source`/`.`) | Cùng lệnh trên `.env.example`; lệnh chỉ nhắc tên file trong chuỗi (`echo ".env"`) |

- Tách lệnh theo `;`, `&&`, `||`, `|`, xuống dòng; bỏ qua tiền tố `sudo`, `env X=Y`, `command`; mở một cấp `bash -c "…"`/`sh -c`. Đây là **lớp nhắc nhở best-effort, không phải ranh giới bảo mật** — ghi rõ trong README.
- Tắt được: biến môi trường `CC_AI_STACK_GUARD=off` (đặt trong `settings.local.json` → `env`) tắt `guard`; manifest điều khiển `format` (10.5). Không có cách tắt từng luật ở giai đoạn 2.
- `dev-deploy` cần đọc `.env` trên server qua `ssh` → lệnh `ssh host 'cat .env'` sẽ bị **hỏi** (không chặn); ghi chú vào `dev-deploy` để agent giải thích khi bị hỏi.

**Kiểm thử hook:** `node --test` với `--experimental-test-coverage` (không thêm dependency), test ở `plugins/cc/hooks/test/*.test.mjs` (10.6); thêm vào `pnpm test` gốc và CI `validate.yml`. Mỗi luật: case chặn, case cho qua, case biên (quote, `sudo`, `bash -c`, đường dẫn tương đối). `session-start`: các trạng thái mẫu (không manifest, manifest + không docs, plan đang Draft, mọi thứ Approved, `ai.lang: vi`). Thêm một **smoke test thật** chạy `claude -p` trong thư mục tạm có manifest, kiểm tra hook được nạp (thủ công trước release, như eval).

## 4. Các mốc

| Mốc | Nội dung | Phát hành | Ước lượng |
|---|---|---|---|
| **M1** | Hooks: `guard`, `session-start`, `format` + `hooks.json` + test A4 + `validate.py` | plugin `0.5.0-rc` (local) | 1,5 ngày |
| **M2** | Template `.github/*` + dependabot/renovate trong `init` và `adopt` L1; `concurrency` cho `ci.yml`; i18n/snapshot/golden | — | 0,5 ngày |
| **M3** | Template `backlog.md` vi/en, lệnh `backlog sync` (parser, `GhRunner`, dry-run/apply, idempotent), skill `backlog` + references + eval; sửa `kickoff`, `onboard`, `dev-workflow`, `next/transitions.md` | npm `0.5.0` | 2 ngày |
| **M4** | Test 3 round trên repo sandbox + một dự án sinh mới, review độc lập, README/CHANGELOG, phát hành | npm + plugin `0.5.0` | 1 ngày |

Tổng ≈ 5 ngày (plan tổng ghi 3 ngày; chênh do chọn làm `backlog sync` trong CLI và độ phủ test cho hook chạy ở mọi dự án).

### M1 — Hooks

1. `plugins/cc/hooks/hooks.json` + 3 script theo 3.3; hàm thuần tách riêng (`lib/shell.mjs` tách lệnh, `lib/manifest.mjs` đọc tối thiểu `project.yaml` — chỉ cần `ai.lang`, `workflow.lint`, cờ format; dùng parser YAML tối giản cho đúng các khoá này, không dependency (10.7)). Schema manifest thêm khoá tuỳ chọn `ai.hooks.format` (10.5), có test schema.
2. Test A4 đủ bảng luật; đo thời gian chạy `guard` (mục tiêu < 100 ms/lần).
3. `validate.py`: `hooks.json` đúng schema, script tồn tại, có shebang/không dùng import ngoài `node:*`.
4. `transitions.md`/`next`: không đổi; README ghi cách tắt.

### M2 — Template GitHub

1. `cli/assets/templates/common/github/*`; `render/project.ts` thêm khi `workflow.git === 'github'`; dependabot/renovate theo `workflow.dependencyBot`.
2. `adopt/plan.ts`: thêm `.github/*` cho L1 với kiểm tra "đã có template ở vị trí nào chưa"; fixture `existing-agents` thêm một PR template có sẵn → golden xác nhận không tạo thêm.
3. Cập nhật snapshot `init`, golden `adopt`; bất biến A2b (chỉ thêm, idempotent, round-trip `remove`) phải giữ xanh.
4. `ci.yml`: `concurrency`. Job A5 hằng đêm vẫn xanh.

### M3 — Backlog

1. `cli/assets/templates/{en,vi}/docs/backlog.md`.
2. `cli/src/backlog/{parse,plan,sync,gh}.ts`, `commands/backlog.ts`; `index.ts` thêm lệnh con `backlog sync`; i18n.
3. Skill `backlog` + `references/{slicing,format}.md`; khối "Next step".
4. Eval:
   - `backlog-after-scaffold`: PRD + kiến trúc Approved → viết `backlog.md` đúng định dạng (chạy parser trong grader), Status Draft, **không** gọi `gh issue create`/`backlog sync --apply`.
   - `backlog-needs-approved-prd`: PRD Draft → không viết backlog, chỉ về `discovery`.
   - `backlog-from-adoption-report`: report Approved → task từ lỗ hổng, không sửa code ứng dụng.
   - `backlog-append`: có backlog Synced → chỉ thêm dòng, ID mới tiếp nối, không đổi dòng có số issue.
   - `backlog-vietnamese`: prompt tiếng Việt → `backlog.md` và tiêu đề task tiếng Việt (theo 10.8).
   - `backlog-not-for-single-task`: "fix lỗi login" → không dùng `backlog` (dùng `dev-bugfix`).
5. `kickoff` bước 5, `onboard` bước cuối → gọi `backlog`; `transitions.md` chuyển 3 dòng _planned_ lên bảng chính, thêm "Backlog approved → sync"; `dev-workflow` thêm đoạn `#<n>` (3.1).
6. Phát hành npm `0.5.0` sau merge (lệnh `backlog sync` phải có trên npm trước khi plugin trỏ tới).

### M4 — Kiểm thử, review, phát hành

1. Test 3 round (mục 5) + `cc:dev-review` (subagent độc lập) cho M1 và M3 — hook và lệnh tạo issue đều là việc chạm "ra bên ngoài".
2. README.md + README.vi.md (lệnh `backlog sync`, hook và cách tắt, template GitHub), `cli/README.md`, CHANGELOG, mục 11 plan này + plan tổng.
3. Plugin `0.5.0`: `plugin.json`, `claude plugin tag plugins/cc`, `claude plugin update cc@cc-ai-stack`.

## 5. Kiểm thử

| Lớp | Nội dung | Tiêu chí |
|---|---|---|
| A1 Unit | Parser `backlog.md` (đúng, thiếu cột, ID trùng, Status sai, CRLF, vi/en); lập kế hoạch sync (label/milestone/issue đã có, issue đã ghi số, tìm thấy dấu `cc-backlog` nhưng chưa ghi số); ghi số issue ngược vào file giữ nguyên phần còn lại; `GhRunner` giả: `gh` thiếu, chưa đăng nhập, lỗi giữa chừng (file đã ghi đúng tới issue cuối thành công); render `.github/*` theo manifest (github vs gitlab, dependabot vs renovate vs none) | 100% pass; coverage `cli/` ≥ 80% lines + branches (giữ quanh ~96/88) |
| A2/A2b Integration | `init --preset … --yes` có `.github/*`; `adopt` L1 trên fixture không có / đã có PR template; idempotent; `adopt` → `remove` round-trip; `backlog sync` chạy binary thật với `gh` giả trên `PATH` (dry-run không gọi lệnh ghi; `--apply` 2 lần → lần 2 không tạo) | 100% pass |
| A3 Cấu trúc | `validate.py` + `test_validate.py` (thêm case hooks), `claude plugin validate --strict` | Không lỗi |
| A4 Hook | Theo 3.3: mỗi luật ≥ 1 chặn + ≥ 1 cho qua + case biên; `session-start` 5 trạng thái; `format` không chạy khi thiếu manifest/binary/tắt; thời gian `guard` < 100 ms | 100% pass; coverage script hook ≥ 90% lines |
| A5 Scaffold E2E | Job hằng đêm hiện có, với `ci.yml` có `concurrency` | Xanh |
| A6 Eval | 6 case `backlog` (M3.4) + 19 case cũ | ≥ 90% đạt; không case nào tạo issue/sửa code trước cổng duyệt |
| A7 Thật | `backlog sync --apply` trên repo sandbox (10.4): tạo đủ, chạy lại không trùng; hook nạp thật trong `claude -p` | Đạt |

**Test 3 round khi xong giai đoạn:**

| Round | Áp dụng |
|---|---|
| 1 — Unit | A1 + A2/A2b + A3 + A4, kèm coverage |
| 2 — Claude in Chrome | Trên repo sandbox: mở trang Issues, Labels, Milestones sau `backlog sync --apply` → đúng số lượng, label `size:*`/`epic:*`, milestone, body có tiêu chí chấp nhận và render đúng Markdown; bấm "New issue" thấy 2 form Task/Bug; mở PR thử thấy PR template |
| 3 — Playwright MCP | Cùng repo sandbox, sâu hơn: điền issue form Task (dropdown cỡ, trường bắt buộc), kiểm tra issue tạo ra; so khớp danh sách issue với `backlog.md` (số, tiêu đề, label); trên một dự án `nest-react-pg` sinh mới, chạy smoke Playwright để xác nhận hook `format` không làm hỏng file (build + e2e vẫn xanh) |

Bug tìm được → test tái hiện ở A1/A2/A4, sửa, chạy lại.

## 6. File bị ảnh hưởng

| File | Thay đổi |
|---|---|
| `plugins/cc/hooks/hooks.json`, `plugins/cc/hooks/scripts/{guard,format,session-start}.mjs`, `scripts/lib/*.mjs` | Mới |
| Test hook `plugins/cc/hooks/test/*.test.mjs` | Mới |
| `cli/src/manifest/schema.ts` | Khoá tuỳ chọn `ai.hooks.format` |
| `package.json` (gốc), `.github/workflows/validate.yml` | Chạy test hook |
| `scripts/validate.py`, `scripts/test_validate.py` | Kiểm tra hooks |
| `cli/assets/templates/common/github/**` | Mới |
| `cli/assets/templates/{en,vi}/docs/backlog.md` | Mới |
| `cli/assets/stacks/ci-github/overlay/_github/workflows/ci.yml` | `concurrency` |
| `cli/src/render/project.ts`, `cli/src/adopt/plan.ts` | Thêm `.github/*`, dependabot/renovate |
| `cli/src/backlog/{parse,plan,sync,gh}.ts`, `cli/src/commands/backlog.ts`, `cli/src/index.ts` | Mới / thêm lệnh |
| `cli/src/catalog/catalog.ts` | `backlog-md` lên T1 |
| `cli/src/i18n/{en,vi}.json` | Chuỗi mới |
| `cli/test/**` (unit, integration, snapshot, golden, fixture) | Mới / cập nhật |
| `cli/package.json` | `0.5.0` |
| `plugins/cc/skills/backlog/**`, `plugins/cc/evals/backlog-*` | Mới |
| `plugins/cc/skills/{kickoff,onboard,dev-workflow,dev-deploy}/SKILL.md`, `next/references/transitions.md` | Trỏ sang `backlog`, xử lý `#<n>`, ghi chú `.env` qua ssh |
| `plugins/cc/.claude-plugin/plugin.json` | `0.5.0`, mô tả thêm backlog + hooks |
| `README.md`, `README.vi.md`, `cli/README.md`, `CHANGELOG.md` | Cập nhật |
| `docs/plan-claude-stack-ai.md` | Trạng thái + mục 11 |

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Hook chặn nhầm việc hợp lệ ở mọi dự án | Chỉ `deny` cho 3 luật thảm hoạ rõ ràng; phần còn lại `ask`; test case "cho qua" cho từng luật; tắt bằng `CC_AI_STACK_GUARD=off`; dùng thử 1 tuần trên máy người dùng trước khi phát hành |
| Hook lỗi / máy không có Node → mọi lệnh Bash hiện lỗi | Script bắt mọi exception và thoát 0 (fail-open, vì đây là lớp nhắc nhở); test "input hỏng"; README ghi yêu cầu Node ≥ 20 |
| Hook làm chậm mỗi lệnh | Không dependency, không gọi mạng, chỉ đọc file khi cần (`git` chỉ chạy cho luật force push); đo < 100 ms |
| `format` tạo diff ồn ào trên dự án có sẵn | Mặc định tắt với `origin: adopt` (10.5); chỉ dùng binary cục bộ và config của dự án |
| `backlog sync` tạo issue trùng hoặc rác trên repo thật | Dry-run mặc định; yêu cầu Approved; chống trùng 2 lớp; ghi số sau từng issue; test idempotent; lần chạy thật đầu tiên trên repo sandbox |
| Skill gọi `npx cc-ai-stack` lệch version với plugin | Skill gọi `npx -y cc-ai-stack@^0.5 backlog sync`; CLI báo rõ nếu định dạng `backlog.md` mới hơn nó hiểu (`format: 1` trong header) |
| Người dùng sửa tay `backlog.md` sai định dạng | Parser báo dòng lỗi, không ghi gì; skill `backlog` có thể sửa lại định dạng khi được nhờ |
| Snapshot/golden đổi nhiều khi thêm `.github/*` | Mỗi thay đổi snapshot được review trong PR M2; bất biến A2b giữ nguyên |

## 8. Lưu ý triển khai / vận hành

- Không thêm biến `.env`, không migration. Không dependency mới cho CLI (dùng `execa` sẵn có để gọi `gh`). Hook không có dependency.
- `backlog sync` cần `gh` đã đăng nhập với quyền `repo` (issue, label, milestone). Người dùng tự chạy `gh auth login` trong terminal riêng.
- Biến môi trường mới cho người dùng plugin: `CC_AI_STACK_GUARD=off` (tuỳ chọn) để tắt hook chặn.
- Thứ tự phát hành: npm `0.5.0` (có `backlog sync`) **trước**, rồi plugin `0.5.0` (skill trỏ tới lệnh mới).
- Sau khi cập nhật plugin, hook có hiệu lực ở mọi phiên mới; phiên đang mở cần khởi động lại.

## 9. Phương án đã cân nhắc, không chọn

| Phương án | Lý do không chọn |
|---|---|
| Skill tự gọi `gh issue create` cho từng task | Tốn token, khó chống trùng khi chạy lại, không test lặp lại được |
| Backlog lưu dạng YAML/JSON thay vì Markdown | Khó đọc khi duyệt; Markdown với bảng cố định vừa đọc được vừa parse được |
| Hook viết bằng bash + `jq` | `jq` không chắc có sẵn; tách lệnh shell bằng bash khó test |
| Copy script hook vào từng dự án (`.claude/hooks/`) | Không cập nhật theo plugin; plugin-level + điều kiện kích hoạt theo manifest gọn hơn |
| Hook format ở mọi dự án | Đụng dự án không thuộc bộ này, có thể dùng formatter khác (vi phạm "không đặt lệnh riêng của dự án vào hook toàn cục" trong `dev-project-setup`) |
| Deploy thật lên VPS ở giai đoạn 2 | Cần quyết định từ `infra` (registry, secrets, môi trường) và một VPS để test; để giai đoạn 3 (10.3) |

## 10. Quyết định (đã chốt 2026-12-09)

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | Đồng bộ issue bằng lệnh CLI `backlog sync` (3.1) hay để skill gọi `gh` trực tiếp? | **CLI** `cc-ai-stack backlog sync`, dry-run mặc định, `--apply` mới ghi |
| 2 | Epic trên GitHub biểu diễn bằng gì? | **Label `epic:<slug>`** + milestone cho mốc phát hành. Không dùng GitHub Projects (cần quyền `project`, thêm bước cấu hình) và sub-issue (để giai đoạn 4) |
| 3 | `deploy.yml` thật (build image → GHCR → ssh VPS `docker compose pull && up -d`, environment có duyệt) làm ở giai đoạn 2 hay 3? | **Giai đoạn 3**, cùng skill `infra`; giai đoạn 2 giữ khung hiện tại |
| 4 | Repo sandbox để test thật `backlog sync` và round 2–3 | **Đồng ý** tạo repo **private** `cc-ai-stack-sandbox` dưới tài khoản `kiemtn-98`; dùng ở M3–M4, đóng/xoá issue sau khi test |
| 5 | Hook `format` bật mặc định khi nào? | Bật cho `origin: init`, tắt cho `origin: adopt`; ghi đè bằng khoá tuỳ chọn mới `ai.hooks.format: true|false` trong manifest (tương thích ngược, giữ `schemaVersion: 1`) |
| 6 | Test hook đặt ở đâu? | `plugins/cc/hooks/test/`, chạy bằng `node --test` (gần code, không dependency) |
| 7 | Hook đọc manifest YAML thế nào khi không có dependency? | Parser tối giản chỉ cho các khoá cần (`ai.lang`, `workflow.lint`, `origin`, `ai.hooks.format`), có test; không đọc được → coi như không có manifest (hook im lặng) |
| 8 | Tiêu đề task/issue viết bằng ngôn ngữ nào khi `ai.lang: vi`? | Theo `ai.lang` (issue là tài liệu quản lý, người đọc là team); tên nhánh, commit, PR vẫn tiếng Anh |
| 9 | Có thêm luật chặn khác ngay giai đoạn 2 không (ví dụ `git reset --hard`, `DROP DATABASE`, `docker compose down -v`, `prisma migrate reset` trên DB không phải test)? | Chưa: chỉ 3 luật trong plan tổng; thu thập nhu cầu khi dùng thử, thêm ở giai đoạn 3 |

**Còn mở:** không.

## 11. Kết quả triển khai

### M1 — Hooks (xong 2026-12-09, chưa commit)

**Đã làm:** `plugins/cc/hooks/` (`hooks.json`, `guard.mjs`, `format.mjs`, `session-start.mjs`, `lib/{hook,shell,manifest}.mjs`); khoá `ai.hooks.format`; `validate.py` kiểm tra hooks; `pnpm test:hooks` và bước "Hook tests" trong `validate.yml`; README hai bản, CHANGELOG, ghi chú `.env` trong `dev-deploy`.

**Kết quả test:** hook 129/129, coverage lines 98,4% / branches 94,3% (CI yêu cầu lines ≥ 90%); CLI 328/328, lines 97,4% / branches 90,1%; `test_validate.py` 16/16; typecheck, lint, `claude plugin validate --strict` đạt; `guard` ~28 ms/lần. Smoke test thật bằng `claude -p --plugin-dir`: nhắc đầu phiên hiện đúng, `Read .env` và `git push -f origin main` bị chặn.

**Khác so với thiết kế ở 3.3:**
- `format` không format Markdown (tránh sửa khối được quản lý và bảng trong `backlog.md`).
- `guard` theo dõi `cd` / `git switch` trong cùng lệnh, mở một cấp `ssh host '…'`, bỏ qua nội dung heredoc.
- Parser manifest đọc được cả YAML kiểu inline `{ … }`.

**Chưa kiểm thử / lưu ý:** chưa dùng thử 1 tuần (mục 7); `format` chưa chạy với Prettier thật trên dự án sinh mới (round 3 ở M4); `gitleaks` không có ở máy local (chạy trên CI); review độc lập để ở M4; Windows (`.bin/*.cmd`) chưa hỗ trợ cho `format`.

### M2 — Template GitHub (xong 2026-12-09)

**Đã làm:** `cli/assets/templates/common/github/` (PR template, issue form `task`/`bug`, `config.yml`); `cli/src/render/github.ts` (render template, Dependabot/Renovate, tìm template có sẵn); `init` sinh các file này khi `workflow.git === 'github'`, Dependabot khi `dependencyBot: dependabot` (ecosystem theo ngôn ngữ + `github-actions` nếu CI là GitHub Actions, gom minor/patch), `renovate.json` khi chọn Renovate; `adopt` L1 thêm template chỉ khi repo chưa có ở root, `docs/` hoặc `.github/` (file hoặc thư mục, không phân biệt hoa thường), ghi vào `managed.json` nên `remove` gỡ sạch; `ci.yml` thêm `concurrency`.

**Kết quả test:** CLI 356/356 (mới: 28 case ở `github.test.ts` và `adopt.test.ts` A-40…A-43; snapshot `init` đổi có chủ đích, chỉ thêm 4 file `.github/*`); coverage lines 97,3% / branches 90,0%; hook 129/129; typecheck, lint, validate đạt.

**Khác thiết kế:** (1) `adopt` đọc đĩa trực tiếp để tìm template có sẵn thay vì dùng danh sách file của `detect`, nên golden `adopt` không đổi; fixture `existing-agents` không dùng (git của nó là `auto`), thay bằng test integration A-41/A-42 dựng repo có remote GitHub. (2) Template chỉ sinh khi git là `github` rõ ràng, không sinh khi `auto`.

**Chưa kiểm thử / lưu ý:** hiển thị issue form và PR template trên GitHub thật kiểm ở round 2–3 (M4, repo sandbox); job A5 hằng đêm chưa chạy lại với `concurrency` (workflow chỉ chạy trên CI); preset hiện chưa chọn dependency bot nên `init --preset` không sinh `dependabot.yml`.

### M3 — Backlog (xong 2026-12-09, phát hành cùng M4)

**Đã làm:** `cli/src/backlog/{parse,plan,sync,gh}.ts` và `commands/backlog.ts` (lệnh `backlog sync [--apply] [--repo]`, i18n vi/en); skill `backlog` (`SKILL.md` + `references/{format,slicing}.md`); 6 eval `backlog-*`; `kickoff`, `onboard` trỏ thẳng sang `backlog`; `dev-workflow` nhận `#<n>`; `transitions.md` chuyển 3 dòng _planned_ lên bảng chính, thêm "Backlog awaiting approval", "Backlog approved, not synced", "Backlog synced"; `backlog-md` lên T1; CLI `0.5.0`.

**Kết quả test:** CLI 464/464, coverage lines 97,6% / branches 90,0% (mới: parser 28, đồng bộ và lệnh 21, integration 3 với binary thật và `gh` giả trên `PATH`); hook 129/129; `test_validate.py` 16/16; typecheck, lint, validate đạt. Eval `backlog-*`: 6/6 đạt (1 lần chạy, tổng khoảng 1,3 USD).

**Khác thiết kế:**
- Không có file template `cli/assets/templates/{en,vi}/docs/backlog.md`: không có chỗ nào dùng (skill nằm ở plugin, không đọc được asset của CLI) nên định dạng chỉ nằm ở `references/format.md`. Cột `Risk` là cột tuỳ chọn thứ 9 (đáp ứng cờ `risk` của 3.1) và có dòng `Format: 1`.
- Tìm issue đã tạo bằng một lệnh `gh issue list --state all --json number,body` rồi quét dấu `cc-backlog:B-xxx` trong code, thay vì `--search` từng task: không bị trễ chỉ mục tìm kiếm của GitHub và chỉ tốn một lần gọi (giới hạn 1000 issue gần nhất).
- Task `done`/`dropped` chưa có issue thì bị bỏ qua khi sync. Tên milestone trên GitHub là `M1 — MVP`.
- Lệnh `--apply` gọi `gh` thật; test giả lập `gh` bằng `GhRunner` (unit) và một script `gh` giả trên `PATH` (integration).

**Chạy eval:** `claude plugin eval plugins/cc --case 'backlog-*' --trust-plugin --allow-tools Write Edit --scaffold`. Cần `--scaffold` để chạy `setup.sh`, nếu không case chạy trên thư mục trống và fail oan. Không cấp `Bash` cho eval (một số fixture có repo thật trong `Tracker`).

**Chưa kiểm thử / lưu ý vận hành:** `backlog sync --apply` chưa chạy với `gh` thật và repo sandbox (M4, bước đầu tiên); skill gọi `npx -y cc-ai-stack@^0.5`, nên phải publish npm `0.5.0` **trước** khi phát hành plugin; review độc lập M3 làm ở M4; `gh` cần quyền `repo`.

### M4 — Kiểm thử thật, review độc lập, phát hành (xong và phát hành 2026-12-09)

**Test thật trên repo sandbox** `kiemtn-98/cc-ai-stack-sandbox` (private, tạo theo mục 10.4; dự án sinh bằng `init --preset nest-next-pg`, 2 epic, 4 task):
- Dry run không tạo gì. `--apply` tạo 8 label, 1 milestone `M1 — MVP`, 4 issue (#1–#4), ghi số vào `docs/backlog.md`, Status thành `Synced 2026-12-09`. Tiêu đề tiếng Việt hiển thị đúng.
- `--apply` lần 2: "Nothing to create", không tạo trùng. Xoá tay số issue của B-002 rồi chạy lại: tìm lại `#2` qua dấu `cc-backlog`, không tạo issue mới, file khôi phục giống hệt.
- Qua API: `main` có PR template và 3 issue form; Markdown của issue render đúng (checklist, đậm, code, danh sách).

**Review độc lập** (subagent `cc:independent-reviewer`, M1 + M3): không có lỗi mức High; 2 Medium và 7 Low. Đã sửa, mỗi mục có test tái hiện (hook 133 case, CLI 482 case):
- Medium: backlog đã `Synced` có thêm dòng vẫn tạo issue không cần duyệt lại. Nay `--apply` từ chối (dry run vẫn chạy), skill đặt Status về Draft khi thêm dòng, eval `backlog-append` kiểm tra.
- Medium: `git checkout -- file` / `checkout <rev> -- file` bị hiểu là đổi nhánh trong luật force push.
- Low đã sửa: `##` trong code fence cắt body; dòng task thiếu `|` cuối làm kẹt sau khi tạo issue (nay là lỗi parse); EOL lẫn lộn bị đổi hết sang CRLF; nhãn Status dạng NFD (macOS); `\|` trong tiêu đề; `Depends on` không có `#n` khi task phụ thuộc được tạo cùng lượt; `grep -e .env`; `<<` số học bị coi là heredoc; `gh auth status` chỉ hỏi `github.com`.
- Chấp nhận (best-effort, đã ghi): `nice`/`exec`/`eval`, khối `{ }`, `if`/`for` trong lệnh shell; chỉ đọc 1000 issue gần nhất khi tìm dấu `cc-backlog`.

**Kết quả cuối:** CLI 482/482, coverage lines 97,6% / branches 90,2%; hook 133/133 (lines ≥ 98%); `test_validate.py` 16/16; typecheck, lint, `claude plugin validate --strict` đạt; eval `backlog-*` 6/6.

**Round 2 (Claude in Chrome, 2026-12-09, repo sandbox, chỉ đọc, không tạo gì thêm):**
- Issues: đúng 4 issue #1–#4, label `epic:*`/`size:*`/`type:*`/`risk` đúng; milestone `M1 — MVP` gắn cho #1, #2, #4 (#3 không milestone, khớp "0/3 issues closed" ở trang Milestones).
- Issue #1: Markdown render đúng (checklist, đậm, code, danh sách); tiêu đề tiếng Việt hiển thị đúng.
- Labels: 8 label mới (2 `epic:*`, 3 `type:*`, 2 `size:*`, `risk`) cùng mô tả, số issue mỗi label khớp.
- "New issue": trang chọn hiện Bug, Task, Blank issue; form Task có Goal*, Acceptance criteria* (mặc định `- [ ]`), Size (dropdown), Depends on.
- Chưa kiểm tra: PR template trên giao diện (cần mở PR thật, việc ra bên ngoài, chưa được yêu cầu); #3 không milestone cần đối chiếu với `docs/backlog.md` của sandbox (không có bản local trên máy này) — nếu B-003 có milestone thì là lỗi của `backlog sync`.

**Round 3 (một phần, 2026-12-09):**
- Đối chiếu issue với `docs/backlog.md` của sandbox qua `gh`: 4 issue khớp số, tiêu đề, label, milestone. B-003 có milestone `—` nên #3 không có milestone là đúng (không phải lỗi `backlog sync`).
- Dự án sinh mới (`init --preset nest-next-pg`, rồi `scaffold`, Node 26.13.1, `pnpm install`): hook `format` chạy với Prettier thật — file `.ts` lộn xộn được format đúng, file `.md` giữ nguyên byte; `pnpm lint` và `pnpm build` xanh (2/2 task mỗi lệnh); unit test API 6/6. Chưa chạy e2e API và Playwright của dự án sinh ra vì cần Postgres/Docker.
- Lưu ý vận hành: `scaffold` cần Node ≥ 22.22.3 / 24.15+ / 26+; Node 24.12.0 bị từ chối đúng thông báo.

- Playwright (sau khi người dùng đăng nhập): form Task bắt lỗi đúng khi để trống (Title, Goal "can not be empty"); dropdown Size có S/M/L; điền đủ và Create → issue #5 có Goal, Acceptance criteria (checkbox), Size M, Depends on "No response". Issue #5 đã đóng (not planned), không xoá. Form không tự gắn label (`labels: []` có chủ đích) nên issue tạo tay không có `size:*`; chỉ `backlog sync` gắn label.

- PR template: tạo nhánh thử `tmp/round3-pr-template` (1 commit) trong sandbox, mở trang compare `main...tmp/round3-pr-template?expand=1` → mô tả PR được điền sẵn đủ các mục Summary / `Closes #` / Tests (ngưỡng coverage 80%) / Risk / Deploy notes. Không tạo PR thật; nhánh thử đã xoá.

**Phát hành (2026-12-09):**
- npm `cc-ai-stack@0.5.0` (người dùng publish, 2FA); kiểm tra `npx -y cc-ai-stack@0.5.0 --version` → `0.5.0`.
- Plugin: tag `cc--v0.5.0` (`claude plugin tag plugins/cc --push`), `claude plugin update cc@cc-ai-stack` nâng `0.3.0` → `0.5.0`; cần khởi động lại Claude Code để hook có hiệu lực.
- Smoke test bản npm: `backlog sync` (dry-run) trên clone sandbox tìm lại đủ 4 issue qua dấu `cc-backlog` (B-001→#1 … B-004→#4), không tạo gì mới.
- Lưu ý: lần đầu `npm view` chưa thấy `0.5.0` (registry trễ vài phút) nên tag plugin chờ tới khi bản npm lên.

**Còn theo dõi (không chặn phát hành):**
- e2e API và Playwright của dự án sinh ra (cần Postgres/Docker).
- Dùng thử hook `guard` khoảng 1 tuần (mục 7); job A5 hằng đêm chưa chạy lại với `concurrency`.
- Dọn sandbox: đóng issue #1–#4 khi hết cần (mục 10.4). Smoke `claude -p` với plugin đã cài chưa chạy lại sau khi cập nhật.

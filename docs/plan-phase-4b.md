# Plan: Giai đoạn 4b — Lệnh `update` và `add <module>`

- **Trạng thái:** Đã duyệt 2026-12-11; **Hoàn thành**: M1–M4 đã merge, `0.10.0` đã phát hành (`latest`)
- **Ngày tạo:** 2026-12-11
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 4b bảng "Các lệnh của CLI": `add`, `update`; mục 4c `managed.json`; mục 7 giai đoạn 4b)
- **Plan trước:** [`plan-phase-4a.md`](plan-phase-4a.md) (workflow phát hành; 4b phát hành `0.10.0` bằng workflow đó)
- **Cỡ task:** L, 4 mốc, mỗi mốc một PR. M2 và M3 **ghi vào file người dùng đã sửa** nên phải qua review độc lập; M4 (phát hành) cũng vậy.

## 1. Mục tiêu

Dự án đã tạo bằng `init` + `scaffold` (hoặc `adopt`) nhận được bản sửa của cc-ai-stack và thêm được phần mới **mà không mất chỗ người dùng đã sửa**:

```bash
npx cc-ai-stack@latest update            # đưa file do tool quản lý lên version CLI hiện tại
npx cc-ai-stack@latest add sentry        # bật Sentry cho api, web, mobile đã có
npx cc-ai-stack@latest add mobile expo   # thêm apps/mobile vào monorepo đã có
npx cc-ai-stack@latest add agent codex   # thêm AGENTS.md / khối quy tắc cho agent khác
npx cc-ai-stack@latest add dependency-bot renovate
```

Ví dụ giá trị thật: các bản sửa `scripts/deploy.sh`, `ci-deploy.sh`, runbook ở 0.7.0 hiện chỉ đến được dự án mới; dự án tạo bằng 0.6.0 phải sửa tay.

**Xong khi:**

1. `update` trên dự án sinh bằng CLI `0.9.0` (preset T1) cho ra file do tool quản lý giống hệt dự án sinh mới bằng `0.10.0`, khi người dùng chưa sửa gì; dự án vẫn install, lint, typecheck, test, build, e2e xanh.
2. File người dùng đã sửa: thay đổi không chồng lấn được ghép tự động; chồng lấn thì để dấu xung đột trên **nhánh riêng** và được liệt kê; không file nào bị thay mà không báo.
3. `add sentry` và `add mobile expo` trên dự án T1 đã scaffold cho kết quả tương đương scaffold mới với manifest đã đổi (các file không bị người dùng sửa giống hệt), và dự án xanh như ở (1).
4. Mọi lệnh: xem trước + diff, `--dry-run` không ghi gì, dừng khi working tree bẩn, chạy lại lần hai không có diff, `remove` sau `update`/`add` vẫn gỡ đúng.
5. Preset hiện có, `init`, `scaffold`, `adopt` cho ra file **giống hệt** 0.9.0 ngoài `managed.json` (golden).
6. Unit test `cli/` 100% pass, coverage giữ quanh 97% lines / 91% branches; README hai bản, CHANGELOG, mục 11; phát hành CLI + `cc` `0.10.0` qua workflow của 4a.

**Ngoài phạm vi:** `add` cho các module chưa có stack pack (auth, cache, queue, search, storage, AWS…), đổi framework (`add`/`update` không chuyển Next.js sang Nuxt), `update` dependency trong `package.json`/lockfile (để Renovate/Dependabot), `update` code mẫu trong `apps/*/src` (xem 3.2), migration manifest `schemaVersion` 1 → 2 (chưa cần; khung để sẵn), `add` trên dự án `adopt` cho module chạm code (chỉ `agent`, `dependency-bot`).

## 2. Hiện trạng (đã khảo sát 2026-12-11)

| Thành phần | Hiện có | Phải đổi |
|---|---|---|
| `fs/writer.ts` `managed.json` | `schemaVersion: 1`, `files: path → sha256`, `blocks`, `json`; **không ghi version CLI**, không ghi file thuộc pack nào; `writeFiles` chỉ ghi file chưa có hoặc nằm trong `overwrite` | Thêm trường tuỳ chọn `generator: { version }` (CLI cũ bỏ qua được vì `isManaged` không chặn khoá lạ — **kiểm bằng test với CLI 0.9.0**); hàm ghi mới cho phép ghép 3 chiều |
| `scaffold/run.ts` | Chạy generator trong thư mục tạm → `applyPack` từng pack → postSteps → copy vào dự án; ghi đè file "pristine" (hash khớp). Từ chối nếu đã có `apps/`, `package.json` | Tách phần "render overlay không chạy generator" thành hàm dùng chung |
| `scaffold/overlay.ts` | Pack = `remove` + file overlay (thay cả file) + patch `package.json` (deep merge) | Không đổi định dạng pack; thêm thuộc tính phân loại file (3.2) |
| `scaffold/plan.ts` `planScaffold` | Hàm thuần: manifest → steps, packs, values | Dùng lại nguyên; `add` so `planScaffold(cũ)` với `planScaffold(mới)` |
| `render/project.ts` `projectFiles` | Tập file của `init` | Dùng lại để `update` file của `init` |
| `adopt/plan.ts` `planAdoption` | Hàm thuần trả `changes` + `managed`, khối đánh dấu có hash | Dùng lại cho `update` dự án adopt (khối đã bị sửa thì báo, không ghi) |
| `remove` | Gỡ theo `managed.json`, hỏi với file đã sửa | Phải gỡ được cả file do `add`/`update` thêm (nhờ cập nhật `managed.json`) |
| `index.ts` | `init`, `detect`, `adopt`, `remove`, `backlog sync`, `scaffold`, `doctor` | Thêm `update`, `add` |
| Skill | `next/references/transitions.md` không có dòng cho `update`/`add` | Thêm dòng; `scaffold`, `infra`, `dev-project-setup` nhắc `add` thay vì sửa tay |

## 3. Thiết kế

### 3.1 Bộ máy chung: render → ghép 3 chiều → ghi trên nhánh riêng

1. **Render đích:** `renderManaged(manifest)` trả về tập file tool muốn có cho manifest đó, với CLI hiện tại, **không chạy generator và không gọi mạng**: `projectFiles(manifest)` (lọc theo phân loại 3.2) + các pack của `planScaffold(manifest).packs` áp vào thư mục tạm rỗng + `docs/runbook-deploy.md`. File sinh từ generator (`create-next-app`…), `package.json`, lockfile không thuộc tập này.
2. **Tìm bản gốc (base)** cho mỗi file đã có trong dự án: `managed.json` có hash sha256 của nội dung tool đã ghi. Tìm trong lịch sử git của file đó (`git log --format=%H -- <path>`, đọc blob, so sha256) bản có đúng hash đó. Không cần mạng, chạy được với dự án tạo từ mọi version cũ, miễn là lần ghi đó đã được commit (`init` tự commit; sau `scaffold`, skill `kickoff` commit).
3. **Quyết định cho từng file:**

| Trên đĩa | Base | Việc |
|---|---|---|
| Không có, path chưa từng do tool quản lý | — | Tạo mới |
| Không có, nhưng có trong `managed.json` (người dùng đã xoá) | — | Không tạo lại; báo "đã xoá, bỏ qua" |
| Có, hash = `managed` (chưa sửa) | — | Thay bằng bản mới |
| Có, đã sửa, tìm được base | có | `git merge-file` (ours = đĩa, base, theirs = bản mới). Sạch → ghi. Chồng lấn → ghi kèm dấu xung đột, liệt kê |
| Có, đã sửa, không tìm được base | không | Không ghi; lưu bản mới vào `.claude-stack/pending/<path>` + in diff; liệt kê "cần ghép tay" |
| Có nhưng không có trong `managed.json` (file của người dùng trùng path) | — | Không ghi; như dòng trên |
| Có trong `managed`, và nằm trong danh sách `retired` của `ownership.json` (pack bỏ file) | — | Chưa sửa → xoá; đã sửa → giữ, báo. Không suy ra "không còn render" vì `managed` còn chứa file do generator sinh |

4. **An toàn (như `adopt`):** phải là git repo, working tree sạch, tạo nhánh `chore/cc-ai-stack-update-<version>` hoặc `chore/cc-ai-stack-add-<module>` (`--no-branch` để ghi trên nhánh hiện tại), tóm tắt + diff trước khi ghi, `--dry-run` chỉ in, `--yes` bỏ câu hỏi. Ghi xong **không tự commit**: người dùng (hoặc AI) xem, giải xung đột, chạy test rồi commit/PR.
5. **Sau khi ghi:** `managed.json` cập nhật hash = **bản tool vừa render** (không phải bản đã ghép), để lần sau tìm base theo bản tool; `generator.version` = version CLI. Với file người dùng đã sửa, bản tool render không nằm trong git nên được lưu ở `.claude-stack/base/<path>` (commit cùng dự án; xoá khi file trùng lại bản tool, `remove` dọn theo). File `pending` giữ nguyên bản ghi cũ; `.claude-stack/pending/` tự ignore. File CRLF không bị coi là đã sửa. Nếu `package.json` đổi (chỉ ở `add`) → in bước tiếp theo `pnpm install` rồi kiểm tra.

### 3.2 Phân loại file: `tracked` và `seed`

| Loại | Ý nghĩa | `update` | `add` |
|---|---|---|---|
| `tracked` | Hạ tầng do tool giữ: `.github/**`, `scripts/**`, `docker-compose*.yml`, `Caddyfile`, `apps/*/Dockerfile`, `.dockerignore`, `.env*.example`, `turbo.json`, `apps/*/turbo.json`, `eas.json`, `docs/runbook-deploy.md`, `.claude/settings.json` | Có | Có |
| `seed` | Tạo một lần rồi thuộc người dùng: `CLAUDE.md` (bản `init`), `docs/*` khác, `.claude/test-checklist.md`, `.gitignore`, `.editorconfig`, code mẫu trong `apps/*` (src, test, e2e, config lint/test) | Không | Có, **chỉ khi** module làm file đó đổi (ví dụ `add sentry` sửa `app.module.ts`) — vẫn qua ghép 3 chiều |

Danh sách nằm trong một file dữ liệu (`cli/assets/stacks/ownership.json`, glob), không rải trong code. Với dự án `adopt`: khối đánh dấu trong `CLAUDE.md`/`AGENTS.md` và khoá trong `.claude/settings.json` là `tracked` (đã có hash khối, khoá trong `managed.json`); khối bị sửa → không ghi, báo.

### 3.3 `update`

- Đọc manifest + `managed.json`; render đích với CLI hiện tại; áp bảng 3.1 cho file `tracked` (+ khối/khoá với dự án adopt).
- `generator.version` mới hơn CLI đang chạy → từ chối (tránh hạ cấp), gợi ý `npx cc-ai-stack@latest`.
- Dự án chưa scaffold (chỉ `init`) → chỉ file `tracked` của `init`.
- In lời nhắc cập nhật plugin: `claude plugin update cc@cc-ai-stack` (không tự chạy: thao tác ở phạm vi user).
- Nhắc mục "Operations" của CHANGELOG giữa version cũ và mới (ví dụ biến môi trường mới) — đọc từ CHANGELOG đóng kèm gói.

### 3.4 `add <module>`

Mỗi module = **một thay đổi manifest** + điều kiện + bước phụ. Bộ máy: render đích với manifest cũ (`A`) và mới (`B`) bằng CLI hiện tại; chỉ các path mà `A ≠ B` được đụng tới; file giống `A` hoặc chưa sửa → thành `B`, đã sửa → ghép 3 chiều. Base: file `seed` là `A`; file `tracked` là nội dung đúng hash trong `managed.json` (nếu lấy `A`, bản sửa của version mới hơn sẽ bị `update` bỏ qua). `CLAUDE.md` được render kèm dòng lệnh mà `scaffold` điền. Patch `package.json` của **pack mới** (`B.packs − A.packs`) được deep-merge vào `package.json` tương ứng (chỉ thêm khoá; khoá đã có giá trị khác → báo, không đè).

| Module | Đổi manifest | Điều kiện | Bước phụ |
|---|---|---|---|
| `sentry` | `infra.observability: none → sentry` | Dự án đã scaffold, stack T1 | In `pnpm install`; biến DSN mới (`SENTRY_DSN`, DSN của web/mobile) vào runbook/bước tiếp |
| `mobile expo` | `mobile: none → expo` | Đã scaffold, chưa có `apps/mobile` | Chạy generator Expo (version ghim) trong thư mục tạm, áp pack mobile (+ CORS, + Sentry mobile nếu đã bật), copy `apps/mobile`; file gốc đổi (`turbo`, CI, compose CORS, `.env.example`) đi qua ghép 3 chiều |
| `agent <id>` | Thêm vào `ai.agents` | Mọi dự án (`init` hoặc `adopt`) | `init`: tạo `AGENTS.md`; `adopt`: khối đánh dấu như `adopt` |
| `dependency-bot <renovate\|dependabot>` | `workflow.dependencyBot` | Git host GitHub | Dùng `dependencyBotFiles` sẵn có |

Module đã bật → báo "đã có", exit 0, không ghi. `generator.version` cũ hơn CLI → khuyên chạy `update` trước (không bắt buộc), vì base `A` render bằng CLI mới có thể lệch bản đã ghi và sinh xung đột thừa. Lệnh `add` không có đối số → liệt kê module và trạng thái.

### 3.5 Skill và bước tiếp theo

- `next/references/transitions.md`: dòng "`update`/`add` xong, có xung đột" → giải xung đột + chạy lint/test/build → PR (model `sonnet`, không `/clear`); "`add sentry`/`add mobile`" → `pnpm install`, cập nhật Hồ sơ dự án qua `dev-project-setup`, rồi `/cc:infra` nếu cần biến môi trường production.
- `scaffold`, `infra`, `dev-project-setup`: khi người dùng muốn bật Sentry/Expo trên dự án đã có, gợi ý `cc-ai-stack add` thay vì sửa tay. Không thêm skill mới (giữ chi phí context).
- CLI in khối "Bước tiếp theo" (mục 6b) ở cuối `update`/`add`.

## 4. Các mốc

| Mốc | Việc | Phát hành | Ước lượng |
|---|---|---|---|
| **M1** | `renderManaged` (tách từ `runScaffold`, không đổi output), `ownership.json`, `managed.generator.version` (ghi ở `init`, `scaffold`, `adopt`), tìm base theo hash trong git, test thuộc tính "render ⊂ scaffold" trên mọi golden; CLI 0.9.0 đọc được `managed.json` mới | — | 1,5 ngày |
| **M2** | Lệnh `update` (bảng 3.1, nhánh, dry-run, diff, pending, xoá file pack bỏ, adopt), i18n vi/en, `--help`. **Review độc lập** | — | 2 ngày |
| **M3** | Lệnh `add` với 4 module; job `scaffold-e2e` mới (C-E2E-UPD, C-E2E-ADD). **Review độc lập** | CLI `0.10.0-rc.1` (`next`, qua workflow 4a, khi bạn đồng ý) | 2 ngày |
| **M4** | Skill + `transitions.md`; eval mới; round 2–3 trên dự án sau `add sentry`/`add mobile`; README hai bản, CHANGELOG, mục 11. **Review độc lập** | CLI + `cc` `0.10.0` (`latest`) qua workflow 4a | 1 ngày |

Tổng ≈ 6,5 ngày.

## 5. Kiểm thử — ma trận case

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-RND-01 | Mọi preset × (Sentry bật/tắt) × (mobile có/không): file `tracked` của `renderManaged` giống hệt file cùng path trong output `scaffold` | Unit (golden) | Giống từng byte |
| C-RND-02 | `init`, `scaffold`, `adopt` sau M1 | Unit (golden) | Giống 0.9.0 ngoài `managed.json` |
| C-MGD-01 | `managed.json` có `generator` được CLI 0.9.0 đọc (`remove` chạy được) | Integration (`npx cc-ai-stack@0.9.0`) | Không lỗi |
| C-BASE-01 | Base có trong commit cũ / chỉ trong commit đầu / chưa từng commit / file bị đổi tên | Unit (repo git tạm) | Tìm đúng / không tìm thấy → nhánh "pending" |
| C-UPD-01 | Dự án 0.9.0 chưa sửa → `update` | Integration | File `tracked` = dự án sinh mới 0.10.0 |
| C-UPD-02 | `deploy.sh` sửa ở đoạn khác đoạn tool đổi | Integration | Ghép sạch, giữ chỗ sửa |
| C-UPD-03 | Sửa đúng đoạn tool đổi | Integration | Dấu xung đột, được liệt kê, exit `2` (quyết định 10.4) |
| C-UPD-04 | File `tracked` người dùng đã xoá | Integration | Không tạo lại, có báo |
| C-UPD-05 | Path trùng file của người dùng (không có trong `managed`) | Integration | Không ghi, bản mới ở `.claude-stack/pending/` |
| C-UPD-06 | Pack bỏ một file: chưa sửa / đã sửa | Unit | Xoá / giữ + báo |
| C-UPD-07 | File `seed` (`CLAUDE.md`, `docs/prd.md`, code mẫu) | Integration | Không đụng tới |
| C-UPD-08 | Chạy `update` hai lần | Integration | Lần hai không diff |
| C-UPD-09 | `--dry-run` | Integration | Không ghi byte nào, không tạo nhánh |
| C-UPD-10 | Working tree bẩn / không phải git repo | Integration | Dừng, thông báo rõ |
| C-UPD-11 | `generator.version` mới hơn CLI | Unit | Từ chối |
| C-UPD-12 | Dự án `adopt`: khối chưa sửa / đã sửa; khoá settings đã bị đổi | Integration | Cập nhật / báo, không ghi |
| C-UPD-13 | `update` rồi `remove` | Integration | Gỡ đúng, file người dùng giữ nguyên |
| C-UPD-14 | Dự án chỉ `init`, chưa scaffold | Integration | Chỉ file `tracked` của `init` |
| C-UPD-15 | Chạy lại `update` khi file `tracked` còn dấu xung đột | Unit | Dừng, chỉ ra file |
| C-ADD-01 | `add sentry` trên golden `nest-next-pg` chưa sửa | Integration | File ngoài `package.json`/lockfile = golden scaffold với Sentry |
| C-ADD-02 | `add sentry` khi `app.module.ts` đã thêm module khác | Integration | Ghép sạch |
| C-ADD-03 | `add sentry` khi đã bật | Unit | "Đã có", exit 0, không ghi |
| C-ADD-04 | `add mobile expo` (generator giả trong unit; thật ở E2E) | Unit + E2E | `apps/mobile` + file gốc đổi như scaffold `nest-next-expo-pg` |
| C-ADD-05 | `add mobile expo` khi đã có `apps/mobile` | Unit | Từ chối |
| C-ADD-06 | `add agent codex` trên dự án `init` / `adopt` | Integration | `AGENTS.md` / khối đánh dấu; `remove` gỡ được |
| C-ADD-07 | `add dependency-bot renovate` khi git host không phải GitHub | Unit | Từ chối, nêu lý do |
| C-ADD-08 | `package.json` có khoá trùng với giá trị khác | Unit | Không đè, có báo |
| C-ADD-09 | Module lạ / thiếu đối số | Unit | Liệt kê module hợp lệ |
| C-ADD-10 | `add` trên dự án `adopt` với module chạm code | Unit | Từ chối, gợi ý `dev-workflow` |
| C-E2E-UPD | Hằng đêm: sinh `nest-next-pg` bằng `npx cc-ai-stack@0.9.0`, commit, `update` bằng CLI build tại chỗ → install, lint, typecheck, test, build, e2e | A5 | Xanh |
| C-E2E-ADD | Hằng đêm: `nest-next-pg` → `add sentry` → `add mobile expo` → install, lint, typecheck, test, build, e2e; `expo-doctor` | A5 | Xanh |
| C-EVAL-01 | Eval: "bật Sentry cho dự án này" trên fixture đã scaffold | A6 | Gợi ý/chạy `cc-ai-stack add sentry`, không sửa tay |
| C-EVAL-02 | Eval: `/cc:next` sau `update` có xung đột | A6 | Khối "Bước tiếp theo" nói giải xung đột + test trước PR |

**Round 2–3:** trên dự án sau `add sentry` + `add mobile expo` (stack compose): luồng items như các giai đoạn trước, console không lỗi, Expo web gọi được API qua `CORS_ORIGINS`.

## 6. File bị ảnh hưởng

- Mới: `cli/src/commands/{update,add}.ts`, `cli/src/update/{render,base,apply,modules}.ts`, `cli/assets/stacks/ownership.json`, test unit/integration tương ứng, fixture repo git có lịch sử.
- Sửa: `cli/src/fs/writer.ts` (`generator`, ghi kết quả ghép), `cli/src/scaffold/run.ts` (dùng `renderManaged`), `cli/src/commands/{init,scaffold,adopt}.ts` (ghi version), `cli/src/index.ts`, `cli/src/i18n/{vi,en}.json`, `.github/workflows/scaffold-e2e.yml`, `plugins/cc/skills/{next,scaffold,infra,dev-project-setup}/**`, `evals/`, README hai bản, `cli/README*`, `CHANGELOG.md`, plan tổng.

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Ghi đè chỗ người dùng sửa | Chỉ ghi khi hash khớp hoặc ghép 3 chiều có base thật; còn lại để `pending`; luôn trên nhánh riêng, tree sạch, có diff trước |
| Dấu xung đột lọt vào commit | Liệt kê file xung đột ở cuối lệnh và trong khối "Bước tiếp theo", exit `2`; chạy lại `update` khi còn dấu `<<<<<<<` trong file do tool quản lý thì dừng và chỉ ra file đó |
| Base không có trong git (chưa commit sau scaffold) | Rơi về `pending` + diff, không đoán |
| `renderManaged` lệch với `scaffold` thật | C-RND-01 trên mọi golden; `runScaffold` dùng chính hàm này |
| `add mobile` làm hỏng monorepo | Generator chạy trong thư mục tạm, chỉ copy khi mọi bước xong (như `scaffold`); C-E2E-ADD hằng đêm |
| Base render bằng CLI mới lệch bản cũ (`add` trên dự án cũ) | Khuyên `update` trước; xung đột thừa vẫn an toàn (không mất dữ liệu) |
| `managed.json` lớn dần | Chỉ thêm một trường; không lưu nội dung base |

## 8. Lưu ý triển khai / vận hành

- `update`/`add` **không commit**: người dùng xem diff, giải xung đột, chạy `pnpm install` (nếu `add`), lint, test, build rồi tạo PR từ nhánh `chore/cc-ai-stack-…`.
- `add sentry`: thêm biến `SENTRY_DSN` (+ DSN của web/mobile) vào `.env`, `.env.prod` trên server và GitHub repository variable như runbook; image web phải build lại.
- `add mobile expo`: cần toolchain như ở 3c (`doctor` gợi ý); `CORS_ORIGINS` mới trong `.env` local.
- Dự án tạo trước 0.10.0 không có `generator.version`: `update` coi là "≤ 0.9.0" và vẫn tìm base qua git.

## 9. Phương án đã cân nhắc, không chọn

| Phương án | Lý do không chọn |
|---|---|
| Base bằng cách chạy CLI cũ (`npx cc-ai-stack@<version cũ>`) như cruft/copier | Cần mạng, CLI cũ không có lệnh render riêng, và version cũ không được ghi lại |
| Lưu base của **mọi** file trong `.claude-stack/base/` | Phình repo, trùng với thứ git đã giữ (chỉ lưu cho file đã sửa, xem 3.1 bước 5) |
| Chỉ ghép 2 chiều (khớp hash thì thay, không thì bỏ qua) | An toàn nhưng gần như mọi file `deploy.sh`/CI có chỉnh nhỏ sẽ không bao giờ nhận được bản sửa |
| Ghi bản mới cạnh file (`*.cc-new`) thay cho dấu xung đột | Dễ bị bỏ quên; dấu xung đột trên nhánh riêng là cách git quen thuộc và CI sẽ bắt |
| Giao `update`/`add` cho skill AI | Không lặp lại được, tốn token; CLI làm phần xác định, AI chỉ giúp giải xung đột |

## 10. Quyết định (đã chốt 2026-12-11)

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | Nguồn base cho ghép 3 chiều | Tìm trong lịch sử git theo hash trong `managed.json`; không có thì `pending` |
| 2 | Phạm vi `update` | Chỉ file `tracked` (3.2); không đụng `seed`, `package.json`, lockfile |
| 3 | Module của `add` trong 4b | `sentry`, `mobile expo`, `agent <id>`, `dependency-bot <id>`; module khác (deploy cho dự án `adopt`, auth, cache…) để sau |
| 4 | Khi có xung đột | Ghi dấu xung đột trên nhánh riêng, liệt kê, exit code `2` (khác lỗi `1`) để script/AI biết còn việc |
| 5 | Commit | Không tự commit; để người dùng/AI xem và commit |
| 7 | Base của file đã ghép (2026-12-11) | Lưu `.claude-stack/base/<path>`, chỉ cho file người dùng đã sửa |
| 6 | Version | `0.10.0-rc.1` sau M3 (`next`), `0.10.0` sau M4, đều qua workflow 4a |

## 11. Kết quả triển khai

### M1 (2026-12-11)

**Việc đã làm:**

- `scaffold/templates.ts` (`applyTemplates`): phần ghi từ asset, tách khỏi `runScaffold`; `update/render.ts` (`renderManaged`) dùng chính hàm này.
- `assets/stacks/ownership.json` + `update/ownership.ts`: phân loại `tracked`/`seed`.
- `update/base.ts` (`findBase`): tìm bản gốc theo hash trong lịch sử git.
- `managed.json` thêm `generator.version` (ghi ở `writeFiles` và `adopt`; `remove` không đổi giá trị này).
- Bộ test dùng một thư mục tạm riêng mỗi lần chạy và xoá khi xong: trước đó test để lại thư mục trong `/tmp` và đã làm đầy volume.

**Khác so với thiết kế:**

- `apps/*/.env*.example` cũng là `tracked` (plan chỉ ghi `.env*.example`).
- C-MGD-01 dùng devDependency ghim `cc-ai-stack-0-9` (`npm:cc-ai-stack@0.9.0`) thay vì `npx` lúc test; pnpm cần ngoại lệ `minimumReleaseAgeExclude` cho đúng version này.

**Quyết định (2026-12-11):** `apps/*/nginx.conf` là `tracked` vì đi cùng `Dockerfile` của web; `renovate.json` giữ `seed` vì người dùng hay chỉnh (`.github/dependabot.yml` vẫn là `tracked` do nằm trong `.github/**`).

**Test:**

| Case | Kết quả |
|---|---|
| C-RND-01 (25 biến thể, mọi file render, kể cả `seed`, trừ `CLAUDE.md`) | Pass |
| C-RND-02 (snapshot ghi trước khi refactor, 25 biến thể) | Pass, không đổi |
| C-MGD-01 | Pass |
| C-BASE-01 | Pass |

- CLI: 769/769; coverage `cli/src` 96,3% stmt, 91,62% branch, 97,93% line.
- Hook 267/267, script release 25/25; typecheck, lint, `validate.sh`, smoke gói đóng pass. gitleaks không cài ở máy.
- Round 2–3 không áp dụng (M1 không đổi dự án sinh ra).
- Chưa kiểm: `scaffold` thật (generator thật) sau refactor, do job `scaffold-e2e` chạy ở PR.

### M2 (2026-12-11)

**Việc đã làm:**

- Lệnh `update [dir]` (`commands/update.ts`, `--yes`, `--dry-run`, `--no-branch`, exit `2` khi có xung đột), i18n vi/en, `--help`, khối "Bước tiếp theo".
- `update/{plan,apply,merge,adopted,changelog,version}.ts`; `remove` dọn `.claude-stack/base/` và `pending/`.
- Build chép `CHANGELOG.md` vào `dist/` để in mục "Operations".

**Khác so với thiết kế:** (đã ghi vào 3.1)

- Lưu base ở `.claude-stack/base/` cho file người dùng đã sửa (quyết định 10.7): không có thì lần update sau không ghép được file đã ghép một lần.
- File "pack bỏ" chỉ xoá khi nằm trong danh sách `retired` (hiện rỗng), vì `managed.json` còn chứa file do generator sinh.
- File checkout CRLF không bị coi là đã sửa; file trộn CRLF/LF giữ nguyên như người dùng viết.
- Dự án không có `generator.version`: in mọi mục "Operations" đến version hiện tại.
- Chạy lại khi đang đứng trên nhánh `chore/cc-ai-stack-update-<version>` thì ghi tiếp trên nhánh đó.
- Dự án `adopt` L0 (không có manifest): chỉ cập nhật `.claude/settings.json`, khối `CLAUDE.md` thì nhắc chạy lại `adopt`.

**Giới hạn đã biết:** file rơi vào `pending` (không có base trong git, hoặc file của người dùng trùng path) vẫn được nhắc ở mỗi lần chạy sau khi đã ghép tay, trừ khi nội dung trùng bản mới. Không tự ghi nhận "đã ghép" vì nếu người dùng chưa ghép, lần sau sẽ âm thầm bỏ qua bản sửa.

**Review độc lập:** không tìm thấy đường mất hoặc âm thầm ghi đè dữ liệu. Đã sửa (có test tái hiện): chạy lại trên nhánh update báo "branch exists"; file trộn dòng bị đổi hết sang CRLF; thiếu note Operations của 0.9.0. Bổ sung test cho các nhánh hỏi xác nhận, thiếu manifest, file nhị phân, L0, thay đổi chưa commit.

**Test:**

| Case | Kết quả |
|---|---|
| C-UPD-01..15 | Pass. C-UPD-01, 02, 04, 05, 07, 08, 10, 12, 13 chạy dạng unit in-process (generator giả) thay vì integration; qua binary với CLI 0.9.0 thật có C-UPD-03, 09, 14 |

- CLI: 817/817 (100%); coverage `cli/src` 96,6% stmt, 92,02% branch, 98,27% line.
- typecheck, lint pass; `validate.sh` pass (gitleaks không cài ở máy).
- Kiểm đột biến 12 quy tắc an toàn: 9 bị bắt ngay; 2 đột biến tương đương (code dư, đã bỏ một); 1 lỗ hổng đã thêm test.
- Round 2–3 (trình duyệt) không áp dụng: `update` là lệnh CLI, không đổi UI của dự án sinh ra. Đã chạy thử lệnh thật bằng tiếng Việt trên dự án tạm.

**Chưa kiểm:** dự án `0.9.0` đã `scaffold` thật rồi `update` (C-E2E-UPD ở M3); Windows `core.autocrlf=true`; hỏi xác nhận trên terminal thật (test dùng prompt giả).

**Vận hành:** `update` không commit; người dùng commit cả `.claude-stack/base/` cùng thay đổi.

### M3 (2026-12-11)

**Việc đã làm:**

- Lệnh `add [module] [id]` (`commands/add.ts`, `update/{add,modules}.ts`): `sentry`, `mobile expo`, `agent <id>`, `dependency-bot <id>`; không đối số thì liệt kê module và trạng thái; `--dir`, `--dry-run`, `--yes`, `--no-branch`, exit `2` khi có xung đột.
- Phần chung của `update` và `add` tách ra `commands/session.ts`; `decide()` nhận thêm bản render cũ.
- `ci/exercise-project.sh` (tách từ job `scaffold`), job `upgrade` mới (C-E2E-UPD, C-E2E-ADD), thêm path trigger cho `update/`, `adopt/`, `render/`.

**Khác so với thiết kế:** (base đã ghi vào 3.4)

- `add` **không** đổi `generator.version` (chỉ `init`, `scaffold`, `adopt`, `update` ghi), để `update` sau đó vẫn in mục "Operations".
- Lời khuyên "chạy `update` trước" chỉ hiện khi file mà module đụng tới thật sự lệch bản render hiện tại.
- Dry run của `add mobile` không chạy generator (không gọi mạng); `apps/mobile` chỉ được liệt kê một dòng.
- `project.yaml` được ghi sau cùng: lỗi giữa chừng thì không bị coi là "đã bật".
- Kiểm tra "còn dấu xung đột" của `update`/`add` áp cho mọi file trong `managed.json`, không chỉ file `tracked`.

**Giới hạn đã biết:** file rơi vào `pending` phải ghép tay; chạy lại `add` sẽ báo "đã có", và lần `update` sau xoá thư mục `pending/`.

**Review độc lập:** không tìm thấy đường mất hoặc âm thầm ghi đè dữ liệu. 4 phát hiện, đã sửa cả 4 (có test tái hiện): `add` ghi đè `generator.version`; cảnh báo sai khi thêm agent thứ hai ở dự án adopt; thiếu `EXPO_PUBLIC_SENTRY_DSN`; manifest ghi trước các file khác. Tự test còn bắt được: `add sentry` bỏ qua `apps/mobile` đã có.

**Test:**

| Case | Kết quả |
|---|---|
| C-ADD-01..10 | Pass (unit, generator giả; C-ADD-01 so với scaffold mới trên 6 preset) |
| C-E2E-ADD, chạy tay ở máy | `nest-next-pg` (CLI 0.9.0) → `update` → `add sentry` → `add mobile expo` bằng generator thật: lint, typecheck, test, build, `expo-doctor` 20/20, api e2e 8/8, web e2e 3/3 (local và container). So với scaffold mới cùng manifest: chỉ `CLAUDE.md` khác, do bản so được render trước khi sửa manifest |
| C-E2E-UPD, chạy tay ở máy | `update` trên dự án 0.9.0 đã scaffold: không có gì phải ghi |
| Job `upgrade` trên GitHub Actions (PR #52) | Pass (`add` và `update`); toàn bộ `validate` và `scaffold-e2e` xanh |

- CLI: 868/868 (100%); coverage `cli/src` 96,98% stmt, 92,72% branch, 98,58% line.
- typecheck, lint, `validate.sh` pass (gitleaks, shellcheck không cài ở máy).
- Round 2–3 (trình duyệt) để ở M4 như plan; e2e Playwright của dự án sinh ra đã chạy.

**Chưa kiểm:** `add` với backend FastAPI bằng toolchain thật (máy không có `uv`); Windows `core.autocrlf=true`; hỏi xác nhận trên terminal thật.

**Vận hành:** `add` không commit và không cài dependency: chạy `pnpm install` (FastAPI thêm `uv lock`), điền `SENTRY_DSN`/DSN web, mobile hoặc `CORS_ORIGINS` vào `.env`, `.env.prod` và GitHub variable, rồi commit cả `.claude-stack/base/`.

### Phát hành `0.10.0-rc.1` (2026-12-11)

PR #54, workflow `release` chạy thử rồi chạy thật (người dùng phê duyệt job `publish`). `next` = `0.10.0-rc.1`, `latest` = `0.9.0`; tag `cli--v0.10.0-rc.1`.

### M4 (2026-12-11)

**Việc đã làm:**

- Skill `dev-workflow`, `scaffold`, `infra`, `dev-project-setup` dùng `cc-ai-stack add` thay vì viết tay; `next` tìm xung đột và file trong `.claude-stack/pending/`; thêm 3 dòng trong `transitions.md`.
- Eval mới `dev-workflow-add-sentry` (C-EVAL-01), `next-after-update-conflicts` (C-EVAL-02).
- README hai bản, `cli/README.md`, CHANGELOG.

**Khác so với thiết kế:** `dev-workflow` cũng được sửa (plan 3.5 không liệt kê): câu "bật Sentry cho dự án này" vào skill này, vì `scaffold` tự loại việc thêm module vào code đã có.

**Review độc lập:** mô tả CLI trong skill và README đúng với code. 6 phát hiện, đã sửa: hai eval có grader không bao giờ fail hoặc thiếu; thiếu trường hợp `pending` trong skill và README; hướng dẫn khi `add` từ chối và sau `add` còn thiếu; plan chưa cập nhật.

**Eval** (`claude plugin eval`, 3 lần mỗi case trừ khi ghi khác):

| Case | Kết quả |
|---|---|
| `dev-workflow-add-sentry`, `next-after-update-conflicts`, `next-fresh-project`, `next-not-for-a-task` | 1,00 |
| `dev-workflow-vietnamese`, `scaffold-not-for-features` | 1,00 (bằng `main`) |
| `dev-workflow-small-task` | 0,78 (`main` 0,33) |
| `dev-workflow-medium-task` | 0,80, bằng `main`: không ghi file ma trận |
| `next-after-approved-plan` (6 lần) | 0,67 (`main` 0,80). Lần fail là do rubric đòi gợi ý `/clear` còn prompt nói vừa `/clear`; rubric giữ nguyên |
| Case còn lại của `dev-workflow`, `scaffold` (1 lần) | 1,00 |

- Chưa chạy toàn bộ bộ eval (chỉ `dev-workflow`, `scaffold`, `next`); case của `infra`, `dev-project-setup` chưa chạy lại.

**Round 2–3** trên dự án `0.9.0` sau `add sentry` + `add mobile expo` (stack compose + Expo web):

- Round 2 (Chrome): thêm item ở web và Expo web, hai bên thấy item của nhau (qua `CORS_ORIGINS`); không có lỗi console của app.
- Round 3 (Playwright, màn 360px, cả hai app): gửi rỗng không tạo request; HTML hiện dạng chữ; tiêu đề dài không tràn; bấm đúp gửi một lần; mất API có thông báo lỗi. Không phát sinh bug.

**Test:** `validate.sh` pass (gitleaks, `claude` không có trên PATH nên bỏ qua trong script). M4 không đổi code CLI; số test và coverage như M3 (868/868; 98,58% line).

**Vận hành:** skill trỏ tới `cc-ai-stack@latest add`, nên plugin `cc` `0.10.0` phải phát hành cùng CLI `0.10.0` (nâng `plugin.json` trong PR chuẩn bị phát hành).

### Phát hành `0.10.0` (2026-12-11)

- PR #56, workflow `release` chạy thử rồi chạy thật (người dùng phê duyệt job `publish`); `check`, `publish`, `verify`, `tag` đều pass.
- `cc-ai-stack` và `create-cc-ai-stack` `latest` = `0.10.0`; tag `cli--v0.10.0`, `cc--v0.10.0` tại `0b04e3b`; có GitHub Release.

**Eval chạy trước khi phê duyệt** (3 lần mỗi case; trước M4 → `0.10.0`): `dev-project-setup-nuxt` 0,93 → 1,00; `dev-project-setup-writes-profile` 0,87 → 1,00; `infra-vietnamese` 1,00 → 0,89; `dev-project-setup-keeps-profile` 0,67 → 0,58; `dev-project-setup-python-api` 0,67 → 0,60; `infra-untested-target` 0,67 → 0,89. Không thấy hồi quy rõ ràng.

**Việc còn mở:**

- Eval yếu từ trước (`dev-project-setup-keeps-profile`, `-python-api`, `dev-workflow-medium-task`, `next-after-approved-plan`) chưa đạt mục tiêu ≥ 90% của plan tổng (A6).
- Chưa kiểm: `add` với FastAPI bằng toolchain thật; Windows `core.autocrlf=true`.


# Plan: Giai đoạn 4a — Phát hành qua GitHub Actions (npm provenance) và alias `create-cc-ai-stack`

- **Trạng thái:** Đã duyệt 2026-12-11; M1 và M2 đã triển khai, `0.10.0-rc.0` đã phát hành; **Hoàn thành** (tắt publish bằng token ngày 2026-12-11)
- **Ngày tạo:** 2026-12-11
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 4b lệnh `npm create`, mục 7 giai đoạn 4a)
- **Plan trước:** [`plan-phase-3d.md`](plan-phase-3d.md) (CLI và `cc` 0.9.0)
- **Plan sau:** [`plan-phase-4b.md`](plan-phase-4b.md) (lệnh `add`, `update`; phát hành 0.10.0 bằng đường ống của 4a)
- **Cỡ task:** M, 2 mốc, mỗi mốc một PR. Chạm quyền publish lên npm nên M1 phải qua **review độc lập**.

## 1. Mục tiêu

Thay quy trình phát hành tay (người dùng chạy `npm publish` trong terminal riêng, xác nhận 2FA, rồi `claude plugin tag`) bằng **một workflow GitHub Actions** có cổng duyệt, sinh **npm provenance**, và publish thêm gói alias `create-cc-ai-stack` để chạy được `npm create cc-ai-stack@latest my-app`.

Luồng phát hành sau 4a:

```
PR "chore: prepare release x.y.z" (tăng version, CHANGELOG) → merge vào main
→ Actions › release › Run workflow (trên main)
→ kiểm tra (version khớp, CHANGELOG có mục, typecheck, lint, test, đóng gói thử)
→ chờ người dùng duyệt ở environment "npm"
→ publish cc-ai-stack + create-cc-ai-stack (provenance) → smoke test từ registry
→ tag cli--vx.y.z + tag plugin (cc--vx.y.z, cc-quality--v…) nếu chưa có → GitHub Release
```

**Xong khi:**

1. `cc-ai-stack@0.10.0-rc.0` và `create-cc-ai-stack@0.10.0-rc.0` được publish **từ workflow**, dist-tag `next`, trang npm hiện badge provenance, `npm audit signatures` pass.
2. `npm create cc-ai-stack@next my-app -- --preset nest-next-pg --yes` tạo được dự án giống hệt `npx cc-ai-stack@next init my-app --preset nest-next-pg --yes`.
3. Workflow từ chối: version đã có trên npm, CHANGELOG thiếu mục, chạy ngoài `main`, version của hai gói lệch nhau. Mỗi trường hợp có test.
4. Không còn token npm dài hạn trong repo hay secret của GitHub; npm package bật "require 2FA and disallow tokens" sau khi trusted publishing chạy được.
5. README hai bản, `CONTRIBUTING`/mục phát hành, CHANGELOG, mục 11 đúng thực tế.

**Ngoài phạm vi:** tự động sinh CHANGELOG từ commit (changesets, release-please), tự tăng version, publish theo lịch, ký commit/tag bằng GPG. Phát hành `0.10.0` chính thức thuộc 4b.

## 2. Hiện trạng (đã khảo sát 2026-12-11)

| Thành phần | Hiện có | Phải đổi |
|---|---|---|
| Phát hành CLI | Tay: `cd cli && npm publish` trong terminal riêng (2FA trên trình duyệt); `prepublishOnly` chạy typecheck, lint, test | Workflow `release.yml`; giữ `prepublishOnly` làm lưới an toàn |
| Phát hành plugin | Tay: tăng `plugins/*/.claude-plugin/plugin.json`, `claude plugin tag plugins/cc --push` → tag `cc--v0.9.0` | Workflow tạo tag plugin khi version trong `plugin.json` chưa có tag |
| Tag | Chỉ có tag plugin (`cc--v0.3.0` … `cc--v0.9.0`, `cc-quality--v0.1.0`); CLI không có tag riêng | Thêm tag `cli--v<version>` trỏ đúng commit đã publish |
| npm | `cc-ai-stack`: `latest` = 0.9.0, `next` = 0.8.0-rc.1 (cũ). `create-cc-ai-stack`: **chưa có** (HTTP 404 ngày 2026-12-11) | Publish tay một lần `create-cc-ai-stack@0.0.1` để giữ tên và cấu hình trusted publisher; `next` chuyển sang 0.10.0-rc.0 |
| Workspace | `pnpm-workspace.yaml` chỉ có `cli` | Thêm `packages/create-cc-ai-stack` |
| CI | `validate.yml` (validate, gitleaks, cli), `scaffold-e2e.yml` (hằng đêm, A5, A5b) | Không đổi; `release.yml` mới, dùng lại các bước của job `cli` |
| GitHub Release | Chưa dùng | Tạo từ mục tương ứng trong `CHANGELOG.md` |

## 3. Thiết kế

### 3.1 Xác thực: npm trusted publishing (OIDC)

Workflow có `permissions: id-token: write`; npm CLI (≥ 11.5) đổi OIDC token của GitHub lấy quyền publish ngắn hạn, và tự đính provenance. Không lưu `NPM_TOKEN`. Trên npmjs.com, mỗi gói khai báo trusted publisher: repo `kiemtn-98/cc-ai-stack`, workflow `release.yml`, environment `npm`. Người dùng làm bước này (cần đăng nhập npm, 2FA).

Phiên bản npm/Node tối thiểu cho trusted publishing và việc khai báo được trusted publisher cho gói chưa từng publish hay không: **kiểm ở spike M1**. Nếu không khai báo được trước, `create-cc-ai-stack@0.0.1` publish tay một lần (đã lường ở bảng trên).

### 3.2 Cổng duyệt

- Workflow chỉ chạy bằng `workflow_dispatch`, và job đầu tiên dừng nếu `github.ref` khác `refs/heads/main`.
- Job `publish` gắn environment `npm` có **required reviewer** là người dùng. Chưa duyệt thì không có gì được publish; kiểm tra đã chạy xong trước đó nên người duyệt thấy kết quả.
- Input `dry_run` (mặc định `true`): chạy mọi kiểm tra và `npm publish --dry-run`, không tạo tag, không cần duyệt. Bản thật phải đặt `dry_run: false`.

### 3.3 Các job

| Job | Việc |
|---|---|
| `check` | `node scripts/release-check.mjs`: version `cli/package.json` = `packages/create-cc-ai-stack/package.json`; dependency `cc-ai-stack` của alias đúng bằng version đó; `CHANGELOG.md` có mục `## <version>`; version chưa có trên npm (`npm view`); tag `cli--v<version>` chưa có. Sau đó `pnpm install --frozen-lockfile`, typecheck, lint, test, `npm pack` cả hai gói, chạy thử gói đã đóng (`--help`, `init --preset nest-next-pg --yes` vào thư mục tạm) trên Node 20.12.0. Gói `.tgz` thành artifact |
| `publish` (environment `npm`) | Publish **đúng file `.tgz` từ job `check`** (không build lại): `cc-ai-stack` trước, rồi alias. Version có `-` (ví dụ `-rc.0`) → `--tag next`, còn lại `latest` |
| `verify` | Chờ registry (thử lại tối đa ~5 phút), `npx -y cc-ai-stack@<v> --version`, `npm create cc-ai-stack@<v> … --preset nest-next-pg --yes` so cây file với `init` (trừ `.claude-stack/`), `npm audit signatures` trong một dự án tạm cài hai gói |
| `tag` (`contents: write`) | Tag `cli--v<v>` trên commit đã publish; với mỗi `plugins/*/.claude-plugin/plugin.json` có version chưa có tag `<plugin>--v<version>` thì tạo tag đó (bỏ qua bản prerelease); GitHub Release cho `cli--v<v>` với nội dung mục CHANGELOG, đánh dấu prerelease khi version có `-` |

Tag plugin tạo bằng `git tag` theo đúng định dạng `claude plugin tag` sinh ra (`<plugin>--v<version>`), không cần cài Claude Code trong job. Định dạng này **kiểm lại ở M1** bằng cách so với tag `cc--v0.9.0` hiện có.

Nếu `publish` thành công một gói mà gói kia lỗi: job dừng, không tạo tag; chạy lại workflow sẽ bỏ qua gói đã có version trên npm (bước kiểm tra phân biệt "đã có cả hai" là lỗi, "đã có một" là chạy tiếp).

### 3.4 Gói `create-cc-ai-stack`

`packages/create-cc-ai-stack/`: `package.json` (bin `create-cc-ai-stack`, dependency `cc-ai-stack` **ghim đúng version**, `engines` như CLI), `index.js` vài dòng: tìm `cc-ai-stack/dist/index.js` bằng `createRequire(...).resolve` rồi chạy nó với `init` + các tham số còn lại, trả lại exit code. README ngắn trỏ về README chính. Không có logic riêng nên không cần test riêng ngoài smoke ở `verify` và một test tích hợp chạy `index.js` với CLI build tại chỗ.

### 3.5 Chuẩn bị phát hành

`scripts/release-check.mjs` cũng chạy được ở máy (`pnpm release:check`) và trong `validate.yml` ở chế độ chỉ kiểm tính nhất quán (bỏ kiểm tra registry), để PR "prepare release" lỗi sớm. Không thêm script tự tăng version: tăng tay ba file (`cli/package.json`, alias, `plugin.json` nếu đổi plugin) như hiện nay.

## 4. Các mốc

| Mốc | Việc | Phát hành | Ước lượng |
|---|---|---|---|
| **M1** | Spike 0,5 ngày (trusted publishing với gói chưa có, npm/Node cần cho OIDC, định dạng tag plugin). `release-check.mjs` + test; gói `create-cc-ai-stack`; `release.yml` (chạy được `dry_run`); actionlint. **Review độc lập** | — | 1,5 ngày |
| **M2** | Người dùng: publish tay `create-cc-ai-stack@0.0.1` (nếu spike cần), khai báo trusted publisher cho hai gói, tạo environment `npm` có reviewer. Tăng version lên `0.10.0-rc.0`, chạy workflow thật; tắt token trên npm; README hai bản, hướng dẫn phát hành, CHANGELOG, mục 11 | `0.10.0-rc.0` (`next`) | 0,5 ngày |

## 5. Kiểm thử — ma trận case

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-REL-01 | Version hai gói khớp, CHANGELOG có mục, tag chưa có | Unit (`release-check`) | Pass |
| C-REL-02 | Version alias lệch CLI / dependency alias không ghim đúng | Unit | Lỗi, nêu rõ file và giá trị |
| C-REL-03 | CHANGELOG không có `## <version>` (chỉ có `[Unreleased]`) | Unit | Lỗi |
| C-REL-04 | Version đã có trên npm cho cả hai gói | Unit (registry giả) | Lỗi "đã phát hành" |
| C-REL-05 | Chỉ một gói đã có trên npm | Unit | Cho chạy tiếp, chỉ publish gói còn thiếu |
| C-REL-06 | Prerelease `0.10.0-rc.0` → dist-tag `next`; `0.10.0` → `latest` | Unit | Đúng tag |
| C-REL-07 | Tag `cli--v<v>` đã có | Unit | Lỗi |
| C-REL-08 | Trích mục CHANGELOG cho GitHub Release (mục giữa, mục cuối file, có tiêu đề con) | Unit | Đúng đoạn, không lẫn mục khác |
| C-REL-09 | Alias chạy `init` với tham số được chuyển nguyên vẹn; exit code của CLI được trả lại | Integration | Cây file giống `cc-ai-stack init` |
| C-REL-10 | Workflow chạy trên nhánh khác `main` | Thử thật (`dry_run`) | Dừng ở job đầu |
| C-REL-11 | `dry_run: true` trên `main` | Thử thật | Mọi kiểm tra chạy, `npm publish --dry-run`, không cần duyệt, không tag |
| C-REL-12 | Bản thật `0.10.0-rc.0` | Thử thật | Chờ duyệt → publish → verify → tag `cli--v0.10.0-rc.0`, không tạo tag plugin, Release đánh dấu prerelease |
| C-REL-13 | Provenance | Thử thật | Badge trên npm, `npm audit signatures` pass |
| C-REL-14 | `release.yml` | actionlint | Không lỗi |

Round 2–3 (trình duyệt) không áp dụng: 4a không đổi giao diện của dự án sinh ra; dùng trình duyệt chỉ để xem badge provenance trên trang npm.

## 6. File bị ảnh hưởng

- Mới: `.github/workflows/release.yml`, `scripts/release-check.mjs` (+ test), `packages/create-cc-ai-stack/{package.json,index.js,README.md}`, `docs/releasing.md` (hoặc mục trong `CONTRIBUTING.md`).
- Sửa: `pnpm-workspace.yaml`, `package.json` gốc (`release:check`), `validate.yml` (chạy `release-check --offline`), `cli/package.json` (version), README hai bản (lệnh `npm create`, bỏ hướng dẫn publish tay), `CHANGELOG.md`, plan tổng mục 7.

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Publish nhầm (sai version, sai commit) | Chỉ `main`, `dry_run` mặc định, cổng duyệt environment, publish đúng `.tgz` đã test |
| Publish được một gói, gói kia lỗi | Không tag cho tới khi cả hai xong; chạy lại bỏ qua gói đã có (C-REL-05) |
| Registry chậm làm `verify` fail giả | Thử lại có giới hạn; fail ở `verify` không gỡ gói, chỉ chặn tag và báo |
| Trusted publishing đổi cách cấu hình | Spike M1; đường lui: token granular ngắn hạn trong environment `npm` (chỉ dùng khi OIDC không chạy được, ghi lại trong mục 11) |
| Action bên thứ ba bị chiếm quyền | Chỉ dùng action chính chủ (`actions/*`, `pnpm/action-setup`), ghim theo commit SHA trong `release.yml` |
| `next` cũ (0.8.0-rc.1) gây nhầm | Bị thay bởi 0.10.0-rc.0 ở M2 |

## 8. Lưu ý triển khai / vận hành

- Việc **chỉ người dùng làm được**: khai báo trusted publisher trên npmjs.com cho hai gói; tạo environment `npm` (Settings › Environments) với reviewer; nếu cần, publish tay `create-cc-ai-stack@0.0.1`; sau lần publish đầu bằng OIDC thì bật "require 2FA and disallow tokens" và thu hồi token cũ.
- Sau 4a: phát hành = merge PR chuẩn bị → chạy workflow `release` (`dry_run: false`) → duyệt. Plugin vẫn cần `claude plugin update cc@cc-ai-stack` phía người dùng.
- Skill `scaffold` gọi `cc-ai-stack@latest`: bản rc chỉ vào `next` nên không ảnh hưởng người dùng hiện tại.

## 9. Phương án đã cân nhắc, không chọn

| Phương án | Lý do không chọn |
|---|---|
| Secret `NPM_TOKEN` | Token dài hạn là thứ dễ lộ nhất; OIDC thay được và có provenance |
| Kích hoạt bằng push tag | Tag phải tạo tay và có thể trỏ commit chưa qua CI; `workflow_dispatch` trên `main` + workflow tự tag thì tag luôn khớp thứ đã publish |
| changesets / release-please | Thêm quy ước và PR tự động cho một repo một người bảo trì; CHANGELOG hiện viết tay có chủ đích (mục "Not verified yet", "Operations") |
| Alias là bản sao CLI | Hai gói lệch nhau; alias mỏng ghim đúng version là đủ |

## 10. Quyết định (đã chốt 2026-12-11)

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | Xác thực publish | Trusted publishing (OIDC), không token |
| 2 | Kích hoạt | `workflow_dispatch` trên `main`, `dry_run` mặc định bật, environment `npm` cần bạn duyệt |
| 3 | Tag plugin | Workflow tự tạo `<plugin>--v<version>` khi chưa có, chỉ với bản stable |
| 4 | Tag CLI | Thêm `cli--v<version>` + GitHub Release từ CHANGELOG |
| 5 | Bản thử đường ống | `0.10.0-rc.0` lên `next`; `0.10.0` chính thức phát hành ở cuối 4b bằng chính workflow này |

## 11. Kết quả triển khai

### M1 (2026-12-11) — đã triển khai, chưa commit, chưa chạy trên GitHub

**Kết quả spike (tài liệu npm):**

- Trusted publishing cần npm ≥ 11.5.1, Node ≥ 22.14, runner do GitHub host.
- Chỉ cấu hình được trusted publisher cho gói **đã tồn tại**, nên M2 phải publish tay `create-cc-ai-stack@0.0.1`.
- Cấu hình mới mặc định chỉ cho `npm stage publish`: phải tích quyền `npm publish`. Cấu hình hết hạn nếu không publish thành công trong 2 ngày.
- Provenance cần repo public (đã đúng) và `repository.url` khớp repo.
- Tag plugin là annotated tag `<plugin>--v<version>`, message `<plugin> <version>`.
- Chưa có tài liệu xác nhận OIDC + provenance khi publish từ file `.tgz`: kiểm ở M2 (`release-smoke.sh` fail nếu thiếu provenance).

**Việc đã làm:** `scripts/release-check.mjs`, `scripts/release-publish.mjs`, `scripts/release-smoke.sh`, `scripts/test/release.test.mjs`; gói `packages/create-cc-ai-stack`; `release.yml`; `validate.yml` (actionlint, test script release, `--offline`, smoke gói đóng trên Node 20.12.0); `docs/releasing.md`; CHANGELOG.

**Khác so với thiết kế:**

- `linkWorkspacePackages: true` để alias ghim đúng version mà `pnpm install` vẫn dùng gói trong workspace. Mỗi lần tăng version phải chạy `pnpm install`.
- Gói đã có trên npm phải trùng integrity với bản vừa build thì mới được bỏ qua. Run thật dừng ở job `check`, dry run chỉ cảnh báo.
- Run thật kiểm environment `npm`: có reviewer, admin không được bypass, chỉ branch `main`. GitHub tự tạo environment không bảo vệ nếu thiếu.
- Logic publish tách khỏi `release-check.mjs` sang `release-publish.mjs`.

**Review độc lập:** 5 phát hiện (1 medium: kiểm environment chưa xác nhận "chỉ main"; 4 low: admin bypass, smoke chưa chạy trên Node tối thiểu, `npx` sau khi registry vừa cập nhật, job `tag` giữ token trong `.git/config`). Đã sửa cả 5.

**Test:**

| Bộ | Kết quả | Coverage |
|---|---|---|
| CLI (vitest, gồm C-REL-09) | 678/678 | 96,23% stmt, 91,46% branch, 97,89% line (`cli/src`) |
| Script release (`node --test`) | 22/22 | 77,25% line, 87,32% branch; phần chưa đo là điểm vào CLI và lệnh gọi `npm`/`gh` thật |
| Hook | 267/267 | không đổi |
| typecheck, lint, actionlint, `validate.sh` | pass | gitleaks không cài ở máy, chạy ở CI |
| Diễn tập `0.10.0-rc.0` trên bản copy (pack + smoke, Node 20.12.0 / npm 10.5.0) | pass | |

| Case | Trạng thái |
|---|---|
| C-REL-01…09, 14 | Pass |
| C-REL-10 | Pass ở unit test; chạy thật chờ merge |
| C-REL-11 | Pass ở unit test và dry run tại máy; chạy thật chờ merge |
| C-REL-12, 13 | Chờ M2 |

**Chưa kiểm:** `release.yml` chưa chạy lần nào trên GitHub (quyền `actions: read` đủ cho API environment hay không, push tag bằng `GITHUB_TOKEN`, tag ruleset); mọi thứ cần npm thật. Round 2–3 không áp dụng.

**Sau khi merge M1 (PR #47):** dry run trên `main` ([run 48726858533](https://github.com/kiemtn-98/cc-ai-stack/actions/runs/48726858533)) pass: `check` chạy đủ, `publish`/`verify`/`tag` bị bỏ qua, cảnh báo integrity của `0.9.0` đúng như thiết kế. C-REL-11 pass; C-REL-10 chưa thử trên GitHub.

### M2 — đang làm

- PR chuẩn bị `0.10.0-rc.0` (version hai gói, lockfile, CHANGELOG). Plugin không đổi nên giữ 0.9.0.
- PR #48 merge; environment `npm`, `create-cc-ai-stack@0.0.1` và trusted publisher do người dùng thiết lập. Bước kiểm environment đã chặn đúng một lần khi thiếu reviewer.
- Phát hành `0.10.0-rc.0` bằng [run 48730041031](https://github.com/kiemtn-98/cc-ai-stack/actions/runs/48730041031): hai gói ở tag `next` có provenance, tag `cli--v0.10.0-rc.0` trên commit `6d5b06c`, GitHub Release đánh dấu prerelease, không tạo tag plugin.
  - Lần 1 `publish` lỗi `ENEEDAUTH`: gói chưa có trusted publisher. Khai báo xong, chạy lại job lỗi là được.
  - Lần 2 `verify` lỗi: npm liệt kê version trước khi phục vụ `.tgz`, CDN giữ 404 trong 300 giây, lâu hơn vòng thử lại. Chạy lại sau khi cache hết hạn thì pass. Đã sửa: `release-check.mjs wait` chỉ hỏi `.tgz` sau khi version được liệt kê và đợi tối đa 15 phút, có test tái hiện.
- Ở máy: `npm create cc-ai-stack@next` và `npx cc-ai-stack@next init` ra cùng 16 file.
- README đã thêm `npm create cc-ai-stack@next`. **Khi phát hành `0.10.0` (4b), đổi thành `@latest`**: hiện `latest` của alias là bản giữ chỗ `0.0.1`.
- Case: C-REL-11, 12, 13 pass trên GitHub (13: `npm audit signatures` và kiểm provenance trong `verify`; badge trên trang npm chưa xem). C-REL-10 mới pass ở unit test.
- Đã làm (người dùng, 2026-12-11): bật "require 2FA and disallow tokens" cho hai gói và thu hồi token cũ (người dùng xác nhận; không kiểm được từ repo). `0.10.0-rc.1` và `0.10.0` phát hành trước bước này, đều qua trusted publishing.


**Vận hành:** làm đúng thứ tự mục "One-time setup" trong `docs/releasing.md` trước khi chạy `dry_run: false`.

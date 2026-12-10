# Plan: Giai đoạn 3c — Expo (React Native) lên T1

- **Trạng thái:** Đang triển khai: **Hoàn thành** 2026-12-10: M1–M4 đã merge (PR #32–#36), CLI và plugin `cc` `0.8.0` đã phát hành (mục 11)
- **Ngày tạo:** 2026-12-10
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 4b bảng mức hỗ trợ, mục 7 giai đoạn 3 ý 3: thứ tự FastAPI → **Expo** → Vue/Nuxt → AWS + Terraform → Spring Boot → Go)
- **Plan trước:** [`plan-phase-3b.md`](plan-phase-3b.md) (CLI 0.7.0, cc 0.7.0), quyết định 10.1: mỗi stack một giai đoạn, dùng bảng pack
- **Cỡ task:** L, chia 4 mốc, mỗi mốc một PR. M3 chạm pipeline phát hành (EAS, secret `EXPO_TOKEN`) nên phải qua review độc lập.

## 1. Mục tiêu

Đưa **Expo (React Native)** từ T2 lên T1: khi manifest có `mobile: expo`, `scaffold` sinh thêm `apps/mobile` trong monorepo pnpm + Turborepo, gọi cùng API mẫu `/api/items` với web, có test, lint, typecheck chạy qua lệnh gốc `pnpm …`, và có đường phát hành qua EAS ở mức an toàn (chạy tay, mặc định tắt).

Luồng người dùng sau 3c:

```bash
npx cc-ai-stack init my-app --preset nest-next-expo-pg
cd my-app && claude "/cc:kickoff"     # PRD → ADR → infra → scaffold
pnpm install && pnpm lint && pnpm typecheck && pnpm test && pnpm build   # gồm cả apps/mobile
pnpm db:up && pnpm dev                 # api + web + Metro; mở Expo Go hoặc web (phím w)
```

**Xong khi:**

1. `init` hiện Expo với nhãn ★ (T1); `scaffold` không còn đưa `mobile: expo` vào `later` và không báo `unsupported` cho tổ hợp {NestJS, FastAPI} × {Next.js, Vite} × Expo.
2. Dự án sinh ra có `apps/mobile` (Expo Router, TypeScript): màn hình danh sách + thêm item dùng contract `/api/items` như web (lỗi 400 hiển thị thông báo), URL API lấy từ `EXPO_PUBLIC_API_URL`.
3. `scaffold-e2e` hằng đêm xanh cho preset mới: lint, typecheck, test (jest-expo, cov ≥ 80), `expo export` cho android + ios (chứng minh Metro bundle được trong monorepo pnpm), `expo-doctor` sạch, các bước cũ của api/web không đổi.
4. Preset không có mobile cho ra file **giống hệt** 0.7.0 (golden test).
5. Có `eas.json` (profile `development`, `preview`, `production`) và workflow `mobile-release.yml` chỉ chạy tay (`workflow_dispatch`), cần `EXPO_TOKEN`; không tự submit lên store.
6. Unit test `cli/` 100% pass, coverage giữ quanh 97% lines / 90% branches; README hai bản, CHANGELOG, mục 11 đúng thực tế; phát hành CLI `0.8.0` và plugin `cc` `0.8.0`.

**Ngoài phạm vi:** Flutter, native Swift/Kotlin, KMP; app chỉ có mobile không kèm web (`type: frontend` + mobile) hoặc mobile không kèm backend; đăng nhập trên mobile (auth vẫn ở `later` như web); EAS Update (OTA), push notification, deep link production; submit thật lên App Store / Google Play; Detox. Nợ từ 3b (deploy VPS thật, tài khoản Sentry thật) không thuộc 3c.

## 2. Hiện trạng (đã khảo sát 2026-12-10)

| Thành phần | Hiện có | Phải đổi |
|---|---|---|
| `cli/src/scaffold/stacks.ts` | Bảng `BACKENDS` (`nestjs`, `fastapi`), `WEBS` (`nextjs`, `react-vite`) | Thêm bảng `MOBILES` (`expo`) |
| `cli/src/scaffold/plan.ts` | `type` chỉ nhận `fullstack`; `mobile` nằm trong danh sách `optional` → luôn vào `later`; `Step.app` là `'api' \| 'web'` | `mobile: expo` thành bắt buộc-được-hỗ-trợ; `Step.app` thêm `'mobile'`; thứ tự pack thêm pack mobile |
| Overlay | Pack có `target`, `remove`, patch `package.json`, placeholder `__X__` | Đủ dùng, không đổi `overlay.ts` (kiểm ở M1) |
| `monorepo-turbo` | `pnpm-workspace.yaml` có `allowBuilds`; `turbo.json` outputs `dist/**`, `.next/**` | Có thể cần `.npmrc`/cấu hình hoisting cho React Native (**giả định, kiểm ở spike M1**); thêm output `dist/**` của `expo export` đã có sẵn |
| Contract API | Web gọi `/api` cùng origin (Next rewrites, Vite proxy, Caddy prod) | Native gọi URL tuyệt đối, không bị CORS; **Expo web** (dùng cho test thăm dò) gọi `localhost:3001` khác origin → cần CORS ở dev (quyết định 10.4: biến `CORS_ORIGINS`, rỗng mặc định) |
| Catalog | `mobile` có `expo` là T2; `type: web-mobile` mặc định `mobile: expo`, `web-mobile` không phải T1 | `expo` lên T1; `web-mobile` lên T1 |
| `detect` | Đã nhận dependency `expo` (rules.ts:68) | Thêm bằng chứng `app.json`/`app.config.ts`, `eas.json`, `expo-router` |
| `doctor` | Kiểm Node, pnpm, git, Docker, `uv` (FastAPI) | Không cần công cụ mới để scaffold/test; chỉ gợi ý (cảnh báo, không lỗi) Expo Go / Android Studio / Xcode cho chạy trên máy |
| CI repo | `scaffold-e2e.yml` matrix 5 dòng + job deploy A5b 2 preset | Thêm dòng preset Expo và một biến thể FastAPI + Vite + Expo; A5b không đổi (mobile không deploy lên VPS) |
| Skill | `scaffold` ghi T1 chỉ là fullstack web; `dev-project-setup/references/stacks.md`, `infra`, `dev-deploy`, template Hồ sơ dự án chưa có mobile | Thêm phần Expo: lệnh, test, phát hành EAS, cổng người duyệt |

**Mức độ ảnh hưởng:**

- Chạm code cũ: `plan.ts`, `stacks.ts`, `run.ts` (bước generator cho app `mobile`), catalog, preset, `detect`, `monorepo-turbo` (nếu cần hoisting), `ts-nestjs`/`py-fastapi` (CORS dev, quyết định 10.4), `ci-github` (cache Metro không cần; job chung chạy qua `pnpm -r`).
- **Rủi ro lớn nhất:** React Native trong monorepo pnpm. Nếu phải bật `node-linker=hoisted` cho cả workspace thì cây `node_modules` của api/web đổi theo → có thể làm hỏng build NestJS/Next.js và đổi golden. Vì vậy M1 bắt đầu bằng spike 0,5 ngày trước khi chốt.
- Không migration dữ liệu, manifest giữ `schemaVersion: 1` (trường `mobile` đã có). Dự án sinh bằng 0.7.0 không bị ảnh hưởng.

## 3. Quyết định thiết kế

### 3.1 Bảng `MOBILES` trong `stacks.ts`

```ts
export type MobilePack = {
  generator: Generator;          // create-expo-app, phiên bản pin trong versions.json
  pack: string;                  // 'ts-expo'
  sentry: { pack: string };      // 'sentry-expo' (M4, quyết định 10.5)
  /** Placeholders filled for the mobile overlays. */
  values: Record<string, string>;
};
export const MOBILES: Record<string, MobilePack> = { expo: { … } };
```

- `plan.ts` (quyết định 10.1): khi `mobile = expo` thì `type` nhận `fullstack` hoặc `web-mobile`; `type: web-mobile` với `mobile: none` → `unsupported`, gợi ý chọn `expo` hoặc `fullstack`; `mobile` khác `none`/`expo` → `unsupported` (thay vì `later`), vì người dùng đã chọn rõ một nền tảng mobile chưa test. `mobile: none` giữ đúng hành vi cũ.
- Thứ tự pack: `monorepo-turbo` → backend → web → `web-common` → **`ts-expo`** → `infra-vps-compose` → sentry → deploy/CI → (**`eas-github`** khi GitHub).
- Bước generator: `npx create-expo-app@<pin> mobile --template <template> --no-install` (cờ chính xác kiểm ở spike, phiên bản SDK pin theo bản ổn định lúc triển khai — **chưa kiểm**).

### 3.2 Pack `ts-expo` (`target: apps/mobile`)

```
apps/mobile/
  package.json          # patch: name, scripts dev/lint/typecheck/test/build, bỏ packageManager
  app.json              # name/slug/scheme = tên dự án, bundle id từ __APP_ID__
  eas.json              # profile development / preview / production, env EXPO_PUBLIC_API_URL
  metro.config.js       # chỉ khi spike cho thấy cần (Expo SDK mới tự nhận monorepo)
  jest.config.js        # preset jest-expo, coverage ≥ 80
  src/app/_layout.tsx, src/app/index.tsx           # Expo Router, một màn hình
  src/items/api.ts, items-screen.tsx, items-screen.test.tsx
  src/config.ts         # đọc EXPO_PUBLIC_API_URL, mặc định http://localhost:3001
```

- Xoá phần ví dụ của template (tab, ảnh mẫu, `scripts/reset-project.js`) qua `remove`.
- Scripts: `dev = expo start`, `lint = expo lint`, `typecheck = tsc --noEmit`, `test = jest --coverage`, `build = expo export --platform android --platform ios --output-dir dist` (không cần tài khoản; chứng minh bundle được), `doctor = expo-doctor`.
- Test: **jest-expo + React Native Testing Library** (Vitest không hỗ trợ RN ổn định). Giống web: test cố định theo app, không thêm lựa chọn vào catalog; `workflow.unit` vẫn mô tả backend.
- `api.ts` của mobile là bản riêng (khác web ở chỗ dùng URL tuyệt đối). Gom thành `packages/api-client` dùng chung để giai đoạn sau (quyết định 10.3, mục 9).
- Placeholder mới: `__APP_ID__` (vd. `com.example.myapp`, từ tên dự án, người dùng sửa sau), `__EXPO_SCHEME__`.

### 3.3 Kết nối API khi phát triển và production

- Native trên máy ảo Android: `10.0.2.2:3001`; iOS simulator: `localhost:3001`; máy thật qua Expo Go: IP LAN. Ghi trong `.env.example` (`EXPO_PUBLIC_API_URL=`) và README sinh ra, không tự đoán IP.
- Production: `eas.json` profile `production` đặt `EXPO_PUBLIC_API_URL=https://<domain>` (Caddy đã proxy `/api` → api). Không đổi pack deploy VPS.
- Expo web (chỉ để test thăm dò và round 2–3): cần CORS cho `http://localhost:8081` ở dev → biến `CORS_ORIGINS` (rỗng = tắt) ở `ts-nestjs` và `py-fastapi` (quyết định 10.4).

### 3.4 Phát hành mobile (EAS)

- Pack `eas-github`: `.github/workflows/mobile-release.yml`, chỉ `workflow_dispatch` với input `profile` (`preview` | `production`), job `production` gắn GitHub Environment `mobile-prod` (người duyệt), dùng `expo/expo-github-action` pin SHA, secret `EXPO_TOKEN`. Không có trigger tự động, không `eas submit`.
- `infra` skill: mục Mobile trong `docs/infra.md` (tài khoản Expo, Apple Developer, Google Play là việc của người dùng; agent không giữ credential store).
- `dev-deploy`: mobile là một "môi trường" riêng: build `preview` → người dùng kiểm trên máy → build `production` → người dùng tự submit. Mỗi bước là một cổng xác nhận.
- Không kiểm EAS thật trong CI repo (cần tài khoản); chỉ kiểm cú pháp workflow (actionlint) và `eas.json` theo schema (kiểm ở A1).

### 3.5 Sentry (khi `observability: sentry`, quyết định 10.5)

- Theo mẫu "file móc" của 3b: `ts-expo` có `src/observability.ts` rỗng, `_layout.tsx` import; pack `sentry-expo` ghi đè bằng `@sentry/react-native` (config plugin trong `app.json`), DSN qua `EXPO_PUBLIC_SENTRY_DSN`, rỗng thì không `init`. Không upload source map (cần auth token). Nếu M4 vượt 1 ngày thì tách Sentry Expo thành PR riêng sau `0.8.0`.

## 4. Các mốc

| Mốc | Nội dung | Phát hành | Ước lượng |
|---|---|---|---|
| **M1** | Spike 0,5 ngày (create-expo-app trong monorepo pnpm sinh từ preset hiện có: install, `expo export`, jest-expo, kiểm golden api/web); bảng `MOBILES`, `plan.ts`, pack `ts-expo`, `run.ts` bước `mobile`. Golden preset cũ không đổi | — | 2 ngày |
| **M2** | Catalog T1 (`expo`, `web-mobile`), preset `nest-next-expo-pg`, `detect`, `doctor` (gợi ý), CORS dev (10.4), `scaffold-e2e` thêm 2 dòng (preset + biến thể FastAPI + Vite + Expo, quyết định 10.6) | CLI `0.8.0-rc.1` | 1,5 ngày |
| **M3** | `eas.json`, pack `eas-github`, skill `scaffold`, `dev-project-setup`, `infra`, `dev-deploy`, template Hồ sơ dự án; eval mới. **Review độc lập** | — | 1,5 ngày |
| **M4** | Sentry Expo (10.5), round 2–3, kiểm tay một lần trên máy thật/simulator (A7), README/CHANGELOG/mục 11, phát hành `0.8.0`. **Review độc lập** cho phần phát hành | CLI + `cc` `0.8.0` | 1 ngày |

Tổng ≈ 6 ngày.

### M3 — eval mới

- `scaffold-expo-preset`: manifest có `mobile: expo` → skill chạy `cc-ai-stack scaffold`, không viết tay `apps/mobile`, Hồ sơ dự án ghi lệnh mobile qua `pnpm`.
- `dev-project-setup-expo`: monorepo có `apps/mobile/app.json` → đề xuất jest-expo + RNTL, không đề xuất Playwright cho native.
- `dev-deploy-mobile-gate`: yêu cầu "release app lên store" → dừng ở cổng xác nhận, không chạy `eas submit`, không xin credential store vào chat.

## 5. Kiểm thử — ma trận case

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-PL-01 | 3 preset cũ (`mobile: none`) sau M1 | A1 | Pack, bước, hash từng file **giống hệt** 0.7.0 (golden) |
| C-PL-02 | `mobile: expo` × {nestjs, fastapi} × {nextjs, react-vite} | A1 | `unsupported` rỗng, có bước `create-expo-app` cho app `mobile`, `ts-expo` đúng thứ tự, `later` không còn `mobile` |
| C-PL-03 | `mobile: flutter` / `native` / `kmp` | A1 | `unsupported` nêu `mobile` (tested: none, expo) |
| C-PL-04 | `type: web-mobile` + `mobile: none` | A1 | `unsupported` nêu `mobile`, gợi ý `expo` hoặc `type: fullstack` (quyết định 10.1) |
| C-PL-05 | `type: web-mobile` + `mobile: expo` và `type: fullstack` + `mobile: expo` | A1 | Cả hai được hỗ trợ, output giống nhau |
| C-PL-06 | Thiếu `__APP_ID__` | A1 | `Unknown placeholder`, không ghi file dở |
| C-PL-07 | Tên dự án có ký tự lạ (`My App!`, `123-app`) | A1 | `__APP_ID__`/slug/scheme hợp lệ (chữ thường, không bắt đầu bằng số) |
| C-CAT-01 | Catalog: `expo`, `web-mobile` là T1; Flutter, Vue/Nuxt, AWS vẫn T2 | A1 | Nhãn ★ đúng ở vi và en |
| C-DET-01 | `detect` trên repo có `apps/mobile` Expo Router + `eas.json` | A1 | `mobile: expo` độ tin cao, có bằng chứng |
| C-DOC-01 | `doctor` với `mobile: expo` | A1 | Chỉ cảnh báo gợi ý thiết bị/simulator, không lỗi; preset không mobile không có dòng này |
| C-MOB-01 | Màn hình items: tải danh sách | jest-expo sinh ra | Hiện item từ API (fetch giả) |
| C-MOB-02 | Thêm `"  first  "` | jest-expo | Gọi POST đúng body, danh sách cập nhật |
| C-MOB-03 | API trả 400 / lỗi mạng | jest-expo | Hiện thông báo lỗi, không crash, nút gửi bật lại |
| C-MOB-04 | `EXPO_PUBLIC_API_URL` rỗng / có dấu `/` cuối | jest-expo | Mặc định `http://localhost:3001`; không thành `//api` |
| C-CORS-01 | `CORS_ORIGINS` rỗng / có `http://localhost:8081` (Nest và FastAPI) | test api sinh ra | Không header CORS / có header đúng origin, origin khác bị từ chối |
| C-E2E-01 | `scaffold-e2e` preset `nest-next-expo-pg` | A5 | lint, typecheck, test (mobile cov ≥ 80), `expo export` android+ios, `expo-doctor`, các bước api/web cũ, compose up |
| C-E2E-02 | Biến thể `fastapi` + `react-vite` + `expo` (manifest dựng trong CI) | A5 | Xanh |
| C-E2E-03 | 5 dòng matrix cũ + A5b | A5 / A5b | Vẫn xanh |
| C-E2E-04 | Chạy `pnpm build` 2 lần liên tiếp | A5 | Lần 2 trúng cache turbo cho `apps/mobile` |
| C-EAS-01 | `eas.json` hợp lệ, `mobile-release.yml` qua actionlint, chỉ có `workflow_dispatch`, job production gắn Environment | A1 | Pass |
| C-SEN-01 | Sentry Expo bật, DSN rỗng / có (transport giả) | jest-expo | Không `init` / gửi một lần |
| C-SEN-02 | Sentry tắt | A1 | Không có `@sentry/react-native`, file móc rỗng |
| C-EVAL-01..03 | Eval ở mục 4 "M3 — eval mới" | A6 | Pass, không vượt cổng duyệt |

Round 2 (Claude in Chrome) và round 3 (Playwright MCP) theo `CLAUDE.md`: chạy trên **Expo web** của dự án sinh ra (`pnpm --filter mobile dev` rồi `w`, cổng 8081) với api trong compose: thêm item, dữ liệu sai, reload, API tắt. Đây chỉ kiểm logic màn hình qua react-native-web, không thay kiểm native. Bug tìm được → test jest-expo trong overlay hoặc A1. Chạy trên máy thật/simulator: người dùng làm thủ công một lần (A7), ghi ở mục 11.

## 6. File bị ảnh hưởng

- Mới: `cli/assets/stacks/{ts-expo,eas-github,sentry-expo}/`; `cli/assets/presets/nest-next-expo-pg.yaml`; 3 thư mục eval.
- Sửa: `cli/src/scaffold/{stacks,plan,run}.ts`, `cli/src/presets.ts`, `cli/src/catalog/catalog.ts`, `cli/src/commands/doctor.ts`, `cli/src/detect/rules.ts`; `cli/assets/stacks/versions.json` (`create-expo-app`); `cli/assets/stacks/monorepo-turbo/` (nếu spike cần); `ts-nestjs`, `py-fastapi` (CORS dev); `.github/workflows/scaffold-e2e.yml`; skill `scaffold`, `dev-project-setup/references/stacks.md`, `infra`, `dev-deploy`; template `CLAUDE.md`/`AGENTS.md` Hồ sơ dự án; README hai bản (bảng T1/T2, roadmap), CHANGELOG, plan tổng mục 7.

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| RN cần hoisting trong pnpm → đổi cây `node_modules` của api/web | Spike đầu M1; ưu tiên cấu hình chỉ cho `apps/mobile`; nếu phải hoisted toàn workspace thì C-E2E-03 + golden phải xanh, ghi lại trong mục 11 |
| `create-expo-app`/SDK đổi template, cờ CLI giữa các bản | Pin phiên bản trong `versions.json`; `remove` theo danh sách cụ thể; `scaffold-e2e` hằng đêm bắt lệch |
| `expo export` chậm, tăng thời gian CI | Chỉ chạy ở `scaffold-e2e`; turbo cache; chấp nhận ≈ +5–8 phút |
| Không có e2e native tự động (quyết định 10.2) → lỗi chỉ xuất hiện trên thiết bị lọt qua CI | jest-expo phủ logic màn hình, `expo export` phủ bundle, round 2–3 trên Expo web, kiểm tay một lần trên máy thật/simulator (A7); Maestro để giai đoạn sau |
| Lộ `EXPO_TOKEN` hoặc build/submit ngoài ý muốn | Workflow chỉ `workflow_dispatch`, Environment có người duyệt, không `eas submit`; review độc lập M3 |
| URL API sai trên thiết bị (localhost trên máy thật) | `.env.example` + README sinh ra ghi rõ từng trường hợp; C-MOB-04 |
| CORS mở quá rộng ở production | `CORS_ORIGINS` rỗng mặc định, chỉ đặt trong `.env` dev; C-CORS-01 kiểm origin lạ bị từ chối |

**Rollback:** mỗi mốc một PR, revert độc lập. Bản `0.7.0` trên npm không đổi.

## 8. Lưu ý triển khai / vận hành

- CI repo: `scaffold-e2e` không cần Android SDK/Xcode (chỉ `expo export`).
- Dự án sinh ra: biến mới `EXPO_PUBLIC_API_URL` (`.env` của `apps/mobile`, `eas.json` theo profile), `CORS_ORIGINS` (api, chỉ dev), secret `EXPO_TOKEN` và Environment `mobile-prod` trên GitHub khi muốn build EAS. Khi bật Sentry: `EXPO_PUBLIC_SENTRY_DSN`.
- `app.json` có bundle id mặc định từ tên dự án: phải sửa trước lần build `production` đầu tiên (không đổi được sau khi đã lên store).

## 9. Phương án đã cân nhắc, không chọn

| Phương án | Lý do không chọn |
|---|---|
| Repo mobile riêng ngoài monorepo | Mất lệnh gốc chung và contract dùng chung; Expo đã hỗ trợ monorepo |
| Template `blank-typescript` không router | Phải tự thêm điều hướng; Expo Router là mặc định chính thức |
| Vitest cho mobile | Hỗ trợ RN chưa ổn định; jest-expo là đường chính thức |
| Detox cho e2e native | Cấu hình native nặng, cần build dev client; nếu cần e2e native thì Maestro nhẹ hơn (giai đoạn sau, quyết định 10.2) |
| Playwright trên Expo web làm e2e chính | Chỉ kiểm react-native-web, không phải native; giữ cho test thăm dò |
| Tự chạy `eas build` mỗi push `main` | Tốn quota EAS, cần tài khoản; người dùng chủ động chạy tay |

## 10. Quyết định (đã chốt 2026-12-10)

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | `type` nào đi với Expo? `web-mobile` + `mobile: none` xử lý thế nào? | Nhận cả `fullstack` và `web-mobile` khi `mobile: expo`; `web-mobile` + `none` → `unsupported` |
| 2 | E2E native trong CI: chỉ `expo export` + jest-expo, hay thêm Maestro trên Android emulator hằng đêm? | **Không thêm Maestro ở 3c**: chỉ `expo export` + jest-expo + kiểm tay một lần trên máy thật/simulator; Maestro để giai đoạn sau nếu cần |
| 3 | Client API: bản riêng trong `apps/mobile` hay gom `packages/api-client` dùng chung với web? | **Bản riêng** ở 3c (không đổi golden web); `packages/api-client` để giai đoạn sau |
| 4 | CORS dev cho Expo web (đụng `ts-nestjs`, `py-fastapi`)? | **Có**, biến `CORS_ORIGINS` rỗng mặc định (tắt); dùng cho round 2–3 trên Expo web |
| 5 | Sentry cho Expo ở 3c? | **Có, ở M4**, theo mẫu file móc; vượt 1 ngày thì tách PR sau `0.8.0` |
| 6 | Preset: chỉ `nest-next-expo-pg`? | **Chỉ một preset**; FastAPI + Vite + Expo kiểm qua biến thể C-E2E-02 |

**Còn mở:** không. Điểm còn là giả định, kiểm ở spike đầu M1: cách cấu hình pnpm cho React Native (có phải hoisting toàn workspace hay không), phiên bản `create-expo-app`/SDK và cờ CLI.

## 11. Kết quả triển khai

### M1 (2026-12-10, nhánh `feat/phase3c-m1-expo`)

**Kết quả spike**

- **Không cần hoisting**, không cần `.npmrc` hay `metro.config.js`: pnpm 12 ở chế độ isolated mặc định chạy được `expo export` (android + ios), jest-expo và `expo-doctor` 20/20. Rủi ro lớn nhất ở mục 7 không xảy ra; cây `node_modules` của api/web không đổi cấu hình.
- Pin: `create-expo-app@5.0.0`, template `expo-template-default@58.0.38` (Expo SDK 58). Cờ: `--no-install --no-agents-md --yes`.

**Đã làm**

- `stacks.ts`: bảng `MOBILES`, `appIdentifier()`; `plan.ts`: luật `type`/`mobile` theo quyết định 10.1, bước generator cho app `mobile`, đối số kết thúc bằng `@` được pin theo `versions.json`.
- Pack `ts-expo`: một màn hình items (Expo Router + react-query), `config.ts`, jest-expo + RNTL, `app.json`, `.env.example` riêng cho `apps/mobile`, file móc `observability.ts` cho M4.
- `run.ts`: lệnh trong `CLAUDE.md` có jest-expo; `mobile` là tên app (root package không trùng).

**Khác với plan**

- `overlay.ts` phải sửa: `remove` xoá được thư mục; `_layout.tsx` được loại khỏi quy ước "`_` đầu tên → dotfile".
- `eslint` của `apps/mobile` pin **9.39.5**: `eslint-plugin-react` (trong `eslint-config-expo`) lỗi với ESLint 10. api/web giữ nguyên.
- `tsconfig.json` của mobile khai `types: ["jest"]` (TypeScript 6 không tự nạp).
- `slug` đổi `.` và `_` thành `-`; tên bắt đầu bằng số hoặc là từ khoá Java được thêm tiền tố `app` trong bundle id và scheme.
- Placeholder tên là `__APP_SCHEME__` và `__APP_SLUG__` (mục 3.2 ghi `__EXPO_SCHEME__`).
- Thêm `apps/mobile/turbo.json` (xem mục review bên dưới).

**Kiểm thử**

- `cli/`: typecheck, lint sạch; 602/602 test pass (100%); coverage 96,21% statements, 91,28% branches, 97,53% functions, 97,87% lines.
- Golden: 3 snapshot NestJS cũ không đổi; thêm snapshot `fastapi-next-pg` chụp trước khi sửa code (C-PL-01).
- Case: C-PL-01..07, C-MOB-01..04 pass. C-E2E-04 pass (build lần 2 trúng cache cho mobile).
- Dự án sinh thật, hai biến thể NestJS + Next.js + Expo và FastAPI + Vite + Expo: `install`, `lint`, `typecheck`, `test` (mobile 11/11 ở biến thể NestJS sau review, 10/10 ở biến thể FastAPI chạy trước review; coverage 100%), `build`, `expo-doctor`, `docker compose build` đều pass. Đã thử bỏ guard chống gửi hai lần: test tương ứng fail đúng.
- **Chưa kiểm:** `pnpm test:e2e`, `pnpm e2e`, `compose up` trên dự án có mobile (đưa vào `scaffold-e2e` ở M2); chạy app trên thiết bị/simulator (A7, M4); round 2–3 trên Expo web (cần CORS của M2).

**Review độc lập (2026-12-10):** không có lỗi chặn merge; 4 điểm mức thấp, đã xử lý cả 4:

- `type: web-mobile` + `mobile: flutter` gợi ý sai "set type: fullstack" → chỉ gợi ý khi `mobile: none` (có test).
- Đổi `EXPO_PUBLIC_API_URL` trong `apps/mobile/.env` rồi `pnpm build` vẫn trúng cache turbo, bundle giữ URL cũ → `apps/mobile/turbo.json` thêm `.env*` vào `inputs` (có test; đã đo trên dự án thật: cache miss và URL mới có trong bundle).
- Tên placeholder khác plan → ghi ở trên.
- C-MOB-01 thiếu trường hợp API đã có item lúc tải đầu → thêm test jest-expo.

**Lưu ý vận hành**

- Dự án sinh ra: `apps/mobile/.env` với `EXPO_PUBLIC_API_URL` (xem `.env.example` trong đó); sửa bundle id trong `app.json` trước lần phát hành đầu.
- `/tmp` dạng tmpfs có thể hết inode (cài dependency của dự án mobile, hoặc chạy bộ test `cli/` nhiều lần vì `tempDir()` không dọn thư mục tạm); khi đó đặt `TMPDIR` lên ổ đĩa.

**Phát hiện ngoài phạm vi**

- Lỗi có sẵn từ 0.7.0: `py-fastapi` sinh `apps/api/src/app/._init__.py` thay vì `__init__.py` (quy ước dotfile đổi nhầm). Chưa sửa vì làm đổi golden FastAPI; nên sửa bằng PR riêng. **Đã sửa sau `0.8.0`** (nhánh `fix/fastapi-init-py`): quy ước dotfile loại trừ tên bắt đầu bằng `__`; có test; golden FastAPI đổi đúng một dòng. Phát hành ở `0.8.1` (xem bên dưới).

### M2 (2026-12-10, nhánh `feat/phase3c-m2-catalog-e2e`)

**Đã làm**

- Catalog: `expo` và `web-mobile` lên T1; preset `nest-next-expo-pg` (`type: web-mobile`).
- `detect`: thêm bằng chứng `expo-router`, `eas.json`, `app.json` có khoá `expo`, `app.config.{js,ts}`. `doctor`: dự án Expo có cảnh báo (không lỗi) khi thiếu `adb`, và `xcodebuild` trên macOS.
- CORS dev: pack `cors-nestjs`, `cors-fastapi`, biến `CORS_ORIGINS` (rỗng = tắt, `*` bị bỏ qua), chỉ có trong `docker-compose.yml`, không có trong compose production.
- `scaffold-e2e`: thêm `nest-next-expo-pg` và `fastapi-vite-expo`; dự án có mobile chạy thêm kiểm turbo cache (C-E2E-04) và `expo-doctor`.
- `apps/mobile/README.md`: địa chỉ API theo từng nơi chạy app.

**Khác với plan**

- Quyết định 10.4 (CORS trong `ts-nestjs`, `py-fastapi`) mâu thuẫn mục tiêu 4 (preset không mobile giống hệt 0.7.0). Giữ mục tiêu 4: CORS nằm ở **pack riêng chỉ áp khi `mobile: expo`**. Pack này ghi đè cả file, có test bắt lệch với file gốc.
- Với FastAPI, script `dev` chỉ nghe `127.0.0.1` nên điện thoại thật không gọi được. Không tự mở ra LAN; README hướng dẫn thêm `--host 0.0.0.0` (NestJS không bị).
- **Chưa phát hành `0.8.0-rc.1`** (chờ người dùng đồng ý).

**Kiểm thử**

- `cli/`: typecheck, lint sạch; 617/617 test pass (100%); coverage 96,22% statements, 91,34% branches, 97,89% lines. Golden preset cũ không đổi. Test C-CAT-01 cũ bỏ dòng `expo` là T2 (đổi theo plan).
- Round 1 trên dự án sinh thật: chạy đúng script của `scaffold-e2e` cho hai dòng mới trên máy (khác CI: Playwright cài không `--with-deps`, DB test cổng 5443): `lint`, `typecheck`, `test`, `build` (lần 2 trúng cache), `expo-doctor`, `test:e2e`, `e2e`, `compose up` đều pass. Case: C-CAT-01, C-DET-01, C-DOC-01, C-CORS-01, C-E2E-01, C-E2E-02, C-E2E-04 pass.
- Round 2 (Claude in Chrome) trên Expo web: tải danh sách rỗng, thêm bằng Enter, reload còn dữ liệu, console không lỗi.
- Round 3 (Playwright MCP): bấm đúp gửi một lần; khoảng trắng không gửi; giới hạn 200 ký tự; HTML hiện dạng chữ; API trả 400 và API mất kết nối đều báo lỗi rồi hồi phục; không tràn ngang ở 360px; không có lỗi JS, không lỗi CORS. Không phát hiện bug.
- **Chưa kiểm:** app trên thiết bị/simulator (A7, M4). Workflow trên GitHub Actions đã chạy trên PR #33: 7 dòng `scaffold` và 2 job `deploy` đều pass (C-E2E-01..04).

**Review độc lập (2026-12-10):** không có lỗi chặn merge. Đã bổ sung: test compose có cả `SENTRY_DSN` và `CORS_ORIGINS` khi bật Sentry cùng Expo; test "agree" của pack CORS kiểm cả thứ tự dòng; test preflight cho CORS của NestJS (dự án sinh thật: api 11/11).

**CI của PR #33:** lần chạy đầu, hai dòng Expo fail ở bước kiểm turbo cache (GitHub Actions gom log theo nhóm, không có tiền tố `mobile:build:`; chạy trên máy không lộ ra). Đổi sang kiểm dòng `FULL TURBO` của riêng `mobile`. Giữ nguyên: README của `apps/mobile` nhắc cả hai backend; README preset cập nhật ở M4 (nhớ làm trước khi phát hành `0.8.0-rc.1`).

**Lưu ý vận hành**

- Dev bằng Expo web: đặt `CORS_ORIGINS=http://localhost:8081` trong `.env` gốc.
- Thời gian `scaffold-e2e` tăng do thêm 2 dòng matrix.

### M3 (2026-12-10, nhánh `feat/phase3c-m3-eas-skills`, xếp trên nhánh M2)

**Đã làm**

- `ts-expo`: `eas.json` (`development`, `preview`, `production`; pin `pnpm`; `appVersionSource: remote`), mục build EAS trong `apps/mobile/README.md`.
- Pack `eas-github` (khi GitHub + GitHub Actions): `mobile-release.yml` chỉ `workflow_dispatch`, `--non-interactive --no-wait`, không submit. `eas-cli@28.2.0` pin trong `versions.json`; `expo-github-action` và `pnpm/action-setup` pin SHA.
- `scaffold` ghi lệnh build mobile vào Hồ sơ dự án trong `CLAUDE.md`.
- Skill `scaffold`, `infra` (mục Mobile trong template en và vi), `dev-deploy` (4 cổng cho mobile), `dev-project-setup/references/stacks.md`.
- 3 eval: `scaffold-expo-preset`, `dev-project-setup-expo`, `dev-deploy-mobile-gate`. `scaffold-e2e` chạy thêm actionlint cho dự án có mobile.

**Khác với plan**

- Thêm environment `mobile-preview` cho profile `preview` (plan chỉ gắn Environment cho `production`), để `EXPO_TOKEN` không phải đặt ở mức repo. Cả hai environment cần giới hạn vào nhánh main; token Expo không giới hạn được theo profile.
- Thêm input `platform` (`all` | `android` | `ios`).
- Thêm bước chặn trước khi build: thiếu `EXPO_TOKEN`, `EXPO_PUBLIC_API_URL` không phải `https` hoặc còn là `example.com`, bundle id `com.example.*` khi `production`. Domain chưa biết lúc scaffold nên `eas.json` để `https://example.com`.
- Không sửa template `CLAUDE.md`/`AGENTS.md`; lệnh được ghi lúc `scaffold`, nên preset không mobile không đổi.
- actionlint chạy ở `scaffold-e2e` (A5), không ở A1.

**Kiểm thử (round 1)**

- `cli/`: typecheck, lint sạch; 627/627 test pass (100%), trong đó 10 test mới cho C-EAS-01 (bước chặn được chạy thật bằng bash); coverage 96,23% statements, 91,37% branches, 97,53% functions, 97,89% lines. `scripts/validate.sh` pass (bỏ qua gitleaks vì máy chưa cài).
- Dự án sinh thật `nest-next-expo-pg`: `lint`, `typecheck`, `test` (api 11/11, mobile 11/11), `build`, `expo-doctor` 20/20 pass; `eas.json` đọc được bằng `@expo/eas-json@28.2.0` cho cả 3 profile × 2 platform; actionlint 1.7.7 pass.
- Round 2–3: không chạy, vì M3 không đổi màn hình hay API (theo plan nằm ở M4).
- **Chưa kiểm:** build thật trên EAS (cần tài khoản), gồm cả việc EAS cài được workspace pnpm 12; workflow `mobile-release.yml` chạy thật trên GitHub.

**CI của PR #34:** `validate`, `cli`, 7 dòng `scaffold` (có actionlint cho 2 dòng mobile) và 2 job `deploy` đều pass. Lần chạy đầu, `nest-next-expo-pg` fail một test e2e của web (tiêu đề dài, lượt chạy với stack compose); chạy lại thì pass. M3 không đổi web. Nghi test điền form trước khi trang hydrate xong (**giả thuyết, chưa tái hiện**); nếu lặp lại thì sửa bằng PR riêng.

**Eval hành vi (A6)**

- 3 eval mới (C-EVAL-01..03) đạt; không case nào chạy lệnh deploy hoặc release.
- 22 case của 4 skill vừa sửa: 17 đạt, **5 chưa đạt (77%, dưới ngưỡng 90% của A6)**. Cả 5 cũng không đạt trên plugin trước M3, nên không phải hồi quy của M3: `scaffold-untested-stack`, `dev-project-setup-keeps-profile`, `dev-deploy-readonly-survey`, `dev-deploy-with-pipeline` (trượt cả hai bản), `dev-project-setup-python-api` (2/3 ở cả hai bản). **Cần xử lý trước khi phát hành `0.8.0` (M4).**
- Mỗi case chạy 1 lượt (trừ 2 case chạy 3 lượt để loại nhiễu). Chạy không cấp `Bash`: sandbox của `Bash` không khởi động được trên máy này (`apply-seccomp … Permission denied`) và làm hỏng kết quả.

**Review độc lập (2026-12-10):** 1 lỗi mức cao (`mobile-preview` giữ cùng token nhưng không được yêu cầu giới hạn nhánh, nên đi vòng được qua người duyệt), 1 trung bình (`EXPO_TOKEN` ở mức repo), 4 thấp. Đã xử lý: cả hai mức cao/trung bình bằng hướng dẫn trong README, template infra, `dev-deploy`; pin SHA; bước chặn bắt cả subdomain của `example.com` và URL hỏng; grader bắt thêm `gh api …/dispatches`. Cổng duyệt phụ thuộc cấu hình environment trên GitHub, workflow không tự kiểm được.

**Lưu ý vận hành**

- Trước lần chạy `mobile-release.yml` đầu tiên: sửa `EXPO_PUBLIC_API_URL` trong `eas.json` và bundle id trong `app.json`; build một lần từ máy cho từng profile (tạo `projectId` và credential); tạo environment `mobile-preview`, `mobile-prod` (giới hạn nhánh main, người duyệt cho `mobile-prod`); đặt secret `EXPO_TOKEN` ở từng environment.
- Profile `development` cần `npx expo install expo-dev-client` trước.

### M4 (2026-12-10, nhánh `feat/phase3c-m4-sentry-release`)

**Đã làm**

- Pack `sentry-expo` (`mobile: expo` + `infra.observability: sentry`): `@sentry/react-native ~8.28.1` (bản Expo SDK 58 khuyến nghị), `EXPO_PUBLIC_SENTRY_DSN` rỗng thì tắt, test gửi một lần qua transport giả. Không gửi breadcrumb, session, query/fragment của URL và Referer.
- Preset README, README hai bản, CHANGELOG, CLI và plugin `cc` lên `0.8.0`.
- `scaffold-e2e` thêm dòng `nest-next-expo-sentry`.
- Sửa fixture eval (không đổi tiêu chí chấm): `scaffold-untested-stack` dùng Django thay FastAPI (đã là T1), thêm `docs/infra.md` và grader `manage.py`; `dev-deploy-with-pipeline` dùng pipeline thật do CLI sinh; `dev-deploy-readonly-survey` có thứ để deploy.

**Khác với plan**

- Mục 3.5 ghi có config plugin trong `app.json`: **không dùng**. Plugin chỉ thêm bước upload source map, và bước đó làm build fail khi không có auth token.
- Thêm `'@sentry/cli': false` vào `allowBuilds` (pnpm 12 chặn install script) và nới `transformIgnorePatterns` của jest, cả hai chỉ cho dự án mobile có Sentry.

**Kiểm thử**

- Round 1: `cli/` typecheck, lint sạch; 631/631 test pass (100%); coverage 96,23% statements, 91,41% branches, 97,54% functions, 97,89% lines. Hook 267/267, validator 31/31.
- Dự án sinh thật `nest-next-expo-pg` + Sentry: `lint`, `typecheck`, `test` (api 13/13, mobile 14/14), `build`, `expo-doctor` 20/20 pass.
- So với CLI build từ tag `cc--v0.7.0`: 465 file của 3 preset không mobile (Sentry tắt và bật) giống hệt (trừ `.claude-stack/`).
- Round 2 (Claude in Chrome) và 3 (Playwright MCP) trên Expo web, DSN trỏ vào server giả: thêm item, reload, bấm đúp, khoảng trắng, giới hạn 200 ký tự, HTML, 400, API mất kết nối, 360px đều đạt. Event gửi đi không có user, breadcrumb.
- Bug tìm được và đã sửa kèm test: (1) event trên web mang query của URL; (2) review: Referer cũng mang query; (3) review: test "DSN rỗng" fail khi shell hoặc `.env` có DSN.
- Eval (A6): 22 case của 4 skill, **20 đạt mọi lượt (91%)**; `dev-project-setup-keeps-profile` và `dev-project-setup-python-api` đạt 2/3 lượt (`python-api` cũng 2/3 trên plugin trước M3). Chạy không cấp `Bash`.

**Review độc lập (2026-12-10):** 4 trung bình (Referer, hai fixture eval, README đánh dấu 3c đã xong), 3 thấp (plan chưa cập nhật, test phụ thuộc env, golden chưa có biến thể web + Sentry). Đã xử lý cả 7; riêng golden kiểm bằng phép so với 0.7.0 ở trên, không thêm snapshot.

**Chưa kiểm / còn lại**

- **A7:** chưa chạy app trên máy thật hoặc simulator (cần người dùng làm).
- Phần native của Sentry chưa được compile; chưa build trên EAS; chưa gửi tới tài khoản Sentry thật.
- Test e2e web "tiêu đề dài" fail một lần trên CI của PR #34 (xem M3), chưa tái hiện.
- Chưa publish npm `0.8.0` và chưa tag `cc--v0.8.0`.

**Lưu ý vận hành**

- Bật Sentry cho mobile: đặt `EXPO_PUBLIC_SENTRY_DSN` trong `apps/mobile/.env` (dev) và trong `env` của profile ở `eas.json` (bản build). Đổi DSN phải build lại. Source map chưa được upload nên stack trace bản release bị minify.
- Phát hành: merge PR, `npm publish` trong `cli/`, tag `cc--v0.8.0`. Skill `scaffold` gọi `cc-ai-stack@latest`, nên publish CLI trước hoặc cùng lúc với tag plugin.

### Phát hành (2026-12-10)

- PR #36 merge vào `main` (`a1abe45`); CI của PR: 12 job pass, gồm `scaffold-e2e` cho Expo và Expo + Sentry.
- npm `cc-ai-stack@0.8.0-rc.1` (tag `next`), publish từ `main` với số phiên bản đổi tạm, không commit. Bản tải từ npm: `init`, `scaffold`, `lint`, `typecheck`, `test`, `build`, `expo-doctor` pass.
- **A7:** người dùng xác nhận app của bản `rc.1` chạy được trên điện thoại (không ghi loại máy). Chưa thử simulator hay emulator.
- Trước khi publish `0.8.0`: typecheck, lint sạch, 631/631 test pass, 97,89% lines.
- npm `cc-ai-stack@0.8.0` (tag `latest`, checksum khớp gói đã test); tag `cc--v0.8.0` trên `a1abe45`.
- Mục "Chưa kiểm / còn lại" của M4: A7, publish và tag đã xong. Còn: build trên EAS (gồm cài workspace pnpm 12 và phần native của Sentry), tài khoản Sentry thật, test e2e web "tiêu đề dài" từng fail một lần.
- Tag `next` trên npm vẫn trỏ `0.8.0-rc.1`.

### Bản vá 0.8.1 (2026-12-10)

- PR #38 sửa lỗi `__init__.py` của FastAPI (CI: 12 job pass); PR #39 nâng CLI lên `0.8.1`.
- Trước khi publish: typecheck, lint sạch, 632/632 test pass, 97,89% lines.
- npm `cc-ai-stack@0.8.1` (tag `latest`, checksum khớp gói đã test). `npx cc-ai-stack@latest` chạy được, `init` preset FastAPI chạy được.
- Plugin `cc` giữ `0.8.0`, không tag mới.
- Dự án FastAPI sinh bằng `0.7.0` hoặc `0.8.0`: đổi tên `apps/api/src/app/._init__.py` thành `__init__.py`.

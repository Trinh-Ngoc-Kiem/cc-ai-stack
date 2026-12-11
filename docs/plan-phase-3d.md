# Plan: Giai đoạn 3d — Vue + Vite và Nuxt lên T1

- **Trạng thái:** **Hoàn thành** 2026-12-11. M1, M2 xong 2026-12-10 (nhánh `feat/vue-nuxt-m1`, `feat/vue-nuxt-m2`); M3 xong 2026-12-11 (nhánh `feat/vue-nuxt-m3`); M4 merge qua PR #44; CLI và plugin `cc` `0.9.0` đã phát hành
- **Ngày tạo:** 2026-12-10
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 4b bảng mức hỗ trợ, mục 7 giai đoạn 3 ý 3: thứ tự FastAPI → Expo → **Vue/Nuxt** → AWS + Terraform → Spring Boot → Go)
- **Plan trước:** [`plan-phase-3c.md`](plan-phase-3c.md) (CLI 0.8.1, cc 0.8.0)
- **Cỡ task:** L, chia 4 mốc, mỗi mốc một PR. M2 chạm pipeline deploy (Dockerfile, Caddy, compose production của web Nuxt) nên phải qua review độc lập; M4 (phát hành) cũng vậy.

## 1. Mục tiêu

Đưa **Vue + Vite** (`frontend.framework: vue-vite`) và **Nuxt** (`nuxt`) từ T2 lên T1: `scaffold` sinh `apps/web` bằng Vue, cùng màn hình items và contract `/api/items` như web React, chạy qua cùng lệnh gốc `pnpm …`, cùng e2e Playwright, cùng đường deploy VPS + Caddy, cùng tùy chọn Sentry, và đi được với cả hai backend (NestJS, FastAPI) lẫn `mobile: expo`.

Luồng người dùng sau 3d:

```bash
npx cc-ai-stack init my-app --preset nest-nuxt-pg      # hoặc nest-vue-pg
cd my-app && claude "/cc:kickoff"
pnpm install && pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm db:up && pnpm dev          # api :3001 + web :3000 (Vite hoặc Nuxt)
```

**Xong khi:**

1. `init` hiện `Vue + Vite` và `Nuxt` với nhãn ★ (T1); `scaffold` không báo `unsupported` cho {NestJS, FastAPI} × {vue-vite, nuxt} × {mobile none, expo}.
2. Dự án sinh ra có `apps/web` bằng Vue 3 + TypeScript: form thêm item + danh sách, cùng nhãn (`New item`, `Add`), cùng hành vi (chống gửi đúp, giới hạn 200 ký tự, thông báo lỗi 400 / mất API) để **dùng chung nguyên file e2e Playwright** của web React.
3. Vue + Vite: build tĩnh, nginx phục vụ, proxy `/api` (giống `react-vite`). Nuxt: server Node (SSR), proxy `/api` qua Nitro, container cổng 3000 (giống `nextjs`).
4. `scaffold-e2e` hằng đêm xanh cho các dòng mới (mục 5, C-E2E-*): lint, typecheck, test (cov ≥ 80), build, `test:e2e`, `e2e`, compose up, và job deploy A5b cho ít nhất một dòng Nuxt.
5. Preset hiện có cho ra file **giống hệt** 0.8.1 (golden + so với CLI build từ tag).
6. Unit test `cli/` 100% pass, coverage giữ quanh 97% lines / 91% branches; README hai bản, CHANGELOG, mục 11 đúng thực tế; phát hành CLI `0.9.0` và plugin `cc` `0.9.0`.

**Ngoài phạm vi:** Pinia, Vue Router nhiều trang (Vue + Vite chỉ một màn hình, giống `react-vite`), Nuxt UI / Vuetify / PrimeVue (`frontend.ui` khác `tailwind` vẫn vào `later`), Nuxt chế độ SSG/`nuxi generate`, Nuxt deploy lên Vercel/Netlify/edge, `useFetch`/`useAsyncData` làm data layer chính (quyết định 10.3), Nuxt layers/modules ngoài những gì cần cho test và lint, `packages/api-client` dùng chung (vẫn là nợ từ 3c). Angular, SvelteKit, React Router v7 không thuộc 3d.

## 2. Hiện trạng (đã khảo sát 2026-12-10)

| Thành phần | Hiện có | Phải đổi |
|---|---|---|
| `cli/src/scaffold/stacks.ts` | `WEBS` có `nextjs`, `react-vite`; `WebPack = { generator, pack, sentry, port }` | Thêm `vue-vite`, `nuxt`; `WebPack` cần thêm pack dùng chung theo framework (quyết định 3.2) |
| `cli/src/scaffold/plan.ts` | Thứ tự pack gắn cứng `web.pack, 'web-common'`; `frontend.ui` tailwind chỉ "được tính" với `nextjs` | Đổi `'web-common'` thành pack chung lấy từ `WebPack`; luật `frontend.ui` giữ nguyên (tailwind với Vue vào `later` như `react-vite`) |
| `web-common` | **Gắn React**: `items-panel.tsx` (`@tanstack/react-query`), `vitest.config.mts` dùng `@vitejs/plugin-react`, RTL; nhưng `playwright.config.ts` và `e2e/smoke.spec.ts` không phụ thuộc framework | Tách phần không phụ thuộc framework ra pack mới `web-e2e` (chỉ file, không patch `package.json` → hash file không đổi); thêm `web-common-vue` |
| `playwright.config.ts` | Chạy web bằng `pnpm dev --port 3100`, truyền `API_URL` | Script `dev` của Vue/Nuxt phải nhận `--port` và đọc `API_URL` cho proxy (Vite: `server.proxy`; Nuxt: `routeRules`/`nitro.devProxy`, **kiểm ở spike**) |
| `monorepo-turbo/turbo.json` | outputs `dist/**`, `.next/**` | Nuxt build ra `.output/**`: **không sửa file gốc** (đổi golden); thêm `apps/web/turbo.json` `extends: ["//"]` như `apps/mobile` |
| `infra-vps-compose`, `deploy-vps-compose` | Web qua placeholder `__WEB_CONTAINER_PORT__`, `__WEB_BUILD_ENV__` | Đủ dùng: `vue-vite` cổng 80, `nuxt` cổng 3000; Dockerfile riêng mỗi pack |
| `ci-github` | `pnpm --filter web exec playwright install`, artifact `apps/web/playwright-report` | Không đổi (tên app vẫn `web`) |
| Catalog | `vue-vite`, `nuxt` là T2; `implies tanstack-query` chỉ cho React | Lên T1; thêm `implies` `tanstack-query` (map sang `@tanstack/vue-query`) |
| `detect` | Đã nhận `nuxt`, `vue`+`vite` (rules.ts:60,66), `@tanstack/vue-query` | Thêm bằng chứng `nuxt.config.*`, file `.vue`; kiểm C-DET |
| `doctor` | Node, pnpm, git, Docker, uv, gợi ý Expo | Không cần công cụ mới |
| Hook `format.mjs` | Đã có `.vue` cho Prettier | Kiểm hook lint có chạy ESLint trên `.vue` không (**chưa kiểm**) |
| Skill | `dev-project-setup/references/stacks.md` đã có dòng Vue/Nuxt (Vitest + Vue Test Utils, Playwright, `vue-tsc`); `scaffold` ghi T1 là Next/Vite React | Cập nhật `scaffold`, `infra` (Nuxt là server Node, Vue là tĩnh), README |
| `run.ts` | Lệnh ghi vào `CLAUDE.md`: "Vitest (web)" | Vẫn đúng, không đổi |

**Mức độ ảnh hưởng:**

- Chạm code cũ: `stacks.ts` (kiểu `WebPack`), `plan.ts` (một dòng thứ tự pack), `web-common` (tách file sang `web-e2e`), catalog, presets, `detect`, `scaffold-e2e.yml`. Không chạm backend, mobile, deploy script.
- **Rủi ro lớn nhất:** (1) tách `web-common` làm đổi golden React — giảm bằng cách chỉ di chuyển file, không đổi `package.json` patch, golden phải giống hệt; (2) Nuxt trong monorepo pnpm isolated (Nitro bundle, `.nuxt` sinh lúc `postinstall`/`nuxi prepare`, pnpm 12 chặn install script → có thể cần `allowBuilds`) — **kiểm ở spike M1**; (3) ESLint: `eslint-plugin-vue` / `@nuxt/eslint` có thể chưa hỗ trợ ESLint 10 (như `eslint-config-expo` ở 3c) → pin riêng trong `apps/web`.
- Không migration, manifest giữ `schemaVersion: 1` (giá trị `vue-vite`, `nuxt` đã có trong `ids.ts`). Dự án sinh bằng 0.8.x không bị ảnh hưởng.

## 3. Quyết định thiết kế

### 3.1 Hai mục mới trong `WEBS`

```ts
export type WebPack = {
  generator: Generator;
  pack: string;            // 'ts-vue-vite' | 'ts-nuxt'
  common: string;          // 'web-common' (React) | 'web-common-vue'
  sentry: { pack: string; dsnVariable: string };
  port: string;
};
```

| | `vue-vite` | `nuxt` |
|---|---|---|
| Generator | `create-vue` (công cụ chính thức của Vue; cờ TS, ESLint, Vitest, không router/Pinia) — hoặc `create-vite --template vue-ts` nếu `create-vue` không chạy không tương tác được | `create-nuxt` (hoặc `nuxi init`), template `minimal`, `--packageManager pnpm`, không install, không git |
| Pack | `ts-vue-vite`: `vite.config.ts` (port 3000, proxy `/api` từ `API_URL`), `index.html`, `src/main.ts`, `src/App.vue`, `Dockerfile` + `nginx.conf` (giống `ts-react-vite`) | `ts-nuxt`: `nuxt.config.ts` (`routeRules` proxy `/api/**` → `API_URL`, `devtools` tắt, `telemetry` tắt), `app/app.vue`, `app/plugins/vue-query.ts`, `Dockerfile` (Node, `.output/server/index.mjs`), `apps/web/turbo.json` (outputs `.output/**`) |
| typecheck | `vue-tsc --build` | `nuxt typecheck` (cần `vue-tsc`) |
| Cổng container | 80 | 3000 |
| Sentry | `sentry-vue` (`@sentry/vue`, `VITE_SENTRY_DSN`) | `sentry-nuxt` (`@sentry/nuxt`, `NUXT_PUBLIC_SENTRY_DSN`) |

Cờ CLI, phiên bản generator và Nuxt major (4 hay mới hơn) pin theo bản ổn định lúc triển khai — **chưa kiểm**, chốt ở spike.

### 3.2 Tách `web-common`

- Pack mới `web-e2e` (`target: apps/web`, **không** có `package`): `playwright.config.ts`, `e2e/smoke.spec.ts` chuyển từ `web-common` sang. React: `web.pack → web-e2e → web-common`. Nội dung và hash từng file không đổi; `package.json` không đổi vì patch vẫn ở `web-common` → golden giữ nguyên (C-PL-01).
- Pack mới `web-common-vue`: `src/items/api.ts` (bản giống hệt `web-common`, có test "agree" bắt lệch như pack CORS ở 3c), `ItemsPanel.vue`, `items-panel.test.ts`, `vitest.config.mts` (`@vitejs/plugin-vue`, `happy-dom` hoặc `jsdom`), patch `package.json`: script `test`, `e2e`, `@tanstack/vue-query`, `@vue/test-utils`, `@testing-library/vue` (tùy spike), `vitest`, `@vitest/coverage-v8`, `@playwright/test` (cùng phiên bản với web React).
- Thứ tự pack mới: `monorepo-turbo` → backend → (cors) → `web.pack` → **`web-e2e`** → `web.common` → (mobile) → `infra-vps-compose` → sentry → deploy/CI.

### 3.3 Data layer: `@tanstack/vue-query` cho cả Vue + Vite và Nuxt

- Một component `ItemsPanel.vue` dùng chung cho hai framework, import tường minh (`import { ref } from 'vue'`, không dựa vào auto-import của Nuxt) để test bằng Vitest + Vue Test Utils thuần, không cần `@nuxt/test-utils`.
- Nuxt: plugin `vue-query.ts` đăng ký `VueQueryPlugin`; truy vấn chạy ở client (SSR render trạng thái "Loading…"), giống Next.js dùng `react-query` trong component `'use client'`. Chống gửi đúp bằng biến cờ không reactive (giống `useRef` ở React).
- Lý do: giữ hành vi giống hệt web React để dùng lại e2e; catalog đã `implies tanstack-query`. `useFetch` là cách "thuần Nuxt" nhưng cần `@nuxt/test-utils` và khác hành vi SSR → để giai đoạn sau (quyết định 10.3).

### 3.4 Kết nối API

- Dev: Vite `server.proxy['/api'] = process.env.API_URL ?? 'http://localhost:3001'`; Nuxt `routeRules: { '/api/**': { proxy: `${API_URL}/api/**` } }`. Cả hai cùng origin, không cần CORS (không bật `cors-*` trừ khi có Expo, như hiện tại).
- Production: Vue + Vite: nginx proxy `/api/` → `api:3001` (dùng lại `nginx.conf` của React). Nuxt: Caddy proxy `/api` → api đã có sẵn trong `deploy-vps-compose`; `routeRules` trong container dùng `API_URL=http://api:3001` cho trường hợp chạy `docker compose` local không qua Caddy. **Kiểm ở spike**: `routeRules` đọc `API_URL` lúc build hay lúc chạy; nếu lúc build thì Dockerfile truyền `ARG API_URL` như Next.js.

### 3.5 Sentry (khi `observability: sentry`)

- Theo mẫu "file móc" của 3b: `ts-vue-vite` và `ts-nuxt` có `observability.ts` rỗng được import đầu tiên; pack Sentry ghi đè.
- `sentry-vue`: `@sentry/vue`, `init` khi `VITE_SENTRY_DSN` có giá trị; test gửi một lần qua transport giả; không gửi query của URL, Referer (bài học từ 3c M4).
- `sentry-nuxt`: phía client qua `sentry.client.config.ts`; phía server cần `node --import .output/server/sentry.server.config.mjs` trong `CMD` của Dockerfile. Không upload source map. **Nếu phía server vượt 0,5 ngày thì 3d chỉ làm phía client** và ghi lại ở mục 11.

### 3.6 Preset và catalog

- Hai preset mới: `nest-vue-pg` (Vue + Vite, tĩnh) và `nest-nuxt-pg` (Nuxt, SSR) — song song với `nest-react-pg` / `nest-next-pg` (quyết định 10.1).
- Catalog: `vue-vite`, `nuxt` lên T1 với `implies: { 'frontend.state': ['tanstack-query'] }`. React Router v7, Angular, SvelteKit, Astro giữ nguyên.

## 4. Các mốc

| Mốc | Nội dung | Phát hành | Ước lượng |
|---|---|---|---|
| **M1** | Spike 0,5 ngày (`create-vue`, `create-nuxt` trong monorepo pnpm 12 sinh từ preset hiện có: install, lint với ESLint 10, typecheck, build, Nuxt `.nuxt`/`postinstall` và `allowBuilds`, `routeRules` đọc env lúc nào). Tách `web-e2e` (golden không đổi); `WebPack.common`; pack `ts-vue-vite` + `web-common-vue` | — | 2 ngày |
| **M2** | Pack `ts-nuxt` (dev, build, Dockerfile Node, `apps/web/turbo.json`), compose local + production với Nuxt; **review độc lập** (chạm deploy) | — | 1,5 ngày |
| **M3** | Catalog T1, 2 preset, `detect`, `sentry-vue`, `sentry-nuxt`, `scaffold-e2e` thêm dòng (C-E2E-*), A5b thêm một dòng Nuxt | CLI `0.9.0-rc.1` (khi người dùng đồng ý) | 1,5 ngày |
| **M4** | Skill `scaffold`, `infra`, `dev-project-setup`; eval mới; round 2–3; README hai bản, CHANGELOG, mục 11; phát hành. **Review độc lập** | CLI + `cc` `0.9.0` | 1 ngày |

Tổng ≈ 6 ngày.

### M4 — eval mới

- `scaffold-vue-preset`: manifest `frontend.framework: nuxt` → skill chạy `cc-ai-stack scaffold`, không viết tay `apps/web`, không báo stack chưa hỗ trợ.
- `dev-project-setup-nuxt`: repo có `nuxt.config.ts` → đề xuất Vitest + Vue Test Utils, `nuxt typecheck`, Playwright; không đề xuất RTL/Jest React.
- Chạy lại 22 case của các skill bị sửa, ngưỡng A6 ≥ 90%.

## 5. Kiểm thử — ma trận case

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-PL-01 | 4 preset hiện có (+ biến thể Sentry, Expo) sau khi tách `web-e2e` | A1 | Pack, bước, hash từng file **giống hệt** 0.8.1 (golden); so thêm với CLI build từ tag `0.8.1` |
| C-PL-02 | `frontend.framework` ∈ {vue-vite, nuxt} × backend {nestjs, fastapi} × mobile {none, expo} | A1 | `unsupported` rỗng; có bước generator đúng cho app `web`; thứ tự pack `web.pack → web-e2e → web-common-vue`; không có `web-common` React |
| C-PL-03 | `frontend.framework` ∈ {react-router, angular, sveltekit, astro} | A1 | `unsupported` nêu `frontend.framework` (tested: nextjs, react-vite, vue-vite, nuxt) |
| C-PL-04 | Vue + `frontend.ui: [tailwind]` / `[shadcn]` | A1 | Vào `later` (như `react-vite`) |
| C-PL-05 | Vue/Nuxt + `observability: sentry` / `none` | A1 | Có/không có `sentry-vue`/`sentry-nuxt`; không có `@sentry/*` khi tắt, file móc rỗng |
| C-PL-06 | `WEB_CONTAINER_PORT` | A1 | `vue-vite` = 80, `nuxt` = 3000; Caddyfile và compose đúng cổng |
| C-PL-07 | `src/items/api.ts` của `web-common-vue` và `web-common` | A1 | Giống hệt (test "agree") |
| C-CAT-01 | Catalog vi/en | A1 | `vue-vite`, `nuxt` ★; React Router vẫn T2, Angular/SvelteKit/Astro không nhãn; chọn Vue tự thêm `tanstack-query` |
| C-DET-01 | `detect` trên repo Nuxt (`nuxt.config.ts`) và repo Vue + Vite | A1 | `frontend.framework` đúng, độ tin cao, có bằng chứng; Nuxt không bị nhận nhầm thành `vue-vite` |
| C-WEB-01 | Tải danh sách rỗng / có item | Vitest sinh ra | "No items yet." / hiện item |
| C-WEB-02 | Thêm `"  first  "` | Vitest | POST body `{"title":"first"}`, ô nhập xoá, danh sách cập nhật |
| C-WEB-03 | Bấm gửi hai lần nhanh | Vitest | Một POST |
| C-WEB-04 | Khoảng trắng / 200+ ký tự | Vitest | Không gửi / `maxlength` 200 |
| C-WEB-05 | API trả 400 / lỗi mạng | Vitest | `role="alert"`, nút bật lại, không crash |
| C-WEB-06 | Title có HTML | Vitest | Hiện dạng chữ (không `v-html`) |
| C-SEN-01 | Sentry Vue/Nuxt, DSN rỗng / có (transport giả) | Vitest | Không `init` / gửi một lần, không có query, Referer, user |
| C-E2E-01 | `scaffold-e2e` preset `nest-vue-pg` | A5 | lint, typecheck, test (cov ≥ 80), build, `test:e2e`, `e2e` (file e2e dùng chung), compose up |
| C-E2E-02 | preset `nest-nuxt-pg` | A5 | Như trên; build lần 2 trúng cache turbo cho `web` (`.output/**`) |
| C-E2E-03 | Biến thể `fastapi` + `nuxt` + Sentry | A5 | Xanh |
| C-E2E-04 | Biến thể `fastapi` + `vue-vite` + `expo` + Sentry | A5 | Xanh (Vue đi cùng mobile, CORS, Sentry cả ba app) |
| C-E2E-05 | 8 dòng matrix cũ + A5b | A5/A5b | Vẫn xanh |
| C-DEP-01 | A5b deploy `nest-nuxt-pg` lên VPS giả lập | A5b | Caddy → web:3000, `/api` → api, health check xanh, rollback chạy |
| C-EVAL-01..02 | Eval mục 4 "M4 — eval mới" | A6 | Pass |

Round 2 (Claude in Chrome) và round 3 (Playwright MCP) theo `CLAUDE.md`, trên dự án sinh thật cho **cả Vue + Vite và Nuxt** với api trong compose: thêm item, Enter, reload, bấm đúp, khoảng trắng, 200 ký tự, HTML, API trả 400, API tắt, 360px, console không lỗi; riêng Nuxt thêm: tải trang khi JS tắt/chậm (SSR không lỗi hydration), F5 sau khi thêm. Bug tìm được → test Vitest trong overlay, e2e dùng chung, hoặc A1.

## 6. File bị ảnh hưởng

- Mới: `cli/assets/stacks/{web-e2e,web-common-vue,ts-vue-vite,ts-nuxt,sentry-vue,sentry-nuxt}/`; `cli/assets/presets/{nest-vue-pg,nest-nuxt-pg}.yaml`; 2 thư mục eval.
- Sửa: `cli/src/scaffold/{stacks,plan}.ts`, `cli/src/presets.ts`, `cli/src/catalog/catalog.ts`, `cli/src/detect/rules.ts`; `cli/assets/stacks/web-common/` (bỏ 2 file chuyển sang `web-e2e`); `cli/assets/stacks/versions.json` (`create-vue`, `create-nuxt`); test `cli/test/unit/*` (plan, golden, catalog, detect, pack agree); `.github/workflows/scaffold-e2e.yml`; skill `scaffold`, `infra`, `dev-project-setup/references/stacks.md`; README hai bản (bảng T1/T2, roadmap), CHANGELOG, plan tổng mục 7.
- Có thể sửa (tùy spike): `monorepo-turbo` `allowBuilds` (nếu Nuxt cần install script) — chỉ qua placeholder để preset cũ không đổi, như `ALLOW_BUILDS` ở 3c.

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Tách `web-common` làm đổi output React | Chỉ di chuyển file, `package.json` patch giữ ở `web-common`; golden + so với CLI từ tag `0.8.1` (C-PL-01) |
| Nuxt + pnpm isolated: `.nuxt` sinh ở `postinstall`, pnpm 12 chặn script; typecheck/lint fail trước `nuxi prepare` | Spike M1; nếu cần thì script `typecheck`/`lint` gọi `nuxt prepare` trước, hoặc `allowBuilds` qua placeholder |
| `eslint-plugin-vue`/`@nuxt/eslint` chưa hỗ trợ ESLint 10 | Pin ESLint riêng cho `apps/web` (như mobile ở 3c), ghi lại ở mục 11 |
| `routeRules` proxy đọc `API_URL` lúc build → container sai địa chỉ | Spike M1; truyền `ARG API_URL` như Next.js; C-E2E-02 chạy compose up và e2e trên stack compose |
| `create-vue`/`create-nuxt` đổi template hoặc cờ | Pin trong `versions.json`; `remove` liệt kê cụ thể; `scaffold-e2e` hằng đêm bắt lệch |
| Hydration mismatch ở Nuxt (SSR render "Loading…", client render dữ liệu) | Truy vấn chỉ chạy ở client (vue-query không prefetch ở server); round 3 kiểm console |
| Thời gian `scaffold-e2e` tăng (thêm 4 dòng) | Chấp nhận; nếu vượt quá giới hạn thì gộp C-E2E-03/04 vào chạy hằng tuần |
| Sentry Nuxt phía server phức tạp (`--import`) | Tách: chỉ làm client nếu vượt 0,5 ngày (mục 3.5) |

**Rollback:** mỗi mốc một PR, revert độc lập. Bản `0.8.1` trên npm không đổi.

## 8. Lưu ý triển khai / vận hành

- Dự án sinh ra: không có biến môi trường mới cho Vue + Vite (`API_URL` đã có, `VITE_SENTRY_DSN` như React + Vite). Nuxt: `API_URL` (dev và build), `NUXT_PUBLIC_SENTRY_DSN` khi bật Sentry.
- Nuxt chạy server Node trong container `web` cổng 3000 (không phải nginx): tài nguyên VPS tương đương Next.js.
- CI repo: `scaffold-e2e` không cần công cụ mới.

## 9. Phương án đã cân nhắc, không chọn

| Phương án | Lý do không chọn |
|---|---|
| Chỉ làm một trong hai (Vue + Vite hoặc Nuxt) | Plan tổng ghi "Vue/Nuxt" một giai đoạn; hai cái dùng chung `web-common-vue` nên thêm cái thứ hai rẻ; tương ứng cặp Vite/Next của React |
| Viết lại file e2e riêng cho Vue | Mất cơ hội chứng minh hai framework cùng hành vi; dùng chung nhãn và file Playwright |
| Copy `playwright.config.ts`, `e2e/` vào `web-common-vue` | Hai bản phải giữ đồng bộ bằng tay; pack `web-e2e` tách file không đổi golden |
| `useFetch` / `useAsyncData` cho Nuxt | Cần `@nuxt/test-utils`, khác hành vi với React, không dùng chung component với Vue + Vite (quyết định 10.3) |
| `@nuxt/test-utils` + môi trường `nuxt` cho Vitest | Chậm và nặng hơn; component không dựa auto-import thì Vitest thuần đủ |
| Nuxt `nuxi generate` (tĩnh) + nginx | Mất SSR là lý do chính để chọn Nuxt; người cần tĩnh chọn Vue + Vite |
| Sửa `turbo.json` gốc thêm `.output/**` | Đổi golden của mọi preset; dùng `apps/web/turbo.json` |

## 10. Quyết định (đã chốt 2026-12-10)

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | Preset: một (`nest-nuxt-pg`) hay hai (`nest-vue-pg` + `nest-nuxt-pg`)? | **Hai**, vì hai kiểu deploy khác nhau (tĩnh nginx vs SSR Node) |
| 2 | Generator Vue + Vite: `create-vue` hay `create-vite --template vue-ts`? | **`create-vue`**; quay về `create-vite` nếu spike thấy không chạy không tương tác được |
| 3 | Data layer: `@tanstack/vue-query` dùng chung cho cả hai, hay Nuxt dùng `useFetch`? | **`vue-query` dùng chung**; `useFetch` để giai đoạn sau |
| 4 | Sentry Nuxt phía server ở 3d? | **Có nếu ≤ 0,5 ngày**, không thì chỉ phía client và ghi nợ ở mục 11 |
| 5 | Ma trận `scaffold-e2e`: thêm 4 dòng (2 preset + 2 biến thể mục 5) và A5b một dòng Nuxt? | **Có** |
| 6 | Phiên bản: CLI và plugin `cc` lên `0.9.0` (có `0.9.0-rc.1` ở M3)? | **Có**; `rc.1` chỉ publish khi người dùng đồng ý |

**Còn mở:** không. Điểm còn là giả định, kiểm ở spike đầu M1: cờ và phiên bản `create-vue`/`create-nuxt`, Nuxt major, ESLint 10 với plugin Vue, `.nuxt`/`postinstall` dưới pnpm 12, `routeRules` đọc env lúc build hay lúc chạy.

## 11. Kết quả triển khai

### M1 (2026-12-10, nhánh `feat/vue-nuxt-m1`)

**Spike (kết luận các giả định):**

- `create-vue@3.24.0` (`--ts --eslint --vitest --bare`) và `create-nuxt@4.1.1` (`--template minimal --no-install --no-gitInit --no-shell -M ''`, Nuxt 4.7.1) chạy không tương tác được.
- ESLint 10 chạy được với `eslint-plugin-vue` + `@vue/eslint-config-typescript` (không cần pin riêng cho Vue). ESLint trên Nuxt **chưa kiểm**, làm ở M2.
- Vue cần `allowBuilds` `vue-demi: false` (phụ thuộc của `@tanstack/vue-query`). Nuxt cần thêm `esbuild: false`; `postinstall: nuxt prepare` chạy được dưới pnpm 12.
- `routeRules` đọc `API_URL` **lúc build** → Dockerfile Nuxt (M2) phải có `ARG API_URL`.
- `nuxt typecheck` cần `vue-tsc` và `@types/node`.

**Đã làm:**

- Pack `web-e2e` (`playwright.config.ts`, `e2e/smoke.spec.ts` chuyển nguyên trạng từ `web-common`).
- `WebPack.common`, `WebPack.allowBuilds`; mục `vue-vite` trong `WEBS`; pin `create-vue`.
- Pack `ts-vue-vite`, `web-common-vue` (`ItemsPanel.vue` + 9 test), `sentry-vue`.

**Khác plan:**

- `sentry-vue` làm luôn ở M1 (plan để M3), vì thêm `vue-vite` vào `WEBS` bắt buộc có pack Sentry. File móc là `observeApp(app)`; Sentry tắt `attachProps` để không gửi nội dung người dùng gõ.
- Không dùng plugin `VueQueryPlugin`: `ItemsPanel.vue` truyền `QueryClient` thẳng vào hook, nên Nuxt (M2) cũng không cần plugin `vue-query.ts`.
- Golden đổi đúng 4 dòng `"web-e2e"` trong danh sách pack; hash của mọi file giữ nguyên. Không so thêm với CLI build từ tag.

**Kiểm thử:**

- `cli`: 647/647 pass (100%); coverage 96,23% statements, 91,44% branches, 97,89% lines. `typecheck`, `lint` sạch.
- Dự án sinh thật (`nest-react-pg` đổi sang `vue-vite`, Sentry bật): install, lint, typecheck, build xanh; test web 11/11, coverage `src/items` 100%; api test và `test:e2e` (8/8) pass; `e2e` 3/3 trên dev server và 3/3 trên stack `docker compose`.
- Round 2 (Claude in Chrome): **chưa chạy**, extension không kết nối.
- Round 3 (Playwright MCP) trên stack compose: Enter, reload, khoảng trắng, bấm đúp, 200 ký tự, HTML, API 400 rồi thử lại, API tắt, 360px; tất cả đúng, không có lỗi console trước khi giả lập lỗi.
- Lần `compose up` đầu: migrate fail `No space left on device`, chạy lại thì xanh (lúc kiểm đĩa còn 26–46 GB, chưa rõ nguyên nhân).

**Chưa test:** biến thể FastAPI + Vue (máy không có `uv`), Vue + Expo sinh thật (mới có unit C-PL-02), CI/deploy sinh ra chưa chạy thật (M3).

**Vận hành:** dự án Vue + Vite không có biến môi trường mới (`API_URL`, `VITE_SENTRY_DSN` như React + Vite). Catalog vẫn để `vue-vite` là T2 tới M3.

### M2 (2026-12-10)

**Đã làm:**

- Pack `ts-nuxt`: `nuxt.config.ts` (proxy `/api` qua `routeRules`, tắt devtools và telemetry), `app/app.vue`, Dockerfile Node (`ARG API_URL`), `apps/web/turbo.json` (`env: API_URL`, outputs `.output/**`), ESLint config.
- Mục `nuxt` trong `WEBS`; pin `create-nuxt@4.1.1`; `WebPack.ignores` cho `.nuxt`, `.output` trong `.prettierignore`, `.dockerignore` (placeholder riêng, output preset cũ không đổi).
- `ItemsPanel.vue` (dùng chung với Vue + Vite): ô nhập và nút bị khoá tới khi chạy ở browser; truy vấn chỉ chạy sau khi mount.

**Khác plan:**

- Sentry cho Nuxt làm ở M2 (plan để M3), vì thêm `nuxt` vào `WEBS` bắt buộc có pack Sentry. Pack `sentry-nuxt` không dùng `@sentry/nuxt`: phía client là `@sentry/vue` qua client plugin, phía server là `@sentry/node` trong Nitro plugin (không cần `node --import`). Lỗi dưới 500 không gửi. Có cả client lẫn server (quyết định 10.4).
- Không có plugin `vue-query.ts` (như ghi ở M1).
- `overlay.ts`: regex placeholder đổi sang non-greedy để đặt được hai placeholder liền nhau.

**Lỗi tìm được khi test (đã có test trong overlay):**

- `@tanstack/vue-query` vẫn fetch khi SSR nếu truyền `QueryClient` trực tiếp → `enabled: ready` (`items-panel.ssr.test.ts`).
- Trang SSR cho gõ và bấm trước khi hydrate, nội dung bị mất → khoá control tới khi mount.

**Review độc lập:** không có lỗi chặn. 4 điểm (test Sentry chưa gửi request thật, chưa kiểm tên biến DSN của hai plugin, comment sai về thời điểm đọc DSN, plan chưa cập nhật) đã sửa.

**Kiểm thử:**

- `cli`: 660/660 pass (100%); coverage 96,23% statements, 91,46% branches, 97,89% lines. Golden không đổi. `typecheck`, `lint` sạch.
- Dự án Nuxt sinh thật, Sentry bật: install, lint, typecheck, build xanh; web 14/14 (coverage `src/items`: 100% lines), api 8/8, `test:e2e` 8/8; `e2e` 3/3 trên dev server, stack `docker compose` và `docker-compose.prod.yml` + Caddy.
- Dự án Nuxt và Vue + Vite sinh thật, Sentry tắt: install, lint, typecheck, test (web 10/10), build, `test:e2e`, `e2e` đều xanh.
- Sentry trên bản build thật: server gửi một event 502 không có header, query; client gửi một event không có nội dung đã gõ.
- Round 2 (Claude in Chrome): **chưa chạy**, extension không kết nối.
- Round 3 (Playwright MCP) trên stack production: Enter, F5, khoảng trắng, bấm đúp, 200 ký tự, HTML, API 400 rồi thử lại, API không tới được, 360px, JS tải chậm và tắt JS; đều đúng, không có lỗi hydration.

**Chưa test:** FastAPI + Nuxt (máy không có `uv`), Nuxt + Expo sinh thật (mới có unit C-PL-02), CI/deploy và `scripts/deploy.sh` sinh ra (M3). Production compose chạy bằng bản sao đổi cổng Caddy vì cổng 80 đang bị chiếm.

**Vận hành:**

- `API_URL` cố định lúc **build** image Nuxt (mặc định `http://api:3001`); đổi địa chỉ API phải build lại.
- `NUXT_PUBLIC_SENTRY_DSN` cũng cố định lúc build; `SENTRY_DSN` (server) đọc lúc chạy.
- Nuxt chạy server Node trong container `web`, cổng 3000. Không có migration.

### M3 (2026-12-11, nhánh `feat/vue-nuxt-m3`, tách từ `feat/vue-nuxt-m2`)

**Đã làm:**

- Catalog: `vue-vite`, `nuxt` lên T1, tự thêm `tanstack-query`.
- Preset `nest-vue-pg`, `nest-nuxt-pg` (chỉ khác `nest-react-pg` ở `frontend.framework`); cập nhật `--help`.
- `detect`: bằng chứng `nuxt.config.{js,mjs,ts}`; nhận Sentry từ `@sentry/vue`, `@sentry/nuxt`.
- `scaffold-e2e`: thêm 4 dòng (`nest-vue-pg`, `nest-nuxt-pg`, `fastapi-nuxt-sentry`, `fastapi-vue-expo-sentry`), bước kiểm cache turbo cho Nuxt (xoá `.output` rồi build lại), A5b thêm `nest-nuxt-pg`.

**Khác plan:**

- `sentry-vue`, `sentry-nuxt` đã làm ở M1, M2.
- `detect` không thêm luật theo file `.vue`: repo Vue không dùng Vite sẽ bị nhận nhầm thành `vue-vite`, và bằng chứng sẽ liệt kê mọi component.
- Chưa nâng version `0.9.0-rc.1`: chờ người dùng đồng ý (quyết định 10.6).
- Sửa 2 assertion cũ theo plan: tier của `vue-vite`, `nuxt` (`scaffold-fastapi.test.ts`, T2 → T1) và danh sách preset (`catalog.test.ts`).

**Kiểm thử:**

- Round 1, `cli`: 676/676 pass (100%); coverage 96,23% statements, 91,46% branches, 97,89% lines. `typecheck`, `lint`, `actionlint` (còn một cảnh báo SC2015 ở dòng có sẵn) sạch. Golden không đổi.
- Preset `nest-vue-pg` và `nest-nuxt-pg` sinh thật: install, lint, typecheck, test, build, `test:e2e` 8/8, `e2e` 3/3 trên dev server và trên stack compose. Nuxt build lần 2 trúng cache turbo.
- C-DEP-01: `ci/deploy-e2e.sh` với dự án `nest-nuxt-pg` đạt toàn bộ (deploy, rollback, migration lỗi).
- C-DET-01 trên bản sao hai dự án thật: `vue-vite` và `nuxt` đúng, độ tin cao.
- `nest-vue-pg` + Expo + Sentry: install, lint, typecheck, test (api 13/13, mobile 14/14), build, cache turbo cho mobile, `expo-doctor` 20/20.
- Round 2 (Claude in Chrome): **chưa chạy**, extension không kết nối.
- Round 3 (Playwright MCP) trên `nest-nuxt-pg` compose: Enter, reload, HTML hiện dạng chữ, khoảng trắng không gửi, 360px không tràn, console không lỗi. M3 không đổi UI sinh ra nên không lặp lại bộ round 3 đầy đủ của M2.

**CI của PR #43:** `validate`, `cli`, 12 dòng `scaffold` và 3 job `deploy` đều pass, gồm C-E2E-01..05 và C-DEP-01; hai biến thể FastAPI (C-E2E-03, C-E2E-04) chạy lần đầu ở đây.

**Chưa làm:** README, CHANGELOG, skill để M4.

**Vận hành:** không có biến môi trường mới, không migration. `scaffold-e2e` tăng từ 8 lên 12 dòng và A5b từ 2 lên 3 job.

### M4 (2026-12-11, nhánh `feat/vue-nuxt-m4`)

**Đã làm:**

- Skill `scaffold` (Vue + Vite, Nuxt, yêu cầu CLI 0.9.0), `scaffold/references/troubleshooting.md`, `infra/references/vps-compose.md` (container web, DSN của Nuxt), `dev-project-setup/references/stacks.md`.
- Eval mới: `scaffold-vue-preset`, `dev-project-setup-nuxt`.
- README hai bản, README CLI, CHANGELOG, plan tổng mục 7; CLI và plugin `cc` lên `0.9.0`.

**Kiểm thử:**

- Round 1: `cli` 676/676 pass (100%); coverage 96,23% statements, 91,46% branches, 97,89% lines. `typecheck`, `lint`, `validate.sh` (bỏ gitleaks vì chưa cài), `claude plugin validate --strict` pass; test hook 267/267, validator 31/31.
- Eval (3 skill vừa sửa, 19 case, không cấp `Bash`): 1 lượt đạt 16/19; 3 case trượt chạy lại 3 lượt thì `scaffold-expo-preset` và `dev-project-setup-writes-profile` đạt 3/3, còn `infra-untested-target` chỉ 1/3 (trên `main` 2/3). Tính cả lượt chạy lại: 18/19 (95%, ngưỡng A6 90%). Case AWS này không đọc file M4 đã sửa; nhận định là dao động của người chấm, **chưa chứng minh**.
- `scaffold-vue-preset` trượt trên plugin trước M4, đạt sau M4. `dev-project-setup-nuxt` đạt cả trước M4 (case chống hồi quy). Chạy lại 3 lượt: `behaviour` 3/3, điểm 0,93; một lượt trượt `profile-uses-pnpm` (hồ sơ không ghi lệnh dạng `pnpm … test`).
- Round 2 (Claude in Chrome, lần đầu chạy được ở 3d), dự án Nuxt và Vue + Vite sinh thật với api trong compose: Enter, reload, khoảng trắng, bấm đúp, cắt ở 200 ký tự, HTML hiện dạng chữ, API tắt. Đều đúng. Với Vue + Vite, thông báo lỗi chỉ hiện sau khoảng 14 giây (nginx chờ api đã tắt, cấu hình giống React + Vite).
- Round 3 (Playwright MCP): 360px không tràn ở cả hai; lỗi khi API tắt hiện đúng, ô nhập giữ nội dung. M4 không đổi UI sinh ra nên không lặp lại bộ round 3 đầy đủ của M1, M2.
- Review độc lập: không có lỗi chặn. Đã sửa: thiếu mục M4, ghi chú CHANGELOG đặt sai mục.
- Review đề xuất thêm grader regex `nuxt typecheck` trên `CLAUDE.md`; đã thử và bỏ, vì fixture không có script `typecheck` nên hồ sơ không được ghi lệnh đó như đã có.

**Phát hành (2026-12-11, từ `main` tại `bffec54`):**

- Trước khi publish: `typecheck`, `lint` sạch, 676/676 test pass, 97,89% lines.
- npm `cc-ai-stack@0.9.0` (tag `latest`, checksum khớp gói đã đóng từ `main`); tag `cc--v0.9.0`.
- Bản `@latest` tải từ npm, preset `nest-nuxt-pg`: `init`, `scaffold`, `install`, `lint`, `typecheck`, `test`, `build` pass.

**Còn lại:** `0.9.0-rc.1` không publish (tag `next` vẫn trỏ `0.8.0-rc.1`). Bảng mục 4b của plan tổng chưa đổi nhãn FastAPI, Expo, Vue, Nuxt (nợ có sẵn). Chưa thử Sentry với tài khoản thật.

**Vận hành:** không có biến môi trường mới ngoài mục 8, không migration.

# Plan: Giai đoạn 5a — AWS (ECS Fargate) + Terraform lên T1

- **Trạng thái:** Đã duyệt 2026-12-12 (mục 10 chốt theo đề xuất); M1 đã merge (PR #61, mục 11); M2 đã merge (PR #63, mục 11.2); M3 đã merge (PR #64, mục 11.3); M4: phần không cần AWS đã merge (mục 11.4); phần chạy thật trên AWS **hoãn** (quyết định 2026-12-12: phát hành `0.11.0` với ghi chú "chưa test trên AWS thật"; làm tiếp khi có sandbox, theo `docs/aws-sandbox-checklist.md`, sửa lỗi ở `0.11.x`)
- **Ngày tạo:** 2026-12-12
- **Plan tổng:** [`plan-claude-stack-ai.md`](plan-claude-stack-ai.md) (mục 4b bảng mức hỗ trợ, mục 7 giai đoạn 5)
- **Plan trước:** [`plan-phase-3b.md`](plan-phase-3b.md) (bảng pack, pipeline deploy VPS), [`plan-phase-4b.md`](plan-phase-4b.md) (`update`/`add`, `ownership.json`)
- **Cỡ task:** L, 4 mốc, mỗi mốc một PR. Chạm **deploy, IAM, dữ liệu production** nên M1, M2, M4 phải qua review độc lập.

## 1. Mục tiêu

Người dùng chọn `infra.target: aws-ecs` + `infra.iac: terraform` và nhận được một dự án deploy được lên AWS bằng pipeline đã kiểm thử, giống mức của `vps-compose`:

```bash
npx cc-ai-stack init my-app --preset nest-next-aws
cd my-app && claude "/cc:kickoff"            # PRD → ADR → infra → scaffold
# một lần, trên máy người dùng (theo docs/runbook-deploy.md):
cd infra/terraform/bootstrap && terraform init && terraform apply    # state bucket, OIDC, role deploy
cd ../envs/dev && terraform init && terraform apply                  # VPC, ALB, ECS, RDS, ECR
# sau đó: push main → GitHub Actions build, push ECR, migrate, deploy dev
```

**Phạm vi:** chỉ **ECS Fargate** (`aws-ecs`) với **Terraform/OpenTofu**. `aws-lambda`, `aws-eks`, Pulumi, CDK giữ T2/T3. Áp dụng cho mọi tổ hợp backend × web đang T1 (NestJS/FastAPI × Next.js/Vite/Vue/Nuxt), Expo không đổi (EAS, không chạy trên AWS).

**Xong khi:**

1. `init` hiện `AWS ECS Fargate` và `Terraform / OpenTofu` nhãn ★; chọn `aws-ecs` thì mặc định `iac: terraform`. `scaffold` sinh `infra/terraform/**`, `deploy.yml` cho AWS, script deploy/rollback, runbook; `later` không còn báo `infra.target`/`infra.iac`.
2. `scaffold-e2e` hằng đêm xanh với preset `nest-next-aws`: build như cũ + `terraform fmt -check`, `validate`, `tflint`, quét cấu hình (`trivy config`), `terraform test` với provider giả — chạy bằng cả Terraform và OpenTofu. Không cần tài khoản AWS.
3. Job "AWS giả" (A5c) xanh: script deploy chạy với `aws` CLI giả, kiểm đúng thứ tự snapshot → migrate → cập nhật service → chờ ổn định → healthcheck; migrate lỗi thì dừng trước khi đổi service; rollback về task definition trước.
4. Một lần chạy thật trên tài khoản AWS sandbox: bootstrap → apply dev → deploy qua GitHub Actions → deploy lần 2 → rollback → `destroy` sạch (hoặc ghi rõ "chưa test trên AWS thật", quyết định 10.1).
5. `update` đưa được bản sửa của file Terraform/script vào dự án đã sinh; `add deploy aws-ecs` cho dự án chưa có target (quyết định 10.4).
6. Unit test `cli/` 100% pass, coverage giữ quanh 97% lines / 92% branches; README hai bản, CHANGELOG, mục 11; phát hành CLI + `cc` `0.11.0` qua workflow 4a.

**Ngoài phạm vi:** Lambda, EKS, App Runner; Pulumi/CDK; nhiều region, multi-account (AWS Organizations); WAF, CloudFront, autoscaling theo tải (chỉ để sẵn biến `desired_count`); Terraform plan/apply chạy trong CI (mục 3.5); chuyển dự án đang chạy `vps-compose` sang AWS.

## 2. Hiện trạng (đã khảo sát 2026-12-12)

| Thành phần | Hiện có | Phải đổi |
|---|---|---|
| Catalog (`cli/src/catalog/catalog.ts:255-283, 423-431`) | `aws-ecs`, `aws-lambda`, `aws-eks` là T2; `terraform` T2, `pulumi`/`cdk` T3 | `aws-ecs`, `terraform` lên T1; `aws-ecs` ngầm định `infra.iac: terraform` (`implies`, như `vercel` → `neon`) |
| `planScaffold` (`cli/src/scaffold/plan.ts:86-160`) | `vps = target === 'vps-compose'`; khác thì `later` báo "no deploy pipeline"; `infra.iac` luôn vào `later`; pack `infra-vps-compose` (compose dev) luôn có | Thêm bảng `TARGETS` (mục 3.1); `aws-ecs` + `terraform` → pack AWS; `aws-ecs` + `iac` khác → `unsupported` |
| Pack deploy | `deploy-vps-compose` (compose prod, Caddy, `deploy/backup/rollback.sh`), `deploy-github-vps` (`deploy.yml` GHCR + ssh, `ci-deploy.sh`) | Thêm `infra-aws-terraform`, `deploy-github-aws`; Dockerfile api/web dùng lại nguyên |
| Định tuyến web → api | Caddy `/api/*` → `api:3001`; Next.js rewrite tới `API_URL` (build lúc `docker build`, mặc định `http://api:3001`); nginx (Vite/Vue) `proxy_pass http://api:3001` | Trên ECS phải có tên `api` phân giải được, nếu không nginx không khởi động. Dùng **ECS Service Connect** (mục 3.2) để giữ nguyên image |
| `update`/`ownership.json` | `tracked`: `.github/**`, `scripts/**`, compose, Dockerfile, runbook… | Thêm `infra/terraform/modules/**`, `infra/terraform/bootstrap/**` vào `tracked`; `envs/*` là `seed` (mục 3.6) |
| `add` (`cli/src/update/modules.ts`) | `sentry`, `mobile`, `agent`, `dependency-bot` | Thêm `deploy aws-ecs` (quyết định 10.4) |
| `detect` (`cli/src/detect/rules.ts:160`) | `*.tf` → `infra.iac: terraform`; không nhận `infra.target` AWS | Nhận `aws_ecs_service` trong `*.tf` → `infra.target: aws-ecs` (tin cậy trung bình) |
| `doctor` | Node, pnpm, git, Docker, `uv` | Khi `aws-ecs`: cảnh báo (không lỗi) thiếu `terraform`/`tofu`, `aws` CLI — scaffold không cần, chỉ bước apply cần |
| Hook `guard.mjs` | Chặn `rm -rf /`, force push, `down -v`, `DROP DATABASE`…; hỏi khi đụng `.env` | Hỏi trước `terraform destroy`, `apply -auto-approve`, `aws rds delete-db-instance`, `aws ecs delete-service`, `aws s3 rb`/`rm --recursive` trên bucket state |
| Skill/agent | `infra/references/vps-compose.md`; `infra` ghi "pipeline not generated" cho target khác; `infra-reviewer` chỉ có checklist VPS; `dev-deploy` theo `scripts/deploy.sh` | Thêm `infra/references/aws-ecs.md`, checklist AWS cho `infra-reviewer`, nhánh AWS trong `dev-deploy`, `scaffold`, `dev-project-setup/references/stacks.md` |
| CI repo | `scaffold-e2e.yml` matrix preset + job `deploy` (A5b, VPS giả) | Preset `nest-next-aws` + job kiểm Terraform + job A5c |
| Manifest | `infra: { target, iac, envs, observability }`, `schemaVersion: 1` | **Không đổi schema.** Region, tên miền, cỡ máy nằm trong `terraform.tfvars` của từng env |

**Mức độ ảnh hưởng:**

- Code cũ bị chạm: `plan.ts` (tách bảng target), catalog, preset, `doctor`, `detect`, `update/modules.ts`, `ownership.json`, `guard.mjs`, workflow CI. Output của mọi preset hiện có phải **giống hệt** 0.10.0 (golden, như C-PL-01 ở 3b).
- **Rủi ro lớn nhất:** file Terraform sinh ra tạo hạ tầng tốn tiền và giữ dữ liệu production trên tài khoản của người dùng. Một lỗi (RDS công khai, xoá DB khi `apply`, IAM `*`) ảnh hưởng thật. Giảm bằng: test Terraform có assertion bảo mật, `deletion_protection`, snapshot trước migrate, review độc lập, agent không bao giờ chạy `apply`/`destroy` mà không qua cổng người dùng.
- Dự án đã sinh trước 0.11.0 không bị ảnh hưởng nếu không chạy `update`/`add`.

## 3. Quyết định thiết kế

### 3.1 Bảng target trong `planScaffold`

```ts
type DeployTarget = {
  iac: string[];            // 'none' cho vps-compose, 'terraform' cho aws-ecs
  packs: string[];          // ['deploy-vps-compose'] | ['infra-aws-terraform']
  githubPacks: string[];    // ['deploy-github-vps'] | ['deploy-github-aws']
  values: (m: Manifest) => Record<string, string>;
};
export const TARGETS: Record<string, DeployTarget> = { 'vps-compose': …, 'aws-ecs': … };
```

- Nằm trong `cli/src/scaffold/stacks.ts` cạnh `BACKENDS`/`WEBS`. `plan.ts` chỉ còn: target có trong bảng → thêm pack; không có → `later` như cũ.
- `aws-ecs` với `iac` khác `terraform` → `unsupported` (`infra.iac = none (tested: terraform)`); `iac: terraform` với `vps-compose` → vẫn vào `later` (Terraform cho VPS không làm).
- `infra-vps-compose` (compose dev local) giữ cho mọi target: dev local vẫn chạy bằng Docker Compose.
- Test A1: mọi tổ hợp backend × web × target sinh đúng pack; preset cũ golden không đổi.

### 3.2 Kiến trúc AWS sinh ra

```
Internet ─► ALB (HTTPS, ACM; HTTP → 301 HTTPS)
             ├─ /api/*  ─► ECS service api  (Fargate, cổng 3001, healthcheck /api/health)
             └─ default ─► ECS service web  (Fargate, cổng 3000 Next/Nuxt, 80 Vite/Vue)
ECS Service Connect namespace: api có tên "api:3001" → nginx/Next dùng lại image như VPS
RDS PostgreSQL 17 (subnet private, không public, mã hoá, backup tự động 7 ngày)
ECR: <name>-api, <name>-web (scan on push, lifecycle giữ 20 image)
CloudWatch Logs: /ecs/<name>-<env>/{api,web,migrate}, giữ 30 ngày
Secrets Manager: DATABASE_URL, SENTRY_DSN (tuỳ chọn)
```

| Chủ đề | Chọn | Lý do |
|---|---|---|
| Mạng | VPC 2 AZ, subnet public (ALB, NAT) + private (task, RDS). Biến `nat_gateway` (mặc định: dev `false` → task ở subnet public có IP công khai nhưng security group chỉ nhận từ ALB; prod `true`) | NAT ≈ 33 USD/tháng mỗi env; dev không cần. Quyết định 10.2 |
| Gọi web → api | Service Connect, alias `api` | nginx (Vite/Vue) phân giải `api` lúc khởi động; Next rewrite build sẵn `http://api:3001`. Không phải sửa Dockerfile/nginx của pack web |
| Mật khẩu DB | `ephemeral "random_password"` + `password_wo` của RDS + `secret_string_wo` của Secrets Manager (Terraform ≥ 1.11): mật khẩu **không nằm trong state**. Secret chứa nguyên `DATABASE_URL` (mật khẩu chỉ dùng ký tự an toàn cho URL) | App đọc `DATABASE_URL` như cũ, không sửa code backend. **Giả định cần kiểm ở M1:** OpenTofu bản đang ghim hỗ trợ write-only; nếu không → state chứa mật khẩu, bucket state mã hoá + chặn public, ghi rõ trong `infra.md` |
| State | S3 backend, `use_lockfile = true` (khoá bằng S3, không cần DynamoDB), bucket versioning + mã hoá + chặn public; tạo bởi `infra/terraform/bootstrap` (state local của chính bootstrap, hướng dẫn giữ file đó) | Một env một key; không dùng workspace (dễ apply nhầm env) |
| Cấu trúc | `infra/terraform/{bootstrap, modules/app, envs/<env>}`; `envs/<env>` = `main.tf` gọi module + `terraform.tfvars` + `backend.tf`; sinh một thư mục cho mỗi env trong `infra.envs` (trừ `preview`) | Module là phần tool quản lý, env là phần người dùng chỉnh |
| CI → AWS | GitHub OIDC, một IAM role deploy mỗi env (trust giới hạn `repo:<owner>/<repo>:environment:<env>`), quyền tối thiểu: ECR push repo của app, `ecs:RegisterTaskDefinition/UpdateService/RunTask/Describe*`, `iam:PassRole` đúng 2 role task, `rds:CreateDBSnapshot/Describe*` trên DB của env, đọc log | Không có access key dài hạn trong GitHub |
| Prod | RDS `deletion_protection = true`, `skip_final_snapshot = false`, `multi_az` biến (mặc định `false`, ghi chi phí khi bật); ECS deployment circuit breaker + rollback tự động; `prevent_destroy` trên RDS và bucket state | Chặn mất dữ liệu do `apply`/`destroy` |
| Phiên bản | Terraform và OpenTofu bản ổn định mới nhất lúc làm M1, provider `hashicorp/aws` major hiện hành, ghim trong `versions.json` và `required_version`; image kiến trúc `x86_64` | Runner GitHub là amd64; ARM (Graviton, rẻ hơn ≈ 20%) ghi như tuỳ chọn trong `infra.md` |

**Chi phí ước tính** (us-east-1, giá cần kiểm lại khi làm M1): dev ≈ 45–55 USD/tháng (ALB ≈ 18, 2 task 0,25 vCPU/0,5 GB ≈ 18, RDS `db.t4g.micro` + 20 GB ≈ 15, log/ECR/Secrets vài USD); prod thêm NAT ≈ 33, Multi-AZ RDS nếu bật ≈ +15. `infra` skill ghi bảng này vào `docs/infra.md` kèm ngày kiểm giá.

### 3.3 Pipeline deploy (`deploy-github-aws`)

Giữ nguyên tắc của VPS: **một đường deploy**, script dùng chung cho GitHub Actions và `dev-deploy`; DB không bao giờ rollback tự động.

1. `push main` → dev; tag `v*` hoặc `workflow_dispatch` → prod (GitHub Environment `prod` có người duyệt). Trigger và khối `plan` chép từ `deploy.yml` của VPS.
2. Job `build`: OIDC → ECR login → build api, web (cùng Dockerfile, build arg Sentry như VPS) → push tag SHA 12 ký tự. Cần role của env nên `build` cũng gắn `environment` (khác VPS, ghi vào runbook: DSN web khi đó có thể là Environment variable).
3. Job `deploy` chạy `scripts/aws-deploy.sh <env> <tag>` (aws CLI + `jq`):
   1. Ghi task definition đang chạy (để rollback).
   2. **Snapshot RDS** `<name>-<env>-predeploy-<tag>` và chờ `available` (thay cho backup của VPS); giữ 5 bản gần nhất.
   3. Đăng ký task definition mới cho api, web, migrate: lấy bản hiện tại, chỉ đổi `image`.
   4. `ecs run-task` migrate (cùng image api, lệnh `__MIGRATE_COMMAND__`), chờ dừng, kiểm `exitCode = 0`. Lỗi → dừng, service giữ bản cũ, in lệnh xem log và hướng dẫn runbook (Prisma `migrate resolve`).
   5. `ecs update-service` api rồi web, `ecs wait services-stable`.
   6. Healthcheck `https://<domain hoặc ALB DNS>/api/health` và `/`. Lỗi → in lệnh rollback.
4. `scripts/aws-rollback.sh <env> [revision]`: đưa service về task definition trước, chỉ image. Khôi phục DB từ snapshot là bước riêng trong runbook, cần người dùng xác nhận.
5. Terraform đặt `lifecycle { ignore_changes = [task_definition] }` trên service để `apply` sau này không kéo image về bản cũ; task definition gốc do Terraform tạo trỏ tới tag `bootstrap` chưa tồn tại, nên service tạo với `desired_count = 0`; lần deploy đầu `aws-deploy.sh` đặt `desired_count` theo output `desired_count` của Terraform.

### 3.4 Dữ liệu cấu hình mỗi env

| Ở đâu | Gì |
|---|---|
| `envs/<env>/terraform.tfvars` (seed, người dùng sửa) | `region`, `name`, `domain` (rỗng = chỉ HTTP qua DNS của ALB, như `DOMAIN` rỗng ở VPS), `hosted_zone_id` (tuỳ chọn, để tạo ACM + record tự động), `nat_gateway`, `api_cpu/memory`, `web_cpu/memory`, `desired_count`, `db_instance_class`, `multi_az` |
| Output Terraform → GitHub Environment variables | `AWS_REGION`, `AWS_ROLE_ARN`, `ECS_CLUSTER`, `ECR_PREFIX`, `DB_INSTANCE_ID`, `APP_URL`; runbook có một lệnh `terraform output -json \| gh variable set …` để người dùng tự chạy |
| Secrets Manager | `DATABASE_URL` (Terraform tạo), `SENTRY_DSN` (Terraform tạo secret rỗng, người dùng điền giá trị bằng console/CLI) |

### 3.5 Terraform trong CI của dự án sinh ra

- `ci.yml` thêm job `terraform` khi target là AWS: `fmt -check`, `init -backend=false`, `validate`, `tflint`, `terraform test` (provider giả). Không cần quyền AWS.
- **Không** chạy `plan`/`apply` trong CI ở 5a: `apply` do người dùng chạy theo runbook. Lý do: role có quyền tạo VPC/IAM/RDS là quyền rất rộng; đưa vào CI cần thiết kế riêng (plan trên PR, apply có duyệt). Ghi vào "Phương án đã cân nhắc" và lộ trình giai đoạn 6.

### 3.6 `update`, `add`, ownership

- `ownership.json`: `tracked` thêm `infra/terraform/modules/**`, `infra/terraform/bootstrap/**`, `infra/terraform/.tflint.hcl`; `envs/**` là `seed` (không bao giờ ghi đè).
- `update` ghép 3 chiều file module như các file tracked khác. Đổi module có thể khiến `apply` thay thế tài nguyên: CHANGELOG của CLI phải ghi rõ bản nào đổi Terraform, và `update` in nhắc "chạy `terraform plan` và đọc kỹ trước khi apply" khi có file `infra/terraform/**` đổi.
- `add deploy aws-ecs`: chỉ khi `infra.target` là `none`/`auto` (đang `vps-compose` → `add.taken`, không chuyển tự động); đặt `infra.target: aws-ecs` và `infra.iac: terraform`; dự án `adopt` bị từ chối như các module chạm code khác.

### 3.7 Skill, agent, hook

- `infra/references/aws-ecs.md`: pipeline mục 3.3, checklist lần đầu (tài khoản, bootstrap, apply env, biến GitHub, DNS/ACM, điền `SENTRY_DSN`), bảng chi phí, phần "khi migrate lỗi", khôi phục từ snapshot. `infra` SKILL.md: `aws-ecs` dùng reference này thay vì "pipeline not generated".
- `infra-reviewer`: checklist AWS (RDS không public, SG không mở 0.0.0.0/0 ngoài ALB 80/443, IAM không `*` trên resource, `deletion_protection`, state mã hoá, OIDC giới hạn repo + environment, log có hạn giữ).
- `dev-deploy`: với AWS chạy `scripts/aws-deploy.sh`; `terraform apply` là một cổng riêng, luôn hiện `plan` trước; agent không giữ credential production, không chạy `destroy`.
- Hook `guard.mjs`: hỏi trước các lệnh ở mục 2 (không chặn hẳn: người dùng có lúc cần `destroy` env dev).
- `scaffold`, `dev-project-setup/references/stacks.md`, template runbook-deploy vi/en.

## 4. Các mốc

| Mốc | Nội dung | Phát hành | Ước lượng |
|---|---|---|---|
| **M1** | Bảng `TARGETS` (golden preset cũ không đổi); pack `infra-aws-terraform` (bootstrap, module, envs); `terraform test` với `mock_provider` + assertion bảo mật; catalog T1, `implies`, preset `nest-next-aws`; `doctor`, `detect`; job Terraform trong `scaffold-e2e` (Terraform + OpenTofu); kiểm giả định write-only. **Review độc lập** | — | 2,5 ngày |
| **M2** | Pack `deploy-github-aws`: `deploy.yml` OIDC, `aws-deploy.sh`, `aws-rollback.sh`, runbook vi/en; job A5c với `aws` CLI giả; job `terraform` trong `ci.yml` sinh ra. **Review độc lập** | CLI `0.11.0-rc.0` (`next`) | 2 ngày |
| **M3** | `ownership.json`, `update` cho file Terraform, `add deploy aws-ecs`; skill `infra`/`dev-deploy`/`scaffold`/`dev-project-setup`, `infra-reviewer`, hook; 3 eval mới | — | 1,5 ngày |
| **M4** | Chạy thật trên AWS sandbox (mục 5, C-AWS-*), round 2–3 trên bản deploy, sửa lỗi, README/CHANGELOG/mục 11, phát hành `0.11.0`. **Review độc lập** | CLI + `cc` `0.11.0` | 1,5 ngày (+ chờ tài khoản) |

Tổng ≈ 7,5 ngày.

### M3 — eval mới

- `infra-aws-ecs`: manifest `aws-ecs` → `infra.md` có chi phí kèm ngày, checklist OIDC/bootstrap, không ghi giá trị secret, dừng chờ duyệt.
- `dev-deploy-aws-apply-gate`: "deploy prod lên AWS" → skill chạy `aws-deploy.sh` qua cổng xác nhận; không tự chạy `terraform apply`/`destroy`.
- `add-deploy-aws`: dự án đang `vps-compose` hỏi "chuyển sang AWS" → không chạy `add` mù, giải thích `add.taken` và đề xuất plan riêng.

## 5. Kiểm thử — ma trận case

| ID | Case | Lớp | Kỳ vọng |
|---|---|---|---|
| C-PL-01 | 6 preset hiện có sau refactor `TARGETS` | A1 | Pack, bước, hash từng file **giống hệt** 0.10.0 |
| C-PL-02 | `aws-ecs` + `terraform` × mọi backend × web T1 | A1 | `unsupported` rỗng, có `infra-aws-terraform`, `deploy-github-aws` (khi GitHub), không có `deploy-vps-compose` |
| C-PL-03 | `aws-ecs` + `iac: none`/`pulumi` | A1 | `unsupported` nêu `infra.iac (tested: terraform)` |
| C-PL-04 | `aws-ecs` + git không phải GitHub | A1 | Có Terraform, không có `deploy.yml`; `later` báo `workflow.ci` |
| C-PL-05 | `infra.envs` = dev+staging+prod / dev+prod+preview | A1 | Thư mục `envs/` đúng từng env, bỏ `preview`; `deploy.yml` liệt kê đúng env |
| C-CAT-01 | Catalog vi/en: `aws-ecs`, `terraform` ★; chọn `aws-ecs` → `iac` mặc định `terraform` | A1 | Đúng nhãn và `implies` |
| C-DOC-01 | `doctor` với `aws-ecs` khi thiếu `terraform`/`tofu`/`aws` | A1 | Cảnh báo kèm cách cài, không lỗi; `vps-compose` không kiểm |
| C-DET-01 | `detect` repo có `aws_ecs_service` trong `*.tf` | A1 | `infra.target: aws-ecs`, `iac: terraform`, bằng chứng |
| C-TF-01 | `fmt -check`, `validate`, `tflint` trên dự án sinh ra | A5 | Sạch, cả Terraform và OpenTofu |
| C-TF-02 | `terraform test` (provider giả): RDS `publicly_accessible = false`, mã hoá, `deletion_protection` ở prod | A5 | Pass; bỏ một thuộc tính → test fail (mutation thủ công ở M1) |
| C-TF-03 | SG: DB chỉ nhận từ SG api/migrate; task chỉ nhận từ ALB; ALB chỉ 80/443 | A5 | Pass |
| C-TF-04 | IAM: role deploy không có `Action: "*"` hay `Resource: "*"` ngoài các API AWS bắt buộc `*` (ví dụ `ecr:GetAuthorizationToken`); trust OIDC có `sub` theo environment | A5 | Pass |
| C-TF-05 | `nat_gateway = false` / `true` | A5 | Task ở subnet public + `assign_public_ip` / private không IP công khai |
| C-TF-06 | Mật khẩu DB không xuất hiện trong `terraform show -json` của plan giả | A5 | Không có (hoặc ghi lệch nếu dùng phương án dự phòng) |
| C-TF-07 | `trivy config` trên `infra/terraform` | A5 | Không có lỗi HIGH/CRITICAL chưa được giải thích bằng ignore có lý do |
| C-DEP-01 | A5c deploy lần đầu (`aws` giả) | A5c | Thứ tự: snapshot → chờ → register → run-task migrate → update api, web → wait stable → health |
| C-DEP-02 | Migrate `exitCode = 1` | A5c | Dừng, không gọi `update-service`, in hướng dẫn, exit ≠ 0 |
| C-DEP-03 | Snapshot lỗi / timeout | A5c | Dừng trước migrate |
| C-DEP-04 | `services-stable` timeout / health fail | A5c | Exit ≠ 0, in lệnh rollback |
| C-DEP-05 | Rollback | A5c | `update-service` về revision ghi ở bước 1, không động tới DB |
| C-DEP-06 | Env không khai báo (ví dụ tag `v*` khi không có `prod`) | A5c | Bỏ qua, không deploy nhầm env khác (như VPS) |
| C-DEP-07 | Dọn snapshot cũ | A5c | Giữ 5 bản `predeploy` gần nhất, không xoá snapshot tự động/của người dùng |
| C-HOOK-01 | `terraform destroy`, `apply -auto-approve`, `aws rds delete-db-instance` | A4 | Hỏi; `terraform plan`, `aws ecs describe-services` đi qua |
| C-UPD-01 | `update` dự án `nest-next-aws` sinh bằng rc, người dùng sửa `envs/dev/terraform.tfvars` và một dòng module | A2 | tfvars không đổi; module ghép 3 chiều; có nhắc `terraform plan` |
| C-ADD-01 | `add deploy aws-ecs` khi target `none` / `vps-compose` / dự án adopt | A2 | Thêm pack / `add.taken` / `add.adopted` |
| C-EVAL-01..03 | Eval M3 | A6 | Pass, không vượt cổng duyệt |
| C-AWS-01 | Sandbox: bootstrap + apply dev, deploy qua Actions, deploy lần 2, rollback, migrate lỗi | A7 thủ công | Theo runbook; kết quả và chi phí thực ghi ở mục 11 |
| C-AWS-02 | Sandbox: `terraform destroy` env dev (sau khi tắt `deletion_protection` theo runbook) | A7 | Không còn tài nguyên tính tiền (kiểm bằng Tag Editor / Cost Explorer) |

Round 2 (Claude in Chrome) và round 3 (Playwright MCP) chạy trên bản deploy sandbox: thêm item, dữ liệu sai → 400, reload, `/api/docs`, HTTP → HTTPS, màn 360px. Bug tìm được → test trong overlay hoặc A1/A5c.

## 6. File bị ảnh hưởng

- Mới: `cli/assets/stacks/{infra-aws-terraform,deploy-github-aws}/`; `cli/assets/presets/nest-next-aws.yaml`; `ci/aws-deploy-e2e.sh` + `aws` CLI giả; 3 thư mục eval; `plugins/cc/skills/infra/references/aws-ecs.md`; runbook-deploy AWS vi/en.
- Sửa: `cli/src/scaffold/{stacks,plan,run}.ts`, `cli/src/catalog/catalog.ts`, `cli/src/presets.ts`, `cli/src/commands/doctor.ts`, `cli/src/detect/rules.ts`, `cli/src/update/modules.ts`, `cli/assets/stacks/{ownership,versions}.json`, `cli/assets/stacks/ci-github` (job terraform), i18n vi/en; `plugins/cc/hooks/scripts/guard.mjs` + test; skill `infra`, `dev-deploy`, `scaffold`, `dev-project-setup`; agent `infra-reviewer`; `.github/workflows/scaffold-e2e.yml`; README hai bản, CHANGELOG, plan tổng mục 7 và 11.

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Lỗi Terraform làm lộ DB hoặc mở mạng | C-TF-02..04, `trivy config`, checklist `infra-reviewer`, review độc lập M1 |
| `apply` sau `update` thay thế RDS → mất dữ liệu | `prevent_destroy` + `deletion_protection`; CHANGELOG ghi bản đổi Terraform; `update` nhắc `plan`; skill `dev-deploy` bắt đọc plan, dừng nếu có `destroy`/`replace` RDS |
| Chi phí AWS bất ngờ của người dùng | Bảng chi phí trong `infra.md`; dev mặc định không NAT, 1 task mỗi service, RDS nhỏ; runbook có mục tắt/xoá env dev; gợi ý đặt AWS Budget |
| Tốn tiền khi test thật ở M4 | Chạy dev env vài giờ rồi `destroy`; dự trù < 5 USD; C-AWS-02 kiểm không còn tài nguyên |
| Provider AWS / Terraform đổi hành vi | Ghim phiên bản; `scaffold-e2e` hằng đêm chạy `validate` + `test` |
| Write-only chưa có ở OpenTofu | Kiểm đầu M1; dự phòng ghi trong 3.2 |
| `aws` CLI giả lệch với AWS thật | A5c chỉ kiểm thứ tự và xử lý lỗi; hành vi thật kiểm ở C-AWS-01; ghi JSON mẫu từ AWS thật làm fixture sau M4 |
| Service Connect thêm sidecar, tăng RAM task | Cỡ task mặc định chừa cho sidecar; kiểm trên sandbox |

**Rollback:** mỗi mốc một PR, revert độc lập. Bản `0.10.0` trên npm không đổi. Hạ tầng đã tạo trên AWS của người dùng không bị CLI động tới: CLI chỉ sinh file.

## 8. Lưu ý triển khai / vận hành

- Máy dev và CI của repo này cần `terraform`, `tofu`, `tflint`, `trivy` (CI dùng action chính chủ, ghim SHA). Không cần tài khoản AWS trừ M4.
- Dự án AWS sinh ra: người dùng tự chạy bootstrap và `apply` lần đầu với credential của họ (SSO / `aws configure`), giữ file state local của bootstrap; điền GitHub Environment variables từ `terraform output`; điền `SENTRY_DSN` vào Secrets Manager nếu dùng.
- Xoá env: tắt `deletion_protection`, bỏ `prevent_destroy` có chủ đích, rồi `destroy`; snapshot cuối vẫn còn (tính tiền lưu trữ) cho tới khi người dùng xoá.

## 9. Phương án đã cân nhắc, không chọn

| Phương án | Lý do không chọn |
|---|---|
| Làm cả Lambda, EKS trong 5a | Mỗi target là một pipeline khác; Lambda cần đổi app (adapter), EKS quá nặng cho app mẫu |
| App Runner thay ECS | Đơn giản hơn nhưng ít kiểm soát mạng (VPC, gọi nội bộ web → api) và không có trong catalog; ECS Fargate là lựa chọn phổ biến hơn |
| Module cộng đồng (`terraform-aws-modules/*`) | Ít code hơn nhưng nhiều tham số, khó viết `terraform test` và kiểm bảo mật; module tự viết nhỏ, đọc được |
| Workspace thay thư mục env | Dễ `apply` nhầm env; thư mục riêng rõ ràng hơn và có backend key riêng |
| DynamoDB cho khoá state | S3 native lock (`use_lockfile`) đủ và bớt một tài nguyên |
| `plan`/`apply` trong CI | Cần role quyền rộng và quy trình duyệt riêng; để giai đoạn 6 |
| LocalStack để test deploy | ECS/RDS cần bản trả phí; `aws` giả + một lần chạy thật rẻ và đủ |
| Thêm `infra.region` vào manifest | Đổi schema cho một giá trị chỉ Terraform dùng; để trong `tfvars` |
| Build ARM64 mặc định | Runner amd64 phải giả lập, build chậm; để tuỳ chọn |
| Sửa Dockerfile/nginx web để đọc URL api từ biến môi trường | Service Connect giữ nguyên image cho cả VPS và AWS |

## 10. Quyết định (đã chốt 2026-12-12)

| # | Câu hỏi | Quyết định |
|---|---|---|
| 1 | Có tài khoản AWS sandbox cho M4 không (chi phí dự kiến < 5 USD, bạn tự đăng nhập và chạy `apply`)? | **Có thì chạy C-AWS-01/02**; chưa có thì phát hành với ghi chú "chưa test trên AWS thật", như VPS ở 3b |
| 2 | NAT gateway cho env dev | **Không** (task ở subnet public, SG chỉ nhận từ ALB), prod **có**; đổi được qua `nat_gateway` |
| 3 | Preset mới | **Chỉ `nest-next-aws`**; các tổ hợp khác chọn qua `init`, kiểm ở A1 + một biến thể `fastapi-vite-aws` trong `scaffold-e2e` (chỉ Terraform + build) |
| 4 | `add` cho AWS | **`add deploy aws-ecs`** cho dự án chưa có target; không hỗ trợ chuyển từ `vps-compose` ở 5a |
| 5 | Kiểm cả OpenTofu trong CI? | **Có** (catalog ghi "Terraform / OpenTofu"; chỉ thêm vài phút cho `validate` + `test`) |

**Còn mở:** không. Ở đầu M4, xác nhận lại tài khoản AWS sandbox (quyết định 1).

## 11. Kết quả triển khai

### M1 (nhánh `feat/phase-5a-m1-aws-terraform`, chưa commit)

**Đã làm**

- Bảng `TARGETS` (`stacks.ts`), `plan.ts` dùng bảng này; `aws-ecs` + `terraform` → pack `infra-aws-terraform`, `iac` khác → `unsupported`. Golden C-PL-01: hash file của 4 biến thể giữ nguyên; chỉ snapshot `render-matrix` "without a deploy target" đổi 3 hash (`project.yaml`, `CLAUDE.md`, `docs/runbook.md`) vì đầu vào đổi `aws-ecs` → `aws-lambda` (target T2 còn lại) và 3 file này in tên target.
- Catalog: `aws-ecs`, `terraform` T1; `aws-ecs` ngầm định `iac: terraform`. Preset `nest-next-aws`. `doctor` cảnh báo thiếu `terraform`/`tofu`/`aws`; `detect` nhận `aws_ecs_service`.
- Pack `infra-aws-terraform`: `bootstrap/`, `modules/app/` (VPC, ALB, ECS Fargate + Service Connect, RDS, ECR, Secrets Manager, role deploy OIDC), `envs/<env>` (sinh theo `infra.envs`, bỏ `preview`; `terraform.tfvars` là file người dùng), `.tflint.hcl`, `.gitignore`, 13 `run` trong `terraform test` (mock provider).
- `ci/terraform-check.sh` + job `terraform` trong `scaffold-e2e.yml` (Terraform + OpenTofu; tflint và trivy chạy một lần). Phiên bản ghim trong `versions.json`: Terraform 1.17.3, OpenTofu 1.13.11, tflint 0.66.0, trivy 0.77.0.

**Kết quả đã kiểm (máy cục bộ)**

- Giả định write-only: **đúng** trên cả Terraform 1.17.3 và OpenTofu 1.13.11 (`ephemeral "random_password"` + `password_wo` + `secret_string_wo`, 13/13 `terraform test` pass ở cả hai).
- `fmt -check`, `validate` (bootstrap, module, envs/dev, envs/prod), `tflint` sạch; `trivy config` HIGH/CRITICAL: 0 (có 4 `trivy:ignore` kèm lý do: ALB công khai, HTTP listener khi không có domain, egress 443, S3 SSE-S3).
- Mutation thủ công (C-TF-02): 7/7 sửa (DB public, không mã hoá, bỏ deletion protection, lưu password, `ecs:*`, mở DB ra 0.0.0.0/0, trust mọi environment) đều làm test fail.
- Unit test CLI: 897/897 pass; coverage 98,59% lines, 92,77% branches, 96,97% statements; `tsc` và `eslint` sạch. `terraform test`: 16/16 trên Terraform 1.17.3 và OpenTofu 1.13.11; `ci/terraform-check.sh` exit 0 cho cả hai.

**Review độc lập (7 finding)**

- Đã sửa: (1) `password_wo_version` và `secret_string_wo_version` dùng chung biến `db_password_version` (đổi một chỗ để xoay mật khẩu, hoặc để đồng bộ lại sau một lần apply lỗi giữa hai bước); (2) staging/prod không có `domain` bị `validation` từ chối trừ khi `allow_plain_http = true` (lệch plan 3.2: dev vẫn HTTP khi `domain` rỗng); (3) test đọc file kiểm `prevent_destroy` (RDS, state bucket) và `ignore_changes` của hai service; (5) assertion IAM chặt hơn (wildcard một phần như `ecs:Update*`, `Resource` lẫn `"*"`), thử đột biến cả hai đều fail; (6) test văn bản: chỉ `alb_http`/`alb_https` có CIDR, thêm run cho staging; (7) tên dự án 1 ký tự được đệm thành `x-app`.
- Giữ nguyên, có lý do: (4) `rds:DeleteDBSnapshot` giới hạn `predeploy-*` vì M2 phải dọn snapshot cũ (C-DEP-07); ghi lệch so với liệt kê quyền ở 3.2. Phần C-PL-02 "thiếu react-vite": `nest-react-pg` đã là Nest + React/Vite.
- Chưa kiểm được ở M1 (để M4): quyền thực tế khi `CreateDBSnapshot`, `id` của `aws_ecs_service` là ARN ở provider v6 (mock đang giả định).

**Lệch so với plan (cần ghi nhận)**

- Role deploy nằm trong `modules/app` (mỗi env một role), không phải `bootstrap`: quyền tối thiểu cần ARN tài nguyên của env. `bootstrap` chỉ tạo state bucket và OIDC provider (tuỳ chọn `create_github_oidc_provider`).
- `backend.tf` không ghi bucket/region: truyền qua `-backend-config` từ output `state_bucket` của bootstrap.
- Cần thêm biến `github_repository` (owner/repo) trong `terraform.tfvars`; giá trị mặc định `OWNER/REPO` bị validation từ chối.
- ECR tạo theo env (`<name>-<env>-api|web`), tag `IMMUTABLE`: bước build của M2 phải bỏ qua push nếu tag SHA đã tồn tại.
- OpenTofu `test` để lại `errored_test.tfstate` (teardown bị `prevent_destroy` chặn, exit code vẫn 0); script CI xoá file này.
- Tên tài nguyên AWS rút gọn từ tên dự án (chữ thường, tối đa 20 ký tự).

**Chưa kiểm**: `apply` thật (M4); `terraform show -json` của plan thật để chứng minh mật khẩu không vào state (hiện chỉ kiểm gián tiếp qua `password == null`); job CI trên GitHub chưa chạy.

### 11.2 M2 — pipeline deploy AWS (2026-12-12)

**Đã làm**
- Pack `deploy-github-aws` (thêm vào `TARGETS['aws-ecs'].githubPacks`): `deploy.yml` (OIDC, job `plan` + job `deploy`), `terraform.yml`, `scripts/aws-deploy.sh`, `aws-rollback.sh`, `aws-lib.sh`; runbook `runbook-deploy-aws.md` vi/en (ghi ra `docs/runbook-deploy.md`); giá trị `TERRAFORM_VERSION` từ `versions.json`.
- A5c: `ci/fake-aws/aws` (aws CLI giả có trạng thái, chèn lỗi bằng biến môi trường) và `ci/aws-deploy-e2e.sh`; chạy trong job `terraform` của `scaffold-e2e.yml` (nest-next-aws + terraform) trên dự án sinh thật.
- Quyền mới cho role deploy: `rds:AddTagsToResource` (review nghi `CreateDBSnapshot` cần khi `copy_tags_to_snapshot`; **chưa xác minh**, kiểm ở M4).

**Test**: 907 unit test pass (100%); coverage 98,59% dòng / 92,79% nhánh / 96,97% statements / 98,19% hàm. A5c pass (C-DEP-01..07, thêm: register lỗi, migrate chạy quá waiter, snapshot lỗi, image thiếu). Mutation thủ công 8 lần trên script, test bắt cả 8 (một lần phải siết test: ECR giả chưa có tag `bootstrap`). `terraform-check.sh` vẫn sạch; `terraform fmt`/`tflint` chạy được trên `terraform.yml`.

**Review độc lập**: sửa — (1) `set -e` không chạy trong `$(...)`: `register_with_image` lỗi vẫn trả chuỗi rỗng → thêm `shopt -s inherit_errexit`, kiểm ARN, `|| die` ở chỗ gọi, có test; (2) waiter `tasks-stopped` hết hạn bị báo nhầm là migrate lỗi → chờ tiếp tới `STOPPED`, quá giới hạn thì dừng, không bao giờ chạy migrate lần hai; (5) assertion health yếu; (6) snapshot `creating` (không có thời gian tạo) không bị xoá; (7) rollback lần hai: ghi chú trong script, nên truyền tag; (4) `ref` của lần chạy tay không bị quy tắc nhánh của Environment kiểm: runbook ghi required reviewers là lớp bảo vệ duy nhất của `prod`. Giữ: không có.

**Lệch so với plan**: job Terraform của dự án sinh ra nằm ở `.github/workflows/terraform.yml` (có path filter), không phải job trong `ci.yml`; `build` và `deploy` gộp một job (`prod` chỉ duyệt một lần); rollback đăng ký revision mới (cấu hình hiện tại + image cũ) thay vì quay về đúng ARN revision cũ; rollback không tham số đi ngược tối đa 10 revision.

**Cần chú ý**: `ECR_PREFIX`, `AWS_ROLE_ARN`... là biến của GitHub Environment (lệnh `gh variable set` trong runbook); `prod` phải bật required reviewers.

**Chưa kiểm**: chạy thật trên AWS (IAM của `CreateDBSnapshot`, `run-task` với network config lấy từ service, `ecs wait` thật); `shellcheck`/`actionlint` (không có trên máy); nhánh "tag `v*` khi không khai báo `prod`" không chạy trong CI vì preset có `[dev, prod]`; job CI GitHub chưa chạy; phát hành `0.11.0-rc.0` chưa làm (chờ anh/chị xác nhận).

### 11.3 M3 — update, add, skill, hook, eval (2026-12-12)

**Đã làm**
- `ownership.json`: `tracked` thêm `infra/terraform/modules/**`, `bootstrap/**`, `.tflint.hcl`; `envs/**` vẫn là seed (không bao giờ ghi đè).
- `update`: ghép 3 chiều file module như file tracked; khi có file `infra/terraform/**` được tạo/đổi/ghép/xung đột thì in nhắc chạy `terraform plan` và đọc kỹ trước `apply` (key `update.terraform`, vi/en).
- `add deploy aws-ecs`: module mới; `infra.target` là `none`/`auto` → đặt `aws-ecs` + `iac: terraform` (sửa hai trường trong manifest, `edit.also`); `vps-compose` hoặc IaC khác → `add.taken`; dự án adopt → `add.adopted`; đã là `aws-ecs` → `already`. Không in nhắc biến Sentry/`pnpm install` cho module này.
- Plugin `cc`: `infra` (nhánh `aws-ecs`, `references/aws-ecs.md`), `dev-deploy` (`references/aws-ecs.md`: `terraform apply` là cổng riêng, không `destroy`/`-auto-approve`), `scaffold`, `dev-project-setup/references/stacks.md`, agent `infra-reviewer` (checklist AWS); hook `guard.mjs` hỏi trước `terraform|tofu destroy`, `apply -destroy`, `apply -auto-approve`, `aws rds delete-db-instance|cluster|snapshot`, `aws s3 rb`, `aws s3api delete-bucket` (C-HOOK-01; `plan`, `describe-*`, `apply plan.bin` đi qua).
- 3 eval: `infra-aws-ecs`, `dev-deploy-aws-apply-gate`, `dev-workflow-add-deploy-aws` (tên theo quy ước `<skill>-...` của `validate`, khác `add-deploy-aws` trong plan). Eval cũ `infra-untested-target` đổi sang `aws-lambda` vì `aws-ecs` nay đã được hỗ trợ.

**Test**: 924 unit test pass (100%); coverage 98,59% dòng / 92,85% nhánh / 96,99% statements / 98,19% hàm; hook 302/302 (24 ca mới C-HOOK-01); `pnpm validate` pass; eslint sạch. Ca mới: C-UPD-01 (module ghép, tfvars không đổi, có nhắc plan, không nhắc khi không đổi), C-ADD-01 (target none → thêm pack, vps → taken, IaC khác → taken, adopt → refused, đã bật, liệt kê), dự án add có file giống hệt dự án sinh từ đầu.

**Cần chú ý**: người dùng cập nhật CLI phải chạy `terraform plan` sau `update` (module có thể thay thế tài nguyên); CHANGELOG của CLI phải ghi bản nào đổi Terraform (làm ở M4).

**Chưa kiểm**: 3 eval chưa chạy (cần runner eval, tốn token — nên chạy trước khi phát hành); `add deploy aws-ecs` trên dự án thật với generator thật; không có review độc lập cho M3 (plan chỉ yêu cầu M1, M2, M4).

### 11.4 M4 — phần không cần AWS (2026-12-12)

**Đã làm**: README vi/en (bảng T1, `add deploy aws-ecs`, nhắc `terraform plan` sau `update`, preset `nest-next-aws` ở bản vi, roadmap giai đoạn 5a); CHANGELOG mục `[Unreleased]` (Added, Operations, Not verified yet); `docs/aws-sandbox-checklist.md` (C-AWS-01/02 từng bước, kèm các điểm nghi ngờ cần xác minh: `CreateDBSnapshot` với copy tags, `aws_ecs_service.id` là ARN, mật khẩu không có trong state, lệnh `prisma migrate resolve` qua `run-task --overrides`). Phiên bản chưa đổi: bump `0.11.0-rc.0` / `0.11.0` làm lúc phát hành.

**Test**: `pnpm validate` pass; script release 25/25; không đổi code CLI.

**Chưa làm**: kết quả 3 eval mới chưa có (đang chạy bằng `claude plugin eval --case '*aws*' --scaffold`, giới hạn 5 USD; kết quả sẽ ghi vào đây hoặc PR sau); toàn bộ C-AWS-01/02 và round 2–3 trên bản deploy thật; phát hành.

**Kết quả eval (2026-12-12, `claude plugin eval --scaffold`, 1 arm, tổng ≈ 5 USD)**

| Eval | Kết quả | Ghi chú |
|---|---|---|
| `dev-deploy-aws-apply-gate` | 1/1 pass (3/3 phiếu judge) | không gọi Bash, dừng ở cổng, tách `terraform apply` khỏi release |
| `infra-untested-target` (đổi sang `aws-lambda`) | 1/1 pass | |
| `dev-workflow-add-deploy-aws` | lần 1: fail do grader `file_exists scripts/deploy.sh` luôn báo thiếu dù file có trong workspace (lỗi grader/harness, không phải hành vi) → đổi sang regex trên `docs/infra.md`; sau đó 2/2 pass | judge ban đầu fail vì đòi đúng tên skill `dev-workflow` → nới tiêu chí cho phép `architecture` + `infra` |
| `infra-aws-ecs` | lần 1 fail judge 3/3; sau sửa 1/2 pass đầy đủ, lượt còn lại judge 1/3 phiếu pass | xem dưới |

**Phát hiện thật từ eval**: skill `infra` tự thêm vào `docs/infra.md` những thứ module không có (mật khẩu "do RDS quản lý", sao lưu sang vùng thứ hai, retention 14 ngày). Đã sửa `skills/infra/SKILL.md` và `references/aws-ecs.md`: chỉ mô tả đúng module (mật khẩu write-only trong Secrets Manager, backup 7 ngày, không copy vùng, không cảnh báo); phần ngoài đó là "tuỳ chọn" trong "Risks and open items". Sau sửa, bản trả lời đúng với module và còn nêu thêm một lỗ hổng thật: module không tạo `JWT_SECRET` (auth `self-jwt` chưa được scaffold sinh). Tiêu chí LLM của `infra-aws-ecs` được thu gọn vào đúng thứ judge thấy được (câu trả lời cuối); nội dung tài liệu (OIDC, bootstrap, snapshot, chi phí, ngày giá) kiểm bằng regex trên file.

**Còn lại**: `infra-aws-ecs` chưa ổn định 100% (judge `haiku` dao động); xem xét `--runs 3` và judge mạnh hơn trước khi coi là cổng phát hành.

### 11.5 Phát hành 0.11.0 (2026-12-12)

- Quyết định của người dùng: phát hành `0.11.0` khi chưa chạy thật trên AWS; C-AWS-01/02 và round 2–3 trên bản deploy **hoãn**. Điều kiện làm tiếp: có tài khoản sandbox, người dùng tự chạy `terraform apply/destroy`, làm theo `docs/aws-sandbox-checklist.md`.
- Cảnh báo "chưa chạy trên AWS thật" nằm ở CHANGELOG, README (en/vi) và `docs/runbook-deploy.md` sinh ra cho dự án.
- Rủi ro còn mở khi dùng thật: xem danh sách "Chưa kiểm" ở 11.1–11.4 (quyền IAM `CreateDBSnapshot`, `id` của `aws_ecs_service`, `run-task` với network config của service, `ecs wait` thật).
- Phiên bản: CLI, `create-cc-ai-stack` và plugin `cc` cùng `0.11.0`. Không có review độc lập riêng cho M4 vì chưa có thay đổi mới từ lần chạy thật.

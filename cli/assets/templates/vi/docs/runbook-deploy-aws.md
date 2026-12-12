# Runbook deploy: {{name}}

Sinh cho `infra.target: aws-ecs` (ECS Fargate, RDS PostgreSQL, Terraform). Môi trường, secret và người duyệt của dự án nằm ở `docs/infra.md`; phần chung trong `docs/runbook.md` vẫn áp dụng.

> **Chưa chạy trên tài khoản AWS thật.** Terraform và các script mới được kiểm tra không cần AWS (`validate`, `terraform test`, `aws` CLI giả). Hãy chạy `terraform apply` đầu tiên trên tài khoản sandbox và đọc kỹ từng plan; báo lại nếu có gì lỗi.

Hai việc tách biệt, có chủ ý:

- **Hạ tầng** (`infra/terraform`): người chạy `terraform apply` sau khi đọc plan. CI không bao giờ apply.
- **Bản phát hành** (`scripts/aws-deploy.sh`): GitHub Actions (`.github/workflows/deploy.yml`) chạy script bằng OIDC, không lưu access key; làm tay thì chạy cùng script đó. Task definition của service thuộc về script này nên `terraform apply` về sau không kéo service về image cũ.

Cần: tài khoản AWS, `terraform` (>= 1.11) hoặc `tofu`, `aws` CLI v2, `jq`, `gh`. Chi phí nằm ở `docs/infra.md`; khoảng 45-55 USD/tháng cho `dev`, `prod` cao hơn khi có NAT gateway.

## Lần đầu

1. **Bootstrap** (một lần cho mỗi tài khoản AWS, bằng credential của bạn): `cd infra/terraform/bootstrap && terraform init && terraform apply`. Nó tạo bucket state và GitHub OIDC provider (đặt `create_github_oidc_provider=false` nếu tài khoản đã có). **Giữ file `terraform.tfstate` của thư mục này**: đó là bản ghi duy nhất của các tài nguyên đó.
2. **Từng môi trường** (`dev`, rồi `prod`): sửa `infra/terraform/envs/<env>/terraform.tfvars` (tối thiểu `github_repository` dạng `owner/repo`; `domain` và `hosted_zone_id` nếu cần HTTPS). Sau đó:
   ```
   cd infra/terraform/envs/<env>
   terraform init -backend-config="bucket=<output state_bucket của bootstrap>" -backend-config="region=<region>"
   terraform plan      # đọc kỹ
   terraform apply
   ```
   Các service khởi tạo với 0 task; lần deploy đầu tiên mới bật chúng.
3. **Biến GitHub**, cho từng environment (nguồn là output của apply):
   `terraform output -json github_variables | jq -r 'to_entries[] | "\(.key)=\(.value)"' | gh variable set --env <env> -f -`
   Với `prod`, bật **required reviewers** ở Settings, Environments: đó là lớp bảo vệ duy nhất của `prod`, vì quy tắc nhánh của environment kiểm tra nhánh khởi chạy, không kiểm tra input `ref` của lần chạy tay. Có Sentry thì DSN phía trình duyệt (`NEXT_PUBLIC_SENTRY_DSN` hoặc `VITE_SENTRY_DSN`) là variable của repository: nó được build vào image web.
4. **Sentry** (nếu bật): điền DSN vào secret `<name>/<env>/sentry-dsn` trong Secrets Manager trước lần deploy đầu.
5. **HTTPS**: khi có `domain`, apply chờ chứng chỉ ACM, được xác thực qua hosted zone. Không có domain thì app trả lời HTTP trên DNS của load balancer (output `app_url`); chỉ `dev` được làm vậy, trừ khi đặt `allow_plain_http = true`.

## Deploy

- Tự động: push lên `main` deploy `dev`; tag `v*` deploy `prod` sau khi được duyệt.
- Chạy tay: Actions, `deploy`, "Run workflow", chọn môi trường.
- Làm tay: có credential của môi trường và đã export các biến của nó, chạy `bash scripts/aws-deploy.sh <env> <image-tag>`. Image phải có sẵn trong ECR.

Script: kiểm tra image, **chụp snapshot RDS** (`<name>-<env>-predeploy-<tag>`) và chờ xong, đăng ký task definition mới (chỉ đổi image), **chạy migration trong một task riêng** và dừng nếu lỗi, cập nhật `api` rồi `web`, chờ ổn định, kiểm tra `/api/health` và trang chủ. Giữ 5 snapshot `predeploy` mới nhất, không bao giờ xoá snapshot tự động hay snapshot của bạn.

## Kiểm tra sau deploy

- `aws ecs describe-services --cluster <ECS_CLUSTER> --services api web --query 'services[].[serviceName,runningCount,desiredCount]'`
- `curl -fsS <APP_URL>/api/health` trả `ok`; mở trang chủ.
- Log: `aws logs tail /ecs/<NAME_PREFIX>/api --follow`.

## Rollback

`bash scripts/aws-rollback.sh <env> [image-tag]` đưa `api` và `web` về image trước (hoặc tag bạn chỉ định). **Không bao giờ động tới database.** Nếu migration cuối không tương thích với image cũ, phải khôi phục cả dữ liệu (bên dưới) và quyết định cùng team trước. Circuit breaker của ECS tự rollback một service khi task mới không bao giờ khoẻ; khi đó deploy báo lỗi.

## Khi migration lỗi

Deploy dừng trước khi service đổi, nên bản cũ vẫn chạy. Lỗi và các dòng log cuối được in ra; log đầy đủ: `aws logs tail /ecs/<NAME_PREFIX>/migrate`.

- Prisma (NestJS): mọi lần deploy sau bị từ chối (lỗi `P3009`) cho tới khi xử lý xong. Hoàn tác tay những gì migration đã đổi, rồi đánh dấu rolled back bằng một task riêng của family `migrate` với lệnh `node_modules/.bin/prisma migrate resolve --rolled-back <tên-migration>` (`aws ecs run-task --overrides` trên container `migrate`), hoặc từ máy kết nối được tới database.
- Alembic (FastAPI): migration chạy trong transaction và được hoàn tác. Sửa rồi deploy lại. Ngoại lệ là câu lệnh không chạy được trong transaction (như `CREATE INDEX CONCURRENTLY`): kiểm tra tay.
- Flyway (Spring Boot): trên PostgreSQL migration chạy trong transaction nên được hoàn tác và không ghi nhận gì, không cần `repair`. Sửa file rồi deploy lại. Ngoại lệ là câu lệnh không chạy được trong transaction (như `CREATE INDEX CONCURRENTLY`): kiểm tra tay. Không sửa migration đã áp dụng (checksum lệch và các lần deploy sau bị từ chối): thêm file `V<n>__ten.sql` mới.
{{#if goose}}- goose (Gin): trên PostgreSQL mỗi migration chạy trong transaction nên được hoàn tác và không ghi nhận gì vào `goose_db_version`, không cần sửa bảng đó. Sửa file rồi deploy lại. Câu lệnh không chạy được trong transaction (như `CREATE INDEX CONCURRENTLY`) cần `-- +goose NO TRANSACTION` và là ngoại lệ: kiểm tra tay. goose không so nội dung migration đã áp dụng nên không được sửa nó: thêm file `<số>_ten.sql` mới (số kế tiếp, năm chữ số). Migration chỉ đi tới, không có `Down`.
{{/if}}
## Backup và khôi phục

- Mỗi lần deploy chụp snapshot database trước. RDS cũng giữ backup tự động (7 ngày).
- Khôi phục **thay thế dữ liệu**: chỉ làm sau khi xác nhận với chủ sở hữu. Snapshot được khôi phục thành instance **mới** (`aws rds restore-db-instance-from-db-snapshot`), rồi trỏ môi trường sang đó; không khôi phục đè lên instance đang chạy. Thử với instance tạm trước khi cần, và ghi ngày vào `docs/infra.md`.
- Không chạy `terraform destroy` trên `staging` hay `prod`: database có `deletion_protection` và `prevent_destroy` có chủ ý. Với `dev`, tắt `deletion_protection` trong `terraform.tfvars`, apply, rồi mới destroy.

## Thay đổi hạ tầng

- Luôn đọc `terraform plan`. Đổi module có thể **thay thế** tài nguyên (database, load balancer): tìm `-/+` và `must be replaced`.
- Mật khẩu database không nằm trong state của Terraform (thuộc tính write-only). Muốn đổi, tăng `db_password_version` trong `terraform.tfvars` rồi apply; service đọc `DATABASE_URL` mới ở lần khởi động tiếp theo.
- `cc-ai-stack update` ghi lại `infra/terraform/modules` và `bootstrap`, không bao giờ ghi `envs/`. Chạy `terraform plan` sau đó.

## Biến và secret (chỉ ghi tên)

Biến của GitHub Environment: `AWS_REGION`, `AWS_ROLE_ARN`, `ECS_CLUSTER`, `ECR_PREFIX`, `DB_INSTANCE_ID`, `APP_URL`, `DESIRED_COUNT`, `NAME_PREFIX`. Secrets Manager: `<name>/<env>/database-url` (Terraform tạo), `<name>/<env>/sentry-dsn`. Không lưu AWS key trong GitHub.

# Checklist chạy thật trên AWS sandbox (phase 5a, M4)

Liên quan: `docs/plan-phase-5a.md` mục 5 (C-AWS-01, C-AWS-02). Người chạy `terraform apply`/`destroy` là **bạn**; Claude đọc kết quả và sửa lỗi, không giữ credential.

## Trước khi bắt đầu

- [ ] Tài khoản AWS dùng riêng cho thử nghiệm, có budget alert (ví dụ 20 USD).
- [ ] Người dùng/SSO có quyền tạo VPC, IAM, RDS, ECS, ECR, ALB, Secrets Manager, S3, CloudWatch Logs. Không dùng root.
- [ ] `terraform` >= 1.11 (hoặc `tofu`), `aws` v2, `jq`, `gh`; `aws sts get-caller-identity` đúng tài khoản sandbox.
- [ ] Repo GitHub thử nghiệm (tạo bằng `cc-ai-stack init demo --preset nest-next-aws` rồi `scaffold`), Environment `dev` và `prod` (prod bật required reviewers).
- [ ] Chi phí dự kiến: `dev` ≈ 45–55 USD/tháng nếu để chạy, tính theo giờ; làm xong là `destroy`.

## C-AWS-01 — dựng và deploy

1. [ ] `infra/terraform/bootstrap`: `terraform init && terraform apply` (đọc plan). Ghi `state_bucket`. Nếu tài khoản đã có OIDC provider: `create_github_oidc_provider=false`.
2. [ ] `envs/dev/terraform.tfvars`: sửa `github_repository`. `terraform init -backend-config=bucket=... -backend-config=region=...`, `plan`, `apply`. **Ghi lại: lỗi, thời gian apply, resource bị thay thế.**
3. [ ] Xác minh còn nghi ngờ (mục "Chưa kiểm"):
   - [ ] `terraform show -json` / `terraform state pull | grep -i password` không thấy mật khẩu DB (write-only).
   - [ ] `aws_ecs_service.id` là ARN (role deploy dùng nó làm `Resource`).
4. [ ] `terraform output -json github_variables | jq -r 'to_entries[] | "\(.key)=\(.value)"' | gh variable set --env dev -f -`.
5. [ ] Deploy lần 1: push `main` hoặc `gh workflow run deploy.yml -f environment=dev`. Kiểm tra theo thứ tự: build/push ECR → snapshot RDS (**xác minh `CreateDBSnapshot` không bị `AccessDenied` do copy tags; nếu có, thêm `rds:AddTagsToResource` đúng resource**) → run-task migrate → services stable → health.
6. [ ] `curl APP_URL/api/health`; mở trang chủ; round 2–3: thêm item, dữ liệu sai → 400, reload, `/api/docs`, màn 360px.
7. [ ] Deploy lần 2 (commit nhỏ): image tag mới, snapshot mới, không downtime (`deployment_minimum_healthy_percent = 100`).
8. [ ] Rollback: `bash scripts/aws-rollback.sh dev` → image về bản trước, DB không đổi.
9. [ ] Migrate lỗi: commit một migration cố ý hỏng → deploy dừng, service cũ vẫn chạy, log migrate in ra, exit ≠ 0. Dọn migration hỏng (Prisma: `migrate resolve`, kiểm lệnh trong runbook có chạy được qua `run-task --overrides`).
10. [ ] Circuit breaker: đẩy image không khởi động được → deploy báo lỗi, service về bản cũ.
11. [ ] `prod` (tuỳ chọn, tốn thêm NAT ≈ 33 USD/tháng): `domain` rỗng bị từ chối nếu không `allow_plain_http`; thử một lần rồi destroy.

## C-AWS-02 — dọn

1. [ ] `deletion_protection = false` trong `envs/dev/terraform.tfvars` (theo runbook), `apply`.
2. [ ] Xoá image ECR/snapshot nếu `destroy` yêu cầu; `terraform destroy` env dev; (prod nếu đã dựng).
3. [ ] Bootstrap: giữ hoặc xoá bucket state có chủ ý (`prevent_destroy`).
4. [ ] Tag Editor / Cost Explorer: không còn tài nguyên tính tiền (ALB, NAT, RDS, ECS, ECR, secret, log group).

## Ghi lại để đưa vào plan mục 11

Lỗi gặp và cách sửa; chi phí thực tế theo giờ; thời gian apply/deploy; thay đổi cần làm trong module/script/runbook (mỗi cái kèm test lưu trong repo: unit, `terraform test` hoặc A5c).

# Runbook deploy: {{name}}

Sinh cho `infra.target: vps-compose`. Môi trường, secret và người duyệt của dự án nằm ở `docs/infra.md`; phần chung trong `docs/runbook.md` vẫn áp dụng.

Chỉ có một đường deploy: `scripts/deploy.sh` chạy **trên server**. GitHub Actions (`.github/workflows/deploy.yml`) gọi nó qua ssh; làm tay thì chạy cùng script đó. Yêu cầu trên server: Ubuntu LTS, Docker >= 24 có compose plugin, `curl`, `flock`, x86_64. Mở cổng 80 và 443 (TCP, và 443 UDP) trên firewall của máy và của nhà cung cấp cloud; nếu không, khi có `DOMAIN` sẽ không cấp được chứng chỉ.

## Lần đầu (một lần cho mỗi server)

1. Tạo user deploy, thêm vào nhóm `docker` (gần như quyền root: chỉ dùng khoá riêng cho server này) và thêm public key ssh.
2. Tạo thư mục (`DEPLOY_PATH`) và `.env` từ `.env.prod.example`. Đặt `POSTGRES_PASSWORD`. Để `DOMAIN` trống tới khi DNS đã trỏ về server, rồi mới điền.
3. Nếu image private: `docker login ghcr.io` trên server bằng token có quyền `read:packages`.
4. Trên GitHub, cho từng environment (`dev`, `prod`): secret `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS` (`ssh-keyscan -t ed25519 <host>`; thêm `-p <cổng>` khi ssh không dùng cổng 22), variable `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH`, tuỳ chọn `DEPLOY_PORT`. Với `prod`, bật **required reviewers**.

Mỗi môi trường cần server riêng: reverse proxy chiếm cổng 80/443 nên một server chỉ chạy một stack. Docker Compose đặt tên project, container và volume database theo **thư mục cuối** của `DEPLOY_PATH`. Hai app hoặc môi trường từng dùng chung server phải khác nhau ở thư mục đó (`/srv/app-dev` và `/srv/app-prod`, không phải `/srv/dev/app` và `/srv/prod/app`), nếu không sẽ dùng chung một database. Đừng đổi tên thư mục về sau: app sẽ khởi động với database rỗng.

## Deploy

- Tự động: push lên `main` deploy `dev`; tag `v*` deploy `prod` sau khi được duyệt.
- Chạy tay: Actions, `deploy`, "Run workflow", chọn môi trường.
- Làm tay trên server: `cd <DEPLOY_PATH> && IMAGE_PREFIX=ghcr.io/<owner>/<repo> bash scripts/deploy.sh <env> <image-tag>`.

Script khoá chống chạy song song, pull image, tạo và kiểm tra bản dump database (`backups/`), chạy migration, khởi động container mới, rồi kiểm tra `/api/health` qua proxy. Lỗi trước migration thì chưa có gì thay đổi; lỗi sau migration thì script báo rõ.

## Kiểm tra sau deploy

- `docker compose -f docker-compose.prod.yml ps` cho thấy mọi service healthy.
- `curl -fsS http(s)://<host>/api/health` trả `ok`; mở trang chủ.
- `cat .deploy/current` đúng tag định deploy.
- Log: `docker compose -f docker-compose.prod.yml logs --tail 100 api`.

## Rollback

`bash scripts/rollback.sh` quay về image trong `.deploy/previous`. **Script không đụng tới database.** Nếu migration gần nhất không tương thích với image cũ thì phải khôi phục cả dữ liệu (mục sau), và cần bàn với nhóm trước.

## Khi migration lỗi

Deploy dừng trước khi container mới được chạy, nên bản cũ vẫn phục vụ. Đọc lỗi trong log deploy.

- Prisma (NestJS): mọi lần deploy sau đều bị từ chối (lỗi `P3009`) cho tới khi xử lý. Hoàn tác bằng tay những gì migration đã đổi, rồi chạy lệnh này trong thư mục deploy trên server (`.deploy/env` cho biết image đang chạy):
  `(set -a; . .deploy/env; docker compose -f docker-compose.prod.yml run --rm migrate node_modules/.bin/prisma migrate resolve --rolled-back <tên-migration>)`
  Nếu lỗi ở ngay lần deploy đầu tiên thì chưa có `.deploy/env`: chạy `export IMAGE_PREFIX=ghcr.io/<owner>/<repo> IMAGE_TAG=<tag>` trước và bỏ `. .deploy/env;`.
- Alembic (FastAPI): migration chạy trong một transaction nên được hoàn tác. Sửa rồi deploy lại. Ngoại lệ là câu lệnh không chạy được trong transaction (ví dụ `CREATE INDEX CONCURRENTLY`): phải kiểm bằng tay.
- Flyway (Spring Boot): trên PostgreSQL migration chạy trong transaction nên được hoàn tác và không ghi nhận gì, không cần `repair`. Sửa file rồi deploy lại. Ngoại lệ là câu lệnh không chạy được trong transaction (như `CREATE INDEX CONCURRENTLY`): kiểm tra tay. Không sửa migration đã áp dụng (checksum lệch và các lần deploy sau bị từ chối): thêm file `V<n>__ten.sql` mới.
{{#if goose}}- goose (Gin): trên PostgreSQL mỗi migration chạy trong transaction nên được hoàn tác và không ghi nhận gì vào `goose_db_version`, không cần sửa bảng đó. Sửa file rồi deploy lại. Câu lệnh không chạy được trong transaction (như `CREATE INDEX CONCURRENTLY`) cần `-- +goose NO TRANSACTION` và là ngoại lệ: kiểm tra tay. goose không so nội dung migration đã áp dụng nên không được sửa nó: thêm file `<số>_ten.sql` mới (số kế tiếp, năm chữ số). Migration chỉ đi tới, không có `Down`.
{{/if}}
## Backup và khôi phục

- Mỗi lần deploy tạo `backups/<timestamp>.dump` (giữ `BACKUP_KEEP` bản gần nhất) và kiểm tra bản dump đọc được. Chạy `bash scripts/backup.sh` bất cứ lúc nào. Đặt `BACKUP_REMOTE` trong `.env` để chép dump ra ngoài server, và hẹn giờ `backup.sh` bằng cron.
- Khôi phục sẽ **thay dữ liệu**; chỉ làm sau khi chủ dự án xác nhận, tốt nhất thử vào database tạm trước:
  `docker compose -f docker-compose.prod.yml exec -T db pg_restore -U app -d app --clean --if-exists < backups/<file>.dump`
- Không bao giờ chạy `docker compose down -v`, `docker volume rm`, `docker volume prune` trên server: chúng xoá database.
- Hãy thử khôi phục vào database tạm trước khi cần đến, rồi ghi ngày thử vào `docs/infra.md`.

## Biến môi trường và secret (chỉ ghi tên)

`POSTGRES_PASSWORD`, `DOMAIN`, `SENTRY_DSN`, `BACKUP_KEEP`, `BACKUP_REMOTE` trong `.env` trên server; `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS` là secret của GitHub Environment.

Nếu dùng Sentry, DSN phía trình duyệt (`NEXT_PUBLIC_SENTRY_DSN` hoặc `VITE_SENTRY_DSN`) là **repository** variable trên GitHub: nó được nhúng vào image web lúc build.

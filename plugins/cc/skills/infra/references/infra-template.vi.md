# Hạ tầng: <tên dự án>

- **Trạng thái:** Đề xuất
- **Cập nhật:** YYYY-MM-DD
- **Nơi chạy:** <infra.target> · **Môi trường:** <infra.envs>

## Môi trường
| Môi trường | Host | Domain | Kích hoạt | Người duyệt | Dữ liệu |
|---|---|---|---|---|---|

## Topology
```mermaid
flowchart LR
  user --> proxy --> web
  proxy --> api --> db[(Postgres)]
```
Cổng public: <danh sách>.

## Secret và biến
Chỉ ghi tên, không ghi giá trị.
| Tên | Lưu ở đâu | Ai tạo |
|---|---|---|

Checklist cấu hình lần đầu:
- [ ] ...

## Pipeline
Build, push, deploy dev tự động, prod có duyệt. Migration chạy ở đâu.

## Backup và khôi phục
Tần suất, nơi lưu ngoài server, lệnh khôi phục, **đã thử khôi phục chưa** (có/không, ngày).

## Observability
Log, health check, error tracking (`infra.observability`), cảnh báo tối thiểu.

## Chi phí
Ước tính theo tháng cho từng môi trường, giá tra ngày YYYY-MM-DD.

## Rủi ro và việc chưa làm

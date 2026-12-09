## Quy trình AI (cc-ai-stack)

{{#if hasManifest}}Stack nhận diện được nằm trong `.claude-stack/project.yaml`.
{{/if}}**Quy tắc có sẵn được ưu tiên** hơn khối này: mọi nội dung khác trong file này{{#if rules}}, và {{rules}}{{/if}}.

- Khảo sát code và lưu plan trong `docs/` trước khi sửa code; chờ duyệt.
- Không commit secret. Không chạy test vào database có dữ liệu thật.

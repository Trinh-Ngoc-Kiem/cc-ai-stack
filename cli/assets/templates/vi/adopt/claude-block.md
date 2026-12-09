## Quy trình AI (cc-ai-stack)

{{#if hasManifest}}Stack nhận diện được nằm trong `.claude-stack/project.yaml`; sửa lại khi code cho thấy khác.
{{/if}}
**Quy tắc có sẵn được ưu tiên** hơn khối này: mọi nội dung khác trong file này{{#if rules}}, và {{rules}}{{/if}}.

- Với task, feature hoặc bug, dùng skill `/cc:dev-workflow`.
- Lưu plan trong `docs/` và chỉ sửa code sau khi plan được duyệt. Deploy production cũng phải được duyệt.
- Không commit secret. Không chạy test vào database có dữ liệu thật.
- Trả lời và viết tài liệu mới bằng tiếng Việt, trừ khi quy tắc ở trên nói khác. Code, comment và commit viết bằng tiếng Anh.

### Hồ sơ dự án (đã nhận diện, chưa kiểm chứng: chạy `/cc:onboard`)

{{#if stack}}- **Stack:** {{stack}}
{{/if}}{{#if database}}- **Dữ liệu:** {{database}}
{{/if}}- **Repository:** {{repository}}
{{#if tests}}- **Test:** {{tests}}
{{/if}}{{#if otherApps}}- **{{otherApps}}**
{{/if}}

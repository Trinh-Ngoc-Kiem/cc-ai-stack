# {{name}}
{{#if description}}
{{description}}
{{/if}}
Stack đã khai báo nằm ở `.claude-stack/project.yaml`. Đọc file này thay vì đoán; khi đổi quyết định thì cập nhật nó.

## Quy tắc

- Trả lời và viết tài liệu bằng tiếng Việt. Code, comment, commit message, tên branch và pull request luôn bằng tiếng Anh.
- Trước mỗi task: khảo sát code, đánh giá ảnh hưởng và lưu plan trong `docs/`. Chỉ sửa code sau khi plan được duyệt.
- Cổng duyệt: yêu cầu (PRD), kiến trúc (ADR), plan, và mỗi lần deploy production.
- Viết test trước. Không nới lỏng, bỏ qua hay xoá test để cho pass.
- Coverage unit tối thiểu {{workflow.coverage}}%.
- Không commit secret hay file `.env`. Không chạy test trên database có dữ liệu thật.

## Hồ sơ dự án

- **Loại:** {{type}} ({{language}})
{{#if backend.framework}}- **Backend:** {{backend.framework}}{{#if backend.api}}, API: {{backend.api}}{{/if}}
{{/if}}{{#if frontend.framework}}- **Frontend:** {{frontend.framework}}{{#if frontend.ui}}, {{frontend.ui}}{{/if}}{{#if frontend.state}}, {{frontend.state}}{{/if}}
{{/if}}{{#if mobile}}- **Mobile:** {{mobile}}
{{/if}}{{#if data.db}}- **Dữ liệu:** {{data.db}}{{#if data.orm}} với {{data.orm}}{{/if}}
{{/if}}{{#if data.cache}}- **Dịch vụ (cache):** {{data.cache}}
{{/if}}{{#if data.queue}}- **Dịch vụ (queue):** {{data.queue}}
{{/if}}{{#if data.search}}- **Dịch vụ (tìm kiếm):** {{data.search}}
{{/if}}{{#if data.storage}}- **Dịch vụ (lưu file):** {{data.storage}}
{{/if}}{{#if aiFeatures}}- **AI trong sản phẩm:** {{aiFeatures}}
{{/if}}{{#if auth}}- **Xác thực:** {{auth}}
{{/if}}- **Repo:** {{layout.kind}}{{#if layout.tool}} ({{layout.tool}}){{/if}}{{#if layout.packageManager}}, {{layout.packageManager}}{{/if}}
- **Hạ tầng:** {{infra.target}}; môi trường: {{infra.envs}}{{#if infra.iac}}; IaC: {{infra.iac}}{{/if}}{{#if infra.observability}}; giám sát: {{infra.observability}}{{/if}}
- **Git và CI:** {{workflow.git}}, {{workflow.ci}}; quản lý task: {{workflow.tasks}}
- **Test:** unit {{workflow.unit}}{{#if workflow.e2e}}, e2e {{workflow.e2e}}{{/if}}{{#if workflow.loadTest}}, load {{workflow.loadTest}}{{/if}}{{#if workflow.commitHooks}}
- **Công cụ (commit hook):** {{workflow.commitHooks}}{{/if}}{{#if workflow.dependencyBot}}
- **Công cụ (cập nhật dependency):** {{workflow.dependencyBot}}{{/if}}
- **Lệnh:** chưa có (điền sau khi dựng base code)
- **Chưa kiểm chứng:** mọi mục trên là khai báo, chưa đối chiếu với code

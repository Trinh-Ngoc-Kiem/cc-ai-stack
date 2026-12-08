# {{name}}
{{#if description}}
{{description}}
{{/if}}
The declared stack is in `.claude-stack/project.yaml`. Read it instead of guessing; update it when a decision changes.

## Rules

- Reply and write documents in English. Code, comments, commit messages, branches and pull requests are always in English.
- Before a task: survey the code, assess impact, and save the plan in `docs/`. Change code only after the plan is approved.
- Approval gates: requirements (PRD), architecture (ADR), plan, and every production deployment.
- Tests first. Never weaken, skip or delete a test to make it pass.
- Unit coverage of at least {{workflow.coverage}}%.
- Never commit secrets or `.env` files. Never run tests against a database holding real data.

## Project profile

- **Type:** {{type}} ({{language}})
{{#if backend.framework}}- **Backend:** {{backend.framework}}{{#if backend.api}}, API: {{backend.api}}{{/if}}
{{/if}}{{#if frontend.framework}}- **Frontend:** {{frontend.framework}}{{#if frontend.ui}}, {{frontend.ui}}{{/if}}{{#if frontend.state}}, {{frontend.state}}{{/if}}
{{/if}}{{#if mobile}}- **Mobile:** {{mobile}}
{{/if}}{{#if data.db}}- **Data:** {{data.db}}{{#if data.orm}} with {{data.orm}}{{/if}}
{{/if}}{{#if data.cache}}- **Services (cache):** {{data.cache}}
{{/if}}{{#if data.queue}}- **Services (queue):** {{data.queue}}
{{/if}}{{#if data.search}}- **Services (search):** {{data.search}}
{{/if}}{{#if data.storage}}- **Services (storage):** {{data.storage}}
{{/if}}{{#if aiFeatures}}- **AI in the product:** {{aiFeatures}}
{{/if}}{{#if auth}}- **Auth:** {{auth}}
{{/if}}- **Repository:** {{layout.kind}}{{#if layout.tool}} ({{layout.tool}}){{/if}}{{#if layout.packageManager}}, {{layout.packageManager}}{{/if}}
- **Infrastructure:** {{infra.target}}; environments: {{infra.envs}}{{#if infra.iac}}; IaC: {{infra.iac}}{{/if}}{{#if infra.observability}}; observability: {{infra.observability}}{{/if}}
- **Git and CI:** {{workflow.git}}, {{workflow.ci}}; tasks: {{workflow.tasks}}
- **Tests:** unit {{workflow.unit}}{{#if workflow.e2e}}, e2e {{workflow.e2e}}{{/if}}{{#if workflow.loadTest}}, load {{workflow.loadTest}}{{/if}}{{#if workflow.commitHooks}}
- **Tooling (commit hooks):** {{workflow.commitHooks}}{{/if}}{{#if workflow.dependencyBot}}
- **Tooling (dependency updates):** {{workflow.dependencyBot}}{{/if}}
- **Commands:** not set up yet (filled in after scaffolding)
- **Unverified:** everything above is declared, not yet checked against code

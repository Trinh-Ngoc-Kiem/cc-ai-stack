## AI workflow (cc-ai-stack)

{{#if hasManifest}}The detected stack is in `.claude-stack/project.yaml`; correct it when the code says otherwise.
{{/if}}
**Existing rules take priority** over this block: everything else in this file{{#if rules}}, and {{rules}}{{/if}}.

- For a task, feature or bug, use the `/cc:dev-workflow` skill.
- Save the plan in `docs/` and change code only after it is approved. Production deployments need approval too.
- Never commit secrets. Never run tests against a database holding real data.
- Reply and write new documents in English, unless the rules above say otherwise.

### Project profile (detected, not verified: run `/cc:onboard`)

{{#if stack}}- **Stack:** {{stack}}
{{/if}}{{#if database}}- **Data:** {{database}}
{{/if}}- **Repository:** {{repository}}
{{#if tests}}- **Tests:** {{tests}}
{{/if}}{{#if otherApps}}- **{{otherApps}}**
{{/if}}

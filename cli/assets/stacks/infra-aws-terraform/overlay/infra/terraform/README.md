# Terraform

```
bootstrap/    once per AWS account: state bucket and GitHub OIDC provider (local state, keep that file)
modules/app/  the application: network, load balancer, ECS, database, registry, deploy role (managed by cc-ai-stack)
envs/<env>/   one directory per environment: settings in terraform.tfvars (yours), state key in backend.tf
```

Apply order and costs: `docs/runbook-deploy.md` and `docs/infra.md`. Never run `apply` or `destroy` without reading the plan.

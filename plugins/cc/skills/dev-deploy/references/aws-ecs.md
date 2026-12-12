# Deploying a project on AWS (`aws-ecs`)

If the project has `scripts/aws-deploy.sh` and `infra/terraform` (generated for `infra.target: aws-ecs`), a release has one path and it already includes the database snapshot, the migration and the health check. Read `docs/runbook-deploy.md` and `docs/infra.md` first.

- Check the one-time setup by name: the GitHub Environment variables (`gh variable list --env <env>`: `AWS_REGION`, `AWS_ROLE_ARN`, `ECS_CLUSTER`, `ECR_PREFIX`, `DB_INSTANCE_ID`, `APP_URL`, `NAME_PREFIX`) and required reviewers on `prod`. Report what is missing and stop.
- Deploy through the workflow, as for a VPS: after the gate, `gh workflow run deploy.yml -f environment=<env>`, then `gh run watch`. A `prod` run waits for a human on GitHub.
- **`terraform apply` is a gate of its own**: run `terraform plan` first and show it (look for `must be replaced`, especially the database and the load balancer), state the impact, and wait. The user holds the AWS credentials for it; you do not keep production credentials.
- Never run `terraform destroy`, `apply -auto-approve`, or `aws rds delete-*`. The guard hook asks for them; ask the user yourself first and say what is lost. `dev` is the only environment where a destroy can be legitimate, after the user turns off `deletion_protection`.
- Rollback is `bash scripts/aws-rollback.sh <env> [image-tag]` (image only, never the database) and needs its own gate. Restoring a snapshot goes into a new instance and is a separate gate with the exact command and its impact.


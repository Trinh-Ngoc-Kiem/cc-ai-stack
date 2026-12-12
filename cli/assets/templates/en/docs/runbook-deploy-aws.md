# Deploy runbook: {{name}}

Generated for `infra.target: aws-ecs` (ECS Fargate, RDS PostgreSQL, Terraform). The environments, secrets and approvals of this project are in `docs/infra.md`; the general parts of `docs/runbook.md` still apply.

> **Not yet run on a real AWS account.** The Terraform and the scripts are checked without AWS (`validate`, `terraform test`, a fake `aws` CLI). Run the first `terraform apply` in a sandbox account and read every plan; report anything that fails.

Two separate things, on purpose:

- **Infrastructure** (`infra/terraform`): a person runs `terraform apply`, after reading the plan. CI never applies.
- **Releases** (`scripts/aws-deploy.sh`): GitHub Actions (`.github/workflows/deploy.yml`) runs it with OIDC, no access key stored; by hand you run the same script. The services' task definitions belong to this script, so a later `terraform apply` does not pull the services back to an old image.

You need: an AWS account, `terraform` (>= 1.11) or `tofu`, the `aws` CLI v2, `jq`, `gh`. Costs are in `docs/infra.md`; roughly 45-55 USD a month for `dev`, more for `prod` with a NAT gateway.

## First time

1. **Bootstrap** (once per AWS account, your own credentials): `cd infra/terraform/bootstrap && terraform init && terraform apply`. It makes the state bucket and the GitHub OIDC provider (set `create_github_oidc_provider=false` when the account already has one). **Keep `terraform.tfstate` of this folder**: it is the only record of those resources.
2. **Per environment** (`dev`, then `prod`): edit `infra/terraform/envs/<env>/terraform.tfvars` (at least `github_repository` as `owner/repo`; `domain` and `hosted_zone_id` for HTTPS). Then:
   ```
   cd infra/terraform/envs/<env>
   terraform init -backend-config="bucket=<state_bucket output of bootstrap>" -backend-config="region=<region>"
   terraform plan      # read it
   terraform apply
   ```
   The services start with zero tasks; the first deployment starts them.
3. **GitHub variables**, per environment (the output of the apply is the source): 
   `terraform output -json github_variables | jq -r 'to_entries[] | "\(.key)=\(.value)"' | gh variable set --env <env> -f -`
   On `prod`, turn on **required reviewers** in Settings, Environments: it is the only protection of `prod`, because a branch rule of the environment checks the branch that started the run, not the `ref` input of a manual run. With Sentry, the browser DSN (`NEXT_PUBLIC_SENTRY_DSN` or `VITE_SENTRY_DSN`) is a repository variable: it is built into the web image.
4. **Sentry** (if enabled): put the DSN in the secret `<name>/<env>/sentry-dsn` in Secrets Manager before the first deployment.
5. **HTTPS**: with `domain` set, the apply waits for the ACM certificate, which validates through the hosted zone. Without a domain the app answers over HTTP on the DNS name of the load balancer (`app_url` output); only `dev` may do that unless `allow_plain_http = true`.

## Deploy

- Automatic: a push to `main` deploys `dev`; a `v*` tag deploys `prod` after approval.
- Manual run: Actions, `deploy`, "Run workflow", choose the environment.
- By hand: with credentials for the environment and its variables exported, `bash scripts/aws-deploy.sh <env> <image-tag>`. The images must already be in ECR.

The script: checks the images, **takes an RDS snapshot** (`<name>-<env>-predeploy-<tag>`) and waits for it, registers new task definitions (only the image changes), **runs the migrations in a one-off task** and stops if they fail, updates `api` then `web`, waits until they are stable, and checks `/api/health` and the home page. It keeps the 5 newest `predeploy` snapshots and never deletes automatic snapshots or yours.

## Check after deploying

- `aws ecs describe-services --cluster <ECS_CLUSTER> --services api web --query 'services[].[serviceName,runningCount,desiredCount]'`
- `curl -fsS <APP_URL>/api/health` returns `ok`; open the home page.
- Logs: `aws logs tail /ecs/<NAME_PREFIX>/api --follow`.

## Roll back

`bash scripts/aws-rollback.sh <env> [image-tag]` puts `api` and `web` back on the previous image (or the tag you name). **It never touches the database.** If the last migration is not compatible with the old image, restore the data too (below) and decide with the team first. The ECS circuit breaker already rolls a service back by itself when its new tasks never become healthy; the deploy then fails.

## If a migration fails

The deploy stops before the services change, so the old release keeps running. The error and the last log lines are printed; the full log: `aws logs tail /ecs/<NAME_PREFIX>/migrate`.

- Prisma (NestJS): every later deploy is refused (error `P3009`) until the failure is resolved. Undo by hand anything the migration changed, then mark it rolled back with a one-off task of the `migrate` family and the command `node_modules/.bin/prisma migrate resolve --rolled-back <migration-name>` (`aws ecs run-task --overrides` on the `migrate` container), or from a machine that can reach the database.
- Alembic (FastAPI): the migration runs in a transaction and is undone. Fix it and deploy again. Statements that cannot run in a transaction (such as `CREATE INDEX CONCURRENTLY`) are the exception: check them by hand.
- Flyway (Spring Boot): on PostgreSQL the migration runs in a transaction and is undone, and nothing is recorded, so no repair is needed. Fix the file and deploy again. Statements that cannot run in a transaction (such as `CREATE INDEX CONCURRENTLY`) are the exception: check them by hand. Never edit a migration that was already applied (the checksum no longer matches and the next deploy is refused): add a new `V<n>__name.sql`.
{{#if goose}}- goose (Gin): on PostgreSQL each migration runs in a transaction and is undone, and nothing is recorded in `goose_db_version`, so no repair is needed. Fix the file and deploy again. A statement that cannot run in a transaction (such as `CREATE INDEX CONCURRENTLY`) needs `-- +goose NO TRANSACTION` and is the exception: check it by hand. goose does not compare the content of a migration that was already applied, so never edit one: add a new `<number>_name.sql` (the next number, five digits). Migrations only go forward; there is no `Down`.
{{/if}}
## Backup and restore

- Each deploy snapshots the database first. RDS also keeps automatic backups (7 days).
- Restore **replaces the data**: do it only after confirming with the owner. A snapshot restores into a **new** instance (`aws rds restore-db-instance-from-db-snapshot`), then you point the environment at it; do not restore over the live one. Try it with a scratch instance before you need it, and write the date in `docs/infra.md`.
- Never run `terraform destroy` on `staging` or `prod`: the database has `deletion_protection` and `prevent_destroy` on purpose. For `dev`, turn `deletion_protection` off in `terraform.tfvars`, apply, then destroy.

## Changing the infrastructure

- Always read `terraform plan`. A change to the module can **replace** resources (the database, the load balancer): look for `-/+` and `must be replaced`.
- The password of the database is not in the Terraform state (write-only attributes). To rotate it, raise `db_password_version` in `terraform.tfvars` and apply; the services read the new `DATABASE_URL` at their next start.
- `cc-ai-stack update` rewrites `infra/terraform/modules` and `bootstrap`, never `envs/`. Run `terraform plan` after it.

## Variables and secrets (names only)

GitHub Environment variables: `AWS_REGION`, `AWS_ROLE_ARN`, `ECS_CLUSTER`, `ECR_PREFIX`, `DB_INSTANCE_ID`, `APP_URL`, `DESIRED_COUNT`, `NAME_PREFIX`. Secrets Manager: `<name>/<env>/database-url` (made by Terraform), `<name>/<env>/sentry-dsn`. No AWS key is stored in GitHub.

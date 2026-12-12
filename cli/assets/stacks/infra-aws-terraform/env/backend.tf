# The bucket and the region are passed at init, from the output of ../../bootstrap (see docs/runbook-deploy.md):
#   terraform init -backend-config="bucket=<state_bucket>" -backend-config="region=<region>"
# One key per environment, so an apply in one can never touch another.
terraform {
  backend "s3" {
    key          = "__AWS_NAME__/__ENV_NAME__/terraform.tfstate"
    encrypt      = true
    use_lockfile = true
  }
}

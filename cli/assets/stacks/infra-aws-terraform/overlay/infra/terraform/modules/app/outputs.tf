output "role_arn" {
  description = "Role GitHub Actions assumes to deploy this environment."
  value       = aws_iam_role.deploy.arn
}

output "app_url" {
  value = local.https ? "https://${var.domain}" : "http://${aws_lb.main.dns_name}"
}

output "desired_count" {
  value = var.desired_count
}

# Feed GitHub: terraform output -json github_variables | jq -r 'to_entries[] | "\(.key)=\(.value)"' | gh variable set --env <env> -f -
output "github_variables" {
  description = "Variables of the GitHub Environment that scripts/aws-deploy.sh reads."
  value = {
    AWS_REGION     = local.region
    AWS_ROLE_ARN   = aws_iam_role.deploy.arn
    ECS_CLUSTER    = aws_ecs_cluster.main.name
    ECR_PREFIX     = "${local.account_id}.dkr.ecr.${local.region}.amazonaws.com/${local.prefix}"
    DB_INSTANCE_ID = aws_db_instance.main.identifier
    APP_URL        = local.https ? "https://${var.domain}" : "http://${aws_lb.main.dns_name}"
    DESIRED_COUNT  = tostring(var.desired_count)
    NAME_PREFIX    = local.prefix
  }
}

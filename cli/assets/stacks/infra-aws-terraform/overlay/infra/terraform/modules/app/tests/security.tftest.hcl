# Runs against a mock AWS provider: no account and no credentials. Every assertion is a property that must not regress.

mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012" }
  }
  mock_data "aws_region" {
    defaults = { region = "us-east-1", name = "us-east-1" }
  }
  mock_data "aws_availability_zones" {
    defaults = { names = ["us-east-1a", "us-east-1b", "us-east-1c"] }
  }
  mock_data "aws_iam_openid_connect_provider" {
    defaults = { arn = "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com" }
  }
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }

  # Attributes that other resources validate as ARNs.
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/mock" }
  }
  mock_resource "aws_lb" {
    defaults = { arn = "arn:aws:elasticloadbalancing:us-east-1:123456789012:loadbalancer/app/mock/1", dns_name = "mock-1.us-east-1.elb.amazonaws.com", zone_id = "Z35SXDOTRQ7X7K" }
  }
  mock_resource "aws_lb_target_group" {
    defaults = { arn = "arn:aws:elasticloadbalancing:us-east-1:123456789012:targetgroup/mock/1" }
  }
  mock_resource "aws_lb_listener" {
    defaults = { arn = "arn:aws:elasticloadbalancing:us-east-1:123456789012:listener/app/mock/1/1" }
  }
  mock_resource "aws_ecs_cluster" {
    defaults = { arn = "arn:aws:ecs:us-east-1:123456789012:cluster/mock" }
  }
  mock_resource "aws_ecs_service" {
    defaults = { id = "arn:aws:ecs:us-east-1:123456789012:service/mock/mock" }
  }
  mock_resource "aws_db_instance" {
    defaults = { arn = "arn:aws:rds:us-east-1:123456789012:db:mock", address = "mock.example.us-east-1.rds.amazonaws.com", port = 5432 }
  }
  mock_resource "aws_secretsmanager_secret" {
    defaults = { arn = "arn:aws:secretsmanager:us-east-1:123456789012:secret:mock-AbCdEf" }
  }
  mock_resource "aws_ecr_repository" {
    defaults = { arn = "arn:aws:ecr:us-east-1:123456789012:repository/mock", repository_url = "123456789012.dkr.ecr.us-east-1.amazonaws.com/mock" }
  }
  mock_resource "aws_cloudwatch_log_group" {
    defaults = { arn = "arn:aws:logs:us-east-1:123456789012:log-group:/mock" }
  }
  mock_resource "aws_service_discovery_http_namespace" {
    defaults = { arn = "arn:aws:servicediscovery:us-east-1:123456789012:namespace/ns-mock" }
  }
  mock_resource "aws_acm_certificate" {
    defaults = {
      arn = "arn:aws:acm:us-east-1:123456789012:certificate/mock"
      domain_validation_options = [{
        domain_name           = "app.example.com"
        resource_record_name  = "_mock.app.example.com."
        resource_record_type  = "CNAME"
        resource_record_value = "_mock.acm-validations.aws."
      }]
    }
  }
}

mock_provider "random" {}

variables {
  name              = "demo"
  environment       = "dev"
  github_repository = "acme/demo"
}

run "database_is_private_encrypted_and_without_a_stored_password" {
  command = apply

  assert {
    condition     = aws_db_instance.main.publicly_accessible == false
    error_message = "The database must not be reachable from the internet."
  }
  assert {
    condition     = aws_db_instance.main.storage_encrypted == true
    error_message = "The database storage must be encrypted."
  }
  assert {
    condition     = aws_db_instance.main.backup_retention_period >= 7
    error_message = "Keep at least 7 days of backups."
  }
  assert {
    condition     = aws_db_instance.main.password == null && aws_secretsmanager_secret_version.database_url.secret_string == null
    error_message = "The password must reach the database and the secret through write-only attributes, never the state."
  }
  assert {
    condition     = toset(aws_db_subnet_group.main.subnet_ids) == toset(aws_subnet.private[*].id)
    error_message = "The database belongs in the private subnets."
  }
}

run "dev_data_can_be_removed" {
  command = apply

  assert {
    condition     = aws_db_instance.main.deletion_protection == false && aws_db_instance.main.skip_final_snapshot == true
    error_message = "A dev environment must be easy to remove."
  }
}

run "prod_data_is_protected" {
  command = apply
  variables {
    environment      = "prod"
    allow_plain_http = true
  }

  assert {
    condition     = aws_db_instance.main.deletion_protection == true
    error_message = "Production data needs deletion protection."
  }
  assert {
    condition     = aws_db_instance.main.skip_final_snapshot == false && aws_db_instance.main.final_snapshot_identifier == "demo-prod-final"
    error_message = "Production keeps a final snapshot."
  }
  assert {
    condition     = aws_lb.main.enable_deletion_protection == true
    error_message = "Production load balancer needs deletion protection."
  }
}

run "staging_data_is_protected_too" {
  command = apply
  variables {
    environment    = "staging"
    domain         = "staging.example.com"
    hosted_zone_id = "Z123"
  }

  assert {
    condition     = aws_db_instance.main.deletion_protection == true && aws_db_instance.main.skip_final_snapshot == false
    error_message = "Everything but dev keeps its data."
  }
}

run "prod_refuses_plain_http" {
  command = plan
  variables {
    environment = "prod"
  }

  expect_failures = [var.domain]
}

run "prod_may_opt_in_to_plain_http" {
  command = apply
  variables {
    environment      = "prod"
    allow_plain_http = true
  }

  assert {
    condition     = length(aws_lb_listener.https) == 0 && aws_lb_listener.http.default_action[0].type == "forward"
    error_message = "Without a domain the HTTP listener serves the application."
  }
}

run "network_exposure" {
  command = apply

  assert {
    condition     = aws_vpc_security_group_ingress_rule.db_from_api.referenced_security_group_id == aws_security_group.api.id && aws_vpc_security_group_ingress_rule.db_from_api.cidr_ipv4 == null
    error_message = "The database accepts connections from the api security group only."
  }
  assert {
    condition     = aws_vpc_security_group_ingress_rule.api_from_alb.referenced_security_group_id == aws_security_group.alb.id && aws_vpc_security_group_ingress_rule.web_from_alb.referenced_security_group_id == aws_security_group.alb.id
    error_message = "The tasks accept traffic from the load balancer only."
  }
  assert {
    condition     = aws_vpc_security_group_ingress_rule.api_from_web.referenced_security_group_id == aws_security_group.web.id
    error_message = "The api also accepts the web tasks, for the calls that stay inside the cluster."
  }
  assert {
    condition = alltrue([
      for rule in [aws_vpc_security_group_ingress_rule.alb_http, aws_vpc_security_group_ingress_rule.alb_https] :
      rule.cidr_ipv4 == "0.0.0.0/0" && rule.from_port == rule.to_port && contains([80, 443], rule.from_port)
    ])
    error_message = "The load balancer opens ports 80 and 443 only."
  }
}

run "dev_tasks_use_public_subnets_without_nat" {
  command = apply

  assert {
    condition     = length(aws_nat_gateway.main) == 0 && aws_ecs_service.api.network_configuration[0].assign_public_ip == true
    error_message = "Without a NAT gateway the tasks get a public address."
  }
  assert {
    condition     = toset(aws_ecs_service.api.network_configuration[0].subnets) == toset(aws_subnet.public[*].id)
    error_message = "Without a NAT gateway the tasks run in the public subnets."
  }
}

run "nat_gateway_moves_the_tasks_to_private_subnets" {
  command = apply
  variables {
    nat_gateway = true
  }

  assert {
    condition     = length(aws_nat_gateway.main) == 1 && aws_ecs_service.web.network_configuration[0].assign_public_ip == false
    error_message = "With a NAT gateway the tasks have no public address."
  }
  assert {
    condition     = toset(aws_ecs_service.web.network_configuration[0].subnets) == toset(aws_subnet.private[*].id)
    error_message = "With a NAT gateway the tasks run in the private subnets."
  }
}

run "deploy_role_is_scoped_to_this_repository_and_environment" {
  command = apply

  assert {
    condition     = jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:sub"] == "repo:acme/demo:environment:dev"
    error_message = "The trust policy must name the repository and the GitHub Environment."
  }
  assert {
    condition     = jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:aud"] == "sts.amazonaws.com"
    error_message = "The trust policy must check the audience."
  }
}

run "deploy_role_has_no_wildcard_permission" {
  command = apply

  assert {
    condition = alltrue([
      for statement in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
      !anytrue([for action in flatten([statement.Action]) : strcontains(action, "*")])
    ])
    error_message = "No statement may use a wildcard in an action."
  }
  assert {
    condition = alltrue([
      for statement in jsondecode(aws_iam_role_policy.deploy.policy).Statement :
      !contains(flatten([statement.Resource]), "*") || toset(flatten([statement.Action])) == toset(["ecr:GetAuthorizationToken", "ecs:RegisterTaskDefinition", "ecs:DescribeTaskDefinition"])
    ])
    error_message = "Only the AWS calls that accept no resource may use Resource \"*\"."
  }
}

run "domain_needs_a_hosted_zone" {
  command = plan
  variables {
    domain = "app.example.com"
  }

  expect_failures = [var.hosted_zone_id]
}

run "domain_serves_https_and_redirects_http" {
  command = apply
  variables {
    domain         = "app.example.com"
    hosted_zone_id = "Z123"
  }

  assert {
    condition     = length(aws_lb_listener.https) == 1 && aws_lb_listener.https[0].ssl_policy == "ELBSecurityPolicy-TLS13-1-2-2021-06"
    error_message = "A domain is served over HTTPS with a modern policy."
  }
  assert {
    condition     = aws_lb_listener.http.default_action[0].type == "redirect"
    error_message = "HTTP only redirects to HTTPS when there is a domain."
  }
}

run "github_repository_placeholder_is_refused" {
  command = plan
  variables {
    github_repository = "OWNER/REPO"
  }

  expect_failures = [var.github_repository]
}

run "services_start_empty_and_are_left_to_the_deploy_script" {
  command = apply

  assert {
    condition     = aws_ecs_service.api.desired_count == 0 && aws_ecs_service.web.desired_count == 0
    error_message = "The first deployment starts the tasks, after the migration."
  }
  assert {
    condition     = aws_ecs_service.api.deployment_circuit_breaker[0].rollback == true && aws_ecs_service.web.deployment_circuit_breaker[0].rollback == true
    error_message = "A failing deployment must roll back by itself."
  }
}

run "logs_are_kept_for_30_days" {
  command = apply

  assert {
    condition     = alltrue([for group in aws_cloudwatch_log_group.app : group.retention_in_days == 30])
    error_message = "Log groups need a retention period."
  }
}

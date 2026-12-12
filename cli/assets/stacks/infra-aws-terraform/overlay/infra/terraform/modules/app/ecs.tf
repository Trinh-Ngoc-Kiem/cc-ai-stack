resource "aws_ecs_cluster" "main" {
  name = local.prefix

  setting {
    name  = "containerInsights"
    value = "disabled"
  }
}

# Service Connect gives the api the name "api:3001" inside the cluster, so the web image
# (nginx or the Next.js rewrite) needs no change compared with Docker Compose.
resource "aws_service_discovery_http_namespace" "main" {
  name = local.prefix
}

resource "aws_cloudwatch_log_group" "app" {
  for_each          = toset(["api", "web", "migrate"])
  name              = "/ecs/${local.prefix}/${each.key}"
  retention_in_days = 30
}

data "aws_iam_policy_document" "ecs_tasks_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

# Pulls the images, writes the logs and reads the secrets handed to the containers.
resource "aws_iam_role" "execution" {
  name               = "${local.prefix}-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_trust.json
}

resource "aws_iam_role_policy_attachment" "execution" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy" "execution_secrets" {
  name = "read-secrets"
  role = aws_iam_role.execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["secretsmanager:GetSecretValue"]
      Resource = local.secret_arns
    }]
  })
}

# The role of the application code. It starts with no permission: add the policies the app needs here.
resource "aws_iam_role" "task" {
  name               = "${local.prefix}-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_trust.json
}

locals {
  # The first task definition points at a tag that does not exist: the first deployment replaces it.
  bootstrap_tag = "bootstrap"

  api_secrets = concat(
    [{ name = "DATABASE_URL", valueFrom = aws_secretsmanager_secret.database_url.arn }],
    [for arn in aws_secretsmanager_secret.sentry_dsn[*].arn : { name = "SENTRY_DSN", valueFrom = arn }],
  )
  web_secrets = [for arn in aws_secretsmanager_secret.sentry_dsn[*].arn : { name = "SENTRY_DSN", valueFrom = arn }]

  log_options = { for name, group in aws_cloudwatch_log_group.app : name => {
    "awslogs-group"         = group.name
    "awslogs-region"        = local.region
    "awslogs-stream-prefix" = name
  } }
}

resource "aws_ecs_task_definition" "api" {
  family                   = "${local.prefix}-api"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.api_cpu
  memory                   = var.api_memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([{
    name             = "api"
    image            = "${aws_ecr_repository.app["api"].repository_url}:${local.bootstrap_tag}"
    essential        = true
    command          = __API_COMMAND_HCL__
    portMappings     = [{ name = "api", containerPort = local.api_port, protocol = "tcp", appProtocol = "http" }]
    environment      = [{ name = "PORT", value = tostring(local.api_port) }]
    secrets          = local.api_secrets
    logConfiguration = { logDriver = "awslogs", options = local.log_options["api"] }
  }])
}

# One-off task of the deployment: applies the migrations before the services change.
resource "aws_ecs_task_definition" "migrate" {
  family                   = "${local.prefix}-migrate"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.api_cpu
  memory                   = var.api_memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([{
    name             = "migrate"
    image            = "${aws_ecr_repository.app["api"].repository_url}:${local.bootstrap_tag}"
    essential        = true
    command          = __MIGRATE_COMMAND_HCL__
    secrets          = [{ name = "DATABASE_URL", valueFrom = aws_secretsmanager_secret.database_url.arn }]
    logConfiguration = { logDriver = "awslogs", options = local.log_options["migrate"] }
  }])
}

resource "aws_ecs_task_definition" "web" {
  family                   = "${local.prefix}-web"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.web_cpu
  memory                   = var.web_memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([{
    name             = "web"
    image            = "${aws_ecr_repository.app["web"].repository_url}:${local.bootstrap_tag}"
    essential        = true
    portMappings     = [{ name = "web", containerPort = var.web_port, protocol = "tcp", appProtocol = "http" }]
    secrets          = local.web_secrets
    logConfiguration = { logDriver = "awslogs", options = local.log_options["web"] }
  }])
}

# "task_definition" and "desired_count" belong to the deployment script (scripts/aws-deploy.sh), not to Terraform:
# an apply must not pull the services back to the bootstrap image or to zero tasks.
resource "aws_ecs_service" "api" {
  name            = "api"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.api.arn
  launch_type     = "FARGATE"
  desired_count   = 0

  health_check_grace_period_seconds  = 60
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = local.task_subnets
    security_groups  = [aws_security_group.api.id]
    assign_public_ip = local.assign_public_ip
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.api.arn
    container_name   = "api"
    container_port   = local.api_port
  }

  service_connect_configuration {
    enabled   = true
    namespace = aws_service_discovery_http_namespace.main.arn

    service {
      port_name = "api"
      client_alias {
        port     = local.api_port
        dns_name = "api"
      }
    }

    log_configuration {
      log_driver = "awslogs"
      options    = local.log_options["api"]
    }
  }

  depends_on = [aws_lb_listener_rule.api]

  lifecycle {
    ignore_changes = [task_definition, desired_count]
  }
}

resource "aws_ecs_service" "web" {
  name            = "web"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.web.arn
  launch_type     = "FARGATE"
  desired_count   = 0

  health_check_grace_period_seconds  = 60
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = local.task_subnets
    security_groups  = [aws_security_group.web.id]
    assign_public_ip = local.assign_public_ip
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.web.arn
    container_name   = "web"
    container_port   = var.web_port
  }

  # Client only: the web tasks resolve "api" and publish nothing in the namespace.
  service_connect_configuration {
    enabled   = true
    namespace = aws_service_discovery_http_namespace.main.arn

    log_configuration {
      log_driver = "awslogs"
      options    = local.log_options["web"]
    }
  }

  depends_on = [aws_lb_listener.http]

  lifecycle {
    ignore_changes = [task_definition, desired_count]
  }
}

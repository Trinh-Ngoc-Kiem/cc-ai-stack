# The password is generated for the duration of the run and handed to write-only attributes:
# it is never stored in the state or the plan. The connection string lives in Secrets Manager only.
ephemeral "random_password" "db" {
  length  = 32
  special = false
}

resource "aws_db_subnet_group" "main" {
  name       = local.prefix
  subnet_ids = aws_subnet.private[*].id
}

resource "aws_db_instance" "main" {
  identifier     = local.prefix
  engine         = "postgres"
  engine_version = "17"
  instance_class = var.db_instance_class

  allocated_storage     = 20
  max_allocated_storage = 100
  storage_type          = "gp3"
  storage_encrypted     = true

  db_name             = "app"
  username            = "app"
  password_wo         = ephemeral.random_password.db.result
  password_wo_version = var.db_password_version

  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [aws_security_group.db.id]
  publicly_accessible    = false
  multi_az               = var.multi_az

  backup_retention_period             = 7
  copy_tags_to_snapshot               = true
  iam_database_authentication_enabled = true
  auto_minor_version_upgrade          = true
  deletion_protection                 = local.protected
  skip_final_snapshot                 = !local.protected
  final_snapshot_identifier           = local.protected ? "${local.prefix}-final" : null

  lifecycle {
    # Turn this off on purpose, in a separate change, to remove an environment.
    prevent_destroy = true
  }
}

resource "aws_secretsmanager_secret" "database_url" {
  name                    = "${var.name}/${var.environment}/database-url"
  recovery_window_in_days = local.protected ? 7 : 0
}

resource "aws_secretsmanager_secret_version" "database_url" {
  secret_id                = aws_secretsmanager_secret.database_url.id
  secret_string_wo         = "postgresql://${aws_db_instance.main.username}:${ephemeral.random_password.db.result}@${aws_db_instance.main.address}:${aws_db_instance.main.port}/${aws_db_instance.main.db_name}?sslmode=require"
  secret_string_wo_version = var.db_password_version
}

# Filled by hand before the first deployment: "ignore_changes" keeps the value written in the console or the CLI.
resource "aws_secretsmanager_secret" "sentry_dsn" {
  count                   = var.sentry ? 1 : 0
  name                    = "${var.name}/${var.environment}/sentry-dsn"
  recovery_window_in_days = local.protected ? 7 : 0
}

resource "aws_secretsmanager_secret_version" "sentry_dsn" {
  count         = var.sentry ? 1 : 0
  secret_id     = aws_secretsmanager_secret.sentry_dsn[0].id
  secret_string = "set-me"

  lifecycle {
    ignore_changes = [secret_string]
  }
}

locals {
  secret_arns = concat([aws_secretsmanager_secret.database_url.arn], aws_secretsmanager_secret.sentry_dsn[*].arn)
}

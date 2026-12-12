# Settings of the __ENV_NAME__ environment. Edit freely: "cc-ai-stack update" never overwrites this file.
region = "us-east-1"
name   = "__AWS_NAME__"

# GitHub repository that deploys this environment, as owner/repo. Only its "__ENV_NAME__" GitHub Environment can assume the deploy role.
github_repository = "OWNER/REPO"

# Empty serves plain HTTP on the DNS name of the load balancer. A domain needs the Route 53 hosted zone that holds it.
domain         = ""
hosted_zone_id = ""

# Only dev may serve plain HTTP. Another environment needs a domain, or this switch for a first trial.
allow_plain_http = false

# A NAT gateway costs about 33 USD a month. Without it the tasks run in public subnets and accept traffic only from the load balancer.
nat_gateway = __ENV_IS_PROD__

api_cpu           = 256
api_memory        = __API_MEMORY__
web_cpu           = 256
web_memory        = 512
desired_count     = 1
db_instance_class = "db.t4g.micro"
multi_az          = false

# Raise it to rotate the database password (see docs/runbook-deploy.md).
db_password_version = 1

# Creates the SENTRY_DSN secret; put its value in Secrets Manager before the first deployment.
sentry = __ENV_SENTRY__

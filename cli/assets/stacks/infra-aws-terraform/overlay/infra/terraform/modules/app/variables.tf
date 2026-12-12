variable "name" {
  description = "Project name, lowercase letters, digits and hyphens. It prefixes every resource."
  type        = string

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,18}[a-z0-9]$", var.name))
    error_message = "name must be 2-20 characters: lowercase letters, digits and hyphens, starting with a letter."
  }
}

variable "environment" {
  description = "Environment name. Anything other than dev is treated as protected: its data cannot be deleted by accident."
  type        = string

  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "environment must be dev, staging or prod."
  }
}

variable "github_repository" {
  description = "GitHub repository allowed to deploy, as owner/repo."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", var.github_repository)) && var.github_repository != "OWNER/REPO"
    error_message = "Set github_repository to the owner/repo of the GitHub repository that deploys this environment."
  }
}

variable "domain" {
  description = "Domain name served by the load balancer. Empty serves plain HTTP on the DNS name of the load balancer, which only dev accepts without allow_plain_http."
  type        = string
  default     = ""

  validation {
    condition     = var.domain != "" || var.environment == "dev" || var.allow_plain_http
    error_message = "Only dev may serve plain HTTP. Set domain and hosted_zone_id, or allow_plain_http = true for a first trial."
  }
}

variable "hosted_zone_id" {
  description = "Route 53 hosted zone of the domain. Required with a domain: it validates the certificate and points the domain at the load balancer."
  type        = string
  default     = ""

  validation {
    condition     = var.domain == "" || var.hosted_zone_id != ""
    error_message = "A domain needs hosted_zone_id: the Route 53 hosted zone that validates the certificate."
  }
}

variable "nat_gateway" {
  description = "Run the tasks in private subnets behind a NAT gateway (about 33 USD a month). Without it they run in public subnets and accept traffic only from the load balancer."
  type        = bool
  default     = false
}

variable "api_cpu" {
  type    = number
  default = 256
}

variable "api_memory" {
  type    = number
  default = 512
}

variable "web_cpu" {
  type    = number
  default = 256
}

variable "web_memory" {
  type    = number
  default = 512
}

variable "web_port" {
  description = "Port the web container listens on."
  type        = number
  default     = __WEB_CONTAINER_PORT__
}

variable "desired_count" {
  description = "Tasks per service. The first deployment applies it: the services are created with zero tasks."
  type        = number
  default     = 1
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "multi_az" {
  description = "Standby database in a second zone: roughly doubles the database cost."
  type        = bool
  default     = false
}

variable "sentry" {
  description = "Create the SENTRY_DSN secret. Put its value in Secrets Manager before the first deployment."
  type        = bool
  default     = false
}

variable "db_password_version" {
  description = "Raise it to rotate the database password: the database and the DATABASE_URL secret then change together. Raise it too when an apply failed between the two."
  type        = number
  default     = 1
}

variable "allow_plain_http" {
  description = "Allow a staging or prod environment without a domain, which serves plain HTTP. Meant for a first trial only."
  type        = bool
  default     = false
}

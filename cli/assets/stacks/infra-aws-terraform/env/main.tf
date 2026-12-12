# Environment __ENV_NAME__. The infrastructure itself is in ../../modules/app; the settings are in terraform.tfvars.

terraform {
  required_version = ">= 1.11"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.7"
    }
  }
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = var.name
      Environment = "__ENV_NAME__"
      ManagedBy   = "terraform"
    }
  }
}

variable "region" {
  type = string
}

variable "name" {
  type = string
}

variable "github_repository" {
  type = string
}

variable "domain" {
  type    = string
  default = ""
}

variable "allow_plain_http" {
  type    = bool
  default = false
}

variable "db_password_version" {
  type    = number
  default = 1
}

variable "hosted_zone_id" {
  type    = string
  default = ""
}

variable "nat_gateway" {
  type    = bool
  default = false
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

variable "desired_count" {
  type    = number
  default = 1
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "multi_az" {
  type    = bool
  default = false
}

variable "sentry" {
  type    = bool
  default = false
}

module "app" {
  source = "../../modules/app"

  name                = var.name
  environment         = "__ENV_NAME__"
  github_repository   = var.github_repository
  domain              = var.domain
  hosted_zone_id      = var.hosted_zone_id
  allow_plain_http    = var.allow_plain_http
  db_password_version = var.db_password_version
  nat_gateway         = var.nat_gateway
  api_cpu             = var.api_cpu
  api_memory          = var.api_memory
  web_cpu             = var.web_cpu
  web_memory          = var.web_memory
  desired_count       = var.desired_count
  db_instance_class   = var.db_instance_class
  multi_az            = var.multi_az
  sentry              = var.sentry
}

output "github_variables" {
  description = "Variables of the GitHub Environment __ENV_NAME__."
  value       = module.app.github_variables
}

output "app_url" {
  value = module.app.app_url
}

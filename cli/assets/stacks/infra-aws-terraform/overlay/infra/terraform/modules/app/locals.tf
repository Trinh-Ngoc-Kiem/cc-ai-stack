data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

data "aws_availability_zones" "available" {
  state = "available"
}

locals {
  prefix     = "${var.name}-${var.environment}"
  account_id = data.aws_caller_identity.current.account_id
  region     = data.aws_region.current.region
  zones      = slice(data.aws_availability_zones.available.names, 0, 2)

  # Everything but dev keeps its data when someone runs apply or destroy by mistake.
  protected = var.environment != "dev"
  https     = var.domain != ""
  api_port  = 3001
}

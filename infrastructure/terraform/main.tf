variable "environment" {
  type = string
  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "Use a separate state for staging or production."
  }
}
variable "region" {
  default = "us-east-1"
}
variable "hostname" { type = string }
variable "certificate_arn" { type = string }
variable "image" {
  type = string
  validation {
    condition     = can(regex("^[0-9]{12}\\.dkr\\.ecr\\.[a-z0-9-]+\\.amazonaws\\.com/[a-z0-9/_-]+@sha256:[a-f0-9]{64}$", var.image))
    error_message = "Use an immutable ECR digest."
  }
}
variable "oidc_issuer" { type = string }
variable "oidc_client_id" { type = string }
variable "oidc_secret_arn" { type = string }
variable "app_db_secret_arn" { type = string }
variable "alerts_topic_arn" { type = string }
variable "approved" {
  type    = bool
  default = false
}
locals {
  name = "talli-${var.environment}"
}
data "aws_availability_zones" "zones" { state = "available" }
resource "aws_vpc" "main" {
  cidr_block           = "10.46.0.0/16"
  enable_dns_hostnames = true
  lifecycle {
    precondition {
      condition     = var.approved
      error_message = "Obtain deployment and cost approval first."
    }
  }
}
resource "aws_internet_gateway" "main" { vpc_id = aws_vpc.main.id }
resource "aws_subnet" "zone" {
  count             = 4
  vpc_id            = aws_vpc.main.id
  availability_zone = data.aws_availability_zones.zones.names[count.index % 2]
  cidr_block        = cidrsubnet(aws_vpc.main.cidr_block, 8, count.index)
}
locals {
  public  = slice(aws_subnet.zone[*].id, 0, 2)
  private = slice(aws_subnet.zone[*].id, 2, 4)
}
resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }
}
resource "aws_route_table_association" "public" {
  count          = 2
  subnet_id      = local.public[count.index]
  route_table_id = aws_route_table.public.id
}
resource "aws_security_group" "sg" {
  for_each = toset(["edge", "app", "db"])
  name     = "${local.name}-${each.key}"
  vpc_id   = aws_vpc.main.id
}
resource "aws_vpc_security_group_ingress_rule" "https" {
  security_group_id = aws_security_group.sg["edge"].id
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  cidr_ipv4         = "0.0.0.0/0"
}
resource "aws_vpc_security_group_egress_rule" "aws" {
  security_group_id = aws_security_group.sg["app"].id
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  cidr_ipv4         = "0.0.0.0/0"
}
locals {
  flows = { app = { source = "edge", port = 8093 }, db = { source = "app", port = 5432 } }
}
resource "aws_vpc_security_group_ingress_rule" "internal" {
  for_each                     = local.flows
  security_group_id            = aws_security_group.sg[each.key].id
  referenced_security_group_id = aws_security_group.sg[each.value.source].id
  ip_protocol                  = "tcp"
  from_port                    = each.value.port
  to_port                      = each.value.port
}
resource "aws_vpc_security_group_egress_rule" "internal" {
  for_each                     = local.flows
  security_group_id            = aws_security_group.sg[each.value.source].id
  referenced_security_group_id = aws_security_group.sg[each.key].id
  ip_protocol                  = "tcp"
  from_port                    = each.value.port
  to_port                      = each.value.port
}
resource "aws_db_subnet_group" "main" { subnet_ids = local.private }
resource "aws_db_instance" "main" {
  identifier                  = local.name
  engine                      = "postgres"
  engine_version              = "17"
  instance_class              = "db.t4g.micro"
  allocated_storage           = 20
  storage_type                = "gp3"
  storage_encrypted           = true
  publicly_accessible         = false
  db_name                     = "talli"
  username                    = "talli_admin"
  manage_master_user_password = true
  db_subnet_group_name        = aws_db_subnet_group.main.name
  vpc_security_group_ids      = [aws_security_group.sg["db"].id]
  backup_retention_period     = 7
  deletion_protection         = true
  final_snapshot_identifier   = "${local.name}-final"
}
resource "aws_s3_bucket" "files" {
  bucket_prefix = "${local.name}-"
  force_destroy = false
}
resource "aws_s3_bucket_public_access_block" "private" {
  bucket                  = aws_s3_bucket.files.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_versioning" "private" {
  bucket = aws_s3_bucket.files.id
  versioning_configuration { status = "Enabled" }
}
resource "aws_s3_bucket_server_side_encryption_configuration" "private" {
  bucket = aws_s3_bucket.files.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}
resource "aws_s3_bucket_policy" "tls" {
  bucket = aws_s3_bucket.files.id
  policy = jsonencode({ Version = "2012-10-17", Statement = [{
    Effect    = "Deny", Principal = "*", Action = "s3:*", Resource = [aws_s3_bucket.files.arn, "${aws_s3_bucket.files.arn}/*"],
    Condition = { Bool = { "aws:SecureTransport" = "false" } }
  }] })
}
resource "aws_sqs_queue" "dead" {
  name                      = "${local.name}-dead"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
}
resource "aws_sqs_queue" "runs" {
  name                       = local.name
  visibility_timeout_seconds = 660
  sqs_managed_sse_enabled    = true
  redrive_policy             = jsonencode({ deadLetterTargetArn = aws_sqs_queue.dead.arn, maxReceiveCount = 5 })
}
resource "aws_lb" "app" {
  name                       = local.name
  security_groups            = [aws_security_group.sg["edge"].id]
  subnets                    = local.public
  drop_invalid_header_fields = true
  depends_on                 = [aws_route_table_association.public]
}
resource "aws_lb_target_group" "app" {
  port        = 8093
  protocol    = "HTTP"
  target_type = "ip"
  vpc_id      = aws_vpc.main.id
  health_check { path = "/api/v1/health" }
}
resource "aws_lb_listener" "tls" {
  load_balancer_arn = aws_lb.app.arn
  port              = 443
  protocol          = "HTTPS"
  certificate_arn   = var.certificate_arn
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.app.arn
  }
}
output "alias" { value = aws_lb.app.dns_name }
output "database" { value = aws_db_instance.main.address }

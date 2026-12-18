mock_provider "aws" {
  mock_data "aws_availability_zones" {
    defaults = { names = ["us-east-1a", "us-east-1b"] }
  }
}
variables {
  environment       = "staging"
  hostname          = "test.example.invalid"
  certificate_arn   = "arn:aws:acm:us-east-1:123456789012:certificate/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
  image             = "123456789012.dkr.ecr.us-east-1.amazonaws.com/talli@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  oidc_issuer       = "https://issuer.example.invalid"
  oidc_client_id    = "fixture"
  oidc_secret_arn   = "arn:aws:secretsmanager:us-east-1:123456789012:secret:client"
  app_db_secret_arn = "arn:aws:secretsmanager:us-east-1:123456789012:secret:app"
  alerts_topic_arn  = "arn:aws:sns:us-east-1:123456789012:alerts"
}
run "requires_approval" {
  command         = plan
  expect_failures = [aws_vpc.main]
}
run "private_defaults" {
  command = plan
  variables { approved = true }
  assert {
    condition     = aws_db_instance.main.storage_encrypted && !aws_db_instance.main.publicly_accessible && aws_db_instance.main.deletion_protection
    error_message = "RDS must be private, encrypted and protected."
  }
  assert {
    condition     = aws_s3_bucket_public_access_block.private.restrict_public_buckets && aws_s3_bucket_public_access_block.private.block_public_policy && aws_sqs_queue.runs.sqs_managed_sse_enabled && aws_sqs_queue.dead.message_retention_seconds == 1209600
    error_message = "Check document and queue protections."
  }
  assert {
    condition     = aws_ecs_service.app.desired_count == 0 && aws_lb_listener.tls.protocol == "HTTPS"
    error_message = "Bootstrap must not run an unconfigured service."
  }
}

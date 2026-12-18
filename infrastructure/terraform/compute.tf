resource "aws_cloudwatch_log_group" "app" {
  name              = "/ecs/${local.name}"
  retention_in_days = 30
}
resource "aws_iam_role" "ecs" {
  for_each = toset(["task", "execution"])
  name     = "${local.name}-${each.key}"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{
    Effect = "Allow", Principal = { Service = "ecs-tasks.amazonaws.com" }, Action = "sts:AssumeRole"
  }] })
}
resource "aws_iam_role_policy" "task" {
  role = aws_iam_role.ecs["task"].id
  policy = jsonencode({ Version = "2012-10-17", Statement = [
    { Effect = "Allow", Action = ["s3:GetObject", "s3:PutObject"], Resource = "${aws_s3_bucket.files.arn}/*" },
    { Effect = "Allow", Action = ["sqs:ReceiveMessage", "sqs:SendMessage", "sqs:DeleteMessage"], Resource = aws_sqs_queue.runs.arn },
    { Effect = "Allow", Action = "sqs:SendMessage", Resource = aws_sqs_queue.dead.arn }
  ] })
}
data "aws_caller_identity" "current" {}
resource "aws_iam_role_policy" "execution" {
  role = aws_iam_role.ecs["execution"].id
  policy = jsonencode({ Version = "2012-10-17", Statement = [
    { Effect = "Allow", Action = "secretsmanager:GetSecretValue", Resource = [var.app_db_secret_arn, var.oidc_secret_arn] },
    { Effect = "Allow", Action = "ecr:GetAuthorizationToken", Resource = "*" },
    { Effect = "Allow", Action = ["ecr:GetDownloadUrlForLayer", "ecr:BatchGetImage", "ecr:BatchCheckLayerAvailability"], Resource = "arn:aws:ecr:${var.region}:${data.aws_caller_identity.current.account_id}:repository/${split("@", split(".amazonaws.com/", var.image)[1])[0]}" },
    { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.app.arn}:*" }
  ] })
}
resource "aws_ecs_cluster" "main" { name = local.name }
resource "aws_ecs_task_definition" "app" {
  family                   = local.name
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 512
  memory                   = 1024
  execution_role_arn       = aws_iam_role.ecs["execution"].arn
  task_role_arn            = aws_iam_role.ecs["task"].arn
  container_definitions = jsonencode([{
    name         = "talli", image = var.image, essential = true, user = "10001",
    portMappings = [{ containerPort = 8093, protocol = "tcp" }],
    environment = [for k, v in {
      SPRING_PROFILES_ACTIVE = "cloud", APP_ORIGIN = "https://${var.hostname}", AWS_REGION = var.region,
      OIDC_ISSUER            = var.oidc_issuer, OIDC_CLIENT_ID = var.oidc_client_id,
      DB_URL                 = "jdbc:postgresql://${aws_db_instance.main.endpoint}/talli",
      POSTGRES_USER          = "talli_app", TALLI_BUCKET = aws_s3_bucket.files.id,
      TALLI_QUEUE            = aws_sqs_queue.runs.url, TALLI_DLQ = aws_sqs_queue.dead.url
    } : { name = k, value = v }],
    secrets          = [{ name = "POSTGRES_PASSWORD", valueFrom = var.app_db_secret_arn }, { name = "OIDC_CLIENT_SECRET", valueFrom = var.oidc_secret_arn }],
    logConfiguration = { logDriver = "awslogs", options = { "awslogs-region" = var.region, "awslogs-group" = aws_cloudwatch_log_group.app.name, "awslogs-stream-prefix" = "app" } }
  }])
}
variable "activate_service" { default = false }
resource "aws_ecs_service" "app" {
  name                              = local.name
  cluster                           = aws_ecs_cluster.main.id
  task_definition                   = aws_ecs_task_definition.app.arn
  desired_count                     = var.activate_service ? 1 : 0
  launch_type                       = "FARGATE"
  health_check_grace_period_seconds = 120
  wait_for_steady_state             = true
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }
  network_configuration {
    subnets          = local.public
    assign_public_ip = true
    security_groups  = [aws_security_group.sg["app"].id]
  }
  load_balancer {
    target_group_arn = aws_lb_target_group.app.arn
    container_name   = "talli"
    container_port   = 8093
  }
  depends_on = [aws_wafv2_web_acl_association.app, aws_lb_listener.tls, aws_iam_role_policy.execution, aws_iam_role_policy.task, aws_s3_bucket_public_access_block.private]
}

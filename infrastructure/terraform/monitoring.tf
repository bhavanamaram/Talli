locals {
  metrics = {
    ApiLatency            = { pattern = "{ $.apiMs = * }", value = "$.apiMs" }
    ApiRequests           = { pattern = "{ $.apiMs = * }", value = "1" }
    ServerErrors          = { pattern = "{ $.statusCode >= 500 }", value = "1" }
    ImportDuration        = { pattern = "{ $.importMs = * }", value = "$.importMs" }
    MatchDuration         = { pattern = "{ $.reconcileMs = * }", value = "$.reconcileMs" }
    ConnectionUtilization = { pattern = "{ $.poolPercent = * }", value = "$.poolPercent" }
    JobFailures           = { pattern = "\"job_failure\"", value = "1" }
    DeliveryFailures      = { pattern = "\"delivery_failed\"", value = "1" }
  }
  queues = { Backlog = aws_sqs_queue.runs.name, DeadLetters = aws_sqs_queue.dead.name }
}
resource "aws_cloudwatch_log_metric_filter" "metric" {
  for_each       = local.metrics
  name           = each.key
  pattern        = each.value.pattern
  log_group_name = aws_cloudwatch_log_group.app.name
  metric_transformation {
    name          = each.key
    namespace     = local.name
    value         = each.value.value
    default_value = 0
  }
}
resource "aws_cloudwatch_metric_alarm" "queues" {
  for_each            = local.queues
  alarm_name          = "${local.name}-${each.key}"
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateNumberOfMessagesVisible"
  dimensions          = { QueueName = each.value }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 1
  threshold           = each.key == "Backlog" ? 20 : 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [var.alerts_topic_arn]
}
resource "aws_cloudwatch_metric_alarm" "service" {
  for_each            = { DeliveryFailures = 2, JobFailures = 0, ConnectionUtilization = 85, ApiLatency = 5000 }
  alarm_name          = "${local.name}-${each.key}"
  namespace           = local.name
  metric_name         = each.key
  statistic           = contains(["ApiLatency", "ConnectionUtilization"], each.key) ? "Maximum" : "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = each.value
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [var.alerts_topic_arn]
}
resource "aws_cloudwatch_metric_alarm" "errors" {
  alarm_name          = "${local.name}-error-rate"
  evaluation_periods  = 1
  threshold           = 2
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [var.alerts_topic_arn]
  metric_query {
    id          = "rate"
    expression  = "100*errors/requests"
    return_data = true
  }
  dynamic "metric_query" {
    for_each = { errors = "ServerErrors", requests = "ApiRequests" }
    content {
      id          = metric_query.key
      return_data = false
      metric {
        metric_name = metric_query.value
        namespace   = local.name
        period      = 300
        stat        = "Sum"
      }
    }
  }
}
resource "aws_cloudwatch_metric_alarm" "health" {
  alarm_name          = "${local.name}-no-healthy-target"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HealthyHostCount"
  dimensions          = { TargetGroup = aws_lb_target_group.app.arn_suffix, LoadBalancer = aws_lb.app.arn_suffix }
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 3
  threshold           = 1
  comparison_operator = "LessThanThreshold"
  treat_missing_data  = var.activate_service ? "breaching" : "notBreaching"
  alarm_actions       = [var.alerts_topic_arn]
}

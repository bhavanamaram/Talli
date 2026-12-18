package com.talli.common;

import com.zaxxer.hikari.HikariDataSource;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.UUID;
import org.slf4j.*;
import org.springframework.core.annotation.Order;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(-200)
class Telemetry extends OncePerRequestFilter {

  private static final Logger log = LoggerFactory.getLogger(Telemetry.class);
  private final HikariDataSource pool;

  Telemetry(HikariDataSource pool) {
    this.pool = pool;
  }

  @Scheduled(fixedDelay = 30000)
  public void connections() {
    var mx = pool.getHikariPoolMXBean();
    if (mx != null) log
      .atInfo()
      .addKeyValue(
        "poolPercent",
        (100.0 * mx.getActiveConnections()) / pool.getMaximumPoolSize()
      )
      .log("database");
  }

  @Override
  protected void doFilterInternal(
    HttpServletRequest request,
    HttpServletResponse response,
    FilterChain chain
  ) throws IOException, ServletException {
    long start = System.nanoTime();
    String id = UUID.randomUUID().toString();
    response.setHeader("X-Request-ID", id);
    try (var ignored = MDC.putCloseable("requestId", id)) {
      boolean completed = false;
      try {
        chain.doFilter(request, response);
        completed = true;
      } finally {
        String path = request.getRequestURI();
        if (path.startsWith("/api/")) {
          long ms = (System.nanoTime() - start) / 1000000;
          var event = log
            .atInfo()
            .addKeyValue("apiMs", ms)
            .addKeyValue("statusCode", completed ? response.getStatus() : 500);
          if (
            "POST".equals(request.getMethod()) && path.endsWith("/imports")
          ) event.addKeyValue("importMs", ms);
          event.log("api");
        }
      }
    }
  }
}

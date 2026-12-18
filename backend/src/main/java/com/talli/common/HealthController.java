package com.talli.common;

import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HealthController {
    private final JdbcTemplate jdbc;

    public HealthController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    record Health(String status) {}

    @GetMapping("/api/v1/health")
    public ResponseEntity<Health> readiness() {
        try {
            if (Boolean.TRUE.equals(jdbc.queryForObject(
                    "SELECT to_regnamespace('talli') IS NOT NULL", Boolean.class))) {
                return ResponseEntity.ok(new Health("UP"));
            }
        } catch (DataAccessException unavailable) {
            // Keep connection details out of the public probe.
        }
        return ResponseEntity.status(503).body(new Health("DOWN"));
    }
}

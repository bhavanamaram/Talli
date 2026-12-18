package com.talli.common;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

class HealthControllerTest {
    @Test
    void requiresMigratedDatabase() {
        var jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForObject(anyString(), eq(Boolean.class)))
                .thenReturn(true, false)
                .thenThrow(new DataAccessResourceFailureException("offline"));
        var controller = new HealthController(jdbc);
        assertEquals(200, controller.readiness().getStatusCode().value());
        assertEquals(503, controller.readiness().getStatusCode().value());
        assertEquals(503, controller.readiness().getStatusCode().value());
    }
}

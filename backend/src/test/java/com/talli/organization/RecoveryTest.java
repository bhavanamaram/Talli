package com.talli.organization;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.talli.reconciliation.Matcher;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

// Use only an isolated, migrated test database with no other worker.
@EnabledIfEnvironmentVariable(
  named = "RECOVERY_TEST_DB",
  matches = "jdbc:postgresql://127.0.0.1:.*"
)
class RecoveryTest {

  @Test
  void outboxCrashRedeliveryRollbackAndExhaustion() {
    try (var ds = new com.zaxxer.hikari.HikariDataSource()) {
      ds.setJdbcUrl(System.getenv("RECOVERY_TEST_DB"));
      ds.setUsername(System.getenv("POSTGRES_USER"));
      ds.setPassword(System.getenv("POSTGRES_PASSWORD"));
      ds.setMaximumPoolSize(2);
      exercise(ds);
    }
  }

  private void exercise(javax.sql.DataSource ds) {
    org.flywaydb.core.Flyway.configure()
      .dataSource(ds)
      .configuration(
        java.util.Map.of("flyway.postgresql.transactional.lock", "false")
      )
      .load()
      .migrate();
    var db = new JdbcTemplate(ds);
    var tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
    var org = UUID.randomUUID();
    var actor = UUID.randomUUID();
    var account = UUID.randomUUID();
    var batch = UUID.randomUUID();
    var id = UUID.randomUUID();
    var json = new ObjectMapper();
    var ws = spy(new WorkspaceService(db));
    var delivery = mock(Delivery.class);
    var worker = new MatchWorker(
      delivery,
      db,
      tx,
      new Imports(db, ws, json, new Documents("", null)),
      ws,
      json
    );
    db.update(
      "INSERT INTO talli.users VALUES (?,'test',?,'test@example.test')",
      actor,
      actor.toString()
    );
    db.update(
      "INSERT INTO talli.organizations(id,name) VALUES (?,'Recovery')",
      org
    );
    db.update(
      "INSERT INTO talli.accounts VALUES (?,?,'Recovery')",
      org,
      account
    );
    db.update(
      "INSERT INTO talli.import_batches(id,org,account,actor,filename,source,digest,mapping) VALUES (?,?,?,?,'test','Statement','hash','{}')",
      batch,
      org,
      account,
      actor
    );
    String insert =
      "INSERT INTO talli.runs(id,org,batch,actor,algorithm,configuration) VALUES (?,?,?,?,'weighted-v1',?)";
    String config = json.writeValueAsString(Matcher.Config.defaults());
    db.update(insert, id, org, batch, actor, config);
    doThrow(new IllegalStateException())
      .doNothing()
      .when(delivery)
      .send(id, false);
    assertThrows(IllegalStateException.class, worker::publish);
    db.update("UPDATE talli.runs SET next_send=now() WHERE id=?", id);
    worker.publish();
    verify(delivery, times(2)).send(id, false);
    db.update(
      "UPDATE talli.runs SET state='PROCESSING',attempts=1,started=now() WHERE id=?",
      id
    );
    assertFalse(worker.process(id));
    db.update(
      "UPDATE talli.runs SET started=now()-interval '11 minutes' WHERE id=?",
      id
    );
    assertTrue(worker.process(id));
    assertTrue(worker.process(id));
    assertEquals(
      1,
      db.queryForObject(
        "SELECT count(*) FROM talli.audit_events WHERE target=?",
        Integer.class,
        id
      )
    );
    assertEquals(
      2,
      db.queryForObject(
        "SELECT attempts FROM talli.runs WHERE id=?",
        Integer.class,
        id
      )
    );
    UUID failed = UUID.randomUUID();
    db.update(insert, failed, org, batch, actor, config);
    doThrow(new IllegalStateException("private detail"))
      .when(ws)
      .audit(any(), eq(org), eq("MATCHED"), eq("run"), eq(failed), anyString());
    for (int i = 1; i <= 3; i++) {
      db.update("UPDATE talli.runs SET available_at=now() WHERE id=?", failed);
      assertTrue(worker.process(failed));
      var row = db.queryForMap("SELECT * FROM talli.runs WHERE id=?", failed);
      assertEquals(i < 3 ? "QUEUED" : "FAILED", row.get("state"));
      assertEquals(i == 3, row.get("finished") != null);
      assertFalse(row.get("failure").toString().contains("private detail"));
      if (i < 3) assertFalse(worker.process(failed));
    }
    worker.publish();
    worker.publish();
    verify(delivery).send(failed, true);
    assertTrue(worker.process(failed));
    assertEquals(
      0,
      db.queryForObject(
        "SELECT count(*) FROM talli.entries WHERE org=?",
        Integer.class,
        org
      )
    );
  }
}

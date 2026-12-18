package com.talli.organization;

import com.talli.reconciliation.Matcher;
import com.talli.reconciliation.Matcher.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.*;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

@Component
@EnableScheduling
class MatchWorker {

  private final JdbcTemplate db;
  private final TransactionTemplate tx;
  private final Imports imports;
  private final WorkspaceService ws;
  private final ObjectMapper json;

  private final Delivery delivery;

  MatchWorker(
    Delivery delivery,
    JdbcTemplate db,
    TransactionTemplate tx,
    Imports imports,
    WorkspaceService ws,
    ObjectMapper json
  ) {
    this.delivery = delivery;
    this.db = db;
    this.tx = tx;
    this.imports = imports;
    this.ws = ws;
    this.json = json;
  }

  private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(
    MatchWorker.class
  );
  private static final String READY = """
  ((state='QUEUED' AND available_at<=now()) OR
    (state='PROCESSING' AND started<now()-interval '10 minutes'))
  """;

  @Scheduled(fixedDelay = 1500)
  public void poll() {
    try {
      if (delivery.local()) {
        db.queryForList(
          "SELECT id FROM talli.runs WHERE " +
            READY +
            " ORDER BY created LIMIT 1",
          UUID.class
        ).forEach(this::process);
      } else {
        publish();
        delivery.receive(this::process);
      }
    } catch (RuntimeException ex) {
      log.error("delivery_failed type={}", ex.getClass().getSimpleName());
    }
  }

  void publish() {
    // Lease first. A crash anywhere before delivery leaves the row eligible again.
    var jobs = db.queryForList(
      """
      UPDATE talli.runs SET next_send=now()+interval '60 seconds'
      WHERE id=(SELECT id FROM talli.runs WHERE next_send<=now() AND
      ((state='FAILED' AND NOT dead_sent) OR
      """ +
        READY +
        ") ORDER BY next_send LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id,state"
    );
    for (var row : jobs) {
      UUID id = (UUID) row.get("id");
      boolean failed = "FAILED".equals(row.get("state"));
      delivery.send(id, failed);
      if (failed) db.update(
        "UPDATE talli.runs SET dead_sent=true WHERE id=?",
        id
      );
    }
  }

  boolean process(UUID id) {
    var jobs = db.queryForList(
      """
      UPDATE talli.runs SET state='PROCESSING',started=clock_timestamp(),attempts=attempts+1
      WHERE id=? AND
      """ +
        READY +
        " RETURNING *",
      id
    );
    if (jobs.isEmpty()) {
      return db
        .queryForList(
          "SELECT state FROM talli.runs WHERE id=?",
          String.class,
          id
        )
        .stream()
        .allMatch(Set.of("COMPLETED", "FAILED", "CANCELLED")::contains);
    }
    var job = jobs.getFirst();
    int attempt = (int) job.get("attempts");
    long start = System.nanoTime();
    try {
      if (attempt > 3) throw new IllegalStateException("Lease exhausted");
      tx.executeWithoutResult(status -> match(job));
      return true;
    } catch (RuntimeException ex) {
      boolean invalid = ex instanceof IllegalArgumentException;
      boolean terminal = invalid || attempt >= 3;
      String reason = invalid
        ? "Check configuration or narrow the date window."
        : terminal
          ? "Processing stopped after three attempts. Start a new run."
          : "Processing interrupted. Retrying automatically.";
      int changed = db.update(
        """
        UPDATE talli.runs SET state=?,failure=?,finished=CASE WHEN ? THEN now() ELSE NULL END,
          available_at=now()+? * interval '1 second',next_send=now()
        WHERE id=? AND state='PROCESSING' AND attempts=?
        """,
        terminal ? "FAILED" : "QUEUED",
        reason,
        terminal,
        attempt * 5,
        id,
        attempt
      );
      log.warn(
        "job_failure attempt={} terminal={} type={}",
        attempt,
        terminal,
        ex.getClass().getSimpleName()
      );
      // A retry is durable in the outbox before the old delivery is acknowledged.
      return changed == 1;
    } finally {
      log
        .atInfo()
        .addKeyValue("reconcileMs", (System.nanoTime() - start) / 1000000)
        .log("reconciliation");
    }
  }

  static Item item(Map<String, Object> row) {
    return new Item(
      row.get("id").toString(),
      LocalDate.parse(row.get("day").toString()),
      Long.parseLong(row.get("cents").toString()),
      (String) row.get("memo"),
      (String) row.get("party"),
      (String) row.get("reference"),
      (String) row.get("kind")
    );
  }

  private void match(Map<String, Object> job) {
    UUID org = (UUID) job.get("org"),
      batch = (UUID) job.get("batch"),
      run = (UUID) job.get("id");
    ws.lock(org);
    if (
      db
        .queryForList(
          "SELECT id FROM talli.runs WHERE id=? AND state='PROCESSING' AND attempts=? FOR UPDATE",
          run,
          job.get("attempts")
        )
        .isEmpty()
    ) return;
    UUID account = db.queryForObject(
      "SELECT account FROM talli.import_batches WHERE org=? AND id=?",
      UUID.class,
      org,
      batch
    );
    var external = db
      .queryForList(
        """
        SELECT e.* FROM talli.external_rows e WHERE e.org=? AND e.batch=? AND e.error='' AND day IS NOT NULL
        AND NOT EXISTS(SELECT 1 FROM talli.links l WHERE l.org=e.org AND l.external=e.id) ORDER BY ordinal
        """,
        org,
        batch
      )
      .stream()
      .map(MatchWorker::item)
      .toList();
    var targets = imports
      .targets(org, account)
      .stream()
      .map(MatchWorker::item)
      .toList();
    Map<String, String> kinds = new HashMap<>();
    for (var t : targets) kinds.put(t.id(), t.kind());
    var result = Matcher.run(
      external,
      targets,
      json.readValue(job.get("configuration").toString(), Config.class)
    );
    if (!result.candidates().isEmpty()) db.batchUpdate(
      "INSERT INTO talli.candidates(org,run,external,kind,target,score,explanation,suggested,ambiguous) VALUES(?,?,?,?,?,?,?,?,?)",
      result
        .candidates()
        .stream()
        .map(e -> new Object[] {
          org,
          run,
          UUID.fromString(e.left()),
          kinds.get(e.right()),
          UUID.fromString(e.right()),
          e.score(),
          e.why(),
          result.selected().contains(e),
          result.ambiguous().contains(e),
        })
        .toList()
    );
    db.update(
      "UPDATE talli.runs SET state='COMPLETED',failure=NULL,finished=clock_timestamp() WHERE id=?",
      run
    );
    db.update(
      "UPDATE talli.import_batches SET released=true WHERE org=? AND id=?",
      org,
      batch
    );
    ws.audit(
      new WorkspaceService.User((UUID) job.get("actor"), ""),
      org,
      "MATCHED",
      "run",
      run,
      result.selected().size() + " proposals"
    );
  }
}

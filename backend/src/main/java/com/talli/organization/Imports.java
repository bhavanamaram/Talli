package com.talli.organization;

import static com.talli.organization.Finance.*;
import static org.springframework.http.HttpStatus.*;

import com.talli.imports.Statement;
import com.talli.organization.WorkspaceService.*;
import com.talli.reconciliation.Matcher;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@Service
@Transactional
class Imports {

  private final JdbcTemplate db;
  private final WorkspaceService ws;
  private final ObjectMapper json;

  private final Documents documents;

  Imports(JdbcTemplate db, WorkspaceService ws, ObjectMapper json, Documents documents) {
    this.documents = documents;
    this.db = db;
    this.ws = ws;
    this.json = json;
  }

  void authorize(User u, UUID org, boolean write) {
    if (write) ws.lock(org);
    permit(manager(ws.require(u, org, Access.VIEW)));
  }

  private Map<String, Object> one(String sql, Object... p) {
    return db
      .queryForList(sql, p)
      .stream()
      .findFirst()
      .orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
  }

  record Mapping(
    UUID account,
    String source,
    Map<String, Integer> columns,
    boolean confirm,
    String preview
  ) {}

  Object upload(
    User u,
    UUID org,
    MultipartFile file,
    String options
  ) throws java.io.IOException {
    authorize(u, org, false);
    Mapping map;
    try {
      map = json.readValue(options, Mapping.class);
    } catch (RuntimeException e) {
      throw new ResponseStatusException(BAD_REQUEST);
    }
    check(
      map != null &&
        map.account() != null &&
        map.source() != null &&
        Set.of(
          "Statement",
          "Payments",
          "Ledger",
          "Reimbursements",
          "Roster"
        ).contains(map.source())
    );
    one(
      "SELECT id FROM talli.accounts WHERE org=? AND id=?",
      org,
      map.account()
    );
    byte[] bytes = file.getBytes();
    String filename = Objects.toString(
      file.getOriginalFilename(),
      ""
    ).replaceAll("[\\p{Cntrl}]", "");
    check(filename.length() <= 255);
    String digest = Statement.hash(bytes);
    if (map.confirm()) authorize(u, org, true);
    var prior = db.queryForList(
      "SELECT id FROM talli.import_batches WHERE org=? AND account=? AND digest=?",
      UUID.class,
      org,
      map.account(),
      digest
    );
    if (!prior.isEmpty()) return Map.of(
      "batch",
      prior.getFirst(),
      "repeated",
      true
    );
    Statement.Sheet sheet;
    try {
      sheet = Statement.read(filename, bytes);
    } catch (IllegalArgumentException e) {
      return Map.of("issue", e.getMessage());
    } catch (Exception e) {
      throw new ResponseStatusException(BAD_REQUEST);
    }
    if (map.columns() == null) return Map.of(
      "headers",
      sheet.headers(),
      "sample",
      sheet.rows().stream().limit(5).toList(),
      "total",
      sheet.rows().size()
    );
    var known = db.queryForList(
      "SELECT reference,fingerprint FROM talli.external_rows WHERE org=? AND account=? AND error=''",
      org,
      map.account()
    );
    Set<String> refs = new HashSet<>(),
      fingerprints = new HashSet<>();
    for (var k : known) {
      refs.add((String) k.get("reference"));
      fingerprints.add((String) k.get("fingerprint"));
    }
    List<Statement.Row> rows;
    try {
      rows = Statement.normalize(
        sheet,
        map.columns(),
        map.source().equals("Roster"),
        refs,
        fingerprints
      );
    } catch (IllegalArgumentException e) {
      return Map.of("issue", e.getMessage());
    }
    String mapping = json.writeValueAsString(new TreeMap<>(map.columns()));
    String preview = Statement.hash(
      (
        digest +
        map.account() +
        map.source() +
        mapping +
        json.writeValueAsString(rows)
      ).getBytes(StandardCharsets.UTF_8)
    );
    if (!map.confirm()) return Map.of("rows", rows, "preview", preview);
    conflict(preview.equals(map.preview()));
    check(rows.stream().anyMatch(r -> r.error().isEmpty()));
    UUID id = UUID.randomUUID();
    db.update(
      """
      INSERT INTO talli.import_batches(id,org,account,actor,filename,source,digest,mapping,original)
      VALUES(?,?,?,?,?,?,?,?,?)
      """,
      id,
      org,
      map.account(),
      u.id(),
      filename,
      map.source(),
      digest,
      mapping,
      documents.store(org, id, bytes)
    );
    db.batchUpdate(
      """
      INSERT INTO talli.external_rows(org,batch,account,ordinal,raw,day,cents,memo,party,reference,fingerprint,warning,error)
      VALUES(?,?,?,?,?,?::date,?::bigint,?,?,?,?,?,?)
      """,
      rows
        .stream()
        .map(r -> new Object[] {
          org,
          id,
          map.account(),
          r.ordinal(),
          json.writeValueAsString(r.raw()),
          r.day().isEmpty() ? null : r.day(),
          r.cents().isEmpty() ? null : r.cents(),
          r.memo(),
          r.party(),
          r.reference(),
          r.fingerprint(),
          r.warning(),
          r.error(),
        })
        .toList()
    );
    ws.audit(u, org, "IMPORT", "batch", id, rows.size() + " rows");
    return Map.of(
      "batch",
      id,
      "run",
      queue(u, org, id, Matcher.Config.defaults())
    );
  }

  UUID queue(User u, UUID org, UUID batch, Matcher.Config config) {
    authorize(u, org, true);
    check(config != null);
    one("SELECT id FROM talli.import_batches WHERE org=? AND id=?", org, batch);
    conflict(
      db
        .queryForList(
          "SELECT 1 FROM talli.runs WHERE org=? AND batch=? AND state IN ('QUEUED','PROCESSING')",
          org,
          batch
        )
        .isEmpty()
    );
    UUID id = db.queryForObject(
      "INSERT INTO talli.runs(org,batch,actor,algorithm,configuration) VALUES(?,?,?,'weighted-v1',?) RETURNING id",
      UUID.class,
      org,
      batch,
      u.id(),
      json.writeValueAsString(config)
    );
    ws.audit(u, org, "QUEUE", "run", id, batch.toString());
    return id;
  }

  void cancel(User u, UUID org, UUID run) {
    authorize(u, org, true);
    conflict(
      db.update(
        "UPDATE talli.runs SET state='CANCELLED',finished=now() WHERE org=? AND id=? AND state='QUEUED'",
        org,
        run
      ) == 1
    );
    ws.audit(u, org, "CANCEL", "run", run, "");
  }

  Object list(User u, UUID org) {
    authorize(u, org, false);
    return db.queryForList(
      """
      SELECT b.id,b.filename,b.account,b.source,b.digest,b.mapping,b.created::text,a.name,r.id AS run,r.state,
      (SELECT count(*) FROM talli.external_rows e WHERE e.org=b.org AND e.batch=b.id AND e.error='') AS valid,
      (SELECT count(*) FROM talli.external_rows e WHERE e.org=b.org AND e.batch=b.id AND e.error='' AND e.day IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM talli.links l WHERE l.org=e.org AND l.external=e.id)) AS pending
      FROM talli.import_batches b JOIN talli.accounts a ON a.org=b.org AND a.id=b.account
      JOIN LATERAL (SELECT id,state FROM talli.runs WHERE org=b.org AND batch=b.id ORDER BY created DESC LIMIT 1) r ON true
      WHERE b.org=? ORDER BY b.created DESC
      """,
      org
    );
  }

  List<Map<String, Object>> targets(UUID org, UUID account) {
    return db.queryForList(
      """
      SELECT t.id,t.kind,t.day::text,t.cents::text,t.memo,t.party,t.reference,t.missing
      FROM talli.match_targets t WHERE t.org=? AND (t.account=? OR t.account IS NULL)
      AND NOT EXISTS(SELECT 1 FROM talli.links l WHERE l.org=t.org AND l.target=t.id AND l.kind=t.kind)
      UNION ALL
      SELECT e.id,'Transfer',e.day::text,(-e.cents)::text,'Transfer · '||a.name||' · '||e.memo,e.party,e.reference,false
      FROM talli.external_rows e JOIN talli.accounts a ON a.id=e.account AND a.org=e.org
      JOIN talli.import_batches ib ON ib.org=e.org AND ib.id=e.batch AND ib.released WHERE e.org=? AND e.account<>? AND e.error='' AND e.day IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM talli.links l WHERE l.org=e.org AND l.external=e.id)
      ORDER BY day DESC,id
      """,
      org,
      account,
      org,
      account
    );
  }

  Object detail(User u, UUID org, UUID batch) {
    authorize(u, org, false);
    var run = one(
      "SELECT id,state,algorithm,configuration,failure,attempts,started,finished,available_at FROM talli.runs WHERE org=? AND batch=? ORDER BY created DESC LIMIT 1",
      org,
      batch
    );
    var account = (UUID) one(
      "SELECT account FROM talli.import_batches WHERE org=? AND id=?",
      org,
      batch
    ).get("account");
    return Map.of(
      "run",
      run,
      "rows",
      db.queryForList(
        """
        SELECT e.id,e.ordinal,e.raw,e.day::text,e.cents::text,e.memo,e.party,e.reference,e.warning,e.error,
        (SELECT string_agg(l.kind,', ') FROM talli.links l WHERE l.org=e.org AND l.external=e.id) AS linked,
        EXISTS(SELECT 1 FROM talli.memberships m JOIN talli.users u ON m.person=u.id WHERE m.org=e.org AND m.active AND u.email=e.party) AS member
        FROM talli.external_rows e WHERE e.org=? AND e.batch=? ORDER BY ordinal
        """,
        org,
        batch
      ),
      "targets",
      targets(org, account),
      "candidates",
      db.queryForList(
        """
        SELECT c.*,EXISTS(SELECT 1 FROM talli.decisions d WHERE d.org=c.org AND d.run=c.run AND d.external=c.external AND d.target=c.target AND d.decision='REJECT') AS rejected
        FROM talli.candidates c WHERE c.org=? AND c.run=? ORDER BY suggested DESC,score DESC,target
        """,
        org,
        run.get("id")
      ),
      "history",
      db.queryForList(
        """
        SELECT d.external,d.kind,d.target,d.decision,d.created::text,d.note,u.email,d.run FROM talli.decisions d
        JOIN talli.external_rows e ON e.org=d.org AND e.id=d.external JOIN talli.users u ON d.actor=u.id
        WHERE d.org=? AND e.batch=? ORDER BY d.created DESC
        """,
        org,
        batch
      )
    );
  }

  record Review(
    UUID run,
    UUID external,
    String decision,
    List<UUID> targets,
    String note
  ) {}

  UUID log(
    User u,
    UUID org,
    Review r,
    UUID external,
    String kind,
    UUID target
  ) {
    UUID id = db.queryForObject(
      "INSERT INTO talli.decisions(org,run,external,kind,target,decision,actor,note) VALUES(?,?,?,?,?,?,?,?) RETURNING id",
      UUID.class,
      org,
      r.run(),
      external,
      kind,
      target,
      r.decision(),
      u.id(),
      r.note()
    );
    ws.audit(u, org, r.decision(), "external", external, id.toString());
    return id;
  }

  void link(
    User u,
    UUID org,
    Review r,
    UUID external,
    String kind,
    UUID target
  ) {
    UUID decision = log(u, org, r, external, kind, target);
    db.update(
      "INSERT INTO talli.links(org,external,kind,target,decision) VALUES(?,?,?,?,?)",
      org,
      external,
      kind,
      target,
      decision
    );
  }

  void review(User u, UUID org, Review r) {
    authorize(u, org, true);
    check(
      r.note() != null &&
        r.note().length() <= 500 &&
        r.decision() != null &&
        r.targets() != null &&
        r.targets().size() <= 20
    );
    var ext = one(
      """
      SELECT e.* FROM talli.external_rows e JOIN talli.runs j ON j.org=e.org AND j.batch=e.batch
      WHERE e.org=? AND e.id=? AND e.error='' AND e.day IS NOT NULL AND j.id=? AND j.state='COMPLETED'
      AND NOT EXISTS(SELECT 1 FROM talli.runs later WHERE later.org=j.org AND later.batch=j.batch AND later.created>j.created)
      """,
      org,
      r.external(),
      r.run()
    );
    var links = db.queryForList(
      "SELECT * FROM talli.links WHERE org=? AND external=?",
      org,
      r.external()
    );
    if ("UNDO".equals(r.decision())) {
      conflict(!links.isEmpty());
      check(!r.note().isBlank());
      for (var l : links) {
        String kind = (String) l.get("kind");
        UUID id = (UUID) l.get("target");
        log(u, org, r, r.external(), kind, id);
        if (kind.equals("Transfer")) {
          db.update(
            "DELETE FROM talli.links WHERE org=? AND external=? AND target=?",
            org,
            id,
            r.external()
          );
          log(u, org, r, id, kind, r.external());
        }
      }
      db.update(
        "DELETE FROM talli.links WHERE org=? AND external=?",
        org,
        r.external()
      );
      return;
    }
    conflict(links.isEmpty());
    if ("DUPLICATE".equals(r.decision())) {
      check(!r.note().isBlank());
      link(u, org, r, r.external(), "Duplicate", r.external());
      return;
    }
    check(
      !r.targets().isEmpty() &&
        new HashSet<>(r.targets()).size() == r.targets().size()
    );
    if ("REJECT".equals(r.decision())) {
      conflict(
        db
          .queryForList(
            "SELECT 1 FROM talli.decisions WHERE org=? AND run=? AND external=? AND target=? AND decision='REJECT'",
            org,
            r.run(),
            r.external(),
            r.targets().isEmpty() ? null : r.targets().getFirst()
          )
          .isEmpty()
      );
      check(r.targets().size() == 1);
      UUID id = r.targets().getFirst();
      var candidate = one(
        "SELECT kind FROM talli.candidates WHERE org=? AND run=? AND external=? AND target=?",
        org,
        r.run(),
        r.external(),
        id
      );
      log(u, org, r, r.external(), (String) candidate.get("kind"), id);
      return;
    }
    check("CONFIRM".equals(r.decision()));
    var available = targets(org, (UUID) ext.get("account"));
    long total = 0,
      cents = (long) ext.get("cents");
    for (UUID id : r.targets()) {
      var target = available
        .stream()
        .filter(t -> id.equals(t.get("id")))
        .findFirst()
        .orElseThrow(() -> new ResponseStatusException(CONFLICT));
      String kind = (String) target.get("kind");
      if (
        db
          .queryForList(
            "SELECT 1 FROM talli.decisions WHERE org=? AND run=? AND external=? AND target=? AND decision='REJECT'",
            org,
            r.run(),
            r.external(),
            id
          )
          .size() > 0
      ) check(!r.note().isBlank());
      long value = Long.parseLong((String) target.get("cents"));
      check(Long.signum(value) == Long.signum(cents));
      total += value;
      if (kind.equals("Transfer")) {
        check(r.targets().size() == 1);
        link(u, org, r, id, kind, r.external());
      }
      link(u, org, r, r.external(), kind, id);
    }
    conflict(total == cents);
  }
}

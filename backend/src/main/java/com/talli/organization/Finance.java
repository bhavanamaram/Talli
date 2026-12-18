package com.talli.organization;

import static org.springframework.http.HttpStatus.*;

import com.talli.organization.WorkspaceService.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional
class Finance {

  final JdbcTemplate db;
  final WorkspaceService ws;

  Finance(JdbcTemplate db, WorkspaceService ws) {
    this.db = db;
    this.ws = ws;
  }

  static void check(boolean ok) {
    if (!ok) throw new ResponseStatusException(BAD_REQUEST);
  }

  static void permit(boolean ok) {
    if (!ok) throw new ResponseStatusException(FORBIDDEN);
  }

  static void conflict(boolean ok) {
    if (!ok) throw new ResponseStatusException(CONFLICT);
  }

  static boolean manager(Membership m) {
    return m.role() == Role.OWNER || m.role() == Role.TREASURER;
  }

  Map<String, Object> one(String sql, Object... values) {
    return db
      .queryForList(sql, values)
      .stream()
      .findFirst()
      .orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
  }

  record Input(Map<String, String> fields) {
    String get(String key) {
      return Objects.toString(fields.get(key), "").strip();
    }

    String required(String key) {
      String s = get(key);
      check(!s.isEmpty());
      return s;
    }

    UUID id(String k) {
      return UUID.fromString(required(k));
    }

    LocalDate date(String k) {
      String s = required(k);
      check(s.matches("[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}"));
      return LocalDate.parse(s);
    }

    long amount() {
      String s = required("amount");
      check(s.matches("[1-9][0-9]{0,10}"));
      return Long.parseLong(s);
    }
  }

  static boolean transition(
    String from,
    String to,
    boolean own,
    boolean manage
  ) {
    return switch (to) {
      case "SUBMITTED" -> own &&
        (from.equals("DRAFT") || from.equals("NEEDS_INFORMATION"));
      case "CANCELLED" -> own &&
        (from.equals("DRAFT") || from.equals("SUBMITTED"));
      case "UNDER_REVIEW" -> manage && from.equals("SUBMITTED");
      case "NEEDS_INFORMATION", "APPROVED" -> manage &&
        from.equals("UNDER_REVIEW");
      case "REJECTED" -> manage &&
        (from.equals("SUBMITTED") || from.equals("UNDER_REVIEW"));
      case "PAID" -> manage && from.equals("APPROVED");
      default -> false;
    };
  }

  UUID post(
    User u,
    UUID o,
    UUID account,
    String kind,
    long cents,
    LocalDate day,
    String memo,
    String category,
    String party,
    String ref,
    String source,
    UUID reversal
  ) {
    check(
      Set.of("Opening", "Income", "Expense").contains(kind) &&
        !day.isAfter(LocalDate.now(ZoneOffset.UTC))
    );
    one("SELECT id FROM talli.accounts WHERE org=? AND id=?", o, account);
    UUID id = db.queryForObject(
      """
      INSERT INTO talli.entries(org,account,kind,amount,day,memo,category,party,reference,source,reversal,actor)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id
      """,
      UUID.class,
      o,
      account,
      kind,
      cents,
      day,
      memo,
      category,
      party,
      ref,
      source,
      reversal,
      u.id()
    );
    ws.audit(u, o, "POST", "entry", id, source);
    return id;
  }

  UUID write(
    User u,
    UUID o,
    UUID key,
    String action,
    Map<String, String> fields
  ) {
    ws.lock(o);
    var m = ws.require(u, o, Access.VIEW);
    boolean manage = manager(m);
    if (!Set.of("request", "transition").contains(action)) permit(manage);
    check(
      fields.size() < 20 &&
        fields
          .values()
          .stream()
          .allMatch(v -> v != null && v.length() <= 5000)
    );
    StringBuilder canonical = new StringBuilder(action);
    new TreeMap<>(fields).forEach((k, v) ->
      canonical
        .append(k.length())
        .append(':')
        .append(k)
        .append(v.length())
        .append(':')
        .append(v)
    );
    String hash;
    try {
      hash = HexFormat.of().formatHex(
        MessageDigest.getInstance("SHA-256").digest(
          canonical.toString().getBytes(StandardCharsets.UTF_8)
        )
      );
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
    var prior = db.queryForList(
      "SELECT payload,result FROM talli.operations WHERE org=? AND actor=? AND key=?",
      o,
      u.id(),
      key
    );
    if (!prior.isEmpty()) {
      conflict(hash.equals(prior.getFirst().get("payload")));
      return (UUID) prior.getFirst().get("result");
    }
    var f = new Input(fields);
    UUID result;
    try {
      result = switch (action) {
        case "account" -> {
          UUID a = db.queryForObject(
            "INSERT INTO talli.accounts(org,name) VALUES(?,?) ON CONFLICT DO NOTHING RETURNING id",
            UUID.class,
            o,
            f.required("name")
          );
          if (!f.get("amount").isBlank() && !f.get("amount").equals("0")) post(
            u,
            o,
            a,
            "Opening",
            f.amount(),
            f.date("day"),
            "Opening balance",
            "Equity",
            "",
            "",
            "Opening",
            null
          );
          yield a;
        }
        case "entry" -> {
          check(!f.get("kind").equals("Opening"));
          UUID manual = post(
            u,
            o,
            f.id("account"),
            f.required("kind"),
            f.amount(),
            f.date("day"),
            f.required("memo"),
            f.required("category"),
            f.get("party"),
            f.get("reference"),
            "Manual",
            null
          );
          db.update(
            "INSERT INTO talli.expense_tags VALUES(?,?,?,?)",
            o,
            manual,
            f.get("event"),
            f.get("committee")
          );
          yield manual;
        }
        case "reverse" -> {
          conflict(
            db
              .queryForList(
                "SELECT 1 FROM talli.links WHERE org=? AND kind='Ledger' AND target=?",
                o,
                f.id("id")
              )
              .isEmpty()
          );
          var e = one(
            "SELECT * FROM talli.entries WHERE org=? AND id=?",
            o,
            f.id("id")
          );
          conflict(
            Set.of("Manual", "Opening").contains(e.get("source")) &&
              db
                .queryForList(
                  "SELECT 1 FROM talli.entries WHERE org=? AND reversal=? UNION ALL SELECT 1 FROM talli.requests WHERE org=? AND payment=?",
                  o,
                  f.id("id"),
                  o,
                  f.id("id")
                )
                .isEmpty()
          );
          yield post(
            u,
            o,
            (UUID) e.get("account"),
            (String) e.get("kind"),
            (long) e.get("amount"),
            LocalDate.now(ZoneOffset.UTC),
            "Reversal · " + f.required("note"),
            (String) e.get("category"),
            (String) e.get("party"),
            "",
            "Reversal",
            f.id("id")
          );
        }
        case "request" -> {
          check(!f.date("day").isAfter(LocalDate.now(ZoneOffset.UTC)));
          UUID id = db.queryForObject(
            "INSERT INTO talli.requests(org,member,memo,category,event,day,amount) VALUES(?,?,?,?,?,?,?) RETURNING id",
            UUID.class,
            o,
            m.id(),
            f.required("memo"),
            f.required("category"),
            f.get("event"),
            f.date("day"),
            f.amount()
          );
          db.update(
            "UPDATE talli.requests SET committee=? WHERE org=? AND id=?",
            f.get("committee"),
            o,
            id
          );
          event(u, o, id, 0, "DRAFT", "");
          yield id;
        }
        case "transition" -> {
          UUID id = f.id("id");
          var r = one(
            "SELECT * FROM talli.requests WHERE org=? AND id=? AND (? OR member=?)",
            o,
            id,
            manage,
            m.id()
          );
          int v = (int) r.get("version");
          String to = f.required("state");
          boolean own = m.id().equals(r.get("member"));
          conflict(v == Integer.parseInt(f.required("version")));
          if (
            Set.of(
              "UNDER_REVIEW",
              "NEEDS_INFORMATION",
              "REJECTED",
              "APPROVED",
              "PAID"
            ).contains(to)
          ) permit(manage && !own);
          conflict(transition((String) r.get("state"), to, own, manage));
          if (
            Set.of("NEEDS_INFORMATION", "REJECTED").contains(to) ||
            r.get("state").equals("NEEDS_INFORMATION")
          ) f.required("note");
          UUID payment = null;
          if (to.equals("PAID") && !f.get("existing").isBlank()) {
            payment = f.id("existing");
            one(
              """
              SELECT e.id FROM talli.entries e LEFT JOIN talli.expense_tags t ON t.org=e.org AND t.entry=e.id
              WHERE e.org=? AND e.id=? AND e.source='Manual' AND e.kind='Expense'
              AND e.amount=? AND lower(e.category)=lower(?) AND e.day>=?
              AND coalesce(t.event,'')=? AND coalesce(t.committee,'')=?
              AND NOT EXISTS(SELECT 1 FROM talli.entries x WHERE x.org=e.org AND x.reversal=e.id)
              AND NOT EXISTS(SELECT 1 FROM talli.requests x WHERE x.org=e.org AND x.payment=e.id)
              """,
              o,
              payment,
              r.get("amount"),
              r.get("category"),
              r.get("day"),
              r.get("event"),
              r.get("committee")
            );
          } else if (to.equals("PAID")) {
            check(
              !f
                .date("day")
                .isBefore(((java.sql.Date) r.get("day")).toLocalDate())
            );
            payment = post(
              u,
              o,
              f.id("account"),
              "Expense",
              (long) r.get("amount"),
              f.date("day"),
              (String) r.get("memo"),
              (String) r.get("category"),
              r.get("member").toString(),
              f.required("reference"),
              "Reimbursement",
              null
            );
          }
          db.update(
            "UPDATE talli.requests SET state=?,version=version+1,payment=? WHERE org=? AND id=?",
            to,
            payment,
            o,
            id
          );
          if (payment != null) settle(o, "Reimbursement", id, payment);
          event(u, o, id, v + 1, to, f.get("note"));
          yield id;
        }
        case "campaign" -> {
          UUID id = db.queryForObject(
            "INSERT INTO talli.campaigns(org,name,due,amount) VALUES(?,?,?,?) RETURNING id",
            UUID.class,
            o,
            f.required("name"),
            f.date("due"),
            f.amount()
          );
          for (String email : new LinkedHashSet<>(
            Arrays.asList(
              f.required("members").toLowerCase(Locale.ROOT).split("[,\\s]+")
            )
          )) {
            var members = db.queryForList(
              "SELECT m.id FROM talli.memberships m JOIN talli.users u ON u.id=m.person WHERE m.org=? AND active AND u.email=?",
              UUID.class,
              o,
              email
            );
            check(members.size() == 1);
            db.update(
              "INSERT INTO talli.dues(org,campaign,member) VALUES(?,?,?)",
              o,
              id,
              members.getFirst()
            );
          }
          yield id;
        }
        case "waive", "collect" -> {
          UUID id = f.id("id");
          var d = one(
            "SELECT * FROM talli.balances WHERE org=? AND id=?",
            o,
            id
          );
          long left = (long) d.get("amount") - (long) d.get("paid");
          conflict(left > 0 && d.get("waiver") == null);
          if (action.equals("waive") || f.amount() != left) conflict(
            db
              .queryForList(
                "SELECT 1 FROM talli.links WHERE org=? AND kind='Dues' AND target=?",
                o,
                id
              )
              .isEmpty()
          );
          if (action.equals("waive")) db.update(
            "UPDATE talli.dues SET waiver=? WHERE org=? AND id=?",
            f.required("note"),
            o,
            id
          );
          else {
            conflict(f.amount() <= left);
            UUID entry = post(
              u,
              o,
              f.id("account"),
              "Income",
              f.amount(),
              f.date("day"),
              (String) d.get("name"),
              "Membership dues",
              d.get("member").toString(),
              f.get("reference"),
              "Dues",
              null
            );
            settle(o, "Dues", id, entry);
            db.update(
              "INSERT INTO talli.allocations VALUES(?,?,?)",
              o,
              id,
              entry
            );
          }
          yield id;
        }
        case "budget" -> {
          String scope = f.get("scope").isEmpty() ? "Category" : f.get("scope");
          check(Set.of("Category", "Event", "Committee").contains(scope));
          check(!f.date("end").isBefore(f.date("start")));
          conflict(
            db
              .queryForList(
                "SELECT id FROM talli.budgets WHERE org=? AND scope=? AND lower(category)=lower(?) AND start_day<=? AND end_day>=?",
                o,
                scope,
                f.required("category"),
                f.date("end"),
                f.date("start")
              )
              .isEmpty()
          );
          yield db.queryForObject(
            "INSERT INTO talli.budgets(org,scope,term,category,start_day,end_day,amount) VALUES(?,?,?,?,?,?,?) RETURNING id",
            UUID.class,
            o,
            scope,
            f.required("term"),
            f.required("category"),
            f.date("start"),
            f.date("end"),
            f.amount()
          );
        }
        case "amend" -> {
          var old = one(
            "SELECT amount FROM talli.budgets WHERE org=? AND id=?",
            o,
            f.id("id")
          );
          conflict(old.get("amount").toString().equals(f.required("previous")));
          db.update(
            "UPDATE talli.budgets SET amount=? WHERE org=? AND id=?",
            f.amount(),
            o,
            f.id("id")
          );
          db.update(
            "INSERT INTO talli.amendments(org,budget,actor,previous,updated,reason) VALUES(?,?,?,?,?,?)",
            o,
            f.id("id"),
            u.id(),
            old.get("amount"),
            f.amount(),
            f.required("note")
          );
          yield f.id("id");
        }
        default -> throw new ResponseStatusException(BAD_REQUEST);
      };
    } catch (IllegalArgumentException | DateTimeException e) {
      throw new ResponseStatusException(BAD_REQUEST);
    } catch (
      org.springframework.dao.EmptyResultDataAccessException
      | org.springframework.dao.DuplicateKeyException e
    ) {
      throw new ResponseStatusException(CONFLICT);
    }
    ws.audit(
      u,
      o,
      action,
      action.equals("transition") ? "request" : action,
      result,
      f.get("state") + " " + f.get("previous") + " " + f.get("amount")
    );
    db.update(
      "INSERT INTO talli.operations VALUES(?,?,?,?,?)",
      o,
      u.id(),
      key,
      hash,
      result
    );
    return result;
  }

  // When a reviewed obligation is settled, the existing evidence follows its posting.
  private void settle(UUID org, String kind, UUID obligation, UUID entry) {
    var linked = db.queryForList(
      "SELECT x.account FROM talli.links l JOIN talli.external_rows x ON x.org=l.org AND x.id=l.external WHERE l.org=? AND l.kind=? AND l.target=?",
      UUID.class,
      org,
      kind,
      obligation
    );
    if (linked.isEmpty()) return;
    conflict(
      linked
        .getFirst()
        .equals(
          db.queryForObject(
            "SELECT account FROM talli.entries WHERE org=? AND id=?",
            UUID.class,
            org,
            entry
          )
        )
    );
    db.update(
      "UPDATE talli.links SET kind='Ledger',target=? WHERE org=? AND kind=? AND target=?",
      entry,
      org,
      kind,
      obligation
    );
  }

  void event(User u, UUID o, UUID id, int version, String state, String note) {
    db.update(
      "INSERT INTO talli.request_events(org,request,version,state,note,actor) VALUES(?,?,?,?,?,?)",
      o,
      id,
      version,
      state,
      note,
      u.id()
    );
  }

  Map<String, Object> snapshot(User u, UUID o) {
    var m = ws.require(u, o, Access.VIEW);
    boolean all = manager(m);
    Map<String, Object> data = new HashMap<>();
    data.put("me", m.id());
    data.put("manage", all);
    data.put(
      "requests",
      db.queryForList(
        """
        SELECT r.id,r.member,r.memo,r.category,r.event,r.committee,r.payment,r.day::text,r.amount::text,r.state,r.version,u.email,
        (SELECT string_agg(e.state||CASE WHEN e.note='' THEN '' ELSE ' · '||e.note END,chr(10) ORDER BY e.version)
        FROM talli.request_events e WHERE e.org=r.org AND e.request=r.id) AS history
        FROM talli.requests r JOIN talli.memberships m ON m.org=r.org AND m.id=r.member JOIN talli.users u ON u.id=m.person
        WHERE r.org=? AND (? OR r.member=?) ORDER BY r.day DESC,r.id
        """,
        o,
        all,
        m.id()
      )
    );
    data.put(
      "dues",
      db.queryForList(
        """
        SELECT b.id,b.name,b.amount::text,b.paid::text,b.waiver,b.due::text,u.email FROM talli.balances b
        JOIN talli.memberships m ON m.org=b.org AND m.id=b.member JOIN talli.users u ON m.person=u.id
        WHERE b.org=? AND (? OR b.member=?) ORDER BY b.due,u.email
        """,
        o,
        all,
        m.id()
      )
    );
    data.put(
      "documents",
      db.queryForList(
        """
        SELECT d.id,d.request,d.entry,d.mime FROM talli.documents d LEFT JOIN talli.requests r ON r.org=d.org AND r.id=d.request
        WHERE d.org=? AND (? OR r.member=?)
        """,
        o,
        all,
        m.id()
      )
    );
    if (all) {
      data.put(
        "members",
        db.queryForList(
          "SELECT u.email FROM talli.memberships m JOIN talli.users u ON u.id=m.person WHERE org=? AND active ORDER BY email",
          o
        )
      );
      data.put(
        "accounts",
        db.queryForList(
          "SELECT id,name FROM talli.accounts WHERE org=? ORDER BY name",
          o
        )
      );
      data.put(
        "entries",
        db.queryForList(
          """
          SELECT e.id,e.account,e.kind,e.delta::text,e.day::text,e.memo,e.category,coalesce(t.event,pr.event,'') AS event,coalesce(t.committee,pr.committee,'') AS committee,coalesce(u.email,e.party) AS party,e.reference,e.source,e.reversal,a.name
          FROM talli.movements e JOIN talli.accounts a ON a.org=e.org AND a.id=e.account
          LEFT JOIN talli.expense_tags t ON t.org=e.org AND t.entry=coalesce(e.reversal,e.id) LEFT JOIN talli.requests pr ON pr.org=e.org AND pr.payment=e.id LEFT JOIN talli.memberships m ON m.org=e.org AND m.id::text=e.party AND e.source IN ('Dues','Reimbursement')
          LEFT JOIN talli.users u ON u.id=m.person WHERE e.org=? ORDER BY e.day DESC,e.posted DESC
          """,
          o
        )
      );
    }
    if (canReport(m)) {
      data.put("budgets", budgets(o));
      data.put(
        "summary",
        one(
          """
          SELECT coalesce(sum(delta),0)::text AS cash,coalesce(sum(delta) FILTER(WHERE kind='Income'),0)::text AS income,
          coalesce(sum(-delta) FILTER(WHERE kind='Expense'),0)::text AS expenses,
          (SELECT coalesce(sum(amount),0)::text FROM talli.requests WHERE org=? AND state='APPROVED') AS committed
          FROM talli.movements WHERE org=?
          """,
          o,
          o
        )
      );
    }
    return data;
  }

  static boolean canReport(Membership m) {
    return manager(m) || m.role() == Role.OFFICER || m.role() == Role.ADVISOR;
  }

  List<Map<String, Object>> budgets(UUID o) {
    return db.queryForList(
      """
               SELECT b.id,b.term,b.scope,b.category,b.start_day::text,b.end_day::text,b.amount::text,
               coalesce((SELECT sum(-e.delta) FROM talli.movements e LEFT JOIN talli.requests p ON p.org=e.org AND p.payment=e.id
               LEFT JOIN talli.expense_tags t ON t.org=e.org AND t.entry=coalesce(e.reversal,e.id)
      LEFT JOIN talli.entries original ON original.org=e.org AND original.id=e.reversal
      WHERE e.org=b.org AND e.kind='Expense' AND lower(CASE b.scope WHEN 'Event' THEN coalesce(p.event,t.event) WHEN 'Committee' THEN coalesce(p.committee,t.committee) ELSE e.category END)=lower(b.category)
               AND coalesce(p.day,original.day,e.day) BETWEEN b.start_day AND b.end_day),0)::text AS spent,
               coalesce((SELECT sum(r.amount) FROM talli.requests r WHERE r.org=b.org AND r.state='APPROVED'
               AND lower(CASE b.scope WHEN 'Event' THEN r.event WHEN 'Committee' THEN r.committee ELSE r.category END)=lower(b.category) AND r.day BETWEEN b.start_day AND b.end_day),0)::text AS committed
               FROM talli.budgets b WHERE b.org=? ORDER BY b.start_day DESC,b.category
               """,
      o
    );
  }
}

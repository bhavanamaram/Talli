package com.talli.organization;

import com.talli.organization.WorkspaceService.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
class Reports {

  private final Finance finance;
  private final WorkspaceService ws;
  private final org.springframework.jdbc.core.JdbcTemplate db;

  Reports(
    Finance finance,
    WorkspaceService ws,
    org.springframework.jdbc.core.JdbcTemplate db
  ) {
    this.finance = finance;
    this.ws = ws;
    this.db = db;
  }

  // Keep each section on one snapshot, even while payments are being posted.
  @Transactional(isolation = Isolation.REPEATABLE_READ, readOnly = true)
  Map<String, Object> read(User actor, UUID org) {
    var role = ws.require(actor, org, Access.VIEW);
    Finance.permit(Finance.canReport(role));
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("asOf", db.queryForObject("SELECT now()::text", String.class));
    result.put(
      "activity",
      db.queryForList(
        """
        SELECT to_char(day,'YYYY-MM') AS month,category,
        coalesce(sum(delta) FILTER(WHERE kind='Income'),0)::text AS income,
        coalesce(sum(-delta) FILTER(WHERE kind='Expense'),0)::text AS expenses,
        sum(delta)::text AS net FROM talli.movements
        WHERE org=? AND kind IN ('Income','Expense') GROUP BY 1,2 ORDER BY 1 DESC,2
        """,
        org
      )
    );
    result.put(
      "terms",
      db.queryForList(
        """
        SELECT t.term,t.start_day::text,t.end_day::text,
        coalesce(sum(delta) FILTER(WHERE kind='Income'),0)::text AS income,
        coalesce(sum(-delta) FILTER(WHERE kind='Expense'),0)::text AS expenses,
        coalesce(sum(delta),0)::text AS net
        FROM (SELECT DISTINCT org,term,start_day,end_day FROM talli.budgets WHERE org=?) t
        LEFT JOIN talli.movements e ON e.org=t.org AND e.day BETWEEN t.start_day AND t.end_day
        AND e.kind IN ('Income','Expense')
        GROUP BY t.term,t.start_day,t.end_day ORDER BY t.start_day DESC,t.term
        """,
        org
      )
    );
    result.put("budgets", finance.budgets(org));
    if (!Finance.manager(role)) return result;
    result.put(
      "accounts",
      db.queryForList(
        """
        SELECT a.name,coalesce(sum(e.delta),0)::text AS balance FROM talli.accounts a
        LEFT JOIN talli.movements e ON e.org=a.org AND e.account=a.id WHERE a.org=?
        GROUP BY a.id,a.name ORDER BY a.name
        """,
        org
      )
    );
    result.put(
      "requests",
      db.queryForList(
        """
        SELECT r.day::text,u.email,r.memo,r.state,r.amount::text FROM talli.requests r
        JOIN talli.memberships m ON m.org=r.org AND m.id=r.member JOIN talli.users u ON u.id=m.person
        WHERE r.org=? AND r.state<>'DRAFT' ORDER BY r.day DESC,r.id
        """,
        org
      )
    );
    result.put(
      "dues",
      db.queryForList(
        """
        SELECT d.name,u.email,d.due::text,d.amount::text,d.paid::text,
        (CASE WHEN d.waiver IS NULL THEN 0 ELSE d.amount-d.paid END)::text AS waived,
        (CASE WHEN d.waiver IS NULL THEN d.amount-d.paid ELSE 0 END)::text AS outstanding
        FROM talli.balances d JOIN talli.memberships m ON m.org=d.org AND m.id=d.member
        JOIN talli.users u ON u.id=m.person WHERE d.org=? ORDER BY d.due,d.name,u.email
        """,
        org
      )
    );
    result.put(
      "unresolved",
      db.queryForList(
        """
        SELECT r.day::text,a.name,b.filename,r.ordinal::text,r.memo,r.cents::text AS amount,r.warning
        FROM talli.external_rows r JOIN talli.import_batches b ON b.org=r.org AND b.id=r.batch
        JOIN talli.accounts a ON a.org=r.org AND a.id=r.account
        WHERE r.org=? AND r.error='' AND r.day IS NOT NULL
        AND NOT EXISTS(SELECT 1 FROM talli.links l WHERE l.org=r.org AND l.external=r.id)
        ORDER BY r.day DESC,b.created,r.ordinal
        """,
        org
      )
    );
    return result;
  }
}

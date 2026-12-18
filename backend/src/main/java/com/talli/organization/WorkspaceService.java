package com.talli.organization;

import static org.springframework.http.HttpStatus.*;

import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional
class WorkspaceService {

  enum Role {
    OWNER,
    TREASURER,
    OFFICER,
    MEMBER,
    ADVISOR,
  }

  enum Access {
    VIEW,
    MANAGE,
  }

  record User(UUID id, String email) {}

  record Membership(UUID id, Role role) {}

  record Org(UUID id, String name, Role role) {}

  record Member(UUID id, String email, Role role) {}

  record Invitation(UUID id, String email, Role role, String expires) {}

  record Directory(List<Member> members, List<Invitation> invitations) {}

  private final JdbcTemplate db;

  WorkspaceService(JdbcTemplate db) {
    this.db = db;
  }

  User identify(OidcUser principal) {
    if (
      !Boolean.TRUE.equals(principal.getEmailVerified()) ||
      principal.getEmail() == null ||
      principal.getEmail().isBlank() ||
      principal.getEmail().length() > 254
    ) throw new ResponseStatusException(FORBIDDEN);
    String email = principal.getEmail().toLowerCase(Locale.ROOT);
    UUID id = db.queryForObject(
      """
      INSERT INTO talli.users(issuer,subject,email) VALUES(?,?,?)
      ON CONFLICT(issuer,subject) DO UPDATE SET email=excluded.email RETURNING id
      """,
      UUID.class,
      principal.getIssuer().toString(),
      principal.getSubject(),
      email
    );
    return new User(id, email);
  }

  List<Org> list(User u) {
    return db.query(
      """
      SELECT o.id,name,role FROM talli.organizations o JOIN talli.memberships m ON m.org=o.id
      WHERE m.person=? AND active ORDER BY name,o.id
      """,
      (r, i) ->
        new Org(
          r.getObject(1, UUID.class),
          r.getString(2),
          Role.valueOf(r.getString(3))
        ),
      u.id
    );
  }

  void audit(
    User u,
    UUID org,
    String action,
    String entity,
    UUID target,
    String detail
  ) {
    db.update(
      "INSERT INTO talli.audit_events(org,actor,action,entity,target,detail) VALUES(?,?,?,?,?,?)",
      org,
      u.id,
      action,
      entity,
      target,
      detail
    );
  }

  UUID create(User u, String name) {
    UUID id = db.queryForObject(
      "INSERT INTO talli.organizations(name) VALUES(?) RETURNING id",
      UUID.class,
      name.strip()
    );
    db.update(
      "INSERT INTO talli.memberships(org,person,role) VALUES(?,?,'OWNER')",
      id,
      u.id
    );
    audit(u, id, "CREATE", "organization", id, "OWNER");
    return id;
  }

  void lock(UUID org) {
    if (
      db
        .queryForList(
          "SELECT id FROM talli.organizations WHERE id=? FOR UPDATE",
          org
        )
        .isEmpty()
    ) throw new ResponseStatusException(NOT_FOUND);
  }

  Membership require(User u, UUID org, Access access) {
    if (access == Access.MANAGE) lock(org);
    var m = db
      .query(
        "SELECT id,role FROM talli.memberships WHERE org=? AND person=? AND active",
        (r, i) ->
          new Membership(
            r.getObject(1, UUID.class),
            Role.valueOf(r.getString(2))
          ),
        org,
        u.id
      )
      .stream()
      .findFirst()
      .orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
    if (
      access == Access.MANAGE && m.role != Role.OWNER
    ) throw new ResponseStatusException(FORBIDDEN);
    return m;
  }

  Directory directory(User u, UUID org) {
    var me = require(u, org, Access.VIEW);
    var members = db.query(
      """
      SELECT m.id,email,role FROM talli.memberships m JOIN talli.users p ON p.id=m.person
      WHERE org=? AND active AND (? OR m.id=?) ORDER BY email
      """,
      (r, i) ->
        new Member(
          r.getObject(1, UUID.class),
          r.getString(2),
          Role.valueOf(r.getString(3))
        ),
      org,
      me.role == Role.OWNER,
      me.id
    );
    List<Invitation> invites =
      me.role != Role.OWNER
        ? List.of()
        : db.query(
            """
            SELECT id,email,role,expires FROM talli.invitations WHERE org=? AND closed IS NULL
            AND expires>now() ORDER BY expires DESC
            """,
            (r, i) ->
              new Invitation(
                r.getObject(1, UUID.class),
                r.getString(2),
                Role.valueOf(r.getString(3)),
                r.getTimestamp(4).toInstant().toString()
              ),
            org
          );
    return new Directory(members, invites);
  }

  private String digest(String token) {
    try {
      return HexFormat.of().formatHex(
        MessageDigest.getInstance("SHA-256").digest(
          token.getBytes(StandardCharsets.UTF_8)
        )
      );
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  String invite(User u, UUID org, String address, Role role) {
    var me = require(u, org, Access.MANAGE);
    if (role == Role.OWNER) throw new ResponseStatusException(BAD_REQUEST);
    String email = address.toLowerCase(Locale.ROOT);
    if (
      !db
        .queryForList(
          """
          SELECT 1 FROM talli.memberships m JOIN talli.users p ON p.id=m.person
          WHERE org=? AND active AND email=? UNION ALL
          SELECT 1 FROM talli.invitations WHERE org=? AND email=? AND closed IS NULL AND expires>now()
          """,
          org,
          email,
          org,
          email
        )
        .isEmpty()
    ) throw new ResponseStatusException(CONFLICT);
    byte[] bytes = new byte[32];
    new SecureRandom().nextBytes(bytes);
    String token = HexFormat.of().formatHex(bytes);
    UUID id = db.queryForObject(
      """
      INSERT INTO talli.invitations(org,inviter,email,role,digest) VALUES(?,?,?,?,?) RETURNING id
      """,
      UUID.class,
      org,
      me.id,
      email,
      role.name(),
      digest(token)
    );
    audit(u, org, "ISSUE", "invitation", id, role.name());
    return token;
  }

  void revoke(User u, UUID org, UUID id) {
    require(u, org, Access.MANAGE);
    if (
      db.update(
        "UPDATE talli.invitations SET closed='REVOKED' WHERE org=? AND id=? AND closed IS NULL",
        org,
        id
      ) != 1
    ) throw new ResponseStatusException(NOT_FOUND);
    audit(u, org, "REVOKE", "invitation", id, "");
  }

  UUID accept(User u, String token) {
    String hash = digest(token);
    UUID org = db
      .queryForList(
        "SELECT org FROM talli.invitations WHERE digest=? AND email=?",
        UUID.class,
        hash,
        u.email
      )
      .stream()
      .findFirst()
      .orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
    lock(org);
    var invitation = db
      .query(
        """
        UPDATE talli.invitations SET closed='USED' WHERE org=? AND digest=? AND email=?
        AND closed IS NULL AND expires>clock_timestamp() RETURNING id,role
        """,
        (r, i) ->
          new Invitation(
            r.getObject(1, UUID.class),
            u.email,
            Role.valueOf(r.getString(2)),
            ""
          ),
        org,
        hash,
        u.email
      )
      .stream()
      .findFirst()
      .orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
    var ids = db.queryForList(
      """
      INSERT INTO talli.memberships(org,person,role) VALUES(?,?,?)
      ON CONFLICT(org,person) DO UPDATE SET active=true,role=excluded.role
      WHERE NOT memberships.active RETURNING id
      """,
      UUID.class,
      org,
      u.id,
      invitation.role.name()
    );
    if (ids.isEmpty()) throw new ResponseStatusException(CONFLICT);
    audit(
      u,
      org,
      "ACCEPT",
      "invitation",
      invitation.id,
      invitation.role.name()
    );
    audit(u, org, "JOIN", "membership", ids.getFirst(), invitation.role.name());
    return org;
  }

  void change(User u, UUID org, UUID id, Role role, boolean transfer) {
    var me = require(u, org, Access.MANAGE);
    if (
      me.id.equals(id) || role == Role.OWNER
    ) throw new ResponseStatusException(BAD_REQUEST);
    String previous = db
      .queryForList(
        "SELECT role FROM talli.memberships WHERE org=? AND id=? AND active",
        String.class,
        org,
        id
      )
      .stream()
      .findFirst()
      .orElseThrow(() -> new ResponseStatusException(NOT_FOUND));
    if (transfer) {
      db.update(
        "UPDATE talli.memberships SET role='MEMBER' WHERE org=? AND id=?",
        org,
        me.id
      );
      role = Role.OWNER;
    }
    if (role == null) db.update(
      "UPDATE talli.memberships SET active=false WHERE org=? AND id=?",
      org,
      id
    );
    else db.update(
      "UPDATE talli.memberships SET role=? WHERE org=? AND id=?",
      role.name(),
      org,
      id
    );
    audit(
      u,
      org,
      transfer ? "TRANSFER" : role == null ? "REMOVE" : "ROLE",
      "membership",
      id,
      previous + " -> " + (role == null ? "inactive" : role.name())
    );
  }

  void handoff(User u, UUID org, UUID outgoing, UUID incoming) {
    require(u, org, Access.MANAGE);
    Finance.check(!outgoing.equals(incoming));
    Finance.conflict(
      db.update(
        """
        UPDATE talli.memberships SET role='MEMBER'
        WHERE org=? AND id=? AND active AND role='TREASURER'
        """,
        org,
        outgoing
      ) == 1
    );
    Finance.conflict(
      db.update(
        """
        UPDATE talli.memberships SET role='TREASURER'
        WHERE org=? AND id=? AND active AND role IN ('MEMBER','OFFICER','ADVISOR')
        """,
        org,
        incoming
      ) == 1
    );
    audit(
      u,
      org,
      "HANDOFF",
      "membership",
      incoming,
      "Former treasurer " + outgoing + " now MEMBER"
    );
  }
}

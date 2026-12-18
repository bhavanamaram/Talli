package com.talli.organization;

import static com.talli.organization.Finance.*;

import com.talli.organization.WorkspaceService.*;
import java.util.*;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional
class Receipts {

  private final Finance f;
  private final WorkspaceService ws;
  private final org.springframework.jdbc.core.JdbcTemplate db;
  private final Documents documents;

  Receipts(
    Finance f,
    WorkspaceService ws,
    org.springframework.jdbc.core.JdbcTemplate db,
    Documents documents
  ) {
    this.f = f;
    this.ws = ws;
    this.db = db;
    this.documents = documents;
  }

  static boolean valid(String type, byte[] bytes) {
    if (bytes.length < 8 || bytes.length > 5242880) return false;
    String prefix = HexFormat.of().formatHex(bytes, 0, 8);
    return (
      ("image/png".equals(type) && prefix.equals("89504e470d0a1a0a")) ||
      ("image/jpeg".equals(type) && prefix.startsWith("ffd8ff")) ||
      ("application/pdf".equals(type) && prefix.startsWith("255044462d"))
    );
  }

  UUID upload(
    User u,
    UUID o,
    UUID target,
    boolean entry,
    MultipartFile file
  ) throws java.io.IOException {
    ws.lock(o);
    var m = ws.require(u, o, Access.VIEW);
    if (entry) {
      permit(manager(m));
      f.one("SELECT id FROM talli.entries WHERE org=? AND id=?", o, target);
    } else f.one(
      "SELECT id FROM talli.requests WHERE org=? AND id=? AND member=? AND state IN ('DRAFT','NEEDS_INFORMATION')",
      o,
      target,
      m.id()
    );
    byte[] bytes = file.getBytes();
    check(valid(file.getContentType(), bytes));
    UUID id = UUID.randomUUID();
    db.update(
      "INSERT INTO talli.documents(org,id,request,entry,mime,body) VALUES(?,?,?,?,?,?)",
      o,
      id,
      entry ? null : target,
      entry ? target : null,
      file.getContentType(),
      documents.store(o, id, bytes)
    );
    ws.audit(u, o, "UPLOAD", "document", id, target.toString());
    return id;
  }

  ResponseEntity<byte[]> download(User u, UUID o, UUID id) {
    var m = ws.require(u, o, Access.VIEW);
    var doc = f.one(
      """
      SELECT d.mime,d.body FROM talli.documents d LEFT JOIN talli.requests r ON r.org=d.org AND r.id=d.request
      WHERE d.org=? AND d.id=? AND (? OR r.member=?)
      """,
      o,
      id,
      manager(m),
      m.id()
    );
    String mime = (String) doc.get("mime");
    byte[] bytes = documents.read(o, id, (byte[]) doc.get("body"));
    return ResponseEntity.ok()
      .cacheControl(CacheControl.noStore())
      .header(
        "Content-Disposition",
        "attachment; filename=receipt." + mime.substring(mime.indexOf('/') + 1)
      )
      .contentType(MediaType.parseMediaType(mime))
      .body(bytes);
  }
}

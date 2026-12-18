package com.talli.organization;

import com.talli.organization.WorkspaceService.*;
import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
class WorkspaceController {

  private final WorkspaceService service;

  private final Reports reports;
  private final Imports imports;
  private final Finance finance;
  private final Receipts receipts;

  WorkspaceController(
    Reports reports,
    Imports imports,
    WorkspaceService service,
    Finance finance,
    Receipts receipts
  ) {
    this.reports = reports;
    this.imports = imports;
    this.finance = finance;
    this.receipts = receipts;
    this.service = service;
  }

  record Name(@NotBlank @Size(max = 80) String name) {}

  record Invite(
    @Email @NotBlank @Size(max = 254) String email,
    @NotNull Role role
  ) {}

  record Token(@NotNull @Pattern(regexp = "[0-9a-f]{64}") String token) {}

  record Assignment(@NotNull Role role) {}

  record Session(
    String email,
    String csrf,
    List<Org> organizations,
    boolean demo
  ) {}

  @ModelAttribute(value = "actor", binding = false)
  User actor(
    @AuthenticationPrincipal OidcUser principal,
    HttpServletRequest request
  ) {
    if (!request.getMethod().equals("GET")) {
      var session = request.getSession();
      synchronized (session) {
        long minute = System.currentTimeMillis() / 60000;
        if (!Objects.equals(session.getAttribute("minute"), minute)) {
          session.setAttribute("minute", minute);
          session.setAttribute("count", 0);
        }
        int count = (int) session.getAttribute("count");
        if (count >= 40) throw new ResponseStatusException(
          HttpStatus.TOO_MANY_REQUESTS
        );
        session.setAttribute("count", count + 1);
      }
    }
    return service.identify(principal);
  }

  @GetMapping("/me")
  Session me(
    @ModelAttribute(value = "actor", binding = false) User u,
    CsrfToken csrf,
    @AuthenticationPrincipal OidcUser p
  ) {
    return new Session(
      u.email(),
      csrf.getToken(),
      service.list(u),
      p.getIssuer().toString().startsWith("http://127.0.0.1:")
    );
  }

  @GetMapping("/organizations")
  List<Org> list(@ModelAttribute(value = "actor", binding = false) User u) {
    return service.list(u);
  }

  @PostMapping("/organizations")
  UUID create(
    @ModelAttribute(value = "actor", binding = false) User u,
    @Valid @RequestBody Name data
  ) {
    return service.create(u, data.name);
  }

  @GetMapping("/organizations/{org}/members")
  Directory members(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org
  ) {
    return service.directory(u, org);
  }

  @PostMapping("/organizations/{org}/invitations")
  Map<String, String> invite(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org,
    @Valid @RequestBody Invite data
  ) {
    return Map.of("token", service.invite(u, org, data.email, data.role));
  }

  @DeleteMapping("/organizations/{org}/invitations/{id}")
  void revoke(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org,
    @PathVariable UUID id
  ) {
    service.revoke(u, org, id);
  }

  @PostMapping("/invitations/accept")
  UUID accept(
    @ModelAttribute(value = "actor", binding = false) User u,
    @Valid @RequestBody Token data
  ) {
    return service.accept(u, data.token);
  }

  @PatchMapping("/organizations/{org}/members/{id}")
  void assign(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org,
    @PathVariable UUID id,
    @Valid @RequestBody Assignment data
  ) {
    service.change(u, org, id, data.role, false);
  }

  @DeleteMapping("/organizations/{org}/members/{id}")
  void remove(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org,
    @PathVariable UUID id
  ) {
    service.change(u, org, id, null, false);
  }

  @PostMapping("/organizations/{org}/transfer/{id}")
  void transfer(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org,
    @PathVariable UUID id
  ) {
    service.change(u, org, id, null, true);
  }

  @GetMapping("/organizations/{org}/finance")
  Map<String, Object> snapshot(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org
  ) {
    return finance.snapshot(u, org);
  }

  @PostMapping("/organizations/{org}/finance/{action}")
  UUID write(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org,
    @PathVariable String action,
    @RequestHeader("Idempotency-Key") UUID key,
    @RequestBody Map<String, String> data
  ) {
    return finance.write(u, org, key, action, data);
  }

  @PostMapping("/organizations/{org}/documents/{target}")
  UUID upload(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org,
    @PathVariable UUID target,
    @RequestParam boolean entry,
    @RequestParam org.springframework.web.multipart.MultipartFile file
  ) throws java.io.IOException {
    return receipts.upload(u, org, target, entry, file);
  }

  @GetMapping("/organizations/{org}/documents/{id}")
  org.springframework.http.ResponseEntity<byte[]> download(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org,
    @PathVariable UUID id
  ) {
    return receipts.download(u, org, id);
  }

  @PostMapping("/organizations/{org}/imports")
  Object uploadStatement(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org,
    @RequestParam org.springframework.web.multipart.MultipartFile file,
    @RequestParam String options
  ) throws java.io.IOException {
    return imports.upload(u, org, file, options);
  }

  @GetMapping("/organizations/{org}/imports")
  Object batches(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org
  ) {
    return imports.list(u, org);
  }

  @GetMapping("/organizations/{org}/imports/{batch}")
  Object details(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org,
    @PathVariable UUID batch
  ) {
    return imports.detail(u, org, batch);
  }

  @PostMapping("/organizations/{org}/imports/{batch}/runs")
  UUID rerun(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org,
    @PathVariable UUID batch,
    @RequestBody com.talli.reconciliation.Matcher.Config config
  ) {
    return imports.queue(u, org, batch, config);
  }

  @PostMapping("/organizations/{org}/runs/{run}/cancel")
  void cancel(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org,
    @PathVariable UUID run
  ) {
    imports.cancel(u, org, run);
  }

  @PostMapping("/organizations/{org}/review")
  void review(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org,
    @RequestBody Imports.Review review
  ) {
    imports.review(u, org, review);
  }

  @GetMapping("/organizations/{org}/reports")
  Object reports(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org
  ) {
    return reports.read(u, org);
  }

  record Handoff(@NotNull UUID outgoing, @NotNull UUID incoming) {}

  @PostMapping("/organizations/{org}/handoff")
  void handoff(
    @ModelAttribute(value = "actor", binding = false) User u,
    @PathVariable UUID org,
    @Valid @RequestBody Handoff change
  ) {
    service.handoff(u, org, change.outgoing(), change.incoming());
  }
}

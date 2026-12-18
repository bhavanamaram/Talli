import { login } from "./session.mjs";
import assert from "node:assert/strict";
const a = await login("maya"),
  b = await login("leo"),
  outsider = await login("zoe");
const root = "/organizations";
const x = await a("POST", root, { name: "Climbing Club" }),
  y = await b("POST", root, { name: "Film Club" });
const X = root + "/" + x,
  Y = root + "/" + y;
const invite = async (role = "OFFICER") =>
  a("POST", X + "/invitations", { role, email: "leo@example.test" });
const accept = "/invitations/accept";
await b("GET", X + "/members", undefined, 404);
await a("GET", Y + "/members", undefined, 404);
const revoked = await invite();
const pending = (await a("GET", X + "/members")).invitations[0];
await b("DELETE", Y + "/invitations/" + pending.id, undefined, 404);
await a("DELETE", X + "/invitations/" + pending.id);
await b("POST", accept, revoked, 404);
await a(
  "POST",
  X + "/invitations",
  { role: "OWNER", email: "leo@example.test" },
  400,
);
const token = await invite();
await outsider("POST", accept, token, 404);
await b("POST", accept, token);
await b("POST", accept, token, 404);
assert.equal((await b("GET", X + "/members")).members.length, 1);
assert.equal((await b("GET", root)).find((o) => o.id === x).role, "OFFICER");
await b(
  "POST",
  X + "/invitations",
  { email: "zoe@example.test", role: "MEMBER" },
  403,
);
const id = (await b("GET", X + "/members")).members[0].id;
await b("PATCH", Y + "/members/" + id, { role: "MEMBER" }, 404);
await b("PATCH", X + "/members/" + id, { role: "TREASURER" }, 403);
await a("PATCH", X + "/members/" + id, { role: "TREASURER" });
await a("DELETE", X + "/members/" + id);
await b("GET", X + "/members", undefined, 404);
await b("POST", accept, await invite("MEMBER"));
await a("POST", X + "/transfer/" + id);
await a("DELETE", X + "/members/" + id, undefined, 403);
assert.equal((await b("GET", root)).find((o) => o.id === x).role, "OWNER");
console.log(
  "Passed: OIDC, CSRF, tenant boundaries, revocation, identity binding, replay, roles, removal, rejoin, transfer",
);

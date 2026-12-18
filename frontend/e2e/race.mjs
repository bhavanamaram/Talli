import { login } from "./session.mjs";
import assert from "node:assert/strict";
const a = await login("leo"),
  b = await login("leo");
const org = (await a("GET", "/organizations")).find(
  (o) => o.name === "Robotics Society",
).id;
const base = "/organizations/" + org;
const batch = (await a("GET", base + "/imports")).find(
  (r) => r.filename === "November.csv",
);
const get = () => a("GET", base + "/imports/" + batch.id);
const d = await get();
const row = d.rows.find((r) => r.reference === "POS-701");
assert(!row.linked);
const candidate = d.candidates.find(
  (c) => c.external === row.id && c.suggested,
);
const body = {
  run: d.run.id,
  external: row.id,
  decision: "CONFIRM",
  targets: [candidate.target],
  note: "Two-session check",
};
const statuses = await Promise.all(
  [a, b].map((who) => who("POST", base + "/review", body, "raw")),
);
assert.deepEqual(statuses.sort(), [200, 409]);
assert.equal((await get()).rows.find((r) => r.id === row.id).linked, "Ledger");
await a("POST", base + "/review", { ...body, decision: "UNDO" });
console.log(
  "Passed concurrent HTTP attempts: one confirmation and one conflict",
);

import { login } from "./session.mjs";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
const owner = await login("leo"),
  member = await login("maya"),
  visitor = await login("zoe");
const demo =
  "/organizations/" +
  (await owner("GET", "/organizations")).find(
    (o) => o.name === "Robotics Society",
  ).id;
const times = [];
let report;
for (let i = 0; i < 21; i++) {
  const start = performance.now();
  report = await owner("GET", demo + "/reports");
  if (i) times.push(performance.now() - start);
}
times.sort((a, b) => a - b);
console.log("20 local report reads (ms)", {
  median: (times[9] + times[10]) / 2,
  p95: times[18],
});
const finance = await owner("GET", demo + "/finance");
const total = (rows, k) => rows.reduce((n, r) => n + BigInt(r[k]), 0n);
assert.equal(total(report.accounts, "balance"), BigInt(finance.summary.cash));
assert.equal(
  total(report.activity, "expenses"),
  BigInt(finance.summary.expenses),
);
assert.equal(total(report.activity, "income"), BigInt(finance.summary.income));
assert.equal(
  report.unresolved.length,
  (await owner("GET", demo + "/imports")).reduce(
    (n, r) => n + Number(r.pending),
    0,
  ),
);
assert.ok(report.requests.some((r) => r.state === "PAID"));
assert.ok(report.dues.length);
assert.deepEqual(report.budgets, finance.budgets);
assert.ok(report.terms.length);
for (const t of report.terms) {
  assert.equal(
    BigInt(t.net),
    total(
      finance.entries.filter(
        (e) =>
          e.kind !== "Opening" && e.day >= t.start_day && e.day <= t.end_day,
      ),
      "delta",
    ),
  );
}
await member("GET", demo + "/reports", undefined, 403);
const org =
  "/organizations/" +
  (await owner("POST", "/organizations", { name: "Handoff lab" }));
const read = (who) => who("GET", org + "/reports");
await visitor("GET", org + "/reports", undefined, 404);
await owner("POST", org + "/finance/account", {
  name: "Reserve",
  amount: "12345",
  day: "2026-01-01",
});
for (const [person, email, role] of [
  [member, "maya", "TREASURER"],
  [visitor, "zoe", "OFFICER"],
]) {
  const token = await owner("POST", org + "/invitations", {
    email: email + "@example.test",
    role,
  });
  await person("POST", "/invitations/accept", token);
}
const people = (await owner("GET", org + "/members")).members;
const outgoing = people.find((p) => p.role === "TREASURER").id,
  incoming = people.find((p) => p.role === "OFFICER").id;
assert.deepEqual(Object.keys(await read(visitor)).sort(), [
  "activity",
  "asOf",
  "budgets",
  "terms",
]);
const before = await read(member);
const change = { outgoing, incoming };
await member("POST", org + "/handoff", change, 403);
const foreign = (await owner("GET", demo + "/members")).members[0].id;
await owner("POST", org + "/handoff", { outgoing, incoming: foreign }, 409);
assert.deepEqual((await read(member)).accounts, before.accounts);
await owner("POST", org + "/handoff", change);
await owner("POST", org + "/handoff", change, 409);
await member("GET", org + "/reports", undefined, 403);
assert.deepEqual((await read(visitor)).accounts, before.accounts);
await owner("POST", org + "/transfer/" + incoming);
await owner("GET", org + "/reports", undefined, 403);
assert.equal((await read(visitor)).accounts[0].balance, "12345");
console.log(
  "Passed report totals, terms, role visibility, handoff rollback, revocation and ownership history",
);

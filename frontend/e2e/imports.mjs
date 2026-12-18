import { login } from "./session.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const a = await login("leo"),
  b = await login("maya"),
  z = await login("zoe");
const org = (await a("GET", "/organizations")).find(
  (o) => o.name === "Robotics Society",
).id;
const base = "/organizations/" + org;
const before = await a("GET", base + "/finance");
const account = before.accounts[0].id;
const csv = readFileSync("public/examples/club-statement.csv");
const options = { confirm: false, account, source: "Statement" };
const send = (
  opts,
  who = a,
  status = 200,
  buffer = csv,
  name = "November.csv",
) =>
  who(
    "POST",
    base + "/imports",
    {
      file: {
        name,
        mimeType: name.endsWith("csv")
          ? "text/csv"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer,
      },
      options: JSON.stringify(opts),
    },
    status,
  );
await send(options, b, 403);
await z("GET", base + "/imports", undefined, 404);
assert.equal((await send(options)).total, 9);
options.columns = {
  date: 0,
  memo: 1,
  amount: 2,
  party: 3,
  reference: 4,
  currency: 5,
};
const preview = await send(options);
assert.equal(preview.rows.filter((r) => r.error).length, 2);
assert.equal(preview.rows.filter((r) => r.warning).length, 1);
const excel = await send(
  { ...options, columns: { date: 0, amount: 1, memo: 2 } },
  a,
  200,
  readFileSync("../backend/target/example.xlsx"),
  "sample.xlsx",
);
assert.equal(excel.rows[0].cents, "-70000");
options.confirm = true;
options.preview = preview.preview;
await send({ ...options, preview: "stale" }, a, 409);
const { batch, run } = await send(options);
assert.equal((await send(options)).batch, batch);
const detail = () => a("GET", base + "/imports/" + batch);
let d;
for (let i = 0; i < 40; i++) {
  d = await detail();
  if (!["QUEUED", "PROCESSING"].includes(d.run.state)) break;
  await new Promise((resolve) => setTimeout(resolve, 200));
}
assert.equal(d.run.state, "COMPLETED");
assert(d.candidates.some((c) => c.ambiguous));
assert(d.candidates.some((c) => c.kind === "Reimbursement"));
assert(d.candidates.some((c) => c.explanation.includes("Amount differs")));
const row = d.rows[0];
assert(row.raw.includes("Alumni sponsorship"));
const entry = d.candidates.find((c) => c.external === row.id && c.suggested);
assert(entry.explanation.includes("Description"));
const body = {
  run,
  external: row.id,
  targets: [entry.target],
  note: "Verified",
};
const decide = (decision, status = 200, who = a, extra = {}) =>
  who("POST", base + "/review", { ...body, decision, ...extra }, status);
await decide("CONFIRM", 403, b);
await decide("REJECT");
assert((await detail()).candidates.some((c) => c.rejected));
await decide("CONFIRM");
await decide("CONFIRM", 409);
await decide("UNDO");
await decide("UNDO", 409);
await decide("CONFIRM", 400, a, { external: d.rows[2].id });
await decide("CONFIRM", 409, a, {
  external: d.rows[2].id,
  targets: [d.candidates.find((c) => c.external === d.rows[2].id).target],
});
assert(!(await detail()).rows[2].linked);
await decide("CONFIRM");
assert.equal((await detail()).history.length, 4);
const after = await a("GET", base + "/finance");
assert.deepEqual(before.summary, after.summary);
assert.equal(before.entries.length, after.entries.length);
console.log(
  "Passed CSV, XLSX, tenant scope, stale preview, exact replay, ambiguity, review, rollback, undo, evidence and ledger invariance",
);

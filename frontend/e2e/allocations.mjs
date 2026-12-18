import { login } from "./session.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const user = await login("zoe");
const org = await user("POST", "/organizations", {
  name: "Campus Music Society",
});
const root = "/organizations/" + org;
const get = (path) => user("GET", root + path);
const post = (path, data, status) => user("POST", root + path, data, status);
const checking = await post("/finance/account", { name: "Checking" });
const reserve = await post("/finance/account", { name: "Reserve" });
const day = "2026-10-07";
const split = [];
for (const amount of ["30000", "40000"])
  split.push(
    await post("/finance/entry", {
      kind: "Expense",
      account: checking,
      day,
      category: "Travel",
      memo: "Competition travel",
      amount,
    }),
  );
const config = {
  days: 7,
  threshold: 70,
  margin: 6,
  amount: 45,
  date: 15,
  memo: 20,
  party: 10,
  reference: 8,
  context: 2,
};
async function wait(batch) {
  for (let i = 0; i < 50; i++) {
    const detail = await get("/imports/" + batch);
    if (detail.run.state === "COMPLETED") return detail;
    assert.notEqual(detail.run.state, "FAILED");
    await new Promise((r) => setTimeout(r, 150));
  }
  throw Error("Job timeout");
}
async function upload(
  account,
  buffer,
  name = "transfer.csv",
  source = "Statement",
) {
  const file = {
    name,
    mimeType: name.endsWith(".csv")
      ? "text/csv"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer,
  };
  const options = {
    confirm: false,
    account,
    source,
    columns:
      source === "Roster"
        ? { party: 0 }
        : {
            date: 0,
            amount: 1,
            memo: 2,
            ...(name.endsWith(".csv") ? { reference: 3 } : {}),
          },
  };
  const send = () =>
    post("/imports", { file, options: JSON.stringify(options) });
  const preview = await send();
  assert.ok(preview.preview);
  options.confirm = true;
  options.preview = preview.preview;
  const { batch } = await send();
  return { batch, ...(await wait(batch)) };
}
const excel = await upload(
  checking,
  readFileSync("../backend/target/example.xlsx"),
  "travel.xlsx",
);
const decide = (d, targets, decision = "CONFIRM", code) =>
  post(
    "/review",
    {
      run: d.run.id,
      external: d.rows[0].id,
      decision,
      targets,
      note: "Verified allocation",
    },
    code,
  );
await decide(excel, split);
assert.equal(
  (await get("/imports/" + excel.batch)).rows[0].linked,
  "Ledger, Ledger",
);
await decide(excel, [], "UNDO");
const start = await upload(
  checking,
  Buffer.from("Day,Amount,Memo,ID\n2026-10-07,-50,Transfer,A1"),
);
const end = await upload(
  reserve,
  Buffer.from("Day,Amount,Memo,ID\n2026-10-07,50,Transfer,B1"),
);
assert(end.candidates.some((c) => c.kind === "Transfer" && c.suggested));
await decide(end, [start.rows[0].id]);
assert.equal((await get("/imports/" + start.batch)).rows[0].linked, "Transfer");
await decide(start, [], "UNDO");
assert.equal((await get("/imports/" + end.batch)).rows[0].linked, null);
const next = await upload(
  checking,
  Buffer.from(
    "Day,Amount,Memo,ID\n2026-10-07,-50,Transfer,A1\n2026-10-07,-50,Transfer,A2",
  ),
);
assert.equal(next.rows[0].error, "Repeated source ID");
assert.equal(next.rows[1].warning, "Possible duplicate");
await post("/imports/" + next.batch + "/runs", config);
const rerun = await wait(next.batch);
assert.notEqual(next.run.id, rerun.run.id);
const roster = await upload(
  checking,
  Buffer.from("Email\nzoe@example.test\nnot-an-email"),
  "people.csv",
  "Roster",
);
assert(roster.rows[0].member);
assert(roster.rows[1].error);
assert.equal((await get("/finance")).summary.cash, "-70000");
console.log(
  "Passed XLSX confirmation, split, transfer pair and undo, cross-file duplicates, rerun, roster and cash checks",
);

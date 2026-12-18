import { csv } from "./export";
import Reconciliation, { OpenItems } from "./Reconciliation";
import { useEffect, useState, useRef, type FormEvent } from "react";
import {
  Scale,
  FileChartColumn,
  LayoutDashboard,
  ArrowLeftRight,
  Receipt,
  Users,
  ChartPie,
  Plus,
  X,
  Download,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Paperclip,
} from "lucide-react";
import { money, cents, remaining, unpaid } from "./money";
export const pages = [
  "Overview",
  "Transactions",
  "Reimbursements",
  "Membership dues",
  "Budgets",
  "Reconciliation",
  "Reports",
];
export const symbols = [
  LayoutDashboard,
  ArrowLeftRight,
  Receipt,
  Users,
  ChartPie,
  Scale,
  FileChartColumn,
];
type Row = Record<string, string>;
type RequestRow = Row & {
  amount: string;
  day: string;
  state: string;
  version: string;
};
type Budget = Row & { amount: string; committed: string; spent: string };
type Due = Row & { amount: string; paid: string; waiver: string };
type Data = {
  manage: boolean;
  me: string;
  summary?: Row;
  requests: RequestRow[];
  dues: Due[];
  entries?: Row[];
  members?: Row[];
  accounts?: Row[];
  budgets?: Budget[];
  documents: Row[];
};
const today = () => new Date().toISOString().slice(0, 10);
const sum = <T,>(rows: T[], val: (v: T) => bigint) =>
  rows.reduce((s, r) => s + val(r), 0n);
const titles: Row = {
  account: "New account",
  entry: "Add transaction",
  request: "New reimbursement",
  budget: "New budget",
  campaign: "New campaign",
  amend: "Amend budget",
  reverse: "Reverse transaction",
  collect: "Record dues payment",
  waive: "Waive balance",
  document: "Attach receipt",
  PAID: "Record external payment",
  SUBMITTED: "Submit for review",
  UNDER_REVIEW: "Start review",
  APPROVED: "Approve",
  REJECTED: "Reject",
  NEEDS_INFORMATION: "Request details",
  CANCELLED: "Cancel request",
};
async function call(path: string, options?: RequestInit) {
  const r = await fetch("/api/v1" + path, options);
  if (!r.ok)
    throw Error(
      (
        {
          400: "Check the fields, dates and file type.",
          401: "Session expired. Reload to sign in.",
          403: "You do not have permission for this action.",
          404: "This record is unavailable.",
          409: "Duplicate, stale record, overlapping budget or excess payment. Refresh and check the amount.",
          413: "Files must be under 5 MB.",
          429: "Wait a minute before trying again.",
        } as Record<number, string>
      )[r.status] || "Unable to complete this request.",
    );
  return r.json();
}
function Flow({ rows }: { rows: Row[] }) {
  const months = [...new Set(rows.map((r) => r.day.slice(0, 7)))]
    .slice(0, 6)
    .reverse();
  const series = months.map((m) =>
    ["Income", "Expense"].map((kind) =>
      sum(
        rows.filter((r) => r.day.startsWith(m) && r.kind === kind),
        (r) => BigInt(r.delta) * (kind === "Income" ? 1n : -1n),
      ),
    ),
  );
  const max = series
    .flat()
    .map((n) => (n < 0n ? -n : n))
    .reduce((a, b) => (a > b ? a : b), 1n);
  return (
    <div className="tile">
      <div className="spread">
        <h3>Cash flow</h3>
        <small>
          <i />
          Income <i className="expense" />
          Expenses
        </small>
      </div>
      {months.length ? (
        <>
          <div className="chart">
            {months.map((m, j) => (
              <div key={m}>
                <div>
                  {series[j].map((v, k) => (
                    <span
                      key={k}
                      className={k ? "expense" : ""}
                      title={money(v)}
                      style={{
                        backgroundColor: v < 0n ? "#b94b42" : undefined,
                        height:
                          v === 0n
                            ? 0
                            : Math.max(
                                1,
                                Number((100n * (v < 0n ? -v : v)) / max),
                              ) + "%",
                      }}
                    />
                  ))}
                </div>
                <small>
                  {new Date(m + "-01T12:00:00").toLocaleString("en-US", {
                    month: "short",
                    year: "2-digit",
                  })}
                </small>
              </div>
            ))}
          </div>
          <details>
            <summary>Monthly amounts</summary>
            {months.map((m, j) => (
              <div className="spread" key={m}>
                <b>{m}</b>
                <small>
                  In {money(series[j][0])} · Out {money(series[j][1])}
                </small>
              </div>
            ))}
          </details>
          {series.flat().some((n) => n < 0n) && (
            <small>Red indicates a net reversal.</small>
          )}
        </>
      ) : (
        <p>Monthly totals will appear after your first entry.</p>
      )}
    </div>
  );
}
export default function Finance({
  base,
  csrf,
  page,
  go,
}: {
  base: string;
  csrf: string;
  page: string;
  go: (s: string) => void;
}) {
  const [data, set] = useState<Data>(),
    [error, fail] = useState(""),
    [notice, say] = useState(""),
    [busy, wait] = useState(false),
    [action, show] = useState(""),
    [row, pick] = useState<Row>({}),
    [search, find] = useState(""),
    [kind, type] = useState(""),
    [start, from] = useState(""),
    [end, to] = useState(""),
    [offset, move] = useState(0),
    [ascending, sort] = useState(false);
  const key = useRef(""),
    url = base + "/finance";
  async function refresh() {
    fail("");
    try {
      set(await call(url));
    } catch (e) {
      fail((e as Error).message);
    }
  }
  useEffect(() => {
    void refresh();
  }, [url]);
  const [scope, scopeTo] = useState("Category"),
    [existing, link] = useState("");
  const d = data,
    entries = d?.entries || [],
    accounts = d?.accounts || [],
    allBudgets = d?.budgets || [],
    budgets = allBudgets.filter((b) => b.scope === scope),
    requests = d?.requests || [],
    dues = d?.dues || [],
    manage = d?.manage;
  function open(a: string, r: Row = {}) {
    fail("");
    say("");
    pick(r);
    link("");
    key.current = crypto.randomUUID();
    show(a);
  }
  const idx = pages.indexOf(page);
  function actionButton(a: string, r: Row = {}, label = titles[a]) {
    return (
      <button type="button" onClick={() => open(a, r)}>
        {label}
      </button>
    );
  }
  const warning = (record: Row) =>
    allBudgets.some(
      (b) =>
        b.category.toLowerCase() ===
          record[b.scope.toLowerCase()]?.toLowerCase() &&
        b.start_day <= record.day &&
        b.end_day >= record.day &&
        remaining(b) < BigInt(record.amount),
    );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget),
      body: Row = {};
    wait(true);
    fail("");
    try {
      form.forEach((v, k) => {
        if (typeof v === "string") body[k] = v.trim();
      });
      if (action === "budget") body.scope = scope;
      if (body.amount) body.amount = cents(body.amount);
      if (row.id) body.id = row.id;
      if (action === "amend") body.previous = row.amount;
      const transition = action === action.toUpperCase();
      if (transition) {
        body.state = action;
        body.version = String(row.version);
      }
      if (action === "campaign")
        body.members =
          form.getAll("members").join(",") + " " + (body.roster || "");
      if (
        ((action === "APPROVED" && warning(row)) ||
          (body.kind === "Expense" && warning(body))) &&
        !confirm("This exceeds the available budget. Continue?")
      )
        return;
      const headers = { "X-CSRF-TOKEN": csrf, "Idempotency-Key": key.current };
      if (action === "document")
        await call(
          base + "/documents/" + row.id + "?entry=" + Boolean(row.kind),
          { method: "POST", headers, body: form },
        );
      else
        await call(url + "/" + (transition ? "transition" : action), {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      show("");
      say(
        action === "request"
          ? "Draft saved. Attach a receipt, then submit for review."
          : "Saved successfully.",
      );
      await refresh();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const period = entries.filter(
    (r) => (!start || r.day >= start) && (!end || r.day <= end),
  );
  const filtered = period.filter(
    (r) =>
      (!kind || r.kind === kind) &&
      [r.memo, r.category, r.party, r.committee, r.event, r.name, r.reference]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  if (ascending) filtered.reverse();
  const cash = sum(
    entries.filter((r) => !end || r.day <= end),
    (r) => BigInt(r.delta),
  );
  const duesLeft = sum(dues, unpaid),
    pending = requests.filter((r) =>
      ["SUBMITTED", "UNDER_REVIEW", "NEEDS_INFORMATION"].includes(r.state),
    );
  const alert = error ? (
    <p role="alert">{error}</p>
  ) : notice ? (
    <p role="status">{notice}</p>
  ) : null;
  if (!d)
    return (
      <div>
        {alert || "Loading financial records…"}
        <button onClick={refresh}>Refresh</button>
      </div>
    );
  if (idx === 5)
    return manage ? (
      <Reconciliation base={base} csrf={csrf} accounts={accounts} go={go} />
    ) : (
      <p>Finance access required.</p>
    );
  const metrics = (items: [string, bigint][]) => (
    <div className="metrics">
      {items.map(([s, n]) => (
        <div className="tile" key={s}>
          <small>{s}</small>
          <strong>{money(n)}</strong>
        </div>
      ))}
    </div>
  );
  const stats =
    d.summary &&
    metrics([
      ["Recorded cash", manage ? cash : BigInt(d.summary.cash)],
      [
        "Income",
        manage
          ? sum(
              period.filter((r) => r.kind === "Income"),
              (r) => BigInt(r.delta),
            )
          : BigInt(d.summary.income),
      ],
      [
        "Expenses",
        manage
          ? -sum(
              period.filter((r) => r.kind === "Expense"),
              (r) => BigInt(r.delta),
            )
          : BigInt(d.summary.expenses),
      ],
      ["Approved unpaid · now", BigInt(d.summary.committed)],
    ]);
  function files(r: Row) {
    return d?.documents
      .filter((doc) => doc.request === r.id || doc.entry === r.id)
      .map((doc, j) => (
        <a key={doc.id} href={"/api/v1" + base + "/documents/" + doc.id}>
          <Paperclip />
          Receipt {j + 1}
        </a>
      ));
  }
  function ledger(rows: Row[]) {
    return (
      <div className="tile records">
        {!idx && (
          <div className="spread">
            <h3>Recent activity</h3>
            <button onClick={() => go(pages[1])}>
              View ledger <ChevronRight />
            </button>
          </div>
        )}
        {!rows.length && <p>No transactions in this view.</p>}
        {rows.map((r) => (
          <details key={r.id}>
            <summary>
              <span className="who">
                <span className="avatar">
                  {BigInt(r.delta) > 0n ? <ArrowDownLeft /> : <ArrowUpRight />}
                </span>
                <b>{r.memo}</b>
              </span>
              <small>{r.category}</small>
              <small>{r.day}</small>
              <b className={BigInt(r.delta) > 0n ? "positive" : ""}>
                {money(r.delta)}
              </b>
            </summary>
            <p>
              {[
                r.kind,
                r.name,
                r.source,
                r.event,
                r.committee,
                r.party,
                r.reference,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <div className="tools">
              {files(r)}
              {actionButton("document", r)}
              {["Manual", "Opening"].includes(r.source) &&
                !entries.some((e) => e.reversal === r.id) &&
                !requests.some((x) => x.payment === r.id) &&
                actionButton("reverse", r)}
            </div>
          </details>
        ))}
      </div>
    );
  }
  const filters = (
    <div className="tools dates">
      <label>
        From
        <input
          type="date"
          value={start}
          onChange={(e) => {
            from(e.target.value);
            move(0);
          }}
        />
      </label>
      <label>
        To
        <input
          type="date"
          value={end}
          onChange={(e) => {
            to(e.target.value);
            move(0);
          }}
        />
      </label>
      <select
        aria-label="Academic term"
        value={
          budgets.find((b) => b.start_day === start && b.end_day === end)?.id ||
          ""
        }
        onChange={(e) => {
          const b = budgets.find((b) => b.id === e.target.value);
          from(b?.start_day || "");
          to(b?.end_day || "");
          move(0);
        }}
      >
        <option value="">All dates</option>
        {budgets
          .filter(
            (b, j) =>
              budgets.findIndex(
                (a) => a.start_day === b.start_day && a.end_day === b.end_day,
              ) === j,
          )
          .map((b) => (
            <option key={b.id} value={b.id}>
              {b.term}
            </option>
          ))}
      </select>
      {(start || end) && (
        <button
          onClick={() => {
            from("");
            to("");
            move(0);
          }}
        >
          Reset
        </button>
      )}
    </div>
  );
  const primary = [
    accounts.length ? "entry" : "account",
    accounts.length ? "entry" : "account",
    "request",
    "campaign",
    "budget",
  ][idx];
  function field(
    k: string,
    label: string,
    t = "text",
    required = true,
    value = "",
  ) {
    return (
      <label>
        {label}
        <input
          type={t}
          name={k}
          required={required}
          defaultValue={value}
          maxLength={160}
          inputMode={k === "amount" ? "decimal" : undefined}
        />
      </label>
    );
  }
  const category = (
    <>
      <label>
        Category
        <input name="category" required list="categories" maxLength={60} />
      </label>
      <datalist id="categories">
        {[
          ...new Set([
            ...allBudgets
              .filter((b) => b.scope === "Category")
              .map((b) => b.category),
            "Supplies",
            "Travel",
            "Events",
            "Fundraising",
          ]),
        ].map((c) => (
          <option key={c}>{c}</option>
        ))}
      </datalist>
    </>
  );
  const needsAccount =
    !existing && ["entry", "collect", "PAID"].includes(action);
  return (
    <div className="finance">
      <div className="spread">
        <h2>{page}</h2>
        {(manage || idx === 2 || !idx) && (
          <button
            className="primary"
            onClick={() => open(manage ? primary : "request")}
          >
            <Plus />
            {titles[manage ? primary : "request"]}
          </button>
        )}
      </div>
      {!action && alert}
      {manage && idx < 2 && filters}
      {idx < 2 && stats}
      {idx === 0 && (
        <>
          <div className={manage ? "split" : ""}>
            {manage && <Flow rows={period} />}
            <div className="tile">
              <h3>{manage ? "Needs attention" : "My activity"}</h3>
              <button onClick={() => go(pages[2])}>
                {pending.length} pending requests{" "}
                <b>{money(sum(pending, (r) => BigInt(r.amount)))}</b>
              </button>
              <button onClick={() => go(pages[2])}>
                Approved unpaid{" "}
                <b>
                  {money(
                    sum(
                      requests.filter((r) => r.state === "APPROVED"),
                      (r) => BigInt(r.amount),
                    ),
                  )}
                </b>
              </button>
              <button onClick={() => go(pages[3])}>
                Outstanding dues <b>{money(duesLeft)}</b>
              </button>
              {manage && <OpenItems base={base} csrf={csrf} go={go} />}
              {manage && (
                <small>
                  Projected after approvals ·{" "}
                  {money(
                    sum(entries, (r) => BigInt(r.delta)) -
                      BigInt(d.summary!.committed),
                  )}
                </small>
              )}
            </div>
          </div>
          {manage && ledger(period.slice(0, 5))}
          {d.budgets && (
            <div className="tile">
              <div className="spread">
                <h3>{scope} budgets</h3>
                <button onClick={() => go(pages[4])}>
                  View budgets <ChevronRight />
                </button>
              </div>
              {budgets
                .filter(
                  (b) =>
                    (!start || b.end_day >= start) &&
                    (!end || b.start_day <= end),
                )
                .map((b) => (
                  <div className="spread" key={b.id}>
                    <b>{b.category}</b>
                    <span>{money(remaining(b))} available</span>
                  </div>
                ))}
            </div>
          )}
        </>
      )}
      {idx === 1 && manage && (
        <>
          <div className="tile">
            <div className="spread">
              <h3>Accounts</h3>
              {actionButton("account")}
            </div>
            {accounts.map((a) => (
              <div className="spread" key={a.id}>
                {a.name}
                <b>
                  {money(
                    sum(
                      entries.filter((r) => r.account === a.id),
                      (r) => BigInt(r.delta),
                    ),
                  )}
                </b>
              </div>
            ))}
          </div>
          <div className="tools">
            <input
              aria-label="Search transactions"
              placeholder="Search records"
              value={search}
              onChange={(e) => {
                find(e.target.value);
                move(0);
              }}
            />
            <select
              aria-label="Type"
              value={kind}
              onChange={(e) => {
                type(e.target.value);
                move(0);
              }}
            >
              <option value="">All types</option>
              <option>Income</option>
              <option>Expense</option>
              <option>Opening</option>
            </select>
            <button onClick={() => sort(!ascending)}>
              {ascending ? "Oldest" : "Newest"} first
            </button>
            <button
              onClick={() =>
                csv(filtered, [
                  "day",
                  "memo",
                  "name",
                  "kind",
                  "category",
                  "party",
                  "reference",
                  "delta",
                ])
              }
            >
              <Download />
              CSV · cents
            </button>
          </div>
          {ledger(filtered.slice(offset, offset + 10))}
          <div className="tools">
            <button disabled={!offset} onClick={() => move(offset - 10)}>
              Previous
            </button>
            {filtered.length} records
            <button
              disabled={offset + 10 >= filtered.length}
              onClick={() => move(offset + 10)}
            >
              Next
            </button>
          </div>
        </>
      )}
      {idx === 2 && (
        <>
          {!requests.length && (
            <p>No requests yet. Save a draft to attach receipts.</p>
          )}
          {requests.map((r) => {
            const own = r.member === d.me,
              s = r.state;
            const actions = own
              ? s === "DRAFT"
                ? ["document", "SUBMITTED", "CANCELLED"]
                : s === "SUBMITTED"
                  ? ["CANCELLED"]
                  : s === "NEEDS_INFORMATION"
                    ? ["document", "SUBMITTED"]
                    : []
              : manage
                ? s === "SUBMITTED"
                  ? ["UNDER_REVIEW", "REJECTED"]
                  : s === "UNDER_REVIEW"
                    ? ["APPROVED", "NEEDS_INFORMATION", "REJECTED"]
                    : s === "APPROVED"
                      ? ["PAID"]
                      : []
                : [];
            return (
              <div className="tile" key={r.id}>
                <div className="spread">
                  <h3>{r.memo}</h3>
                  <b>{money(r.amount)}</b>
                </div>
                <p>
                  {[r.email, r.day, r.category, r.event, r.committee]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <span className="pill">{s.replaceAll("_", " ")}</span>
                <details>
                  <summary>Request history</summary>
                  <p style={{ whiteSpace: "pre-line" }}>{r.history}</p>
                </details>
                {["SUBMITTED", "UNDER_REVIEW"].includes(s) && warning(r) && (
                  <p role="alert">Exceeds available budget</p>
                )}
                <div className="tools">
                  {files(r)}
                  {actions.map((a) => (
                    <span key={a}>{actionButton(a, r)}</span>
                  ))}
                </div>
              </div>
            );
          })}
        </>
      )}
      {idx === 3 && (
        <>
          {metrics([
            ["Assessed", sum(dues, (r) => BigInt(r.amount))],
            ["Collected", sum(dues, (r) => BigInt(r.paid))],
            [
              "Waived",
              sum(dues, (r) =>
                r.waiver ? BigInt(r.amount) - BigInt(r.paid) : 0n,
              ),
            ],
            ["Outstanding", duesLeft],
          ])}
          {manage && (
            <button
              onClick={() =>
                csv(
                  dues.map((r) => ({ ...r, balance: String(unpaid(r)) })),
                  [
                    "name",
                    "email",
                    "due",
                    "amount",
                    "paid",
                    "waiver",
                    "balance",
                  ],
                )
              }
            >
              <Download />
              Dues CSV · cents
            </button>
          )}
          <section className="tile">
            {!dues.length && <p>No dues assigned.</p>}
            {dues.map((r) => (
              <div key={r.id} className="row">
                <div>
                  <b>{r.email}</b>
                  <small>
                    {r.name} · Due {r.due}
                  </small>
                  <small>
                    {r.waiver
                      ? "Waived · " + r.waiver
                      : !unpaid(r)
                        ? "Paid"
                        : r.due < today()
                          ? "Overdue"
                          : BigInt(r.paid)
                            ? "Partial"
                            : "Unpaid"}{" "}
                    · {money(r.paid)} collected
                  </small>
                </div>
                <b>{money(unpaid(r))} left</b>
                {manage && unpaid(r) > 0n && (
                  <div className="tools">
                    {actionButton("collect", r, "Record payment")}
                    {actionButton("waive", r)}
                  </div>
                )}
              </div>
            ))}
          </section>
        </>
      )}
      {idx === 4 && (
        <>
          <div className="tools">
            {["Category", "Event", "Committee"].map((s) => (
              <button
                key={s}
                aria-pressed={scope === s}
                onClick={() => scopeTo(s)}
              >
                {s}
              </button>
            ))}
          </div>
          {metrics([
            ["Allocated", sum(budgets, (r) => BigInt(r.amount))],
            ["Actual", sum(budgets, (r) => BigInt(r.spent))],
            ["Committed", sum(budgets, (r) => BigInt(r.committed))],
            ["Remaining", sum(budgets, remaining)],
          ])}
          {!budgets.length && <p>No {scope.toLowerCase()} allocations yet.</p>}
          {budgets.map((b) => (
            <div key={b.id} className="tile">
              <div className="spread">
                <h3>{b.category}</h3>
                <b>{money(b.amount)}</b>
              </div>
              <small>
                {b.term} · {b.start_day} – {b.end_day}
              </small>
              <div className="meter">
                {[b.spent, b.committed].map((v, j) => (
                  <span
                    key={j}
                    style={{
                      width:
                        Math.max(
                          0,
                          Number((BigInt(v) * 10000n) / BigInt(b.amount)) / 100,
                        ) + "%",
                    }}
                  />
                ))}
              </div>
              <div className="spread">
                <span>
                  {money(b.spent)} spent · {money(b.committed)} committed
                </span>
                <b role={remaining(b) < 0n ? "alert" : undefined}>
                  {money(remaining(b))} available
                </b>
                {manage && actionButton("amend", b)}
              </div>
            </div>
          ))}
        </>
      )}
      {action && (
        <dialog
          aria-label={titles[action]}
          ref={(n) => {
            if (n && !n.open) n.showModal();
          }}
          onCancel={(e) => {
            if (busy) e.preventDefault();
            else show("");
          }}
        >
          <div className="spread">
            <h2>{titles[action]}</h2>
            <button aria-label="Close" disabled={busy} onClick={() => show("")}>
              <X />
            </button>
          </div>
          {row.id && (
            <p>
              {row.memo || row.name || row.category}{" "}
              {row.amount && money(row.amount)}
            </p>
          )}
          <form onSubmit={submit}>
            {action === "entry" && (
              <label>
                Type
                <select name="kind">
                  <option>Income</option>
                  <option>Expense</option>
                </select>
              </label>
            )}
            {["account", "campaign"].includes(action) && field("name", "Name")}
            {["entry", "request"].includes(action) &&
              field("memo", "Description")}
            {["entry", "request"].includes(action) && category}
            {action === "budget" && field("category", scope + " name")}
            {["entry", "request"].includes(action) && (
              <>
                {field("event", "Event", "text", false)}
                {field("committee", "Committee", "text", false)}
              </>
            )}
            {action === "entry" &&
              field("party", "Counterparty", "text", false)}
            {[
              "entry",
              "account",
              "request",
              "campaign",
              "collect",
              "amend",
              "budget",
            ].includes(action) &&
              field(
                "amount",
                action === "account"
                  ? "Opening balance (USD)"
                  : action === "amend"
                    ? "New total (USD)"
                    : "Amount (USD)",
                "text",
                action !== "account",
              )}
            {action === "PAID" && (
              <label>
                Payment record
                <select
                  name="existing"
                  value={existing}
                  onChange={(e) => link(e.target.value)}
                >
                  <option value="">Post new external payment</option>
                  {entries
                    .filter(
                      (e) =>
                        e.source === "Manual" &&
                        e.kind === "Expense" &&
                        e.day >= row.day &&
                        -BigInt(e.delta) === BigInt(row.amount) &&
                        e.category.toLowerCase() ===
                          row.category.toLowerCase() &&
                        e.event === row.event &&
                        e.committee === row.committee &&
                        !requests.some((r) => r.payment === e.id) &&
                        !entries.some((r) => r.reversal === e.id),
                    )
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        Link {e.day} · {e.memo} · {e.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {needsAccount && (
              <label>
                Account
                <select name="account" required>
                  {accounts.map((a) => (
                    <option value={a.id} key={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                {!accounts.length && "Create an account in Transactions first."}
              </label>
            )}
            {(needsAccount || action === "account" || action === "request") &&
              field("day", "Date", "date", true, today())}
            {needsAccount &&
              field(
                "reference",
                "External reference",
                "text",
                action === "PAID",
              )}
            {action === "budget" && (
              <>
                {field("term", "Term")}
                {field("start", "Start date", "date")}
                {field("end", "End date", "date")}
              </>
            )}
            {action === "campaign" && (
              <>
                {field("due", "Due date", "date")}
                <fieldset>
                  <legend>Assign to members</legend>
                  {d.members?.map((m) => (
                    <label className="check" key={m.email}>
                      <input type="checkbox" name="members" value={m.email} />
                      {m.email}
                    </label>
                  ))}
                </fieldset>
                <label>
                  Or paste a roster of member emails
                  <textarea
                    name="roster"
                    maxLength={4900}
                    placeholder="Separate with commas or spaces"
                  />
                </label>
              </>
            )}
            {action === "document" && (
              <label>
                Private PDF, JPEG or PNG · 5 MB max
                <input
                  type="file"
                  name="file"
                  accept="application/pdf,image/jpeg,image/png"
                  required
                />
              </label>
            )}
            {([
              "reverse",
              "waive",
              "amend",
              "NEEDS_INFORMATION",
              "REJECTED",
            ].includes(action) ||
              (action === "SUBMITTED" && row.state === "NEEDS_INFORMATION")) &&
              field("note", "Reason or response")}
            {action === "PAID" && (
              <p>
                Only record a payment already made outside Talli.{" "}
                {existing
                  ? "The selected expense will be linked without posting again."
                  : "This posts a new expense."}
              </p>
            )}
            {action === "request" && (
              <p>Save your draft, then attach receipts and submit.</p>
            )}
            {alert}
            <button className="primary" disabled={busy}>
              {busy
                ? "Saving…"
                : action === "request"
                  ? "Save draft"
                  : "Confirm " + titles[action].toLowerCase()}
            </button>
          </form>
        </dialog>
      )}
    </div>
  );
}

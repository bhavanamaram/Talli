import { RunStatus } from "./RunStatus";
import { useState, useEffect, type FormEvent } from "react";
import {
  Upload,
  FileSpreadsheet,
  Check,
  ChevronRight,
  RefreshCw,
  ArrowLeft,
  Link2,
  Paperclip,
  Search,
  History,
  SlidersHorizontal,
} from "lucide-react";
import { money } from "./money";
import {
  type Candidate,
  type External,
  type Target,
  fields,
  guess,
  status,
} from "./review";
import "./review.css";
type Batch = {
  id: string;
  name: string;
  filename: string;
  valid: number;
  pending: number;
  state: string;
  digest: string;
  source: string;
  created: string;
  mapping: string;
  account: string;
};
type Detail = {
  rows: External[];
  candidates: Candidate[];
  targets: Target[];
  history: {
    external: string;
    decision: string;
    target: string;
    kind: string;
    email: string;
    created: string;
    note: string;
    run: string;
  }[];
  run: {
    id: string;
    configuration: string;
    algorithm: string;
    state: string;
    failure: string;
    attempts?: number;
  };
};
type Preview = {
  headers: string[];
  sample: string[][];
  rows: External[];
  preview: string;
  batch: string;
  issue: string;
  total: number;
};
type Props = {
  base: string;
  csrf: string;
  accounts: Record<string, string>[];
  go: (name: string) => void;
};
async function send<T>(
  path: string,
  csrf: string,
  payload?: object,
): Promise<T> {
  const multi = payload instanceof FormData;
  const res = await fetch("/api/v1" + path, {
    method: payload ? "POST" : "GET",
    headers: {
      "X-CSRF-TOKEN": csrf,
      ...(multi ? {} : { "Content-Type": "application/json" }),
    },
    body: multi ? payload : JSON.stringify(payload),
  });
  if (!res.ok)
    throw Error(
      (
        {
          400: "Check the file or decision details and try again.",
          401: "Session expired. Reload to sign in.",
          403: "Only owners and treasurers can manage imports.",
          404: "This record is unavailable. Refresh the queue.",
          409: "The record changed or amounts do not balance. Refresh before continuing.",
          413: "Choose a file smaller than 5 MB.",
          429: "Wait a minute before retrying.",
        } as Record<number, string>
      )[res.status] || "Unable to load reconciliation. Try again.",
    );
  const text = await res.text();
  return JSON.parse(text || "null");
}
const counts = (rows: External[]) => rows.filter((r) => !r.error).length;
export function OpenItems({ base, csrf, go }: Omit<Props, "accounts">) {
  const [total, set] = useState<number>();
  useEffect(() => {
    let active = true;
    void send<Batch[]>(base + "/imports", csrf)
      .then((b) => {
        if (active) set(b.reduce((n, x) => n + Number(x.pending), 0));
      })
      .catch(() => set(undefined));
    return () => {
      active = false;
    };
  }, [base, csrf]);
  return total === undefined ? null : (
    <button onClick={() => go("Reconciliation")}>
      Unresolved statement rows <b>{total}</b>
    </button>
  );
}
export default function Reconciliation({ base, csrf, accounts, go }: Props) {
  const [batches, list] = useState<Batch[]>(),
    [id, select] = useState(""),
    [detail, load] = useState<Detail>(),
    [stage, step] = useState(0),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, say] = useState("");
  const [file, pick] = useState<File>(),
    [account, choose] = useState(accounts[0]?.id || ""),
    [source, sourceTo] = useState("Statement"),
    [columns, map] = useState<Record<string, number>>({}),
    [preview, show] = useState<Preview>(),
    [result, validate] = useState<Preview>();
  const url = base + "/imports",
    batch = batches?.find((b) => b.id === id),
    roster = source === "Roster";
  async function refresh(next = id) {
    const b = await send<Batch[]>(url, csrf);
    list(b);
    const key = next || b[0]?.id;
    if (key) {
      const d = await send<Detail>(url + "/" + key, csrf);
      select(key);
      load(d);
    }
  }
  async function perform(fn: () => Promise<void>) {
    wait(true);
    fail("");
    say("");
    try {
      await fn();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void perform(() => refresh());
  }, []);
  const running = ["QUEUED", "PROCESSING"].includes(detail?.run.state || "");
  useEffect(() => {
    if (!running || busy || error) return;
    const t = setTimeout(() => {
      void refresh().catch((e) => fail(e.message));
    }, 1800);
    return () => clearTimeout(t);
  }, [detail, busy, error, running]);
  async function upload(e: FormEvent) {
    e.preventDefault();
    await perform(async () => {
      if (!file || file.size > 5242880)
        throw Error("Choose a CSV or XLSX file up to 5 MB.");
      const data = new FormData();
      data.append("file", file);
      data.append(
        "options",
        JSON.stringify({
          account,
          source,
          confirm: stage === 3,
          columns: stage > 1 ? columns : undefined,
          preview: result?.preview,
        }),
      );
      const res = await send<Preview>(url, csrf, data);
      if (res.issue) throw Error(res.issue);
      if (res.batch) {
        say(
          stage === 3 && !(res as Preview & { repeated: boolean }).repeated
            ? "Import saved. The ledger is unchanged."
            : "This file was already imported. Opening the existing batch.",
        );
        step(0);
        await refresh(res.batch);
        return;
      }
      if (stage === 1) {
        show(res);
        const m = guess(res.headers);
        map(roster ? (m.party === undefined ? {} : { party: m.party }) : m);
        step(2);
      } else {
        validate(res);
        step(3);
      }
    });
  }
  function start() {
    pick(undefined);
    show(undefined);
    validate(undefined);
    fail("");
    say("");
    step(1);
  }
  const required = roster ? ["party"] : ["date", "memo", "amount"];
  const rows = result?.rows || [];
  return (
    <section className="finance recon">
      <div className="spread">
        <h2>{stage ? "Import records" : "Reconciliation"}</h2>
        {stage ? (
          <button
            disabled={busy}
            onClick={() => {
              step(0);
              fail("");
            }}
          >
            Cancel import
          </button>
        ) : (
          <button className="primary" onClick={start} disabled={busy}>
            <Upload />
            New import
          </button>
        )}
      </div>
      {error && (
        <div role="alert">
          {error}{" "}
          <button onClick={() => void perform(() => refresh())}>Refresh</button>
        </div>
      )}
      {notice && (
        <p role="status">
          <Check />
          {notice}
        </p>
      )}
      {stage > 0 ? (
        <form onSubmit={upload} className="tile wizard">
          <div className="steps">
            {["Upload", "Map columns", "Validate"].map((s, i) => (
              <span key={s} className={stage >= i + 1 ? "done" : ""}>
                {i + 1} · {s}
              </span>
            ))}
          </div>
          {stage === 1 && (
            <>
              <h3>Choose a source</h3>
              <p>
                Use one worksheet with headers. Financial rows stay separate
                from the ledger.
              </p>
              <div className="pair">
                <label>
                  Account
                  <select
                    value={account}
                    onChange={(e) => choose(e.target.value)}
                    required
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Source
                  <select
                    value={source}
                    onChange={(e) => sourceTo(e.target.value)}
                  >
                    {[
                      "Statement",
                      "Payments",
                      "Ledger",
                      "Reimbursements",
                      "Roster",
                    ].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
              </div>
              {!accounts.length && (
                <button type="button" onClick={() => go("Transactions")}>
                  Create a financial account first <ChevronRight />
                </button>
              )}
              <label className="drop">
                <FileSpreadsheet />
                CSV or XLSX · 5 MB · 1,000 records
                <input
                  type="file"
                  accept=".csv,.xlsx"
                  onChange={(e) => pick(e.target.files?.[0])}
                />
              </label>
              <a href="/examples/club-statement.csv" download>
                Download a fictional sample CSV
              </a>
            </>
          )}
          {stage === 2 && preview && (
            <>
              <h3>
                {file?.name} · {preview.total} rows
              </h3>
              <div className="gridscroll">
                <table>
                  <thead>
                    <tr>
                      {preview.headers.map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.sample.map((r, i) => (
                      <tr key={i}>
                        {r.map((v, j) => (
                          <td key={j}>{v}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                {roster
                  ? "Match emails to active members. This does not invite anyone."
                  : "Use signed USD amounts or map direction to debit and credit. Dates must be YYYY-MM-DD or M/D/YYYY."}
              </p>
              <div className="pair">
                {(roster ? required : Object.keys(fields)).map((key) => (
                  <label key={key}>
                    {roster ? "Member email" : fields[key]}
                    {required.includes(key) ? " *" : ""}
                    <select
                      required={required.includes(key)}
                      value={columns[key] ?? ""}
                      onChange={(e) => {
                        const m = { ...columns };
                        if (e.target.value === "") delete m[key];
                        else m[key] = Number(e.target.value);
                        map(m);
                      }}
                    >
                      <option value="">Skip</option>
                      {preview.headers.map((h, i) => (
                        <option key={h} value={i}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </>
          )}
          {stage === 3 && (
            <>
              <h3>
                {counts(rows)} valid · {rows.length - counts(rows)} excluded ·{" "}
                {rows.filter((r) => r.warning).length} possible duplicates
              </h3>
              <p>
                Only valid rows enter review. Excluded rows keep their source
                data. Similar payments stay separate.
              </p>
              <div className="gridscroll">
                <table>
                  <thead>
                    <tr>
                      <th>Row</th>
                      <th>Description</th>
                      <th>Date</th>
                      <th>USD</th>
                      <th>Validation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.ordinal}>
                        <td>{r.ordinal}</td>
                        <td>{r.memo || r.party}</td>
                        <td>{r.day}</td>
                        <td>{r.cents && money(r.cents)}</td>
                        <td>{r.error || r.warning || "Ready"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <div className="spread">
            {stage > 1 ? (
              <button
                type="button"
                onClick={() => {
                  fail("");
                  if (stage === 2) start();
                  else step(2);
                }}
              >
                <ArrowLeft />
                Back
              </button>
            ) : (
              <span />
            )}
            <button
              className="primary"
              disabled={
                busy || !account || !file || (stage === 3 && !counts(rows))
              }
            >
              {busy
                ? "Processing…"
                : ["", "Preview file", "Validate rows", "Confirm import"][
                    stage
                  ]}
              <ChevronRight />
            </button>
          </div>
        </form>
      ) : !batches ? (
        <p>Loading imports…</p>
      ) : !batch || !detail ? (
        <div className="tile empty">
          <FileSpreadsheet />
          <h3>Start with a statement</h3>
          <p>
            Upload CSV or Excel records to compare them with your accounts, dues
            and reimbursements.
          </p>
          <button onClick={start}>Choose a file</button>
        </div>
      ) : (
        <>
          <div className="spread controls">
            <select
              aria-label="Import history"
              disabled={busy}
              value={id}
              onChange={(e) => {
                const key = e.target.value;
                void perform(() => refresh(key));
              }}
            >
              {batches.map((b) => (
                <option value={b.id} key={b.id}>
                  {b.filename} · {b.name} · {b.created.slice(0, 10)}
                </option>
              ))}
            </select>
            <button
              disabled={busy}
              onClick={() => void perform(() => refresh())}
            >
              <RefreshCw />
              Refresh
            </button>
          </div>
          <RunStatus
            run={detail.run}
            pending={batch.pending}
            roster={batch.source === "Roster"}
          />
          <details className="origin">
            <summary>
              {batch.source} · {batch.valid} valid · {batch.pending} unresolved
              · File details
            </summary>
            <p>SHA-256 · {batch.digest}</p>
            <p>Column indexes · {batch.mapping}</p>
            <p>
              {detail.run.algorithm} · {detail.run.id}
            </p>
          </details>
          {running ? (
            <div className="tile">
              <progress aria-label="Processing import" />
              {detail.run.state === "QUEUED" && (
                <button
                  onClick={() =>
                    void perform(async () => {
                      await send(
                        base + "/runs/" + detail.run.id + "/cancel",
                        csrf,
                        {},
                      );
                      await refresh();
                    })
                  }
                >
                  Cancel run
                </button>
              )}
            </div>
          ) : (
            <>
              {batch.source !== "Roster" && (
                <details className="settings">
                  <summary>
                    <SlidersHorizontal />
                    Matching settings
                  </summary>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const config = Object.fromEntries(
                        [...new FormData(e.currentTarget)].map(([k, v]) => [
                          k,
                          Number(v),
                        ]),
                      );
                      void perform(async () => {
                        await send(url + "/" + id + "/runs", csrf, config);
                        await refresh();
                      });
                    }}
                  >
                    <p>
                      Weights from amount through context must total 100.
                      Rerunning keeps confirmed links and starts a new
                      suggestion list.
                    </p>
                    <div className="pair">
                      {Object.entries(
                        JSON.parse(detail.run.configuration) as Record<
                          string,
                          number
                        >,
                      ).map(([k, v]) => (
                        <label key={k}>
                          {k === "days" ? "Date window (days)" : k}
                          <input
                            name={k}
                            type="number"
                            min={["days", "threshold"].includes(k) ? 1 : 0}
                            max={k === "days" ? 90 : 100}
                            required
                            defaultValue={v}
                          />
                        </label>
                      ))}
                    </div>
                    <button className="primary" disabled={busy}>
                      Run again
                    </button>
                  </form>
                </details>
              )}
              {detail.run.state === "COMPLETED" && (
                <Queue
                  key={detail.run.id}
                  d={detail}
                  roster={batch.source === "Roster"}
                  busy={busy}
                  decide={(decision, external, targets, note) =>
                    void perform(async () => {
                      await send(base + "/review", csrf, {
                        run: detail.run.id,
                        decision,
                        external,
                        targets,
                        note,
                      });
                      await refresh();
                      say("Decision saved. Recorded cash is unchanged.");
                    })
                  }
                />
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
function Queue({
  d,
  roster,
  busy,
  decide,
}: {
  d: Detail;
  roster: boolean;
  busy: boolean;
  decide: (
    decision: string,
    id: string,
    targets: string[],
    note: string,
  ) => void;
}) {
  const [filter, set] = useState("All"),
    [selected, pick] = useState(""),
    [query, search] = useState(""),
    [ids, choose] = useState<string[]>([]),
    [note, reason] = useState("");
  const targets = new Map(d.targets.map((t) => [t.id, t]));
  const suggestions = new Map<string, Candidate[]>();
  for (const c of d.candidates) {
    const group = suggestions.get(c.external) || [];
    group.push(c);
    suggestions.set(c.external, group);
  }
  const records = d.rows.map((r) => ({
    ...r,
    label: status(r, suggestions.get(r.id) || [], targets),
  }));
  const visible = records.filter(
    (r) =>
      (filter === "All" || filter === r.label) &&
      [r.memo, r.party, r.reference]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const row =
    visible.find((r) => r.id === selected) ||
    visible.find((r) => !r.error && !r.linked) ||
    visible[0];
  const clear = () => {
    choose([]);
    reason("");
  };
  const total = ids.reduce(
    (n, id) => n + BigInt(targets.get(id)?.cents || "0"),
    0n,
  );
  const open = records.filter((r) => !r.error && !r.linked);
  const eligible = d.targets.filter(
    (t) => row?.cents && BigInt(t.cents) > 0n === BigInt(row.cents) > 0n,
  );
  function act(decision: string, which: string[]) {
    if (!row) return;
    if (
      decision === "CONFIRM" &&
      !confirm("Link this evidence? No financial transaction will be posted.")
    )
      return;
    decide(decision, row.id, which, note);
    clear();
  }
  const labels = [...new Set(records.map((r) => r.label))];
  const missing = d.targets.filter((t) => t.kind === "Ledger");
  return (
    <>
      {!roster && (
        <div className="reviewTotals">
          {[
            ["Awaiting review", open.length],
            ["Suggested", open.filter((r) => r.label === "Suggested").length],
            [
              "Confirmed",
              records.filter((r) => r.label === "Confirmed").length,
            ],
            ["Excluded", records.filter((r) => r.error).length],
          ].map(([k, n]) => (
            <div key={k}>
              <small>{k}</small>
              <strong>{n}</strong>
            </div>
          ))}
        </div>
      )}
      <div className="tile workbench">
        <div className="spread queuehead">
          <h3>{roster ? "Roster check" : "Review queue"}</h3>
          <div className="tools">
            <Search />
            <input
              aria-label="Search imported rows"
              placeholder="Search records"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                clear();
              }}
            />
            <select
              aria-label="Row status"
              value={filter}
              onChange={(e) => {
                set(e.target.value);
                clear();
              }}
            >
              {[
                "All",
                ...labels,
                ...(labels.includes(filter) || filter === "All"
                  ? []
                  : [filter]),
              ].map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </div>
        </div>
        {roster && (
          <button
            onClick={() =>
              navigator.clipboard.writeText(
                records
                  .filter((r) => r.member && !r.error)
                  .map((r) => r.party)
                  .join(", "),
              )
            }
          >
            Copy active emails for a dues campaign
          </button>
        )}
        {!row ? (
          <p>No rows in this view.</p>
        ) : (
          <div className="reviewGrid">
            <div className="sourceList">
              {visible.map((r) => (
                <button
                  key={r.id}
                  aria-pressed={row.id === r.id}
                  disabled={busy}
                  onClick={() => {
                    pick(r.id);
                    clear();
                  }}
                >
                  <span className="spread">
                    <b>{r.memo || r.party || "Row " + r.ordinal}</b>
                    <b>{r.cents && money(r.cents)}</b>
                  </span>
                  <span className="spread">
                    <small>{r.day || "#" + r.ordinal}</small>
                    <span
                      className={
                        "flag " +
                        (r.label === "Confirmed" || r.label === "Suggested"
                          ? "good"
                          : "")
                      }
                    >
                      {r.label}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <div className="evidence">
              <small>
                Source row {row.ordinal} · {row.reference || "No source ID"}
              </small>
              <div className="spread">
                <h3>{row.memo || row.party}</h3>
                <h3>{row.cents && money(row.cents)}</h3>
              </div>
              <small>{[row.day, row.party].filter(Boolean).join(" · ")}</small>
              <details>
                <summary>Original values</summary>
                <p>{row.raw}</p>
              </details>
              {row.error ? (
                <p role="alert">{row.error}</p>
              ) : roster ? (
                <p>{row.label}</p>
              ) : (
                <>
                  {row.warning && (
                    <p className="caution">
                      Similar date, amount and description. Check the reference
                      before deciding.
                    </p>
                  )}
                  {!row.linked && (
                    <>
                      <h4>Candidate matches</h4>
                      <small>
                        Scores measure similarity out of 100. They are not
                        probabilities.
                      </small>
                      {!(suggestions.get(row.id) || []).some(
                        (c) => targets.has(c.target) && !c.rejected,
                      ) && (
                        <p>
                          No current suggestion. Choose an internal record below
                          or rerun matching.
                        </p>
                      )}
                      {suggestions.get(row.id)?.map((c) => {
                        const t = targets.get(c.target);
                        if (!t || c.rejected) return null;
                        return (
                          <div className="candidate" key={t.id}>
                            <div className="spread">
                              <strong>
                                {c.ambiguous
                                  ? "Ambiguous"
                                  : c.suggested
                                    ? "Suggested"
                                    : "Alternative"}{" "}
                                · {t.kind}
                              </strong>
                              <span className="pill">{c.score} / 100</span>
                            </div>
                            <div className="spread">
                              <b>{t.memo}</b>
                              <b>{money(t.cents)}</b>
                            </div>
                            <small>
                              {t.day} {t.party}
                            </small>
                            {t.missing && (
                              <small>
                                <Paperclip />
                                No supporting document
                              </small>
                            )}
                            <p>{c.explanation}</p>
                            {t.kind !== "Ledger" && (
                              <p>
                                Evidence only. This will not settle a balance or
                                post a payment.
                              </p>
                            )}
                            <div className="tools">
                              <button
                                disabled={busy || t.cents !== row.cents}
                                onClick={() => act("CONFIRM", [t.id])}
                              >
                                <Link2 />
                                Confirm link
                              </button>
                              <button
                                disabled={busy}
                                onClick={() => act("REJECT", [t.id])}
                              >
                                Reject
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      <details>
                        <summary>Manual match or split</summary>
                        <p>
                          Choose up to 20 available records totaling{" "}
                          {money(row.cents)}. Pair a transfer with one opposite
                          row from another account.
                        </p>
                        <div className="manual">
                          {eligible.map((t) => (
                            <label key={t.id} className="check">
                              <input
                                type="checkbox"
                                checked={ids.includes(t.id)}
                                onChange={(e) =>
                                  choose(
                                    e.target.checked
                                      ? [...ids, t.id]
                                      : ids.filter((i) => i !== t.id),
                                  )
                                }
                              />
                              {t.kind} · {t.day} · {t.memo} · {t.party} ·{" "}
                              {money(t.cents)}
                            </label>
                          ))}
                        </div>
                        <button
                          className="primary"
                          disabled={
                            busy ||
                            ids.length > 20 ||
                            total !== BigInt(row.cents) ||
                            (ids.length > 1 &&
                              ids.some(
                                (id) => targets.get(id)?.kind === "Transfer",
                              ))
                          }
                          onClick={() => act("CONFIRM", ids)}
                        >
                          Link {money(total)}
                        </button>
                      </details>
                    </>
                  )}
                  {row.linked && <p>Resolved · {row.linked}</p>}
                  <label>
                    Review note
                    <input
                      value={note}
                      maxLength={500}
                      onChange={(e) => reason(e.target.value)}
                      placeholder="Required for duplicate, undo or rejection override"
                    />
                  </label>
                  <button
                    disabled={busy || !note.trim()}
                    onClick={() => act(row.linked ? "UNDO" : "DUPLICATE", [])}
                  >
                    {row.linked ? "Undo decision" : "Mark as duplicate"}
                  </button>
                </>
              )}
              <details open={Boolean(row.linked)}>
                <summary>
                  <History />
                  Decision history
                </summary>
                {d.history
                  .filter((h) => h.external === row.id)
                  .map((h, i) => (
                    <p key={i}>
                      {h.decision} · {h.kind} · {h.email}
                      <br />
                      {h.created.slice(0, 19)} · {h.note}
                      <br />
                      <small>{h.target}</small>
                    </p>
                  ))}
              </details>
            </div>
          </div>
        )}
      </div>
      {!roster && (
        <details className="tile">
          <summary>Unmatched ledger entries · {missing.length}</summary>
          <p>
            All dates for this account, including entries outside the statement
            period.
          </p>
          {missing.map((t) => (
            <div className="spread" key={t.id}>
              <span>
                {t.day} · {t.memo}
                {t.missing ? " · Missing receipt" : ""}
              </span>
              <b>{money(t.cents)}</b>
            </div>
          ))}
        </details>
      )}
    </>
  );
}

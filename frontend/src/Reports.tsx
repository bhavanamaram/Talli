import { useState, useEffect } from "react";
import { ArrowRight, Download, RefreshCw, ShieldCheck } from "lucide-react";
import { sum, sections, packet, amounts, type Snapshot } from "./reportData";
import { csv } from "./export";
import { money } from "./money";
import "./reports.css";

type Person = { email: string; role: string; id: string };
type Props = {
  base: string;
  name: string;
  owner: boolean;
  members: Person[];
  busy: boolean;
  go: (page: string) => void;
  handoff: (outgoing: string, incoming: string) => void;
};
function Change({ members, busy, handoff, go }: Props) {
  const from = members.filter((p) => p.role === "TREASURER");
  const to = members.filter((p) => !["TREASURER", "OWNER"].includes(p.role));
  return (
    <section className="tile transferBox">
      <h3>
        <ShieldCheck />
        Change treasurer
      </h3>
      <p>
        The outgoing treasurer becomes a member. Both people keep their
        financial history. Ownership stays with you.
      </p>
      {from.length && to.length ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            const out = from.find((p) => p.id === fields.get("outgoing"));
            const next = to.find((p) => p.id === fields.get("incoming"));
            if (
              out &&
              next &&
              confirm(
                `Give ${next.email} treasurer access and reduce ${out.email} to member access now?`,
              )
            )
              handoff(out.id, next.id);
          }}
        >
          <label>
            Outgoing treasurer
            <select name="outgoing" required defaultValue="">
              <option value="" disabled>
                Select treasurer
              </option>
              {from.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.email}
                </option>
              ))}
            </select>
          </label>
          <label>
            Incoming treasurer
            <select required name="incoming" defaultValue="">
              <option value="" disabled>
                Select successor
              </option>
              {to.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.email}
                </option>
              ))}
            </select>
          </label>
          <button className="primary" disabled={busy}>
            Review change <ArrowRight />
          </button>
        </form>
      ) : (
        <p>
          Choose a treasurer and invite a successor in Members before
          transferring the role.
        </p>
      )}
      <button onClick={() => go("Members")}>
        Manage members and ownership <ArrowRight />
      </button>
    </section>
  );
}
const labels: Record<string, string> = {
  day: "Date",
  start_day: "Start",
  end_day: "End",
  ordinal: "Row",
  memo: "Description",
  email: "Member",
  warning: "Flag",
  state: "Status",
};
export default function Reports(props: Props) {
  const [data, set] = useState<Snapshot>(),
    [error, fail] = useState(false),
    [revision, refresh] = useState(0),
    [handoff, mode] = useState(false),
    [selected, choose] = useState(0),
    [notice, say] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    set(undefined);
    fail(false);
    say("");
    fetch("/api/v1" + props.base + "/reports", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((value) => {
        if (!controller.signal.aborted) set(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [props.base, revision]);
  if (error)
    return (
      <div role="alert">
        Reports unavailable. Check your access.{" "}
        <button onClick={() => refresh(revision + 1)}>Try again</button>
      </div>
    );
  if (!data) return <p role="status">Preparing reports…</p>;
  const detailed = !!data.accounts,
    transition = handoff && detailed;
  const groups = sections(data, transition),
    active = groups[selected] ?? groups[0];
  const income = sum(data.activity, "income"),
    expenses = sum(data.activity, "expenses");
  const cash = sum(data.accounts ?? [], "balance"),
    approved = sum(
      (data.requests ?? []).filter((r) => r.state === "APPROVED"),
      "amount",
    );
  const metrics = transition
    ? ([
        ["Recorded cash", cash],
        ["Approved to pay", approved],
        ["Unpaid dues", sum(data.dues ?? [], "outstanding")],
      ] as const)
    : ([
        ["Net activity", income - expenses],
        ["Income", income],
        ["Expenses", expenses],
      ] as const);
  function save() {
    if (!data) return;
    const output = transition ? packet(groups, data.asOf) : active;
    csv(
      output.rows,
      output.keys,
      "talli-" +
        (transition
          ? "handoff"
          : active.title.toLowerCase().replaceAll(" ", "-")),
    );
    say("CSV download requested. Keep financial records private.");
  }
  return (
    <div className="finance reports">
      <div className="spread">
        <div>
          <small>{props.name}</small>
          <h2>Reports</h2>
        </div>
        <div className="tools">
          <button onClick={() => refresh(revision + 1)}>
            <RefreshCw />
            Refresh
          </button>
          {detailed && (
            <button
              className="primary"
              disabled={!transition && !active.rows.length}
              onClick={save}
            >
              <Download />
              {transition ? "Handoff CSV" : "Export CSV"} · cents
            </button>
          )}
        </div>
      </div>
      {detailed && (
        <div className="reportMode" role="group" aria-label="Report type">
          {["Financial reports", "Treasurer handoff"].map((t, i) => (
            <button
              key={t}
              aria-pressed={transition === !!i}
              onClick={() => {
                mode(!!i);
                choose(0);
                say("");
              }}
            >
              {t}
            </button>
          ))}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      <section className="reportBand" aria-label="Financial summary">
        {metrics.map(([title, value]) => (
          <div key={title}>
            <span>{title}</span>
            <strong>{money(value)}</strong>
          </div>
        ))}
      </section>
      <p className="reportNote">
        {transition
          ? "Review each section before changing access. Approved payments are still included in cash."
          : "All recorded activity in USD. Opening balances are excluded."}{" "}
        Updated {new Date(data.asOf).toLocaleString()}.
      </p>
      <div className="reportGrid">
        <div className="reportPicker" role="group" aria-label="Report sections">
          {groups.map((g, i) => (
            <button
              key={g.title}
              aria-pressed={active === g}
              onClick={() => {
                choose(i);
                say("");
              }}
            >
              {g.title}
              <span>{g.rows.length}</span>
            </button>
          ))}
        </div>
        <section className="reportBody">
          <h3 aria-live="polite">{active.title}</h3>
          {active.title === "Academic terms" && (
            <p>
              Each distinct budget term and date range uses posting dates.
              Overlapping periods can include the same entry.
            </p>
          )}
          {active.title === "Budget utilization" && (
            <p>
              Remaining funds account for spending and approved payments. Budget
              scopes may overlap.
            </p>
          )}
          {active.title === "Unresolved items" && (
            <button onClick={() => props.go("Reconciliation")}>
              Review matches <ArrowRight />
            </button>
          )}
          {!active.rows.length ? (
            <p>No records in this section.</p>
          ) : (
            <div
              role="region"
              tabIndex={0}
              aria-label={active.title + " table"}
              className="reportScroll"
            >
              <table aria-label={active.title}>
                <thead>
                  <tr>
                    {active.keys.map((k) => (
                      <th key={k} scope="col">
                        {labels[k] ?? k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {active.rows.map((r, i) => (
                    <tr key={i}>
                      {active.keys.map((k) => (
                        <td
                          key={k}
                          data-label={labels[k] ?? k}
                          className={amounts.has(k) ? "numeric" : ""}
                        >
                          {amounts.has(k)
                            ? money(r[k])
                            : r[k]?.replaceAll("_", " ") || "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      {transition && props.owner && <Change {...props} />}
    </div>
  );
}

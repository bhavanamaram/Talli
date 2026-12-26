import Reports from "./Reports";
import Finance, { pages, symbols } from "./Finance";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  Building2,
  Check,
  ChevronsUpDown,
  Copy,
  LogOut,
  Mail,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
  KeyRound,
} from "lucide-react";
import "@fontsource-variable/inter";
import "./talli.css";
type Org = { id: string; name: string; role: string };
type Session = {
  email: string;
  csrf: string;
  organizations: Org[];
  demo: boolean;
};
type Person = { id: string; email: string; role: string };
type Directory = {
  members: Person[];
  invitations: (Person & { expires: string })[];
};
const roles = ["MEMBER", "OFFICER", "TREASURER", "ADVISOR"];
const label = (s: string) => s[0] + s.slice(1).toLowerCase();
const logo = (
  <div className="logo">
    <svg
      width="34"
      height="34"
      stroke="currentColor"
      strokeWidth="3.5"
      strokeLinecap="round"
    >
      <path d="M5 5v24M13 5v24M21 5v24M29 5v24M2 24L32 10" />
    </svg>
    Talli
  </div>
);
if (/^#join=[a-f0-9]{64}$/.test(location.hash)) {
  sessionStorage.setItem("join", location.hash.slice(6));
  history.replaceState(null, "", "/");
}
const token = sessionStorage.getItem("join");
async function api(path: string, method = "GET", data?: unknown, csrf = "") {
  const r = await fetch("/api/v1" + path, {
    method,
    headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": csrf },
    body: JSON.stringify(data),
  });
  if (r.status === 401 && path === "/me") return null;
  if (!r.ok)
    throw Error(
      (
        {
          400: "Check your entries and try again.",
          401: "Session ended. Reload to sign in.",
          403: "Check your permissions and verified email.",
          404: "Access unavailable. Check your account or request a new invitation.",
          409: path.endsWith("/handoff")
            ? "The roles have changed. Reload before trying again."
            : "Already a member or invited. Revoke any existing invitation first.",
          429: "Please wait a minute before retrying.",
        } as Record<number, string>
      )[r.status] || "Could not connect. Try again.",
    );
  return r.status === 204 ? null : JSON.parse((await r.text()) || "null");
}
function App() {
  const [me, setMe] = useState<Session | null>(),
    [id, select] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [data, set] = useState<Directory>(),
    [tab, view] = useState("Overview"),
    [modal, open] = useState(""),
    [link, share] = useState(""),
    [notice, notify] = useState("");
  useEffect(() => {
    document
      .querySelector("nav .active")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab, id]);
  const org = me?.organizations.find((o) => o.id === id),
    owner = org?.role === "OWNER",
    base = "/organizations/" + id;
  async function load(next = sessionStorage.getItem("org")) {
    const user: Session | null = await api("/me");
    setMe(user);
    const current =
      user?.organizations.find((o) => o.id === next) ?? user?.organizations[0];
    select(current?.id || "");
    set(undefined);
    if (current) {
      sessionStorage.setItem("org", current.id);
      set(await api("/organizations/" + current.id + "/members"));
    }
  }
  async function run(fn: () => Promise<void>) {
    wait(true);
    fail("");
    notify("");
    try {
      await fn();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void run(() => load());
  }, []);
  function close() {
    open("");
    share("");
    fail("");
  }
  function mutate(
    path: string,
    method: string,
    body: unknown,
    message: string,
  ) {
    void run(async () => {
      const result = await api(path, method, body, me?.csrf);
      if (path === "/invitations/accept") {
        sessionStorage.removeItem("join");
        sessionStorage.setItem("org", result);
        location.replace("/");
        return;
      }
      if (path === "/logout") {
        location.replace("/");
        return;
      }
      if (result?.token) {
        share(location.origin + "/#join=" + result.token);
        view("Invitations");
      } else {
        close();
        view("Members");
      }
      await load(typeof result === "string" ? result : id);
      notify(message);
    });
  }
  const alert = error ? (
    <p role="alert">
      {error} <button onClick={() => location.reload()}>Reload</button>
    </p>
  ) : notice ? (
    <p role="status">
      <Check />
      {notice}
    </p>
  ) : null;
  if (me === undefined) return <main>{alert || "Opening Talli…"}</main>;
  if (!me)
    return (
      <div className="login">
        <section>
          {logo}
          <div>
            <h1>
              Every dollar
              <br />
              <em>accounted for.</em>
            </h1>
            <p>
              Track dues, review expenses and hand over the books when your club
              changes officers.
            </p>
          </div>
          <img alt="" src="/campus.svg" />
        </section>
        <main>
          <article>
            <span className="icon">
              <Building2 />
            </span>
            <h2>{token ? "Join your organization" : "Welcome to Talli"}</h2>
            <p>
              {token
                ? "Use the email address your invitation was sent to."
                : "Sign in or create an account to open your club’s workspace."}
            </p>
            {location.search.includes("failed") && (
              <p role="alert">Sign-in failed. Please try again.</p>
            )}
            <a className="primary" href="/oauth2/authorization/talli">
              Continue to sign in <ArrowRight />
            </a>
            <small>
              <ShieldCheck /> Secure sign-in through your identity provider
            </small>
          </article>
        </main>
      </div>
    );
  const create = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        mutate(
          "/organizations",
          "POST",
          { name: String(new FormData(e.currentTarget).get("name")).trim() },
          "Workspace created",
        );
      }}
    >
      <label>
        Organization name
        <input
          name="name"
          placeholder="Robotics Society"
          required
          maxLength={80}
          pattern=".*\S.*"
        />
      </label>
      <button className="primary" disabled={busy}>
        Create organization <ArrowRight />
      </button>
    </form>
  );
  const actions = (p: Person) => (
    <div className="actions">
      <select
        aria-label={"Role for " + p.email}
        value={p.role}
        disabled={busy}
        onChange={(e) => {
          if (
            confirm("Change " + p.email + " to " + label(e.target.value) + "?")
          )
            mutate(
              base + "/members/" + p.id,
              "PATCH",
              { role: e.target.value },
              "Role updated",
            );
        }}
      >
        {roles.map((r) => (
          <option key={r} value={r}>
            {label(r)}
          </option>
        ))}
      </select>
      <button
        disabled={busy}
        title="Transfer ownership"
        aria-label={"Transfer ownership to " + p.email}
        onClick={() => {
          if (
            confirm(
              "Transfer ownership to " +
                p.email +
                "? You will become a member and lose administrative access.",
            )
          )
            mutate(
              base + "/transfer/" + p.id,
              "POST",
              undefined,
              "Ownership transferred",
            );
        }}
      >
        <KeyRound />
      </button>
      <button
        disabled={busy}
        title="Remove member"
        aria-label={"Remove " + p.email}
        onClick={() => {
          if (confirm("Remove " + p.email + " from this workspace?"))
            mutate(
              base + "/members/" + p.id,
              "DELETE",
              undefined,
              "Member removed",
            );
        }}
      >
        <Trash2 />
      </button>
    </div>
  );
  return (
    <div className="shell">
      <a className="skipNav" href="#workspace">
        Skip to workspace
      </a>
      <aside>
        {logo}
        {org && (
          <label className="switch">
            <Building2 />
            <select
              aria-label="Switch organization"
              value={id}
              disabled={busy}
              onChange={(e) => {
                const next = e.target.value;
                view("Overview");
                void run(() => load(next));
              }}
            >
              {me.organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <ChevronsUpDown />
          </label>
        )}
        {org && (
          <button onClick={() => open("Create organization")}>
            <Plus /> New organization
          </button>
        )}
        {org && (
          <nav aria-label="Workspace">
            {pages.map((name, i) => {
              const Icon = symbols[i];
              if (
                ((i === 1 || i === 5) &&
                  !["OWNER", "TREASURER"].includes(org.role)) ||
                ((i === 4 || i === 6) && org.role === "MEMBER")
              )
                return null;
              return (
                <button
                  key={name}
                  aria-current={tab === name ? "page" : undefined}
                  className={tab === name ? "active" : ""}
                  onClick={() => {
                    view(name);
                    notify("");
                  }}
                >
                  <Icon />
                  {name}
                </button>
              );
            })}
            {(owner ? ["Members", "Invitations"] : ["Membership"]).map((t) => (
              <button
                key={t}
                aria-current={
                  tab === t || (!owner && tab === "Members")
                    ? "page"
                    : undefined
                }
                className={
                  (!owner && tab === "Members") || tab === t ? "active" : ""
                }
                onClick={() => {
                  view(t);
                  notify("");
                }}
              >
                {t === "Invitations" ? <Mail /> : <Users />}
                {t}
              </button>
            ))}
          </nav>
        )}
        <footer>
          {me.demo && <strong>Demo workspace</strong>}
          <span>{me.email}</span>
          <button
            disabled={busy}
            onClick={() => mutate("/logout", "POST", undefined, "")}
          >
            <LogOut />
            Sign out
          </button>
        </footer>
      </aside>
      <main id="workspace" tabIndex={-1}>
        {!modal && alert}
        {token && (
          <section className="panel">
            <h2>Organization invitation</h2>
            <p>Join with {me.email}?</p>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                mutate("/invitations/accept", "POST", { token }, "Joined")
              }
            >
              Accept invitation
            </button>
            <button
              onClick={() => {
                sessionStorage.removeItem("join");
                location.reload();
              }}
            >
              Dismiss
            </button>
          </section>
        )}
        {!org ? (
          <article>
            <span className="icon">
              <Building2 />
            </span>
            <h2>Create your workspace</h2>
            <p>Give your organization a home. You’ll be its first owner.</p>
            {create}
          </article>
        ) : tab === "Reports" ? (
          <Reports
            key={id}
            base={base}
            name={org.name}
            owner={owner}
            members={data?.members ?? []}
            busy={busy}
            go={view}
            handoff={(outgoing, incoming) =>
              mutate(
                base + "/handoff",
                "POST",
                { outgoing, incoming },
                "Treasurer changed. The outgoing treasurer now has member access.",
              )
            }
          />
        ) : pages.includes(tab) ? (
          <Finance key={id} base={base} csrf={me.csrf} page={tab} go={view} />
        ) : (
          <>
            <header>
              <div>
                <small>WORKSPACE</small>
                <h2>{org.name}</h2>
                <span className="pill">{label(org.role)}</span>
              </div>
              <img src="/campus.svg" alt="" />
            </header>
            <div className="heading">
              <h2>{owner ? tab : "Your membership"}</h2>
              {owner && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    notify("");
                    open("Invite member");
                  }}
                >
                  <UserPlus />
                  Invite member
                </button>
              )}
            </div>
            {!data ? (
              busy ? (
                "Loading…"
              ) : null
            ) : (
              <section className="list">
                {owner && tab === "Invitations" ? (
                  data.invitations.length ? (
                    data.invitations.map((p) => (
                      <div className="row" key={p.id}>
                        <div>
                          <b>{p.email}</b>
                          <small>
                            {label(p.role)} · Expires{" "}
                            {new Date(p.expires).toLocaleDateString()}
                          </small>
                        </div>
                        <button
                          disabled={busy}
                          onClick={() => {
                            if (confirm("Revoke this invitation?"))
                              mutate(
                                base + "/invitations/" + p.id,
                                "DELETE",
                                undefined,
                                "Invitation revoked",
                              );
                          }}
                        >
                          Revoke
                        </button>
                      </div>
                    ))
                  ) : (
                    <p>No pending invitations.</p>
                  )
                ) : (
                  data.members.map((p) => (
                    <div className="row" key={p.id}>
                      <div className="who">
                        <span className="avatar">
                          {p.email[0].toUpperCase()}
                        </span>
                        <b>
                          {p.email}
                          {p.email === me.email ? " (you)" : ""}
                        </b>
                      </div>
                      {owner && p.role !== "OWNER" ? (
                        actions(p)
                      ) : (
                        <span className="pill">{label(p.role)}</span>
                      )}
                    </div>
                  ))
                )}
              </section>
            )}
          </>
        )}
      </main>
      {modal && (
        <dialog
          ref={(d) => {
            if (d && !d.open) d.showModal();
          }}
          onCancel={close}
        >
          <div className="heading">
            <h2>{link ? "Invitation ready" : modal}</h2>
            <button aria-label="Close" onClick={close}>
              <X />
            </button>
          </div>
          {alert}
          {link ? (
            <>
              <p>
                Share this private link with the invited person. It expires in
                seven days and is shown only once.
              </p>
              <input
                readOnly
                value={link}
                aria-label="Invitation link"
                onFocus={(e) => e.target.select()}
              />
              <button
                className="primary"
                onClick={() =>
                  void run(async () => {
                    await navigator.clipboard.writeText(link);
                    notify("Copied");
                  })
                }
              >
                <Copy />
                Copy link
              </button>
            </>
          ) : modal === "Create organization" ? (
            create
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                mutate(
                  base + "/invitations",
                  "POST",
                  Object.fromEntries(new FormData(e.currentTarget)),
                  "Invitation created",
                );
              }}
            >
              <label>
                Email address
                <input
                  type="email"
                  required
                  name="email"
                  maxLength={254}
                  placeholder="name@example.test"
                />
              </label>
              <label>
                Role
                <select name="role">
                  {roles.map((r) => (
                    <option key={r} value={r}>
                      {label(r)}
                    </option>
                  ))}
                </select>
              </label>
              <button disabled={busy} className="primary">
                Create invitation link
              </button>
            </form>
          )}
        </dialog>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

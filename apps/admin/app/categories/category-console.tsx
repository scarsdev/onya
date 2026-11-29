"use client";

import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useState } from "react";

import { createBrowserSupabaseClient } from "../../lib/supabase";

type CategoryRule = {
  category: string;
  display_name: string;
  enabled: boolean;
  business_only: boolean;
  recipient_age_check_required: boolean;
  compliance_note: string;
  updated_at: string;
};

type CategoryAudit = {
  id: string;
  category: string;
  enabled_before: boolean;
  enabled_after: boolean;
  compliance_note: string;
  created_at: string;
};

const paths = {
  overview: "M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z",
  verify: "M12 3 5 6v5c0 4.6 2.9 8 7 10 4.1-2 7-5.4 7-10V6l-7-3Zm-3 9 2 2 4-5",
  delivery: "M3 7h11v9H3zM14 10h4l3 3v3h-7z",
  dispute: "M12 3 3 20h18L12 3Zm0 6v5m0 3h.01",
  safety: "M12 3 4 6v6c0 4.4 3.1 7.4 8 9 4.9-1.6 8-4.6 8-9V6l-8-3Z",
  payout: "M4 7h16v11H4zM7 11h10M8 15h3",
  category: "M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z",
};

function NavIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24"><path d={paths[name]} /></svg>;
}

export function CategoryConsole() {
  const client = useMemo(() => createBrowserSupabaseClient(), []);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [adminAllowed, setAdminAllowed] = useState<boolean | null>(null);
  const [rules, setRules] = useState<CategoryRule[]>([]);
  const [audits, setAudits] = useState<CategoryAudit[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (!client) {
      setAuthReady(true);
      return;
    }
    void client.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data } = client.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setAuthReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, [client]);

  const load = useCallback(async () => {
    if (!client || !session) return;
    setError("");
    const roleResult = await client
      .from("user_roles")
      .select("role")
      .eq("user_id", session.user.id)
      .eq("role", "administrator")
      .maybeSingle();
    if (roleResult.error) {
      setError(roleResult.error.message);
      return;
    }
    const allowed = Boolean(roleResult.data);
    setAdminAllowed(allowed);
    if (!allowed) return;
    const [ruleResult, auditResult] = await Promise.all([
      client.from("marketplace_category_rules").select("*").order("display_name"),
      client
        .from("marketplace_category_audit")
        .select("id,category,enabled_before,enabled_after,compliance_note,created_at")
        .order("created_at", { ascending: false })
        .limit(12),
    ]);
    if (ruleResult.error) throw ruleResult.error;
    if (auditResult.error) throw auditResult.error;
    setRules(ruleResult.data as CategoryRule[]);
    setAudits(auditResult.data as CategoryAudit[]);
  }, [client, session]);

  useEffect(() => {
    void load().catch((cause) =>
      setError(cause instanceof Error ? cause.message : "Could not load controls")
    );
  }, [load]);

  async function signIn() {
    if (!client) return;
    setError("");
    const { error: signInError } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (signInError) setError(signInError.message);
  }

  async function toggleAlcohol() {
    if (!client) return;
    const alcohol = rules.find((rule) => rule.category === "alcohol_business");
    if (!alcohol) return;
    setBusy(true);
    setError("");
    setMessage("");
    const { error: updateError } = await client.rpc(
      "update_marketplace_category_rule",
      {
        p_category: "alcohol_business",
        p_enabled: !alcohol.enabled,
        p_compliance_note: note,
      },
    );
    if (updateError) setError(updateError.message);
    else {
      setNote("");
      setMessage(
        alcohol.enabled
          ? "ALCOHOL MARKETPLACE PAUSED"
          : "ALCOHOL MARKETPLACE ENABLED",
      );
      await load();
    }
    setBusy(false);
  }

  if (!authReady) return <main className="category-loading">Connecting…</main>;
  if (!session) {
    return (
      <main className="category-login">
        <section>
          <span className="eyebrow">Administrator access</span>
          <h1>Controlled categories</h1>
          <p>Sign in to manage marketplace launch gates and their audit trail.</p>
          <input
            autoComplete="email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Operations email"
            value={email}
          />
          <input
            autoComplete="current-password"
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Password"
            type="password"
            value={password}
          />
          <button onClick={() => void signIn()}>SIGN IN</button>
          {error ? <p className="category-error">{error}</p> : null}
        </section>
      </main>
    );
  }

  return (
    <main className="operations-shell">
      <aside className="operations-sidebar">
        <div>
          <a className="operations-brand" href="/">ONYA</a>
          <span className="operations-wordmark">Operations</span>
          <nav aria-label="Operations">
            <a href="/"><NavIcon name="overview" />Overview</a>
            <a href="/verifications"><NavIcon name="verify" />Verifications</a>
            <a href="/deliveries"><NavIcon name="delivery" />Deliveries</a>
            <a href="/disputes"><NavIcon name="dispute" />Disputes</a>
            <a href="/safety"><NavIcon name="safety" />Safety</a>
            <a href="/payouts"><NavIcon name="payout" />Payouts</a>
            <a aria-current="page" href="/categories">
              <NavIcon name="category" />Categories
            </a>
          </nav>
        </div>
        <div className="sidebar-footer">
          <button onClick={() => void client?.auth.signOut()}>Sign out</button>
        </div>
      </aside>

      <section className="operations-workspace">
        <header className="operations-header">
          <div>
            <span className="eyebrow">Marketplace launch gates</span>
            <h1>Category controls</h1>
          </div>
          <div className="operator-chip">
            <span className="operator-mark">OP</span>
            <span><strong>Operations</strong><small>Administrator</small></span>
          </div>
        </header>

        <div className="category-page">
          {adminAllowed === false ? (
            <section className="category-denied">
              <h2>Administrator role required</h2>
              <p>This account cannot change marketplace controls.</p>
            </section>
          ) : (
            <>
              <section className="category-hero">
                <div>
                  <span className="eyebrow">Default closed where risk is high</span>
                  <h2>Launch deliberately.</h2>
                </div>
                <p>
                  Disabled categories are blocked at the database boundary—not
                  merely hidden in the app. Every gate change requires a reason
                  and is permanently recorded.
                </p>
              </section>

              {error ? <p className="category-error">{error}</p> : null}
              {message ? <p className="category-message">{message}</p> : null}

              <section className="category-grid">
                {rules.map((rule) => (
                  <article
                    className={`category-rule ${rule.enabled ? "" : "is-closed"}`}
                    key={rule.category}
                  >
                    <div className="category-rule-top">
                      <span>{rule.category.replaceAll("_", " ").toUpperCase()}</span>
                      <strong>{rule.enabled ? "OPEN" : "CLOSED"}</strong>
                    </div>
                    <h3>{rule.display_name}</h3>
                    <p>{rule.compliance_note}</p>
                    <div className="category-tags">
                      {rule.business_only ? <span>BUSINESS ONLY</span> : null}
                      {rule.recipient_age_check_required
                        ? <span>AGE CHECK</span>
                        : null}
                      {!rule.business_only && !rule.recipient_age_check_required
                        ? <span>STANDARD</span>
                        : null}
                    </div>
                  </article>
                ))}
              </section>

              <section className="category-control">
                <div>
                  <span className="eyebrow">Controlled launch</span>
                  <h3>Alcohol — licensed business only</h3>
                  <p>
                    Requires a business workspace and recipient age-check
                    operations. The launch gate is closed by default.
                  </p>
                </div>
                <div className="category-action">
                  <textarea
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Record the compliance reason for this change…"
                    value={note}
                  />
                  <button
                    disabled={busy || note.trim().length < 12}
                    onClick={() => void toggleAlcohol()}
                  >
                    {busy
                      ? "SAVING…"
                      : rules.find((rule) => rule.category === "alcohol_business")
                          ?.enabled
                        ? "CLOSE CATEGORY"
                        : "OPEN CATEGORY"}
                  </button>
                </div>
              </section>

              <section className="category-audit">
                <div className="section-heading">
                  <div>
                    <span className="eyebrow">Immutable trail</span>
                    <h3>Recent gate decisions</h3>
                  </div>
                </div>
                {audits.length ? audits.map((audit) => (
                  <div className="category-audit-row" key={audit.id}>
                    <strong>
                      {audit.enabled_after ? "OPENED" : "CLOSED"} ·{" "}
                      {audit.category.replaceAll("_", " ").toUpperCase()}
                    </strong>
                    <span>{audit.compliance_note}</span>
                    <time>{new Date(audit.created_at).toLocaleString("en-AU")}</time>
                  </div>
                )) : <p className="category-empty">No gate changes recorded yet.</p>}
              </section>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

"use client";

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useState } from "react";

import { createBrowserSupabaseClient } from "../../lib/supabase";

type CaseStatus = "open" | "in_review" | "resolved";
type CasePriority = "normal" | "high" | "urgent";
type QueueFilter = "open" | "urgent" | "in_review" | "resolved";
type ResolutionType = "full_refund" | "partial_refund" | "carrier_payout" | "dismissed";
type CaseEventType = "internal_note" | "customer_contacted" | "carrier_contacted";

type DisputeCase = {
  id: string;
  request_id: string;
  opened_by: string | null;
  status: CaseStatus;
  priority: CasePriority;
  reason_code: string;
  summary: string;
  customer_statement: string | null;
  carrier_statement: string | null;
  resolution_type: ResolutionType | null;
  resolution_note: string | null;
  customer_refund_cents: number;
  carrier_payout_cents: number;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
};

type RequestRow = {
  id: string;
  state: string;
  pickup_town: string;
  destination_town: string;
  pickup_address: { address_line?: string } | null;
  destination_address: { address_line?: string } | null;
  delivery_deadline_at: string | null;
  collection_reference: string | null;
  updated_at: string;
};

type AssignmentRow = {
  request_id: string;
  customer_id: string;
  carrier_id: string;
};

type ProfileRow = {
  id: string;
  full_name: string;
  home_town: string;
  phone: string | null;
};

type ItemRow = {
  request_id: string;
  name: string;
  description: string | null;
  approximate_weight_kg: number | null;
  temperature_controlled: boolean;
  minimum_temperature_c: number | null;
  maximum_temperature_c: number | null;
};

type PaymentRow = {
  id: string;
  request_id: string;
  provider: "development" | "stripe";
  state: string;
  amount_cents: number;
  platform_fee_cents: number;
  carrier_earning_cents: number;
  customer_refund_cents: number;
  carrier_paid_cents: number;
};

type EvidenceRow = {
  id: string;
  request_id: string;
  stage: string;
  evidence_type: "photo" | "temperature";
  storage_path: string | null;
  temperature_c: number | null;
  note: string | null;
  captured_at: string;
};

type MessageRow = {
  id: string;
  request_id: string;
  sender_id: string | null;
  message_type: string;
  body: string;
  created_at: string;
};

type CaseEvent = {
  id: string;
  case_id: string;
  actor_id: string | null;
  event_type: string;
  note: string;
  metadata: Record<string, unknown>;
  created_at: string;
};

type Dispute = {
  dispute: DisputeCase;
  request: RequestRow;
  assignment: AssignmentRow;
  customer: ProfileRow;
  carrier: ProfileRow;
  item: ItemRow | null;
  payment: PaymentRow | null;
  evidence: EvidenceRow[];
  messages: MessageRow[];
  events: CaseEvent[];
};

const resolutionLabels: Record<ResolutionType, string> = {
  full_refund: "Full refund",
  partial_refund: "Split resolution",
  carrier_payout: "Release carrier payout",
  dismissed: "Dismiss claim",
};

function titleCase(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatMoney(cents: number | null | undefined) {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
  }).format((cents ?? 0) / 100);
}

function formatDateTime(value: string | null) {
  if (!value) return "Not recorded";
  return new Intl.DateTimeFormat("en-AU", {
    day: "2-digit",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function shortId(value: string) {
  return `CASE-${value.slice(-3).toUpperCase()}`;
}

function NavIcon({ name }: { name: "overview" | "verify" | "delivery" | "dispute" | "safety" | "payout" }) {
  const paths = {
    overview: "M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z",
    verify: "M12 3 5 6v5c0 4.6 2.9 8 7 10 4.1-2 7-5.4 7-10V6l-7-3Zm-3 9 2 2 4-5",
    delivery: "M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
    dispute: "M12 3 3 20h18L12 3Zm0 6v5m0 3h.01",
    safety: "M12 3 4 6v6c0 4.4 3.1 7.4 8 9 4.9-1.6 8-4.6 8-9V6l-8-3Zm0 5v5m0 3h.01",
    payout: "M4 7h16v11H4zM7 11h10M8 15h3M16 15h1M6 5h12",
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24"><path d={paths[name]} /></svg>;
}

export function DisputeConsole() {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [authorised, setAuthorised] = useState<boolean | null>(null);
  const [configurationError, setConfigurationError] = useState("");
  const [cases, setCases] = useState<Dispute[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<QueueFilter>("open");
  const [resolution, setResolution] = useState<ResolutionType>("full_refund");
  const [refundDollars, setRefundDollars] = useState("59");
  const [payoutDollars, setPayoutDollars] = useState("53.10");
  const [note, setNote] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      const supabase = createBrowserSupabaseClient();
      setClient(supabase);
      void supabase.auth.getSession().then(({ data }) => {
        setSession(data.session);
        setLoading(false);
      });
      const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        setSession(nextSession);
      });
      return () => data.subscription.unsubscribe();
    } catch (error) {
      setConfigurationError(error instanceof Error ? error.message : "Configuration unavailable.");
      setLoading(false);
    }
  }, []);

  const loadCases = useCallback(async () => {
    if (!client || !session) return;
    setLoading(true);
    setActionError("");

    const { data: role, error: roleError } = await client
      .from("user_roles")
      .select("role")
      .eq("user_id", session.user.id)
      .eq("role", "administrator")
      .maybeSingle();
    if (roleError || !role) {
      setAuthorised(false);
      setLoading(false);
      return;
    }
    setAuthorised(true);

    const { data: disputes, error: disputeError } = await client
      .from("dispute_cases")
      .select("id,request_id,opened_by,status,priority,reason_code,summary,customer_statement,carrier_statement,resolution_type,resolution_note,customer_refund_cents,carrier_payout_cents,resolved_at,created_at,updated_at")
      .order("created_at", { ascending: false });
    if (disputeError) {
      setActionError(disputeError.message);
      setLoading(false);
      return;
    }

    const disputeRows = (disputes ?? []) as DisputeCase[];
    const requestIds = disputeRows.map((dispute) => dispute.request_id);
    const caseIds = disputeRows.map((dispute) => dispute.id);
    if (requestIds.length === 0) {
      setCases([]);
      setLoading(false);
      return;
    }

    const [
      requestResult,
      assignmentResult,
      itemResult,
      paymentResult,
      evidenceResult,
      messageResult,
      eventResult,
    ] = await Promise.all([
      client.from("delivery_requests").select("id,state,pickup_town,destination_town,pickup_address,destination_address,delivery_deadline_at,collection_reference,updated_at").in("id", requestIds),
      client.from("delivery_assignments").select("request_id,customer_id,carrier_id").in("request_id", requestIds),
      client.from("delivery_items").select("request_id,name,description,approximate_weight_kg,temperature_controlled,minimum_temperature_c,maximum_temperature_c").in("request_id", requestIds),
      client.from("protected_payments").select("id,request_id,provider,state,amount_cents,platform_fee_cents,carrier_earning_cents,customer_refund_cents,carrier_paid_cents").in("request_id", requestIds),
      client.from("delivery_evidence").select("id,request_id,stage,evidence_type,storage_path,temperature_c,note,captured_at").in("request_id", requestIds).order("captured_at", { ascending: false }),
      client.from("delivery_messages").select("id,request_id,sender_id,message_type,body,created_at").in("request_id", requestIds).order("created_at", { ascending: false }),
      client.from("dispute_case_events").select("id,case_id,actor_id,event_type,note,metadata,created_at").in("case_id", caseIds).order("created_at", { ascending: false }),
    ]);

    const firstError =
      requestResult.error ??
      assignmentResult.error ??
      itemResult.error ??
      paymentResult.error ??
      evidenceResult.error ??
      messageResult.error ??
      eventResult.error;
    if (firstError) {
      setActionError(firstError.message);
      setLoading(false);
      return;
    }

    const assignments = (assignmentResult.data ?? []) as AssignmentRow[];
    const profileIds = Array.from(
      new Set(assignments.flatMap((assignment) => [assignment.customer_id, assignment.carrier_id])),
    );
    const profileResult = await client
      .from("profiles")
      .select("id,full_name,home_town,phone")
      .in("id", profileIds);
    if (profileResult.error) {
      setActionError(profileResult.error.message);
      setLoading(false);
      return;
    }

    const requests = (requestResult.data ?? []) as RequestRow[];
    const profiles = (profileResult.data ?? []) as ProfileRow[];
    const items = (itemResult.data ?? []) as ItemRow[];
    const payments = (paymentResult.data ?? []) as PaymentRow[];
    const evidence = (evidenceResult.data ?? []) as EvidenceRow[];
    const messages = (messageResult.data ?? []) as MessageRow[];
    const events = (eventResult.data ?? []) as CaseEvent[];

    const nextCases = disputeRows.flatMap((dispute) => {
      const request = requests.find((row) => row.id === dispute.request_id);
      const assignment = assignments.find((row) => row.request_id === dispute.request_id);
      if (!request || !assignment) return [];
      const customer = profiles.find((row) => row.id === assignment.customer_id);
      const carrier = profiles.find((row) => row.id === assignment.carrier_id);
      if (!customer || !carrier) return [];
      return [{
        dispute,
        request,
        assignment,
        customer,
        carrier,
        item: items.find((row) => row.request_id === request.id) ?? null,
        payment: payments.find((row) => row.request_id === request.id) ?? null,
        evidence: evidence.filter((row) => row.request_id === request.id),
        messages: messages.filter((row) => row.request_id === request.id),
        events: events.filter((row) => row.case_id === dispute.id),
      } satisfies Dispute];
    });

    setCases(nextCases);
    setSelectedId((current) =>
      current && nextCases.some((entry) => entry.dispute.id === current)
        ? current
        : (nextCases[0]?.dispute.id ?? null),
    );
    setLoading(false);
  }, [client, session]);

  useEffect(() => {
    if (session) void loadCases();
    else setAuthorised(null);
  }, [session, loadCases]);

  const counts = useMemo(
    () => ({
      open: cases.filter((entry) => entry.dispute.status === "open").length,
      urgent: cases.filter((entry) => entry.dispute.priority === "urgent" && entry.dispute.status !== "resolved").length,
      in_review: cases.filter((entry) => entry.dispute.status === "in_review").length,
      resolved: cases.filter((entry) => entry.dispute.status === "resolved").length,
    }),
    [cases],
  );

  const visibleCases = useMemo(
    () =>
      cases.filter((entry) => {
        if (filter === "urgent") {
          return entry.dispute.priority === "urgent" && entry.dispute.status !== "resolved";
        }
        return entry.dispute.status === filter;
      }),
    [cases, filter],
  );

  const selected =
    visibleCases.find((entry) => entry.dispute.id === selectedId) ??
    visibleCases[0] ??
    null;

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    if (!client) return;
    setBusy(true);
    setAuthError("");
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) setAuthError(error.message);
    setBusy(false);
  }

  async function signOut() {
    await client?.auth.signOut();
    setCases([]);
  }

  async function previewEvidence(evidence: EvidenceRow) {
    if (!client || !evidence.storage_path) return;
    const { data, error } = await client.storage
      .from("request-evidence")
      .createSignedUrl(evidence.storage_path, 60);
    if (error) {
      setActionError(error.message);
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function recordCaseEvent(eventType: CaseEventType) {
    if (!client || !selected) return;
    if (!note.trim()) {
      setActionError("Add a case note before recording this action.");
      return;
    }
    setBusy(true);
    setActionError("");
    setActionMessage("");
    const { error } = await client.rpc("record_dispute_case_event", {
      p_case_id: selected.dispute.id,
      p_event_type: eventType,
      p_note: note.trim(),
    });
    if (error) {
      setActionError(error.message);
    } else {
      setActionMessage(`${titleCase(eventType)} logged.`);
      setNote("");
      if (selected.dispute.status === "open") {
        setFilter("in_review");
      }
      await loadCases();
    }
    setBusy(false);
  }

  async function resolveCase() {
    if (!client || !selected) return;
    if (!note.trim()) {
      setActionError("Add a resolution note before confirming the decision.");
      return;
    }
    const refundCents =
      resolution === "partial_refund" ? Math.round(Number(refundDollars) * 100) : 0;
    const payoutCents =
      resolution === "partial_refund" ? Math.round(Number(payoutDollars) * 100) : 0;
    if (
      resolution === "partial_refund" &&
      (!Number.isFinite(refundCents) ||
        !Number.isFinite(payoutCents) ||
        refundCents <= 0 ||
        payoutCents <= 0)
    ) {
      setActionError("Enter valid customer refund and carrier payout amounts.");
      return;
    }

    setBusy(true);
    setActionError("");
    setActionMessage("");
    const { error } = selected.payment?.provider === "stripe"
      ? await client.functions.invoke("stripe-dispute-resolution", {
        body: {
          caseId: selected.dispute.id,
          carrierPayoutCents: payoutCents,
          customerRefundCents: refundCents,
          note: note.trim(),
          resolutionType: resolution,
        },
      })
      : await client.rpc("resolve_dispute_case", {
        p_case_id: selected.dispute.id,
        p_resolution_type: resolution,
        p_resolution_note: note.trim(),
        p_customer_refund_cents: refundCents,
        p_carrier_payout_cents: payoutCents,
      });
    if (error) {
      setActionError(error.message);
    } else {
      setActionMessage(
        selected.payment?.provider === "stripe"
          ? `${resolutionLabels[resolution]} confirmed by Stripe and the payment ledger was updated.`
          : `${resolutionLabels[resolution]} confirmed and payment ledger updated.`,
      );
      setNote("");
      await loadCases();
    }
    setBusy(false);
  }

  if (loading && !session) return <div className="state-screen">Loading ONYA Operations…</div>;
  if (configurationError) return <div className="state-screen"><div className="state-card"><h1>Connect Operations</h1><p>{configurationError}</p></div></div>;
  if (!session) {
    return (
      <div className="login-shell">
        <div className="login-brand">ONYA</div>
        <form className="login-panel" onSubmit={signIn}>
          <span className="eyebrow">Restricted operations access</span>
          <h1>Dispute resolution desk</h1>
          <p>Sign in with an administrator account to review evidence and allocate protected funds.</p>
          <label>Work email<input autoComplete="email" onChange={(event) => setEmail(event.target.value)} type="email" value={email} /></label>
          <label>Password<input autoComplete="current-password" onChange={(event) => setPassword(event.target.value)} type="password" value={password} /></label>
          {authError ? <div className="form-error">{authError}</div> : null}
          <button className="button button-primary" disabled={busy} type="submit">{busy ? "Signing in…" : "Enter operations"}</button>
        </form>
      </div>
    );
  }
  if (authorised === false) {
    return <div className="state-screen"><div className="state-card"><h1>Administrator role required</h1><button className="button button-primary" onClick={signOut} type="button">Sign out</button></div></div>;
  }

  const caseTimeline = selected
    ? [
        ...selected.events.map((event) => ({
          id: event.id,
          createdAt: event.created_at,
          title: titleCase(event.event_type),
          detail: event.note,
          kind: "case",
          evidence: null as EvidenceRow | null,
        })),
        ...selected.evidence.map((evidence) => ({
          id: evidence.id,
          createdAt: evidence.captured_at,
          title: `${titleCase(evidence.stage)} ${titleCase(evidence.evidence_type)}`,
          detail:
            evidence.evidence_type === "temperature"
              ? `${evidence.temperature_c}°C${evidence.note ? ` · ${evidence.note}` : ""}`
              : evidence.note ?? "Photo evidence recorded",
          kind: "evidence",
          evidence,
        })),
        ...selected.messages.map((message) => ({
          id: message.id,
          createdAt: message.created_at,
          title:
            message.sender_id === selected.assignment.customer_id
              ? "Customer message"
              : message.sender_id === selected.assignment.carrier_id
                ? "Carrier message"
                : "System message",
          detail: message.body,
          kind: "message",
          evidence: null as EvidenceRow | null,
        })),
      ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    : [];

  return (
    <main className="operations-shell">
      <aside className="operations-sidebar">
        <div><a className="operations-brand" href="/">ONYA</a><span className="operations-wordmark">Operations</span></div>
        <nav aria-label="Operations">
          <a href="/"><NavIcon name="overview" />Overview</a>
          <a href="/verifications"><NavIcon name="verify" />Verifications</a>
          <a href="/deliveries"><NavIcon name="delivery" />Deliveries</a>
          <a aria-current="page" href="/disputes"><NavIcon name="dispute" />Disputes</a>
          <a href="/safety"><NavIcon name="safety" />Safety</a>
          <a href="/payouts"><NavIcon name="payout" />Payouts</a>
        </nav>
        <div className="sidebar-footer"><button onClick={signOut} type="button">Sign out</button></div>
      </aside>

      <section className="operations-workspace">
        <header className="operations-header">
          <div><span className="eyebrow">Trust &amp; payment decisions</span><h1>Dispute resolution</h1></div>
          <div className="operator-chip"><span className="operator-mark">OP</span><span><strong>Operations</strong><small>Administrator</small></span></div>
        </header>

        <div className="dispute-layout">
          <section className="dispute-queue" aria-label="Dispute case queue">
            <div className="queue-heading">
              <div><span className="eyebrow">Case queue</span><strong>{counts.open + counts.in_review} unresolved</strong></div>
              <button aria-label="Refresh disputes" onClick={loadCases} type="button">↻</button>
            </div>
            <div className="queue-filters" role="tablist">
              {(["open", "urgent", "in_review", "resolved"] as QueueFilter[]).map((value) => (
                <button aria-selected={filter === value} key={value} onClick={() => setFilter(value)} role="tab" type="button">
                  <span>{titleCase(value)}</span><strong>{counts[value]}</strong>
                </button>
              ))}
            </div>
            <div className="dispute-queue-list">
              {loading ? <div className="empty-queue">Loading live cases…</div> : null}
              {!loading && visibleCases.length === 0 ? <div className="empty-queue">No disputes match this queue.</div> : null}
              {visibleCases.map((entry) => (
                <button
                  className="dispute-queue-item"
                  data-selected={selected?.dispute.id === entry.dispute.id}
                  key={entry.dispute.id}
                  onClick={() => {
                    setSelectedId(entry.dispute.id);
                    setNote("");
                    setActionError("");
                    setActionMessage("");
                  }}
                  type="button"
                >
                  <span className={`priority-mark priority-${entry.dispute.priority}`}>!</span>
                  <span className="dispute-queue-copy">
                    <small>{shortId(entry.dispute.id)} · {titleCase(entry.dispute.reason_code)}</small>
                    <strong>{entry.request.pickup_town} → {entry.request.destination_town}</strong>
                    <span>{entry.customer.full_name} vs {entry.carrier.full_name}</span>
                  </span>
                  <span className={`case-status case-${entry.dispute.status}`}>{titleCase(entry.dispute.status)}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="dispute-detail">
            {!selected ? (
              <div className="empty-review"><h2>Choose a dispute to review</h2></div>
            ) : (
              <>
                <div className="dispute-detail-scroll">
                  <div className="dispute-detail-header">
                    <div>
                      <span className="eyebrow">{shortId(selected.dispute.id)} · {titleCase(selected.dispute.reason_code)}</span>
                      <h2>{selected.request.pickup_town}<span>→</span>{selected.request.destination_town}</h2>
                      <p>{selected.item?.name ?? "Delivery dispute"} · Opened {formatDateTime(selected.dispute.created_at)}</p>
                    </div>
                    <div className="dispute-priority">
                      <span>{titleCase(selected.dispute.priority)} priority</span>
                      <strong>{titleCase(selected.dispute.status)}</strong>
                    </div>
                  </div>

                  <div className="dispute-metrics">
                    <div><span>Protected funds</span><strong>{formatMoney(selected.payment?.amount_cents)} · {titleCase(selected.payment?.state ?? "Unavailable")}</strong></div>
                    <div><span>Carrier earning</span><strong>{formatMoney(selected.payment?.carrier_earning_cents)}</strong></div>
                    <div><span>Delivery deadline</span><strong>{formatDateTime(selected.request.delivery_deadline_at)}</strong></div>
                    <div><span>Evidence records</span><strong>{selected.evidence.length + selected.messages.length}</strong></div>
                  </div>

                  <div className="dispute-summary">
                    <span className="eyebrow">Claim summary</span>
                    <strong>{selected.dispute.summary}</strong>
                  </div>

                  <div className="statement-grid">
                    <article>
                      <span className="statement-party">Customer statement</span>
                      <h3>{selected.customer.full_name}</h3>
                      <p>{selected.dispute.customer_statement ?? "No customer statement supplied."}</p>
                      <small>{selected.customer.home_town}</small>
                    </article>
                    <article>
                      <span className="statement-party">Carrier statement</span>
                      <h3>{selected.carrier.full_name}</h3>
                      <p>{selected.dispute.carrier_statement ?? "No carrier statement supplied."}</p>
                      <small>{selected.carrier.home_town}</small>
                    </article>
                  </div>

                  <section className="case-evidence">
                    <div className="section-heading">
                      <div><span className="eyebrow">Case file</span><h3>Evidence &amp; communications</h3></div>
                      <span>{caseTimeline.length} records</span>
                    </div>
                    <div className="case-timeline">
                      {caseTimeline.map((entry) => (
                        <div className="case-timeline-row" data-kind={entry.kind} key={entry.id}>
                          <span className="case-timeline-mark" />
                          <div><strong>{entry.title}</strong><p>{entry.detail}</p><small>{formatDateTime(entry.createdAt)}</small></div>
                          {entry.evidence?.storage_path ? <button onClick={() => previewEvidence(entry.evidence!)} type="button">Secure preview</button> : null}
                        </div>
                      ))}
                    </div>
                  </section>
                </div>

                <div className="case-actions">
                  <div className="resolution-selector" aria-label="Resolution type">
                    {(Object.keys(resolutionLabels) as ResolutionType[]).map((value) => (
                      <button aria-pressed={resolution === value} key={value} onClick={() => setResolution(value)} type="button">{resolutionLabels[value]}</button>
                    ))}
                  </div>
                  {resolution === "partial_refund" ? (
                    <div className="allocation-inputs">
                      <label>Customer refund<input inputMode="decimal" onChange={(event) => setRefundDollars(event.target.value)} value={refundDollars} /></label>
                      <label>Carrier payout<input inputMode="decimal" onChange={(event) => setPayoutDollars(event.target.value)} value={payoutDollars} /></label>
                    </div>
                  ) : null}
                  <label className="case-note"><span>Case / resolution note</span><textarea maxLength={2000} onChange={(event) => setNote(event.target.value)} placeholder="Record evidence considered and the reason for this action…" rows={2} value={note} /></label>
                  {actionError ? <div className="form-error">{actionError}</div> : null}
                  {actionMessage ? <div className="form-success">{actionMessage}</div> : null}
                  <div className="case-action-buttons">
                    <button className="button button-ghost" disabled={busy || selected.dispute.status === "resolved"} onClick={() => recordCaseEvent("internal_note")} type="button">Save note</button>
                    <button className="button button-outline" disabled={busy || selected.dispute.status === "resolved"} onClick={() => recordCaseEvent("customer_contacted")} type="button">Log customer contact</button>
                    <button className="button button-outline" disabled={busy || selected.dispute.status === "resolved"} onClick={() => recordCaseEvent("carrier_contacted")} type="button">Log carrier contact</button>
                    <button className="button button-primary" disabled={busy || selected.dispute.status === "resolved"} onClick={resolveCase} type="button">Confirm resolution</button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </section>
    </main>
  );
}

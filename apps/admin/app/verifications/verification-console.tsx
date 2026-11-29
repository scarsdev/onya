"use client";

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useState } from "react";

import { createBrowserSupabaseClient } from "../../lib/supabase";

type VerificationStatus =
  | "not_started"
  | "pending"
  | "verified"
  | "action_required"
  | "rejected";

type DocumentType =
  | "identity"
  | "driver_licence"
  | "vehicle_insurance"
  | "cold_chain";

type Verification = {
  carrier_id: string;
  status: VerificationStatus;
  submitted_at: string | null;
  verified_at: string | null;
  review_note: string | null;
  updated_at: string;
};

type Profile = {
  id: string;
  full_name: string;
  home_town: string;
  postcode: string;
  phone: string | null;
};

type VerificationDocument = {
  id: string;
  carrier_id: string;
  document_type: DocumentType;
  status: "pending" | "approved" | "action_required" | "expired";
  storage_path: string;
  expires_on: string | null;
  uploaded_at: string;
  reviewed_at: string | null;
  review_note: string | null;
};

type Review = {
  id: string;
  carrier_id: string;
  reviewer_id: string;
  decision: "approved" | "replacement_requested" | "rejected";
  document_type: DocumentType | null;
  note: string;
  created_at: string;
};

type Trip = {
  carrier_id: string;
  vehicle_type: string;
  available_weight_kg: number | null;
  refrigerated: boolean;
  created_at: string;
};

type QueueItem = Verification & {
  profile: Profile;
  documents: VerificationDocument[];
  reviews: Review[];
  trip: Trip | null;
};

type Filter = "all" | "pending" | "action_required" | "verified";

const documentTypes: DocumentType[] = [
  "identity",
  "driver_licence",
  "vehicle_insurance",
  "cold_chain",
];

const documentLabels: Record<DocumentType, string> = {
  identity: "Identity",
  driver_licence: "Driver licence",
  vehicle_insurance: "Vehicle insurance",
  cold_chain: "Cold-chain capability",
};

const statusLabels: Record<VerificationStatus, string> = {
  not_started: "Not verified",
  pending: "Pending review",
  verified: "Verified",
  action_required: "Action required",
  rejected: "Rejected",
};

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-AU", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-AU", {
    day: "2-digit",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function titleCase(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function Icon({ name }: { name: "overview" | "verify" | "delivery" | "dispute" | "safety" | "payout" | "settings" }) {
  const paths = {
    overview: <path d="M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z" />,
    verify: <path d="M12 3 5 6v5c0 4.6 2.9 8 7 10 4.1-2 7-5.4 7-10V6l-7-3Zm-3 9 2 2 4-5" />,
    delivery: <path d="M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />,
    dispute: <path d="M12 3 3 20h18L12 3Zm0 6v5m0 3h.01" />,
    safety: <path d="M12 3 4 6v6c0 4.4 3.1 7.4 8 9 4.9-1.6 8-4.6 8-9V6l-8-3Zm0 5v5m0 3h.01" />,
    payout: <path d="M4 7h16v11H4zM7 11h10M8 15h3M16 15h1M6 5h12" />,
    settings: <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm8 4 2-1-2-4-2 1-2-2 1-2-4-2-1 2h-3L7 2 3 4l1 2-2 2-2-1-2 4 2 1v3l-2 1 2 4 2-1 2 2-1 2 4 2 1-2h3l1 2 4-2-1-2 2-2 2 1 2-4-2-1v-3Z" />,
  };

  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      {paths[name]}
    </svg>
  );
}

export function VerificationConsole() {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [configurationError, setConfigurationError] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [authorised, setAuthorised] = useState<boolean | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [note, setNote] = useState("");
  const [selectedDocument, setSelectedDocument] = useState<DocumentType | null>(null);
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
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

  const loadQueue = useCallback(async () => {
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

    const { data: verifications, error: verificationError } = await client
      .from("carrier_verifications")
      .select("carrier_id,status,submitted_at,verified_at,review_note,updated_at")
      .order("submitted_at", { ascending: true, nullsFirst: false });

    if (verificationError) {
      setActionError(verificationError.message);
      setLoading(false);
      return;
    }

    const ids = (verifications ?? []).map((verification) => verification.carrier_id);
    if (ids.length === 0) {
      setQueue([]);
      setLoading(false);
      return;
    }

    const [profileResult, documentResult, reviewResult, tripResult] = await Promise.all([
      client.from("profiles").select("id,full_name,home_town,postcode,phone").in("id", ids),
      client
        .from("carrier_verification_documents")
        .select("id,carrier_id,document_type,status,storage_path,expires_on,uploaded_at,reviewed_at,review_note")
        .in("carrier_id", ids)
        .order("uploaded_at", { ascending: false }),
      client
        .from("carrier_verification_reviews")
        .select("id,carrier_id,reviewer_id,decision,document_type,note,created_at")
        .in("carrier_id", ids)
        .order("created_at", { ascending: false }),
      client
        .from("planned_trips")
        .select("carrier_id,vehicle_type,available_weight_kg,refrigerated,created_at")
        .in("carrier_id", ids)
        .order("created_at", { ascending: false }),
    ]);

    const firstError =
      profileResult.error ?? documentResult.error ?? reviewResult.error ?? tripResult.error;
    if (firstError) {
      setActionError(firstError.message);
      setLoading(false);
      return;
    }

    const profiles = (profileResult.data ?? []) as Profile[];
    const documents = (documentResult.data ?? []) as VerificationDocument[];
    const reviews = (reviewResult.data ?? []) as Review[];
    const trips = (tripResult.data ?? []) as Trip[];

    const nextQueue = (verifications as Verification[])
      .map((verification) => {
        const profile = profiles.find((item) => item.id === verification.carrier_id);
        if (!profile) return null;
        return {
          ...verification,
          profile,
          documents: documents.filter((item) => item.carrier_id === verification.carrier_id),
          reviews: reviews.filter((item) => item.carrier_id === verification.carrier_id),
          trip: trips.find((item) => item.carrier_id === verification.carrier_id) ?? null,
        };
      })
      .filter((item): item is QueueItem => item !== null);

    setQueue(nextQueue);
    setSelectedId((current) =>
      current && nextQueue.some((item) => item.carrier_id === current)
        ? current
        : (nextQueue[0]?.carrier_id ?? null),
    );
    setLoading(false);
  }, [client, session]);

  useEffect(() => {
    if (session) void loadQueue();
    else setAuthorised(null);
  }, [session, loadQueue]);

  const counts = useMemo(
    () => ({
      all: queue.length,
      pending: queue.filter((item) => item.status === "pending").length,
      action_required: queue.filter(
        (item) => item.status === "action_required" || item.status === "rejected",
      ).length,
      verified: queue.filter((item) => item.status === "verified").length,
    }),
    [queue],
  );

  const visibleQueue = useMemo(
    () =>
      queue.filter((item) => {
        if (filter === "all") return true;
        if (filter === "action_required") {
          return item.status === "action_required" || item.status === "rejected";
        }
        return item.status === filter;
      }),
    [filter, queue],
  );

  const selected =
    visibleQueue.find((item) => item.carrier_id === selectedId) ?? visibleQueue[0] ?? null;
  const currentDocuments = selected?.documents ?? [];
  const completedChecks = documentTypes.filter((type) =>
    currentDocuments.some(
      (document) =>
        document.document_type === type &&
        document.status !== "action_required" &&
        document.status !== "expired" &&
        (type === "identity" ||
          (document.expires_on && new Date(document.expires_on) > new Date())),
    ),
  ).length;
  const canApprove =
    selected?.status === "pending" &&
    completedChecks === 4 &&
    !currentDocuments.some((document) => document.status === "expired");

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
    setQueue([]);
  }

  async function previewDocument(document: VerificationDocument) {
    if (!client) return;
    setActionError("");
    const { data, error } = await client.storage
      .from("carrier-verification")
      .createSignedUrl(document.storage_path, 60);
    if (error) {
      setActionError(error.message);
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function review(
    decision: "approved" | "replacement_requested" | "rejected",
  ) {
    if (!client || !selected) return;
    const cleanNote = note.trim();
    if (!cleanNote) {
      setActionError("Add a reviewer note before recording a decision.");
      return;
    }
    if (decision === "replacement_requested" && !selectedDocument) {
      setActionError("Select the document that needs replacement.");
      return;
    }
    if (decision === "approved" && !canApprove) {
      setActionError("All four current documents are required before approval.");
      return;
    }

    setBusy(true);
    setActionError("");
    setActionMessage("");
    const { error } = await client.rpc("review_carrier_verification", {
      p_carrier_id: selected.carrier_id,
      p_decision: decision,
      p_note: cleanNote,
      p_document_type: decision === "replacement_requested" ? selectedDocument : null,
    });
    if (error) {
      setActionError(error.message);
    } else {
      setActionMessage(
        decision === "approved"
          ? "Carrier approved and verified badge activated."
          : decision === "rejected"
            ? "Application rejected and carrier notified in their verification record."
            : `${documentLabels[selectedDocument!]} replacement requested.`,
      );
      setNote("");
      setSelectedDocument(null);
      await loadQueue();
    }
    setBusy(false);
  }

  if (loading && !session) {
    return <div className="state-screen">Loading ONYA Operations…</div>;
  }

  if (configurationError) {
    return (
      <div className="state-screen">
        <div className="state-card">
          <span className="eyebrow">Configuration required</span>
          <h1>Connect the operations console</h1>
          <p>{configurationError}</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="login-shell">
        <div className="login-brand">ONYA</div>
        <form className="login-panel" onSubmit={signIn}>
          <span className="eyebrow">Restricted operations access</span>
          <h1>Carrier verification desk</h1>
          <p>Sign in with an administrator account to review private carrier documents.</p>
          <label>
            Work email
            <input
              autoComplete="email"
              onChange={(event) => setEmail(event.target.value)}
              type="email"
              value={email}
            />
          </label>
          <label>
            Password
            <input
              autoComplete="current-password"
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              value={password}
            />
          </label>
          {authError ? <div className="form-error">{authError}</div> : null}
          <button className="button button-primary" disabled={busy} type="submit">
            {busy ? "Signing in…" : "Enter operations"}
          </button>
        </form>
      </div>
    );
  }

  if (authorised === false) {
    return (
      <div className="state-screen">
        <div className="state-card">
          <span className="eyebrow">Access denied</span>
          <h1>Administrator role required</h1>
          <p>This account cannot view carrier verification records.</p>
          <button className="button button-primary" onClick={signOut} type="button">
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <main className="operations-shell">
      <aside className="operations-sidebar">
        <div>
          <a className="operations-brand" href="/">
            ONYA
          </a>
          <span className="operations-wordmark">Operations</span>
        </div>
        <nav aria-label="Operations">
          <a href="/"><Icon name="overview" />Overview</a>
          <a aria-current="page" href="/verifications"><Icon name="verify" />Verifications</a>
          <a href="/deliveries"><Icon name="delivery" />Deliveries</a>
          <a href="/disputes"><Icon name="dispute" />Disputes</a>
          <a href="/safety"><Icon name="safety" />Safety</a>
          <a href="/payouts"><Icon name="payout" />Payouts</a>
        </nav>
        <div className="sidebar-footer">
          <a href="/settings"><Icon name="settings" />Settings</a>
          <button onClick={signOut} type="button">Sign out</button>
        </div>
      </aside>

      <section className="operations-workspace">
        <header className="operations-header">
          <div>
            <span className="eyebrow">Trust &amp; safety</span>
            <h1>Carrier verifications</h1>
          </div>
          <div className="operator-chip">
            <span className="operator-mark">OP</span>
            <span><strong>Operations</strong><small>Administrator</small></span>
          </div>
        </header>

        <div className="verification-layout">
          <section className="queue-panel" aria-label="Carrier verification queue">
            <div className="queue-heading">
              <div>
                <span className="eyebrow">Review queue</span>
                <strong>{counts.pending + counts.action_required} need attention</strong>
              </div>
              <button aria-label="Refresh queue" onClick={loadQueue} type="button">↻</button>
            </div>
            <div className="queue-filters" role="tablist">
              {(["all", "pending", "action_required", "verified"] as Filter[]).map((value) => (
                <button
                  aria-selected={filter === value}
                  key={value}
                  onClick={() => setFilter(value)}
                  role="tab"
                  type="button"
                >
                  <span>{value === "action_required" ? "Action required" : titleCase(value)}</span>
                  <strong>{counts[value]}</strong>
                </button>
              ))}
            </div>
            <div className="queue-list">
              {loading ? <div className="empty-queue">Loading live queue…</div> : null}
              {!loading && visibleQueue.length === 0 ? (
                <div className="empty-queue">No carriers match this queue.</div>
              ) : null}
              {visibleQueue.map((item) => {
                const checks = documentTypes.filter((type) =>
                  item.documents.some(
                    (document) =>
                      document.document_type === type &&
                      document.status !== "action_required" &&
                      document.status !== "expired",
                  ),
                ).length;
                return (
                  <button
                    className="queue-item"
                    data-selected={selected?.carrier_id === item.carrier_id}
                    key={item.carrier_id}
                    onClick={() => {
                      setSelectedId(item.carrier_id);
                      setNote("");
                      setSelectedDocument(null);
                      setActionError("");
                      setActionMessage("");
                    }}
                    type="button"
                  >
                    <span className="avatar">{item.profile.full_name.split(" ").map((part) => part[0]).join("").slice(0, 2)}</span>
                    <span className="queue-copy">
                      <strong>{item.profile.full_name}</strong>
                      <small>{item.profile.home_town} · {checks} of 4 checks</small>
                    </span>
                    <span className={`status-tag status-${item.status}`}>{statusLabels[item.status]}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="review-panel" aria-live="polite">
            {!selected ? (
              <div className="empty-review">
                <span className="eyebrow">No selection</span>
                <h2>Choose a carrier to begin review</h2>
              </div>
            ) : (
              <>
                <div className="review-scroll">
                  <div className="carrier-summary">
                  <div className="carrier-name">
                    <span className="avatar avatar-large">
                      {selected.profile.full_name.split(" ").map((part) => part[0]).join("").slice(0, 2)}
                    </span>
                    <div>
                      <span className="eyebrow">Carrier application</span>
                      <h2>{selected.profile.full_name}</h2>
                      <p>{selected.profile.home_town}, NSW {selected.profile.postcode}</p>
                    </div>
                  </div>
                  <div className="carrier-status">
                    <span className={`status-tag status-${selected.status}`}>
                      {statusLabels[selected.status]}
                    </span>
                    <strong>{completedChecks} of 4 checks</strong>
                  </div>
                </div>

                <div className="summary-strip">
                  <div><span>Submitted</span><strong>{formatDate(selected.submitted_at)}</strong></div>
                  <div><span>Vehicle</span><strong>{selected.trip ? titleCase(selected.trip.vehicle_type) : "Not supplied"}</strong></div>
                  <div><span>Capacity</span><strong>{selected.trip?.available_weight_kg ? `${selected.trip.available_weight_kg} kg` : "Not supplied"}</strong></div>
                  <div><span>Cold chain</span><strong>{selected.trip?.refrigerated ? "Refrigerated" : "Unconfirmed"}</strong></div>
                </div>

                {selected.status === "action_required" || selected.status === "rejected" ? (
                  <div className="warning-banner">
                    <strong>{selected.status === "rejected" ? "Application rejected" : "Carrier action required"}</strong>
                    <span>{selected.review_note ?? "Review the flagged document before proceeding."}</span>
                  </div>
                ) : null}

                <div className="document-section">
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">Secure documents</span>
                      <h3>Identity &amp; capability evidence</h3>
                    </div>
                    <span>Private · signed links expire in 60 seconds</span>
                  </div>
                  <div className="document-list">
                    {documentTypes.map((type) => {
                      const document = currentDocuments.find((item) => item.document_type === type);
                      const expired =
                        document?.expires_on && new Date(document.expires_on) <= new Date();
                      const status = !document ? "missing" : expired ? "expired" : document.status;
                      return (
                        <div
                          className="document-row"
                          data-active={selectedDocument === type}
                          key={type}
                        >
                          <button
                            aria-label={`Select ${documentLabels[type]}`}
                            className="document-selector"
                            disabled={!document}
                            onClick={() => setSelectedDocument(type)}
                            type="button"
                          >
                            <span className="document-icon">▣</span>
                            <span className="document-copy">
                              <strong>{documentLabels[type]}</strong>
                              <small>
                                {!document
                                  ? "No file uploaded"
                                  : type === "identity"
                                    ? `Uploaded ${formatDate(document.uploaded_at)}`
                                    : `Expires ${formatDate(document.expires_on)}`}
                              </small>
                            </span>
                          </button>
                          <span className={`document-status document-${status}`}>
                            {status === "action_required" ? "Replace" : titleCase(status)}
                          </span>
                          <button
                            className="preview-button"
                            disabled={!document}
                            onClick={() => document && previewDocument(document)}
                            type="button"
                          >
                            Secure preview
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                  <div className="history-section">
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">Audit trail</span>
                      <h3>Review history</h3>
                    </div>
                  </div>
                  <div className="history-list">
                    {selected.reviews.length === 0 ? (
                      <div className="history-empty">No review decisions recorded yet.</div>
                    ) : (
                      selected.reviews.map((review) => (
                        <div className="history-row" key={review.id}>
                          <span className="history-dot" />
                          <div>
                            <strong>{titleCase(review.decision)}</strong>
                            <p>{review.note}</p>
                            <small>
                              {formatDateTime(review.created_at)}
                              {review.document_type ? ` · ${documentLabels[review.document_type]}` : ""}
                            </small>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  </div>
                </div>

                <div className="review-actions">
                  <label>
                    <span>Reviewer note</span>
                    <textarea
                      maxLength={1000}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder="Record the reason for this decision…"
                      rows={2}
                      value={note}
                    />
                  </label>
                  {actionError ? <div className="form-error">{actionError}</div> : null}
                  {actionMessage ? <div className="form-success">{actionMessage}</div> : null}
                  <div className="action-buttons">
                    <button
                      className="button button-ghost danger"
                      disabled={busy}
                      onClick={() => review("rejected")}
                      type="button"
                    >
                      Reject
                    </button>
                    <button
                      className="button button-outline"
                      disabled={busy || !selectedDocument}
                      onClick={() => review("replacement_requested")}
                      type="button"
                    >
                      Request replacement
                    </button>
                    <button
                      className="button button-primary"
                      disabled={busy || !canApprove}
                      onClick={() => review("approved")}
                      type="button"
                    >
                      Approve carrier
                    </button>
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

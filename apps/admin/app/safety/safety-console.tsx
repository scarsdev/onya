"use client";

import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useState } from "react";

import { createBrowserSupabaseClient } from "../../lib/supabase";

type QueueFilter = "all" | "watch" | "restricted" | "clear";
type RiskState = "restricted" | "watch" | "clear";

type ProfileRow = {
  id: string;
  full_name: string;
  home_town: string;
  postcode: string;
  created_at: string;
};

type RoleRow = { user_id: string; role: string };
type RequestRow = {
  id: string;
  customer_id: string;
  state: string;
  pickup_town: string | null;
  destination_town: string | null;
  updated_at: string;
};
type AssignmentRow = { request_id: string; carrier_id: string };
type DisputeRow = { id: string; request_id: string; status: string };
type ReviewRow = {
  id: string;
  request_id: string;
  reviewer_id: string;
  reviewee_id: string;
  subject_role: string;
  overall_rating: number;
  body: string | null;
  tags: string[];
  publication_state: "pending" | "published" | "hidden";
  created_at: string;
};
type RestrictionRow = {
  id: string;
  user_id: string;
  reason_code: string;
  note: string;
  starts_at: string;
  expires_at: string | null;
  lifted_at: string | null;
  lifted_note: string | null;
  created_at: string;
};
type VerificationRow = { carrier_id: string; status: string };
type ModerationRow = {
  id: string;
  review_id: string;
  reason: string;
  hidden_at: string;
  restored_at: string | null;
  restore_note: string | null;
};
type AuditRow = {
  id: string;
  action_type: string;
  target_user_id: string | null;
  target_review_id: string | null;
  note: string;
  created_at: string;
};

type SafetyAccount = {
  profile: ProfileRow;
  roles: string[];
  requests: RequestRow[];
  reviews: ReviewRow[];
  disputes: DisputeRow[];
  restrictions: RestrictionRow[];
  audits: AuditRow[];
  verification: VerificationRow | null;
  activeRestriction: RestrictionRow | null;
  riskState: RiskState;
  riskReasons: string[];
  completedCount: number;
  cancellationCount: number;
  rating: number | null;
  reviewCount: number;
};

const paths = {
  overview: "M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z",
  verify: "M12 3 5 6v5c0 4.6 2.9 8 7 10 4.1-2 7-5.4 7-10V6l-7-3Zm-3 9 2 2 4-5",
  delivery: "M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  dispute: "M12 3 3 20h18L12 3Zm0 6v5m0 3h.01",
  safety: "M12 3 4 6v6c0 4.4 3.1 7.4 8 9 4.9-1.6 8-4.6 8-9V6l-8-3Zm0 5v5m0 3h.01",
  payout: "M4 7h16v11H4zM7 11h10M8 15h3M16 15h1M6 5h12",
};

function NavIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24"><path d={paths[name]} /></svg>;
}

function titleCase(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function formatDateTime(value: string | null) {
  if (!value) return "No expiry";
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function isRestrictionActive(restriction: RestrictionRow) {
  return !restriction.lifted_at &&
    (!restriction.expires_at || new Date(restriction.expires_at).getTime() > Date.now());
}

export function SafetyConsole() {
  const client = useMemo(() => createBrowserSupabaseClient(), []);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [adminAllowed, setAdminAllowed] = useState<boolean | null>(null);
  const [accounts, setAccounts] = useState<SafetyAccount[]>([]);
  const [moderations, setModerations] = useState<ModerationRow[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reasonCode, setReasonCode] = useState("safety_risk");
  const [duration, setDuration] = useState("7");
  const [accountNote, setAccountNote] = useState("");
  const [moderationNote, setModerationNote] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  useEffect(() => {
    if (!client) {
      setAuthReady(true);
      return;
    }
    let active = true;
    void client.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setAuthReady(true);
    });
    const { data } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  const loadAccounts = useCallback(async () => {
    if (!client || !session) return;
    setLoading(true);
    setActionError("");

    const roleCheck = await client
      .from("user_roles")
      .select("role")
      .eq("user_id", session.user.id)
      .eq("role", "administrator")
      .maybeSingle();
    if (roleCheck.error || !roleCheck.data) {
      setAdminAllowed(false);
      setLoading(false);
      return;
    }
    setAdminAllowed(true);

    const [
      profileResult,
      roleResult,
      requestResult,
      assignmentResult,
      disputeResult,
      reviewResult,
      restrictionResult,
      verificationResult,
      moderationResult,
      auditResult,
    ] = await Promise.all([
      client.from("profiles").select("id,full_name,home_town,postcode,created_at"),
      client.from("user_roles").select("user_id,role"),
      client.from("delivery_requests").select("id,customer_id,state,pickup_town,destination_town,updated_at"),
      client.from("delivery_assignments").select("request_id,carrier_id"),
      client.from("dispute_cases").select("id,request_id,status"),
      client.from("reviews").select("id,request_id,reviewer_id,reviewee_id,subject_role,overall_rating,body,tags,publication_state,created_at"),
      client.from("account_restrictions").select("id,user_id,reason_code,note,starts_at,expires_at,lifted_at,lifted_note,created_at").order("created_at", { ascending: false }),
      client.from("carrier_verifications").select("carrier_id,status"),
      client.from("review_moderation_actions").select("id,review_id,reason,hidden_at,restored_at,restore_note").order("hidden_at", { ascending: false }),
      client.from("audit_logs").select("id,action_type,target_user_id,target_review_id,note,created_at").order("created_at", { ascending: false }).limit(200),
    ]);

    const firstError = [
      profileResult.error,
      roleResult.error,
      requestResult.error,
      assignmentResult.error,
      disputeResult.error,
      reviewResult.error,
      restrictionResult.error,
      verificationResult.error,
      moderationResult.error,
      auditResult.error,
    ].find(Boolean);
    if (firstError) {
      setActionError(firstError.message);
      setLoading(false);
      return;
    }

    const profiles = (profileResult.data ?? []) as ProfileRow[];
    const roles = (roleResult.data ?? []) as RoleRow[];
    const requests = (requestResult.data ?? []) as RequestRow[];
    const assignments = (assignmentResult.data ?? []) as AssignmentRow[];
    const disputes = (disputeResult.data ?? []) as DisputeRow[];
    const reviews = (reviewResult.data ?? []) as ReviewRow[];
    const restrictions = (restrictionResult.data ?? []) as RestrictionRow[];
    const verifications = (verificationResult.data ?? []) as VerificationRow[];
    const audits = (auditResult.data ?? []) as AuditRow[];
    const roleMap = new Map<string, string[]>();
    for (const role of roles) {
      roleMap.set(role.user_id, [...(roleMap.get(role.user_id) ?? []), role.role]);
    }
    const requestMap = new Map(requests.map((request) => [request.id, request]));
    const carrierRequests = new Map<string, Set<string>>();
    for (const assignment of assignments) {
      const current = carrierRequests.get(assignment.carrier_id) ?? new Set<string>();
      current.add(assignment.request_id);
      carrierRequests.set(assignment.carrier_id, current);
    }

    const nextAccounts = profiles.flatMap((profile) => {
      const profileRoles = roleMap.get(profile.id) ?? [];
      if (profileRoles.includes("administrator")) return [];
      const requestIds = new Set(
        requests
          .filter((request) => request.customer_id === profile.id)
          .map((request) => request.id),
      );
      for (const requestId of carrierRequests.get(profile.id) ?? []) requestIds.add(requestId);
      const accountRequests = [...requestIds]
        .map((requestId) => requestMap.get(requestId))
        .filter((request): request is RequestRow => Boolean(request));
      const accountDisputes = disputes.filter((dispute) => requestIds.has(dispute.request_id));
      const accountReviews = reviews.filter(
        (review) => review.reviewer_id === profile.id || review.reviewee_id === profile.id,
      );
      const receivedPublished = reviews.filter(
        (review) =>
          review.reviewee_id === profile.id && review.publication_state === "published",
      );
      const accountRestrictions = restrictions.filter(
        (restriction) => restriction.user_id === profile.id,
      );
      const activeRestriction =
        accountRestrictions.find(isRestrictionActive) ?? null;
      const completedCount = accountRequests.filter(
        (request) => request.state === "completed",
      ).length;
      const cancellationCount = accountRequests.filter(
        (request) => request.state === "cancelled",
      ).length;
      const unresolvedDisputes = accountDisputes.filter(
        (dispute) => dispute.status !== "resolved",
      ).length;
      const verification =
        verifications.find((entry) => entry.carrier_id === profile.id) ?? null;
      const rating = receivedPublished.length
        ? receivedPublished.reduce((sum, review) => sum + review.overall_rating, 0) /
          receivedPublished.length
        : null;
      const riskReasons: string[] = [];
      if (activeRestriction) riskReasons.push(`Active ${titleCase(activeRestriction.reason_code)} restriction`);
      if (unresolvedDisputes) riskReasons.push(`${unresolvedDisputes} unresolved dispute${unresolvedDisputes === 1 ? "" : "s"}`);
      if (accountDisputes.length >= 2) riskReasons.push(`${accountDisputes.length} lifetime disputes`);
      if (cancellationCount >= 2) riskReasons.push(`${cancellationCount} cancelled jobs`);
      if (rating !== null && rating < 4) riskReasons.push(`Rating below 4.0`);
      if (verification && ["action_required", "rejected"].includes(verification.status)) {
        riskReasons.push(`Carrier verification ${titleCase(verification.status)}`);
      }
      const riskState: RiskState = activeRestriction
        ? "restricted"
        : riskReasons.length
          ? "watch"
          : "clear";

      return [{
        profile,
        roles: profileRoles,
        requests: accountRequests,
        reviews: accountReviews,
        disputes: accountDisputes,
        restrictions: accountRestrictions,
        audits: audits.filter(
          (audit) =>
            audit.target_user_id === profile.id ||
            accountReviews.some((review) => review.id === audit.target_review_id),
        ),
        verification,
        activeRestriction,
        riskState,
        riskReasons,
        completedCount,
        cancellationCount,
        rating,
        reviewCount: receivedPublished.length,
      }];
    });

    nextAccounts.sort((a, b) => {
      const rank: Record<RiskState, number> = { restricted: 0, watch: 1, clear: 2 };
      return rank[a.riskState] - rank[b.riskState] ||
        a.profile.full_name.localeCompare(b.profile.full_name);
    });
    setAccounts(nextAccounts);
    setModerations((moderationResult.data ?? []) as ModerationRow[]);
    setSelectedUserId((current) =>
      current && nextAccounts.some((account) => account.profile.id === current)
        ? current
        : (nextAccounts[0]?.profile.id ?? null),
    );
    setLoading(false);
  }, [client, session]);

  useEffect(() => {
    if (session) void loadAccounts();
    else {
      setAdminAllowed(null);
      setAccounts([]);
    }
  }, [session, loadAccounts]);

  const counts = useMemo(
    () => ({
      all: accounts.length,
      watch: accounts.filter((account) => account.riskState === "watch").length,
      restricted: accounts.filter((account) => account.riskState === "restricted").length,
      clear: accounts.filter((account) => account.riskState === "clear").length,
    }),
    [accounts],
  );

  const visibleAccounts = accounts.filter((account) => {
    if (filter !== "all" && account.riskState !== filter) return false;
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return [
      account.profile.full_name,
      account.profile.home_town,
      account.profile.postcode,
      ...account.roles,
    ].some((value) => value.toLowerCase().includes(query));
  });
  const selected =
    accounts.find((account) => account.profile.id === selectedUserId) ?? null;
  const profileMap = new Map(accounts.map((account) => [account.profile.id, account.profile]));
  const selectedReviews = selected
    ? [...selected.reviews].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      )
    : [];

  async function signIn() {
    if (!client) return;
    setActionError("");
    const { error } = await client.auth.signInWithPassword({
      email: loginEmail.trim(),
      password: loginPassword,
    });
    if (error) setActionError(error.message);
  }

  async function signOut() {
    await client?.auth.signOut();
    setAccounts([]);
  }

  async function suspendSelected() {
    if (!client || !selected) return;
    if (accountNote.trim().length < 5) {
      setActionError("Add a specific suspension note.");
      return;
    }
    setBusy(true);
    setActionError("");
    setActionMessage("");
    const expiresAt =
      duration === "none"
        ? null
        : new Date(Date.now() + Number(duration) * 86400000).toISOString();
    const { error } = await client.rpc("suspend_account", {
      p_user_id: selected.profile.id,
      p_reason_code: reasonCode,
      p_note: accountNote.trim(),
      p_expires_at: expiresAt,
    });
    if (error) setActionError(error.message);
    else {
      setActionMessage(`${selected.profile.full_name} is now restricted.`);
      setAccountNote("");
      setFilter("restricted");
      await loadAccounts();
    }
    setBusy(false);
  }

  async function restoreSelected() {
    if (!client || !selected) return;
    if (accountNote.trim().length < 5) {
      setActionError("Add a specific restoration note.");
      return;
    }
    setBusy(true);
    setActionError("");
    setActionMessage("");
    const { error } = await client.rpc("restore_account", {
      p_user_id: selected.profile.id,
      p_note: accountNote.trim(),
    });
    if (error) setActionError(error.message);
    else {
      setActionMessage(`${selected.profile.full_name} was restored.`);
      setAccountNote("");
      setFilter("all");
      await loadAccounts();
    }
    setBusy(false);
  }

  async function moderateReview(review: ReviewRow) {
    if (!client) return;
    if (moderationNote.trim().length < 5) {
      setActionError("Add a moderation note before changing a review.");
      return;
    }
    setBusy(true);
    setActionError("");
    setActionMessage("");
    const isHidden = review.publication_state === "hidden";
    const { error } = await client.rpc(
      isHidden ? "restore_review" : "hide_review",
      isHidden
        ? { p_review_id: review.id, p_note: moderationNote.trim() }
        : { p_review_id: review.id, p_reason: moderationNote.trim() },
    );
    if (error) setActionError(error.message);
    else {
      setActionMessage(`Review ${isHidden ? "restored" : "hidden"}.`);
      setModerationNote("");
      await loadAccounts();
    }
    setBusy(false);
  }

  if (!client) {
    return <div className="state-screen"><div className="state-card"><h1>Configuration required</h1><p>Connect the admin app to Supabase to use Safety &amp; Accounts.</p></div></div>;
  }
  if (!authReady) {
    return <div className="state-screen"><div className="state-card"><p>Loading ONYA Operations…</p></div></div>;
  }
  if (!session) {
    return (
      <main className="login-shell">
        <section className="login-brand"><span>ONYA</span><strong>Safety is an operating system.</strong><p>Restricted access. Administrator credentials are required.</p></section>
        <section className="login-panel"><div><span className="eyebrow">Operations access</span><h1>Safety &amp; Accounts</h1><label>Email<input onChange={(event) => setLoginEmail(event.target.value)} type="email" value={loginEmail} /></label><label>Password<input onChange={(event) => setLoginPassword(event.target.value)} type="password" value={loginPassword} /></label>{actionError ? <p className="form-error">{actionError}</p> : null}<button className="button button-primary" onClick={signIn} type="button">Sign in</button></div></section>
      </main>
    );
  }
  if (adminAllowed === false) {
    return <div className="state-screen"><div className="state-card"><h1>Administrator role required</h1><p>This account cannot manage safety restrictions.</p><button className="button" onClick={signOut} type="button">Sign out</button></div></div>;
  }

  return (
    <main className="operations-shell">
      <aside className="operations-sidebar">
        <div><a className="operations-brand" href="/">ONYA</a><span className="operations-wordmark">Operations</span></div>
        <nav aria-label="Operations">
          <a href="/"><NavIcon name="overview" />Overview</a>
          <a href="/verifications"><NavIcon name="verify" />Verifications</a>
          <a href="/deliveries"><NavIcon name="delivery" />Deliveries</a>
          <a href="/disputes"><NavIcon name="dispute" />Disputes</a>
          <a aria-current="page" href="/safety"><NavIcon name="safety" />Safety</a>
          <a href="/payouts"><NavIcon name="payout" />Payouts</a>
        </nav>
        <div className="sidebar-footer"><button onClick={signOut} type="button">Sign out</button></div>
      </aside>

      <section className="operations-workspace">
        <header className="operations-header">
          <div><span className="eyebrow">Marketplace trust control</span><h1>Safety &amp; Accounts</h1></div>
          <div className="operator-chip"><span className="operator-mark">OP</span><span><strong>Operations</strong><small>Administrator</small></span></div>
        </header>

        <div className="safety-layout">
          <section className="safety-queue" aria-label="Account safety queue">
            <div className="queue-heading"><div><span className="eyebrow">Trust directory</span><strong>{counts.watch + counts.restricted} need attention</strong></div><button aria-label="Refresh accounts" onClick={loadAccounts} type="button">↻</button></div>
            <label className="safety-search"><span>Search people, town or role</span><input onChange={(event) => setSearch(event.target.value)} placeholder="Search accounts…" type="search" value={search} /></label>
            <div className="queue-filters" role="tablist">
              {(["all", "watch", "restricted", "clear"] as QueueFilter[]).map((value) => (
                <button aria-selected={filter === value} key={value} onClick={() => setFilter(value)} role="tab" type="button"><span>{titleCase(value)}</span><strong>{counts[value]}</strong></button>
              ))}
            </div>
            <div className="safety-queue-list">
              {loading ? <div className="empty-queue">Loading trust profiles…</div> : null}
              {!loading && visibleAccounts.length === 0 ? <div className="empty-queue">No accounts match this view.</div> : null}
              {visibleAccounts.map((account) => (
                <button className="safety-queue-item" data-selected={selected?.profile.id === account.profile.id} key={account.profile.id} onClick={() => setSelectedUserId(account.profile.id)} type="button">
                  <span className={`avatar safety-avatar safety-avatar-${account.riskState}`}>{initials(account.profile.full_name)}</span>
                  <span className="safety-queue-copy"><small>{account.roles.map(titleCase).join(" · ")}</small><strong>{account.profile.full_name}</strong><span>{account.profile.home_town} · {account.requests.length} jobs</span></span>
                  <span className={`risk-tag risk-${account.riskState}`}>{titleCase(account.riskState)}</span>
                </button>
              ))}
            </div>
          </section>

          {selected ? (
            <section className="safety-detail">
              <div className="safety-detail-scroll">
                <header className="safety-profile-header">
                  <div className="carrier-name"><span className={`avatar avatar-large safety-avatar-${selected.riskState}`}>{initials(selected.profile.full_name)}</span><div><span className="eyebrow">{selected.roles.map(titleCase).join(" · ")}</span><h2>{selected.profile.full_name}</h2><p>{selected.profile.home_town}, {selected.profile.postcode} · Joined {formatDateTime(selected.profile.created_at)}</p></div></div>
                  <div className="safety-profile-state"><span className={`risk-tag risk-${selected.riskState}`}>{titleCase(selected.riskState)}</span><strong>{selected.activeRestriction ? `Restricted until ${formatDateTime(selected.activeRestriction.expires_at)}` : "Marketplace access active"}</strong></div>
                </header>

                <div className="safety-metrics">
                  <div><span>Total jobs</span><strong>{selected.requests.length}</strong></div>
                  <div><span>Completed</span><strong>{selected.completedCount}</strong></div>
                  <div><span>Overall rating</span><strong>{selected.rating === null ? "NEW" : `${selected.rating.toFixed(1)} / 5`}</strong></div>
                  <div><span>Disputes</span><strong>{selected.disputes.length}</strong></div>
                  <div><span>Cancelled</span><strong>{selected.cancellationCount}</strong></div>
                </div>

                <section className={`safety-assessment assessment-${selected.riskState}`}>
                  <span className="eyebrow">Current assessment</span>
                  <strong>{selected.riskState === "clear" ? "No active risk markers" : selected.riskReasons.join(" · ")}</strong>
                  <p>{selected.verification ? `Carrier verification: ${titleCase(selected.verification.status)}.` : "No carrier verification record."} {selected.reviewCount} published reviews contribute to this trust profile.</p>
                </section>

                <section className="safety-section">
                  <div className="section-heading"><div><span className="eyebrow">Content controls</span><h3>Review moderation</h3></div><span>{selectedReviews.length} related reviews</span></div>
                  <label className="moderation-note"><span>Moderation / restoration note</span><input onChange={(event) => setModerationNote(event.target.value)} placeholder="Record what was checked and why…" value={moderationNote} /></label>
                  <div className="review-moderation-list">
                    {selectedReviews.length === 0 ? <div className="empty-inline">No reviews are associated with this account.</div> : null}
                    {selectedReviews.map((review) => {
                      const reviewer = profileMap.get(review.reviewer_id);
                      const reviewee = profileMap.get(review.reviewee_id);
                      const moderation = moderations.find((entry) => entry.review_id === review.id && !entry.restored_at);
                      return (
                        <article className="moderation-review" data-hidden={review.publication_state === "hidden"} key={review.id}>
                          <div className="review-score">{review.overall_rating}<small>/5</small></div>
                          <div><span className="review-direction">{reviewer?.full_name ?? "User"} → {reviewee?.full_name ?? "User"}</span><strong>{review.body ?? "Rating submitted without a written review."}</strong><small>{titleCase(review.publication_state)} · {formatDateTime(review.created_at)}{moderation ? ` · ${moderation.reason}` : ""}</small></div>
                          <button disabled={busy} onClick={() => void moderateReview(review)} type="button">{review.publication_state === "hidden" ? "Restore" : "Hide"}</button>
                        </article>
                      );
                    })}
                  </div>
                </section>

                <section className="safety-section safety-history-section">
                  <div className="section-heading"><div><span className="eyebrow">Immutable record</span><h3>Safety history</h3></div><span>{selected.audits.length} actions</span></div>
                  <div className="safety-timeline">
                    {selected.audits.length === 0 ? <div className="empty-inline">No administrator interventions recorded.</div> : null}
                    {selected.audits.map((audit) => (
                      <div className="safety-timeline-row" key={audit.id}><span /><div><strong>{titleCase(audit.action_type)}</strong><p>{audit.note}</p></div><small>{formatDateTime(audit.created_at)}</small></div>
                    ))}
                  </div>
                </section>
              </div>

              <section className="safety-actions">
                <div className="safety-action-controls">
                  <label><span>Reason</span><select disabled={Boolean(selected.activeRestriction)} onChange={(event) => setReasonCode(event.target.value)} value={reasonCode}><option value="safety_risk">Safety risk</option><option value="fraud_risk">Fraud risk</option><option value="prohibited_item">Prohibited item</option><option value="harassment">Harassment</option><option value="payment_risk">Payment risk</option><option value="repeated_cancellations">Repeated cancellations</option><option value="verification_failure">Verification failure</option><option value="other">Other</option></select></label>
                  <label><span>Duration</span><select disabled={Boolean(selected.activeRestriction)} onChange={(event) => setDuration(event.target.value)} value={duration}><option value="1">24 hours</option><option value="7">7 days</option><option value="30">30 days</option><option value="none">Until restored</option></select></label>
                  <label className="safety-note"><span>Decision note</span><textarea onChange={(event) => setAccountNote(event.target.value)} placeholder={selected.activeRestriction ? "Why is access safe to restore?" : "Evidence and reason for restricting marketplace actions…"} value={accountNote} /></label>
                </div>
                {actionError ? <p className="form-error">{actionError}</p> : null}
                {actionMessage ? <p className="form-success">{actionMessage}</p> : null}
                <button className={`button ${selected.activeRestriction ? "button-primary" : "danger-fill"}`} disabled={busy} onClick={() => void (selected.activeRestriction ? restoreSelected() : suspendSelected())} type="button">{busy ? "Recording…" : selected.activeRestriction ? "Restore marketplace access" : "Suspend marketplace access"}</button>
              </section>
            </section>
          ) : (
            <section className="empty-review"><h2>Choose an account</h2><p>Select a person to inspect their trust history.</p></section>
          )}
        </div>
      </section>
    </main>
  );
}

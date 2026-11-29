function NavIcon({ path }: { path: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d={path} />
    </svg>
  );
}

const overviewPath = "M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z";
const verifyPath = "M12 3 5 6v5c0 4.6 2.9 8 7 10 4.1-2 7-5.4 7-10V6l-7-3Zm-3 9 2 2 4-5";
const deliveryPath = "M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z";
const disputePath = "M12 3 3 20h18L12 3Zm0 6v5m0 3h.01";
const safetyPath = "M12 3 4 6v6c0 4.4 3.1 7.4 8 9 4.9-1.6 8-4.6 8-9V6l-8-3Zm0 5v5m0 3h.01";
const payoutPath = "M4 7h16v11H4zM7 11h10M8 15h3M16 15h1M6 5h12";
const categoryPath = "M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z";

export default function OperationsHome() {
  return (
    <main className="operations-shell">
      <aside className="operations-sidebar">
        <div>
          <a className="operations-brand" href="/">ONYA</a>
          <span className="operations-wordmark">Operations</span>
          <nav aria-label="Operations">
            <a aria-current="page" href="/"><NavIcon path={overviewPath} />Overview</a>
            <a href="/verifications"><NavIcon path={verifyPath} />Verifications</a>
            <a href="/deliveries"><NavIcon path={deliveryPath} />Deliveries</a>
            <a href="/disputes"><NavIcon path={disputePath} />Disputes</a>
            <a href="/safety"><NavIcon path={safetyPath} />Safety</a>
            <a href="/payouts"><NavIcon path={payoutPath} />Payouts</a>
            <a href="/categories"><NavIcon path={categoryPath} />Categories</a>
          </nav>
        </div>
        <div className="overview-environment">
          <span className="environment-dot" />
          Local services live
        </div>
      </aside>

      <section className="operations-workspace">
        <header className="operations-header">
          <div>
            <span className="eyebrow">Regional marketplace control</span>
            <h1>Operations overview</h1>
          </div>
          <div className="operator-chip">
            <span className="operator-mark">OP</span>
            <span><strong>Operations</strong><small>Administrator</small></span>
          </div>
        </header>

        <div className="overview-page">
          <section className="overview-hero">
            <div>
              <span className="eyebrow">Today at ONYA</span>
              <h2>Trust first.<br />Then move.</h2>
            </div>
            <p>
              Clear verification, delivery, dispute and account risks from one
              live operations workspace.
            </p>
          </section>

          <section className="overview-grid" aria-label="Operations areas">
            <a className="overview-card overview-card-primary" href="/verifications">
              <span className="overview-number">01</span>
              <div>
                <span className="eyebrow">Ready now</span>
                <h3>Carrier verification</h3>
                <p>Review identity, licences, insurance and cold-chain evidence.</p>
              </div>
              <span className="overview-arrow">↗</span>
            </a>
            <a className="overview-card" href="/deliveries">
              <span className="overview-number">02</span>
              <div>
                <span className="eyebrow">Ready now</span>
                <h3>Delivery oversight</h3>
                <p>Monitor active runs, evidence checkpoints and exceptions.</p>
              </div>
              <span className="overview-arrow">↗</span>
            </a>
            <a className="overview-card" href="/disputes">
              <span className="overview-number">03</span>
              <div>
                <span className="eyebrow">Ready now</span>
                <h3>Dispute resolution</h3>
                <p>Bring delivery evidence, messages and decisions into one case file.</p>
              </div>
              <span className="overview-arrow">↗</span>
            </a>
            <a className="overview-card" href="/safety">
              <span className="overview-number">04</span>
              <div>
                <span className="eyebrow">Ready now</span>
                <h3>Safety &amp; accounts</h3>
                <p>Restrict risky accounts, moderate reviews and inspect the audit trail.</p>
              </div>
              <span className="overview-arrow">↗</span>
            </a>
            <a className="overview-card" href="/payouts">
              <span className="overview-number">05</span>
              <div>
                <span className="eyebrow">Ready now</span>
                <h3>Payouts &amp; settlements</h3>
                <p>Release carrier earnings, place holds and reconcile payment exceptions.</p>
              </div>
              <span className="overview-arrow">↗</span>
            </a>
            <a className="overview-card" href="/categories">
              <span className="overview-number">06</span>
              <div>
                <span className="eyebrow">Launch gate</span>
                <h3>Controlled categories</h3>
                <p>Open or close regulated categories with enforced safeguards and an audit trail.</p>
              </div>
              <span className="overview-arrow">↗</span>
            </a>
          </section>

          <section className="overview-principles">
            <span className="eyebrow">Operating standard</span>
            <div>
              <strong>Private by default</strong>
              <span>Documents use expiring secure links.</span>
            </div>
            <div>
              <strong>Every decision recorded</strong>
              <span>Approvals and exceptions leave an audit trail.</span>
            </div>
            <div>
              <strong>Badges backed by evidence</strong>
              <span>Marketplace trust states update from live verification data.</span>
            </div>
          </section>
        </div>
      </section>
    </main>
  );
}

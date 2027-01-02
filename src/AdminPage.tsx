import { useEffect, useState } from "react";
import { ArrowLeft, BarChart3, Cake, FileText, Heart, LoaderCircle, LockKeyhole, RefreshCw, ShieldAlert, Users, Wallet, X } from "lucide-react";
import { Link } from "react-router-dom";
import { getPickupApi, PickupLineApiError, requestPickupApi } from "./pickupLineApi";
import SurpriseVendorsAdmin from "./SurpriseVendorsAdmin";
import "./AdminPage.css";

type Tab = "overview" | "users" | "payments" | "proposals" | "reports" | "library" | "vendors";
type Page<T> = { items: T[]; nextCursor: string | null };
type UserRow = { uid: string; email: string; displayName: string; disabled: boolean; isAdmin: boolean; createdAt: string | null; lastSignInAt: string | null };
type PaymentRow = { id: string; uid: string; planId: string; amount: number | null; currency: string; status: string; createdAt: string | null; paidAt: string | null };
type ProposalRow = { id: string; ownerId: string; experienceType: string; status: string; createdAt: string | null; updatedAt: string | null };
type ReportRow = { id: string; proposalId: string; slug: string; reason: string; status: string; createdAt: string | null };
type LibraryRow = { id: string; text: string; style: string; tags: string[]; active: boolean };
type Overview = { users: number; proposals: number; payments: number; reports: number; categories: { romance: number; apologies: number; birthdays: number; breakups: number } };
type ReportedProposal = { id: string; title: string; description: string; experienceType: string; status: string; ownerId: string; senderName: string; recipientName: string; relationshipType: string; proposalQuestion: string; introductionMessage: string; pageHeading: string; pageBody: string; yesButtonText: string; noButtonText: string; congratulatoryHeading: string; congratulatoryMessage: string; signature: string; memories: { title: string; date: string; description: string }[]; responseButtons: string[] };

const tabs: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "users", label: "Users" },
  { id: "payments", label: "Payments" },
  { id: "proposals", label: "Proposals" },
  { id: "reports", label: "Reports" },
  { id: "library", label: "Line library" },
  { id: "vendors", label: "Surprise Stand" },
];

const styles = ["romantic", "funny", "smooth", "flirty", "ghanaian-pidgin"];
const dateLabel = (date: string | null) => date ? new Date(date).toLocaleString() : "—";
const titleCase = (value: string) => value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toLocaleUpperCase());

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>("overview");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [proposals, setProposals] = useState<ProposalRow[]>([]);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [library, setLibrary] = useState<LibraryRow[]>([]);
  const [libraryCursor, setLibraryCursor] = useState<string | null>(null);
  const [cursors, setCursors] = useState<Partial<Record<Tab, string | null>>>({});
  const [libraryStyle, setLibraryStyle] = useState("");
  const [reportedContent, setReportedContent] = useState<Record<string, ReportedProposal>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [lineText, setLineText] = useState("");
  const [uploadStyle, setUploadStyle] = useState("romantic");
  const textLines = lineText.split(/\r\n?|\n/).filter((line) => line.trim());
  const textLineCount = textLines.length;
  const textLinesOverLimit = textLines.some((line) => line.trim().length > 300);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setNotice("");
    const path = tab === "overview" ? "/api/admin/overview"
      : tab === "users" ? "/api/admin/users"
        : tab === "payments" ? "/api/admin/payments"
          : tab === "proposals" ? "/api/admin/proposals"
            : tab === "reports" ? "/api/admin/reports"
              : tab === "vendors" ? "/api/admin/overview"
              : `/api/admin/lines${libraryStyle ? `?style=${encodeURIComponent(libraryStyle)}` : ""}`;
    getPickupApi<Overview | Page<UserRow> | Page<PaymentRow> | Page<ProposalRow> | Page<ReportRow> | Page<LibraryRow>>(path, true)
      .then((result) => {
        if (!active) return;
        setAuthorized(true);
        if (tab === "overview") setOverview(result as Overview);
        if (tab === "users") {
          const page = result as Page<UserRow>;
          setUsers(page.items);
          setCursors((current) => ({ ...current, users: page.nextCursor }));
        }
        if (tab === "payments") {
          const page = result as Page<PaymentRow>;
          setPayments(page.items);
          setCursors((current) => ({ ...current, payments: page.nextCursor }));
        }
        if (tab === "proposals") {
          const page = result as Page<ProposalRow>;
          setProposals(page.items);
          setCursors((current) => ({ ...current, proposals: page.nextCursor }));
        }
        if (tab === "reports") {
          const page = result as Page<ReportRow>;
          setReports(page.items);
          setCursors((current) => ({ ...current, reports: page.nextCursor }));
        }
        if (tab === "library") {
          const page = result as Page<LibraryRow>;
          setLibrary(page.items);
          setLibraryCursor(page.nextCursor);
        }
      })
      .catch((reason: unknown) => {
        if (!active) return;
        const message = reason instanceof Error ? reason.message : "Could not load the admin portal.";
        setError(message);
        if (reason instanceof PickupLineApiError && reason.status === 403) setAuthorized(false);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tab, refresh, libraryStyle]);

  const loadMore = async () => {
    const cursor = cursors[tab];
    if (tab === "library" && libraryCursor) {
      setLoading(true);
      setError("");
      try {
        const style = libraryStyle ? `&style=${encodeURIComponent(libraryStyle)}` : "";
        const page = await getPickupApi<Page<LibraryRow>>(`/api/admin/lines?cursor=${encodeURIComponent(libraryCursor)}${style}`);
        setLibrary((current) => [...current, ...page.items]);
        setLibraryCursor(page.nextCursor);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not load more library lines.");
      } finally {
        setLoading(false);
      }
      return;
    }
    if (!cursor) return;
    setLoading(true);
    setError("");
    const path = `/api/admin/${tab}?cursor=${encodeURIComponent(cursor)}`;
    try {
      if (tab === "users") {
        const page = await getPickupApi<Page<UserRow>>(path);
        setUsers((current) => [...current, ...page.items]);
        setCursors((current) => ({ ...current, users: page.nextCursor }));
      } else if (tab === "payments") {
        const page = await getPickupApi<Page<PaymentRow>>(path);
        setPayments((current) => [...current, ...page.items]);
        setCursors((current) => ({ ...current, payments: page.nextCursor }));
      } else if (tab === "proposals") {
        const page = await getPickupApi<Page<ProposalRow>>(path);
        setProposals((current) => [...current, ...page.items]);
        setCursors((current) => ({ ...current, proposals: page.nextCursor }));
      } else if (tab === "reports") {
        const page = await getPickupApi<Page<ReportRow>>(path);
        setReports((current) => [...current, ...page.items]);
        setCursors((current) => ({ ...current, reports: page.nextCursor }));
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load more records.");
    } finally {
      setLoading(false);
    }
  };

  const setUserStatus = async (user: UserRow) => {
    setError("");
    setNotice("");
    try {
      await requestPickupApi(`/api/admin/users/${encodeURIComponent(user.uid)}/status`, { disabled: !user.disabled });
      setUsers((current) => current.map((item) => item.uid === user.uid ? { ...item, disabled: !user.disabled } : item));
      setNotice(`Account ${user.disabled ? "enabled" : "disabled"}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update this account.");
    }
  };

  const showReportedContent = async (reportId: string) => {
    setError("");
    try {
      const result = await getPickupApi<{ proposal: ReportedProposal }>(`/api/admin/reports/${encodeURIComponent(reportId)}/content`);
      setReportedContent((current) => ({ ...current, [reportId]: result.proposal }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load reported content.");
    }
  };

  const reviewReport = async (reportId: string) => {
    setError("");
    try {
      await requestPickupApi(`/api/admin/reports/${encodeURIComponent(reportId)}/review`, {});
      setReports((current) => current.map((report) => report.id === reportId ? { ...report, status: "reviewed" } : report));
      setNotice("Report marked as reviewed.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update this report.");
    }
  };

  const unpublishReportedProposal = async (reportId: string, proposalId: string) => {
    if (!window.confirm("Take down this reported proposal? Its public link will stop working, but the owner's draft will remain.")) return;
    setError("");
    setNotice("");
    try {
      await requestPickupApi(`/api/admin/reports/${encodeURIComponent(reportId)}/unpublish`, {});
      setReportedContent((current) => ({ ...current, [reportId]: { ...current[reportId], status: "draft" } }));
      setReports((current) => current.map((report) => report.id === reportId ? { ...report, status: "reviewed" } : report));
      setNotice(`Reported proposal ${proposalId} was unpublished. The owner's draft is preserved.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not take down this proposal.");
    }
  };

  const setLineStatus = async (line: LibraryRow) => {
    setError("");
    try {
      await requestPickupApi(`/api/admin/lines/${line.id}/status`, { active: !line.active });
      setLibrary((current) => current.map((item) => item.id === line.id ? { ...item, active: !line.active } : item));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update this line.");
    }
  };

  const importLines = async () => {
    if (!textLineCount) return;
    setUploading(true);
    setError("");
    setNotice("");
    try {
      const result = await requestPickupApi<{ inserted: number; duplicates: number }>("/api/admin/lines/import", { text: lineText, style: uploadStyle });
      setNotice(`${result.inserted} lines added · ${result.duplicates} duplicates skipped.`);
      setLineText("");
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not import the line library.");
    } finally {
      setUploading(false);
    }
  };

  if (authorized === false) return <main className="admin-page"><div className="admin-glass admin-access-card">
    <LockKeyhole size={32} /><h1>Admin access only</h1>
    <p className="admin-access-error" role="alert">{error || "The API denied admin access without returning a reason. Confirm the API service is deployed and configured."}</p>
    <p>Owner access requires <code>ADMIN_EMAILS</code> to match <code>fotsiemmanuel397@gmail.com</code> on the Render API and that email to be verified in Firebase Authentication. After changing either setting, redeploy the API and sign out and back in.</p>
    <Link to="/dashboard" className="admin-pink-button"><ArrowLeft size={16} /> Back to your studio</Link>
  </div></main>;

  return <main className="admin-page">
    <div className="admin-shell">
      <header className="admin-header admin-glass">
        <div className="admin-header-copy">
          <div className="admin-header-top">
            <Link to="/dashboard" className="admin-back"><ArrowLeft size={16} /> JustUs studio</Link>
            <span className="admin-secure-badge"><LockKeyhole size={13} /> Private workspace</span>
          </div>
          <p className="admin-eyebrow">CONTROL ROOM <span> / </span> JUSTUS</p>
          <h1>Platform administration</h1>
          <p>One clear view of your platform, its activity and the content you curate.</p>
        </div>
        <button type="button" className="admin-icon-button" aria-label="Refresh current section" title="Refresh current section" onClick={() => setRefresh((value) => value + 1)}><RefreshCw size={17} /><span>Refresh</span></button>
      </header>

      <nav className="admin-tabs admin-glass" aria-label="Admin sections">
        {tabs.map((item) => <button type="button" key={item.id} className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}>{item.label}</button>)}
      </nav>

      {error && <p className="admin-alert" role="alert"><ShieldAlert size={17} />{error}</p>}
      {notice && <p className="admin-notice" role="status">{notice}</p>}
      {loading && <p className="admin-loading"><LoaderCircle size={17} className="admin-spin" /> Loading {tab}…</p>}

      {tab === "overview" && overview && <section className="admin-grid">
        {[
          ["Accounts", overview.users, Users],
          ["Experiences", overview.proposals, Heart],
          ["Payments", overview.payments, Wallet],
          ["User reports", overview.reports, ShieldAlert],
        ].map(([label, value, Icon]) => {
          const CardIcon = Icon as typeof Users;
          return <article className="admin-stat admin-glass" key={label as string}><span><CardIcon size={19} /></span><small>{label as string}</small><strong>{value as number}</strong></article>;
        })}
        <section className="admin-panel admin-glass admin-category-panel"><h2><BarChart3 size={19} /> Experiences by category</h2>
          <div className="admin-category-grid">
            <span><Heart size={16} /> Romance <strong>{overview.categories.romance}</strong></span>
            <span><ShieldAlert size={16} /> Apologies <strong>{overview.categories.apologies}</strong></span>
            <span><Cake size={16} /> Birthdays <strong>{overview.categories.birthdays}</strong></span>
            <span><X size={16} /> Breakups <strong>{overview.categories.breakups}</strong></span>
          </div>
        </section>
        <section className="admin-panel admin-glass admin-privacy-note"><LockKeyhole size={19} /><div><h2>Privacy controls</h2><p>Proposal text is hidden in normal lists. It can only be opened from its associated user report. Private chat conversations are not exposed in this portal.</p></div></section>
      </section>}

      {tab === "users" && <section className="admin-panel admin-glass">
        <h2><Users size={19} /> User accounts</h2>
        <div className="admin-table-wrap"><table><thead><tr><th>Account</th><th>User ID</th><th>Joined</th><th>Last active</th><th>Status</th><th>Action</th></tr></thead><tbody>
          {users.map((user) => <tr key={user.uid}><td><strong>{user.displayName || "JustUs user"}</strong><small>{user.email}</small></td><td className="admin-uid">{user.uid}</td><td>{dateLabel(user.createdAt)}</td><td>{dateLabel(user.lastSignInAt)}</td><td><span className={`admin-badge ${user.disabled ? "disabled" : ""}`}>{user.isAdmin ? "Administrator" : user.disabled ? "Disabled" : "Active"}</span></td><td><button type="button" className="admin-small-button" disabled={user.isAdmin} onClick={() => void setUserStatus(user)}>{user.isAdmin ? "Protected" : user.disabled ? "Enable" : "Disable"}</button></td></tr>)}
        </tbody></table></div>
        {!users.length && !loading && <p className="admin-empty">No account records found.</p>}
      </section>}

      {tab === "payments" && <section className="admin-panel admin-glass">
        <h2><Wallet size={19} /> Paystack payment records <small>Read-only · refunds are handled in Paystack</small></h2>
        <div className="admin-table-wrap"><table><thead><tr><th>Reference</th><th>Account ID</th><th>Plan</th><th>Amount</th><th>Status</th><th>Started</th></tr></thead><tbody>
          {payments.map((payment) => <tr key={payment.id}><td className="admin-uid">{payment.id}</td><td className="admin-uid">{payment.uid}</td><td>{titleCase(payment.planId || "unknown")}</td><td>{payment.amount === null ? "—" : `${payment.currency} ${(payment.amount / 100).toFixed(2)}`}</td><td><span className="admin-badge">{titleCase(payment.status)}</span></td><td>{dateLabel(payment.createdAt)}</td></tr>)}
        </tbody></table></div>
        {!payments.length && !loading && <p className="admin-empty">No payment records found.</p>}
      </section>}

      {tab === "proposals" && <section className="admin-panel admin-glass">
        <h2><FileText size={19} /> Proposal and experience index <small>Metadata only</small></h2>
        <div className="admin-table-wrap"><table><thead><tr><th>Proposal ID</th><th>Type</th><th>Owner ID</th><th>Status</th><th>Updated</th></tr></thead><tbody>
          {proposals.map((proposal) => <tr key={proposal.id}><td className="admin-uid">{proposal.id}</td><td>{titleCase(proposal.experienceType)}</td><td className="admin-uid">{proposal.ownerId}</td><td><span className="admin-badge">{titleCase(proposal.status)}</span></td><td>{dateLabel(proposal.updatedAt)}</td></tr>)}
        </tbody></table></div>
        {!proposals.length && !loading && <p className="admin-empty">No proposal records found.</p>}
      </section>}

      {tab === "reports" && <section className="admin-panel admin-glass">
        <h2><ShieldAlert size={19} /> User reports <small>Only reported proposal text can be revealed</small></h2>
        <div className="admin-report-list">{reports.map((report) => <article className="admin-report" key={report.id}>
          <div><strong>{titleCase(report.reason)} · {titleCase(report.status)}</strong><small>Proposal {report.proposalId} · {dateLabel(report.createdAt)}</small></div>
          <div className="admin-report-actions">
            {reportedContent[report.id] ? <button type="button" className="admin-small-button" onClick={() => setReportedContent((current) => { const next = { ...current }; delete next[report.id]; return next; })}>Hide content</button> : <button type="button" className="admin-small-button" onClick={() => void showReportedContent(report.id)}>View reported content</button>}
            {report.status !== "reviewed" && <button type="button" className="admin-small-button" onClick={() => void reviewReport(report.id)}>Mark reviewed</button>}
          </div>
          {reportedContent[report.id] && <div className="admin-reported-content"><strong>{reportedContent[report.id].title}</strong>{[
            reportedContent[report.id].senderName,
            reportedContent[report.id].recipientName,
            reportedContent[report.id].description,
            reportedContent[report.id].relationshipType,
            reportedContent[report.id].proposalQuestion,
            reportedContent[report.id].introductionMessage,
            reportedContent[report.id].pageHeading,
            reportedContent[report.id].pageBody,
            reportedContent[report.id].yesButtonText,
            reportedContent[report.id].noButtonText,
            reportedContent[report.id].congratulatoryHeading,
            reportedContent[report.id].congratulatoryMessage,
            reportedContent[report.id].signature,
          ].filter(Boolean).map((text, index) => <p key={index}>{text}</p>)}
            {reportedContent[report.id].memories.map((memory, index) => <p key={`memory-${index}`}><strong>{memory.title} {memory.date}</strong>{memory.description && ` — ${memory.description}`}</p>)}
            {reportedContent[report.id].responseButtons.map((label, index) => <p key={`response-${index}`}>{label}</p>)}
            {reportedContent[report.id].status === "published" && <button type="button" className="admin-small-button admin-danger-button" onClick={() => void unpublishReportedProposal(report.id, reportedContent[report.id].id)}>Take down public link</button>}</div>}
        </article>)}</div>
        {!reports.length && !loading && <p className="admin-empty">No user reports found.</p>}
      </section>}

      {tab === "library" && <section className="admin-library-layout">
        <section className="admin-panel admin-glass admin-upload-panel">
          <h2><Heart size={19} /> Feed the Rizz Room library</h2>
          <p>Paste or upload a plain-text file with one original pickup line per row. Choose the style that applies to every line in this batch. You can import up to 2,000 lines at a time.</p>
          <label className="admin-upload-style">Style for these lines<select value={uploadStyle} onChange={(event) => setUploadStyle(event.target.value)}>{styles.map((style) => <option key={style} value={style}>{titleCase(style)}</option>)}</select></label>
          <label className="admin-file-field">Upload a text file<input type="file" accept=".txt,text/plain" onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            if (file.size > 450_000) { setError("Choose a text file under 450 KB."); return; }
            file.text().then(setLineText).catch(() => setError("Could not read that text file."));
          }} /></label>
          <label className="admin-lines-input">Pickup lines<textarea value={lineText} onChange={(event) => setLineText(event.target.value)} rows={8} maxLength={450_000} placeholder={"The moon kept a place for you.\nYour smile just won the room."} /></label>
          {textLineCount > 0 && <p className="admin-upload-ready">{textLineCount} {textLineCount === 1 ? "line" : "lines"} ready to import. Each line can be up to 300 characters; batches can contain up to 2,000 lines.</p>}
          <button type="button" className="admin-pink-button" disabled={!textLineCount || textLineCount > 2_000 || textLinesOverLimit || uploading} onClick={() => void importLines()}>{uploading ? <LoaderCircle size={16} className="admin-spin" /> : null} Import lines</button>
          <p className="admin-privacy-note-text">Duplicate lines are skipped. Each user gets a line at most once; when a style runs out of unused entries, generation stops and refunds that attempt. Follow-up replies still use Gemini.</p>
        </section>

        <section className="admin-panel admin-glass admin-library-panel">
          <div className="admin-library-heading"><h2><FileText size={19} /> Library inventory</h2><select aria-label="Filter lines by style" value={libraryStyle} onChange={(event) => setLibraryStyle(event.target.value)}><option value="">All styles</option>{styles.map((style) => <option key={style} value={style}>{titleCase(style)}</option>)}</select></div>
          <div className="admin-library-list">{library.map((line) => <article key={line.id} className="admin-library-line"><div><span className={`admin-badge ${line.active ? "" : "disabled"}`}>{line.active ? "Active" : "Paused"} · {titleCase(line.style)}</span><p>{line.text}</p>{line.tags.length > 0 && <small>{line.tags.join(" · ")}</small>}</div><button type="button" className="admin-small-button" onClick={() => void setLineStatus(line)}>{line.active ? "Pause" : "Activate"}</button></article>)}</div>
          {!library.length && !loading && <p className="admin-empty">No lines found for this filter.</p>}
        </section>
      </section>}

      {tab === "vendors" && <SurpriseVendorsAdmin refresh={refresh} />}

      {(["users", "payments", "proposals", "reports"].includes(tab) && cursors[tab] || tab === "library" && libraryCursor) && <button type="button" className="admin-load-more" disabled={loading} onClick={() => void loadMore()}>{loading ? "Loading…" : "Load more records"}</button>}
    </div>
  </main>;
}

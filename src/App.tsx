import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronDown, Copy, ExternalLink, Heart,
  LayoutDashboard, LoaderCircle, LogOut, Menu, Plus, Search, Settings,
  Sparkles, WandSparkles, X, ChartNoAxesColumn, Eye, MessageCircleHeart,
} from "lucide-react";
import { onAuthStateChanged, sendPasswordResetEmail, updateProfile, type User } from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { auth, db, functions, isAppCheckConfigured, isFirebaseConfigured } from "./firebase";
import {
  fetchAnalytics, fetchProposals, fetchPublicProposal, googleLogin, login, logout, register, removeProposal,
  unpublishProposal, publishProposal, saveProposal,
} from "./services";
import type { Proposal } from "./types";
import { themes } from "./types";
const ProposalExperience = lazy(() => import("./ProposalExperience"));
const Wizard = lazy(() => import("./Wizard"));

const slugify = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").split("-").slice(0, 8).join("-").slice(0, 60);

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  useEffect(() => {
    if (!auth) { setAuthReady(true); return; }
    return onAuthStateChanged(auth, (value) => { setUser(value); setAuthReady(true); });
  }, []);

  if (!authReady) return <div className="full-loading"><span className="brand-mark"><Heart size={20} /></span><LoaderCircle className="spin" /> Just us</div>;
  return <Suspense fallback={<div className="full-loading"><LoaderCircle className="spin" /> Just us</div>}><Routes>
    <Route path="/" element={<Home user={user} />} />
    <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <AuthPage mode="login" />} />
    <Route path="/register" element={user ? <Navigate to="/dashboard" replace /> : <AuthPage mode="register" />} />
    <Route path="/dashboard" element={user ? <Dashboard user={user} /> : <Navigate to="/login" replace />} />
    <Route path="/proposals" element={user ? <Dashboard user={user} active="My proposals" /> : <Navigate to="/login" replace />} />
    <Route path="/proposals/new" element={user ? <Wizard userId={user.uid} userName={user.displayName || ""} /> : <Navigate to="/login" replace />} />
    <Route path="/proposals/:id/edit" element={user ? <Wizard userId={user.uid} userName={user.displayName || ""} /> : <Navigate to="/login" replace />} />
    <Route path="/analytics" element={user ? <AnalyticsPage user={user} /> : <Navigate to="/login" replace />} />
    <Route path="/settings" element={user ? <SettingsPage user={user} /> : <Navigate to="/login" replace />} />
    <Route path="/admin" element={user ? <AdminPage /> : <Navigate to="/login" replace />} />
    <Route path="/p/:slug" element={<PublicProposal />} />
    <Route path="*" element={<NotFound />} />
  </Routes></Suspense>;
}

function Home({ user }: { user: User | null }) {
  return <div className="home-page">
    <header className="site-header">
      <Link to="/" className="brand"><span className="brand-mark"><Heart size={17} fill="currentColor" /></span> Just us</Link>
      <nav className="site-nav"><a href="#how">How it works</a><a href="#experiences">Experiences</a><a href="#questions">Questions</a></nav>
      <div className="header-actions">{user ? <Link to="/dashboard" className="button-primary header-cta">My proposals <ArrowRight size={15} /></Link> : <><Link to="/login" className="header-login">Log in</Link><Link to="/register" className="button-primary header-cta">Get started <ArrowRight size={15} /></Link></>}</div>
    </header>
    {!isFirebaseConfigured && <div className="setup-notice">Firebase is not configured. See .env.example to enable accounts and publishing.</div>}
    {isFirebaseConfigured && !isAppCheckConfigured && <div className="setup-notice">Firebase App Check is required to publish proposals.</div>}
    <main>
      <section className="hero">
        <div className="hero-photo" aria-label="A couple sharing a quiet moment" />
        <div className="hero-copy">
          <h1>Make your next<br />question <em>unforgettable.</em></h1>
          <p className="hero-description">A thoughtful little experience for the person who means the most. Made by you, remembered together.</p>
          <div className="hero-buttons"><Link to={user ? "/proposals/new" : "/register"} className="button-primary">Create your proposal <ArrowRight size={17} /></Link><a className="button-quiet" href="#how">See how it works <ArrowDown size={16} /></a></div>
        </div>
      </section>
      <section id="how" className="how-section section-wrap">
        <div className="section-title"><h2>Three steps. One big moment.</h2><p>No design skills needed. Just a little feeling.</p></div>
        <div className="steps-grid">
          <Step title="Start with your story" image="photo-1516589178581-6cd7833ae3b2" />
          <Step title="Make it yours" image="photo-1519741497674-611481863552" />
          <Step title="Send a little magic" image="photo-1522673607200-164d1b6ce486" />
        </div>
      </section>
      <section id="experiences" className="experience-showcase">
        <div className="section-wrap showcase-content"><div className="showcase-title"><div><h2>Find your kind<br />of <em>romance.</em></h2></div><p>Choose a look that feels like you.</p></div>
          <div className="theme-gallery">{themes.map((theme, index) => <Link key={theme.id} to={user ? "/proposals/new" : "/register"} className={`gallery-card gallery-${index}`}><img src={theme.image} loading="lazy" alt={`${theme.name} proposal theme`} /><div><strong>{theme.name}</strong></div><i><ArrowUpRight size={16} /></i></Link>)}</div>
        </div>
      </section>
      <section id="questions" className="faq-section section-wrap"><div className="faq-heading"><h2>Questions</h2><p>A few quick answers.</p></div><div className="faq-list"><FAQ title="Does the recipient need an account?" text="No. The link opens directly without signing in." /><FAQ title="Can I preview my proposal?" text="Yes. Preview it before sharing." /><FAQ title="Can I edit after publishing?" text="Yes. Edit or unpublish any time." /><FAQ title="Is my proposal public?" text="No. Only people with your link can open it. Drafts stay private." /></div></section>
      <section className="final-cta"><div className="final-cta-inner"><h2>Ready to ask<br /><em>something wonderful?</em></h2><Link to={user ? "/proposals/new" : "/register"} className="button-cream">Create your proposal <ArrowRight size={16} /></Link></div></section>
    </main>
    <footer className="site-footer"><Link to="/" className="brand"><span className="brand-mark"><Heart size={15} fill="currentColor" /></span> Just us</Link><div><a href="mailto:hello@everafter.example">Contact</a><a href="#questions">Privacy</a><a href="#questions">Terms</a></div></footer>
  </div>;
}
function Step({ title, image }: { title: string; image: string }) {
  return <article className="step-card"><div className="step-photo" style={{ backgroundImage: `url(https://images.unsplash.com/${image}?auto=format&fit=crop&w=800&q=80)` }} /><h3>{title}</h3></article>;
}
function FAQ({ title, text }: { title: string; text: string }) {
  return <details className="faq-item"><summary>{title}<ChevronDown size={17} /></summary><p>{text}</p></details>;
}

function AuthPage({ mode }: { mode: "login" | "register" }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [resetMode, setResetMode] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      if (resetMode) {
        if (!auth) throw new Error("Connect Firebase to enable password reset.");
        await sendPasswordResetEmail(auth, email);
        setNotice("If there’s an account for that email, a reset link is on its way.");
      } else {
        if (password.length < 8) throw new Error("Use at least 8 characters for your password.");
        if (mode === "register") await register(email, password, name.trim());
        else await login(email, password);
        navigate("/dashboard", { replace: true });
      }
    } catch (reason) { setError(authMessage(reason)); }
    finally { setBusy(false); }
  };
  const google = async () => { setBusy(true); setError(""); try { await googleLogin(); navigate("/dashboard", { replace: true }); } catch (reason) { setError(authMessage(reason)); } finally { setBusy(false); } };
  return <div className="auth-page"><Link to="/" className="brand auth-brand"><span className="brand-mark"><Heart size={16} fill="currentColor" /></span> Just us</Link>
    <div className="auth-image" />
    <div className="auth-main"><div className="auth-card"><h1>{resetMode ? "Reset your password." : mode === "login" ? "Your story awaits." : "A moment begins here."}</h1><p className="auth-subtitle">{resetMode ? "We’ll send a link to get you back in." : mode === "login" ? "Sign in to pick up where you left off." : "Create your account. Your next chapter starts here."}</p>
      <button className="google-button" onClick={google} disabled={busy || resetMode}><span className="google-g">G</span> Continue with Google</button><div className="auth-divider"><span /><span /></div>
      <form onSubmit={submit}>{mode === "register" && !resetMode && <label>Your name<input required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="How should we call you?" maxLength={70} /></label>}
        <label>Email address<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>
        {!resetMode && <label>Password<input required type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" minLength={8} /></label>}
        {mode === "login" && !resetMode && <button type="button" className="forgot-link" onClick={() => { setResetMode(true); setError(""); }}>Forgot your password?</button>}
        {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="form-success" role="status">{notice}</p>}
        <button className="button-primary auth-submit" disabled={busy}>{busy && <LoaderCircle size={16} className="spin" />}{resetMode ? "Send reset link" : mode === "login" ? "Sign in" : "Create my account"} <ArrowRight size={16} /></button>
      </form>
      {resetMode ? <button className="auth-switch" onClick={() => setResetMode(false)}>Back to sign in</button> : <p className="auth-switch">{mode === "login" ? "New to Just us?" : "Already have an account?"} <Link to={mode === "login" ? "/register" : "/login"}>{mode === "login" ? "Create an account" : "Sign in"}</Link></p>}
    </div></div>
  </div>;
}
function authMessage(reason: unknown) {
  if (reason instanceof Error) {
    const code = (reason as Error & { code?: string }).code;
    if (code === "auth/email-already-in-use") return "There’s already an account with this email. Try signing in.";
    if (code === "auth/invalid-credential" || code === "auth/wrong-password") return "That email and password don’t match. Please try again.";
    if (code === "auth/weak-password") return "Please choose a stronger password.";
    if (code === "auth/popup-closed-by-user") return "The sign-in window was closed before finishing.";
    if (code === "auth/too-many-requests") return "Too many attempts. Please wait a moment and try again.";
    if (reason.message.includes("Firebase")) return reason.message;
  }
  return "We couldn’t complete that just now. Please try again.";
}

function Dashboard({ user, active = "Overview" }: { user: User; active?: string }) {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "draft" | "published">("all");
  const [stats, setStats] = useState({ views: 0, responses: 0 });
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const location = useLocation();
  const reload = async () => {
    setLoading(true); setError("");
    try {
      const all = await fetchProposals(user.uid);
      setProposals(all);
      const values = await Promise.all(all.map((proposal) => fetchAnalytics(proposal.id)));
      setStats(values.reduce((sum, item) => ({ views: sum.views + Number(item.totalViews || 0), responses: sum.responses + Number(item.yesResponses || 0) }), { views: 0, responses: 0 }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load your proposals."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void reload(); const state = location.state as { notice?: string } | null; if (state?.notice) { setNotice(state.notice); window.history.replaceState({}, ""); } }, [user.uid]);
  const filtered = useMemo(() => proposals.filter((proposal) => (filter === "all" || proposal.status === filter) && `${proposal.title} ${proposal.recipientName} ${proposal.senderName}`.toLowerCase().includes(search.toLowerCase())), [proposals, filter, search]);
  const linkFor = (slug: string) => `${window.location.origin}/p/${slug}`;
  const copyLink = async (slug: string) => {
    const url = linkFor(slug);
    try { await navigator.clipboard.writeText(url); setNotice("Your sharing link has been copied."); }
    catch { setNotice(url); }
  };
  const share = async (proposal: Proposal) => {
    const url = linkFor(proposal.slug);
    if (navigator.share) {
      try { await navigator.share({ title: proposal.title, text: `A little moment from ${proposal.senderName}.`, url }); }
      catch (reason) { if (reason instanceof Error && reason.name !== "AbortError") setError("Sharing didn’t open. You can copy the link instead."); }
    } else await copyLink(proposal.slug);
  };
  const whatsapp = (proposal: Proposal) => {
    const text = `I made a little something for you: ${linkFor(proposal.slug)}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };
  const publish = async (proposal: Proposal) => {
    try {
      if (proposal.status === "published") { await unpublishProposal(proposal.id); setNotice("Your link is now private."); }
      else {
        const slug = proposal.slug || slugify(`${proposal.senderName}-for-${proposal.recipientName}`) || "my-love-note";
        const result = await publishProposal(proposal.id, slug) as { data: { slug: string } };
        setNotice(`Your proposal is live at /p/${result.data.slug}`);
      }
      await reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not update publishing status."); }
  };
  const duplicate = async (proposal: Proposal) => {
    try {
      const copy = { ...proposal, id: "", title: `${proposal.title} (copy)`, status: "draft" as const, slug: "", publishedAt: undefined, createdAt: Date.now(), updatedAt: Date.now() };
      await saveProposal(copy, user); setNotice("A fresh copy is ready to personalize."); await reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not duplicate proposal."); }
  };
  const remove = async (proposal: Proposal) => {
    if (!window.confirm(`Delete “${proposal.title}”? This can’t be undone.`)) return;
    try { await removeProposal(proposal.id); setNotice("Proposal deleted."); await reload(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not delete proposal."); }
  };
  return <DashboardShell user={user} active={active}><div className="dashboard-main">
    <div className="dashboard-title-row"><div><h1>Good to see you, {user.displayName?.split(" ")[0] || "friend"}.</h1></div><Link className="button-primary" to="/proposals/new"><Plus size={17} /> Create a proposal</Link></div>
    {notice && <div className="notice-bar"><Check size={16} /> {notice}<button onClick={() => setNotice("")}><X size={15} /></button></div>}
    {error && <div className="inline-error" role="alert">{error}<button onClick={() => setError("")}><X size={14} /></button></div>}
    <div className="stats-grid">
      <Stat icon={<WandSparkles size={17} />} label="Created" value={proposals.length} />
      <Stat icon={<Sparkles size={17} />} label="Published" value={proposals.filter((item) => item.status === "published").length} />
      <Stat icon={<Eye size={17} />} label="Visits" value={stats.views} />
      <Stat icon={<MessageCircleHeart size={17} />} label="Yes" value={stats.responses} />
    </div>
    <div className="proposal-list-heading"><div><h2>Your proposals</h2></div><Link to="/analytics" className="text-link">View analytics <ArrowRight size={15} /></Link></div>
    <div className="list-tools"><label className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a proposal…" aria-label="Search proposals" /></label><div className="filter-tabs">{(["all", "published", "draft"] as const).map((value) => <button key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{value === "all" ? "All" : value === "published" ? "Published" : "Drafts"}</button>)}</div></div>
    {loading ? <div className="center-loading"><LoaderCircle className="spin" /> Bringing your stories together…</div> : filtered.length ? <div className="proposal-grid">{filtered.map((proposal) => <ProposalCard key={proposal.id} proposal={proposal} onShare={share} onCopy={copyLink} onWhatsApp={whatsapp} onPublish={publish} onDuplicate={duplicate} onDelete={remove} />)}</div> : proposals.length ? <div className="empty-list"><Search size={20} /><h3>No matching moments</h3><p>Try a different search or filter.</p></div> : <div className="empty-list"><span className="empty-heart"><Heart size={24} /></span><h3>Your first story is waiting.</h3><p>Create a little moment they’ll remember.</p><Link to="/proposals/new" className="button-primary">Create your first proposal <ArrowRight size={16} /></Link></div>}
  </div></DashboardShell>;
}
function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return <article className="stat-card"><span className="stat-icon">{icon}</span><div><small>{label}</small><strong>{value.toLocaleString()}</strong></div></article>;
}
function ProposalCard({ proposal, onShare, onCopy, onWhatsApp, onPublish, onDuplicate, onDelete }: { proposal: Proposal; onShare: (proposal: Proposal) => void; onCopy: (slug: string) => void; onWhatsApp: (proposal: Proposal) => void; onPublish: (proposal: Proposal) => void; onDuplicate: (proposal: Proposal) => void; onDelete: (proposal: Proposal) => void }) {
  const theme = themes.find((item) => item.id === proposal.themeId);
  return <article className="proposal-card-item"><div className="proposal-thumb" style={{ backgroundImage: `url("${proposal.backgroundImage || theme?.image}")` }}><span className={`status-pill ${proposal.status}`}>{proposal.status === "published" ? "Published" : "Draft"}</span></div><div className="proposal-card-body"><h3>{proposal.title || `A note for ${proposal.recipientName}`}</h3><div className="proposal-card-actions"><Link to={`/proposals/${proposal.id}/edit`} className="card-action edit-action">Edit <ArrowUpRight size={14} /></Link>{proposal.status === "published" && <button className="card-action" onClick={() => void onShare(proposal)}><ExternalLink size={14} /> Share</button>}<div className="more-wrap"><details><summary aria-label="More proposal actions">···</summary><div className="more-menu"><button onClick={() => window.open(`/p/${proposal.slug}`, "_blank", "noopener") } disabled={proposal.status !== "published"}><ExternalLink size={14} /> Preview</button>{proposal.status === "published" && <><button onClick={() => onCopy(proposal.slug)}><Copy size={14} /> Copy link</button><button onClick={() => onWhatsApp(proposal)}>Share on WhatsApp</button></>}<button onClick={() => onPublish(proposal)}>{proposal.status === "published" ? "Unpublish" : "Publish"}</button><button onClick={() => onDuplicate(proposal)}>Make a copy</button><button className="danger" onClick={() => onDelete(proposal)}>Delete</button></div></details></div></div></div></article>;
}
function DashboardShell({ user, active, children }: { user: User; active: string; children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const links = [{ label: "Overview", to: "/dashboard", icon: <LayoutDashboard size={17} /> }, { label: "My proposals", to: "/dashboard", icon: <Heart size={17} /> }, { label: "Create a proposal", to: "/proposals/new", icon: <Plus size={17} /> }, { label: "Analytics", to: "/analytics", icon: <ChartNoAxesColumn size={17} /> }, { label: "Account settings", to: "/settings", icon: <Settings size={17} /> }];
  return <div className="dashboard-layout"><aside className={`dashboard-sidebar ${mobileOpen ? "open" : ""}`}><Link to="/" className="brand dash-brand"><span className="brand-mark"><Heart size={16} fill="currentColor" /></span> Just us</Link><nav>{links.map((link) => <Link key={link.label} to={link.label === "My proposals" ? "/proposals" : link.to} onClick={() => setMobileOpen(false)} className={`${active === link.label ? "active" : ""} ${link.label === "Create a proposal" ? "create-nav" : ""}`}>{link.icon}{link.label}</Link>)}</nav><div className="sidebar-bottom"><Link to="/settings" className="user-badge"><span>{user.displayName?.[0]?.toUpperCase() || user.email?.[0]?.toUpperCase() || "J"}</span><div><strong>{user.displayName || "Your account"}</strong><small>{user.email}</small></div><ChevronDown size={15} /></Link><button className="sign-out" onClick={() => void logout()}><LogOut size={15} /> Sign out</button></div></aside><button className="mobile-menu" onClick={() => setMobileOpen((value) => !value)} aria-label={mobileOpen ? "Close menu" : "Open menu"}>{mobileOpen ? <X size={20} /> : <Menu size={20} />}</button>{children}</div>;
}
function AnalyticsPage({ user }: { user: User }) {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [data, setData] = useState<Record<string, { totalViews?: number; uniqueViews?: number; yesResponses?: number }>>({});
  const [error, setError] = useState("");
  useEffect(() => {
    fetchProposals(user.uid).then(async (items) => {
      setProposals(items);
      const entries = await Promise.all(items.map(async (proposal) => [proposal.id, await fetchAnalytics(proposal.id)] as const));
      setData(Object.fromEntries(entries));
    }).catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load analytics."));
  }, [user.uid]);
  const totals = Object.values(data).reduce((sum, value) => ({ views: sum.views + Number(value.totalViews || 0), yes: sum.yes + Number(value.yesResponses || 0) }), { views: 0, yes: 0 });
  return <DashboardShell user={user} active="Analytics"><div className="dashboard-main"><div className="dashboard-title-row"><div><h1>Your moments, in numbers.</h1></div></div>{error && <div className="inline-error">{error}</div>}<div className="stats-grid analytics-stats"><Stat icon={<Eye size={17} />} label="Visits" value={totals.views} /><Stat icon={<MessageCircleHeart size={17} />} label="Yes responses" value={totals.yes} /><Stat icon={<ChartNoAxesColumn size={17} />} label="Published" value={proposals.filter((item) => item.status === "published").length} /></div><div className="analytics-table"><div className="analytics-row analytics-head"><span>PROPOSAL</span><span>VISITS</span><span>YES</span><span>RATE</span></div>{proposals.length ? proposals.map((proposal) => { const metrics = data[proposal.id] || {}; const views = Number(metrics.totalViews || 0); const yes = Number(metrics.yesResponses || 0); return <div className="analytics-row" key={proposal.id}><span><strong>{proposal.title || "Untitled proposal"}</strong><small>{proposal.status === "published" ? "Published" : "Draft"}</small></span><span>{views}</span><span>{yes}</span><span>{views ? `${((yes / views) * 100).toFixed(1)}%` : "—"}</span></div>; }) : <p className="analytics-empty">Create a proposal to see its results.</p>}</div></div></DashboardShell>;
}
function SettingsPage({ user }: { user: User }) {
  const [name, setName] = useState(user.displayName || "");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!auth?.currentUser) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await updateProfile(auth.currentUser, { displayName: name.trim() });
      if (db) await setDoc(doc(db, "users", user.uid), { displayName: name.trim(), updatedAt: Date.now() }, { merge: true });
      setNotice("Your account details are up to date.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save your settings."); }
    finally { setBusy(false); }
  };
  return <DashboardShell user={user} active="Account settings"><div className="dashboard-main"><div className="dashboard-title-row"><div><h1>Account settings</h1></div></div><form className="settings-card" onSubmit={save}><label>Your name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={70} required /></label><label>Email address<input value={user.email || ""} disabled /></label>{notice && <p className="form-success">{notice}</p>}{error && <p className="form-error">{error}</p>}<button className="button-primary" disabled={busy}>{busy && <LoaderCircle size={15} className="spin" />} Save changes</button></form></div></DashboardShell>;
}
function AdminPage() {
  const [stats, setStats] = useState<{ users: number; proposals: number; published: number } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { if (!functions) { setError("Connect Firebase before opening platform administration."); return; } httpsCallable(functions, "getAdminOverview")().then((result) => setStats(result.data as typeof stats)).catch(() => setError("Administrator access is required. Add the admin custom claim to your Firebase account.")); }, []);
  return <main className="admin-page"><Link to="/dashboard" className="text-back"><ArrowLeft size={16} /> Back to studio</Link><h1>Platform overview</h1>{error && <div className="inline-error">{error}</div>}{stats && <div className="stats-grid"><Stat icon={<Heart size={17} />} label="Users" value={stats.users} /><Stat icon={<WandSparkles size={17} />} label="Proposals" value={stats.proposals} /><Stat icon={<Sparkles size={17} />} label="Published" value={stats.published} /></div>}</main>;
}
function PublicProposal() {
  const { slug = "" } = useParams();
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    fetchPublicProposal(slug).then((result) => { if (active) setProposal(result); }).catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    document.title = "A little moment, just for you · Just us";
    const description = document.querySelector('meta[name="description"]');
    description?.setAttribute("content", "Someone has made a little moment just for you.");
    return () => { active = false; };
  }, [slug]);
  if (loading) return <div className="full-loading"><span className="brand-mark"><Heart size={19} /></span><LoaderCircle className="spin" /> Opening your moment…</div>;
  if (!proposal || error) return <div className="unavailable-page"><Heart size={24} /><h1>This moment isn’t here.</h1><p>The link may be private now, or it may have changed. Check with the person who shared it with you.</p><Link to="/" className="button-quiet">Back to Just us <ArrowRight size={16} /></Link></div>;
  return <ProposalExperience proposal={proposal} />;
}
function NotFound() { return <div className="unavailable-page"><Heart size={24} /><h1>That page isn’t here.</h1><Link to="/" className="button-primary">Go home <ArrowRight size={16} /></Link></div>; }

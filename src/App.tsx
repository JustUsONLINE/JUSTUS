import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, ExternalLink, Heart,
  KeyRound, LayoutDashboard, LoaderCircle, LockKeyhole, LogOut, Menu, Plus, Search, Settings,
  FilePlus2, Globe2, MoreHorizontal, X, ChartNoAxesColumn, Eye, EyeOff, MessageCircleHeart, QrCode, Cake, Quote, Store,
} from "lucide-react";
import { onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail, updateProfile, type User } from "firebase/auth";
import { auth, isFirebaseConfigured } from "./firebase";
import {
  fetchAnalytics, fetchOwnedProposal, fetchProposals, fetchPublicProposal, fetchSubscription, fetchSubscriptionUsage, fetchUserPhoneNumber, googleLogin, login, logout, register, removeProposal,
  unpublishProposal, publishProposal, saveProposal, saveUserProfile,
} from "./services";
import type { ExperienceType, Proposal } from "./types";
import type { SubscriptionRecord } from "./services";
import { themes } from "./types";
import TemplateArtwork from "./TemplateArtwork";
import { ChatLauncher } from "./LiveChat";
import QRCodeDialog from "./QRCodeDialog";
const ProposalExperience = lazy(() => import("./ProposalExperience"));
const Wizard = lazy(() => import("./Wizard"));
const PickupLines = lazy(() => import("./PickupLines"));
const AdminPage = lazy(() => import("./AdminPage"));
const SurpriseStand = lazy(() => import("./SurpriseStand"));
const PricingPage = lazy(() => import("./Plans").then((module) => ({ default: module.PricingPage })));
const PaymentReturnPage = lazy(() => import("./Plans").then((module) => ({ default: module.PaymentReturnPage })));

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  useEffect(() => {
    if (!auth) { setAuthReady(true); return; }
    return onAuthStateChanged(auth, (value) => { setUser(value?.isAnonymous ? null : value); setAuthReady(true); });
  }, []);

  if (!authReady) return <div className="full-loading"><BrandLogo /><LoaderCircle className="spin" /> Just us</div>;
  return <Suspense fallback={<div className="full-loading"><BrandLogo /><LoaderCircle className="spin" /> Just us</div>}><Routes>
    <Route path="/" element={<Home user={user} />} />
    <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <AuthPage mode="login" />} />
    <Route path="/register" element={user ? <Navigate to="/dashboard" replace /> : <AuthPage mode="register" />} />
    <Route path="/dashboard" element={user ? <Dashboard user={user} /> : <Navigate to="/login" replace />} />
    <Route path="/proposals" element={user ? <Dashboard user={user} active="My experiences" /> : <Navigate to="/login" replace />} />
    <Route path="/apologies" element={user ? <Dashboard user={user} active="Apologies" experienceFilter="apology" /> : <Navigate to="/login" replace />} />
    <Route path="/birthdays" element={user ? <Dashboard user={user} active="Birthdays" experienceFilter="birthday" /> : <Navigate to="/login" replace />} />
    <Route path="/breakup" element={user ? <Dashboard user={user} active="Breakup" experienceFilter="closure" /> : <Navigate to="/login" replace />} />
    <Route path="/pickup-lines" element={user ? <PickupLinesPage user={user} /> : <Navigate to="/login" replace />} />
    <Route path="/plans" element={<PricingPage user={user} />} />
    <Route path="/payment/return" element={<PaymentReturnPage user={user} />} />
    <Route path="/pages" element={user ? <Dashboard user={user} active="Pages" experienceFilter="page" /> : <Navigate to="/login" replace />} />
    <Route path="/surprise-stand" element={user ? <DashboardShell user={user} active="Surprise Stand"><SurpriseStand embedded /></DashboardShell> : <SurpriseStand />} />
    <Route path="/templates" element={<Navigate to={user ? "/dashboard" : "/login"} replace />} />
    <Route path="/templates/:themeId" element={<Navigate to={user ? "/dashboard" : "/login"} replace />} />
    <Route path="/apologies/new" element={user ? <ExperienceEditor user={user} experienceType="apology" /> : <Navigate to="/login" replace />} />
    <Route path="/birthday/new" element={user ? <ExperienceEditor user={user} experienceType="birthday" /> : <Navigate to="/login" replace />} />
    <Route path="/breakup/new" element={user ? <ExperienceEditor user={user} experienceType="closure" /> : <Navigate to="/login" replace />} />
    <Route path="/pages/new" element={user ? <ExperienceEditor user={user} experienceType="page" /> : <Navigate to="/login" replace />} />
    <Route path="/proposals/new" element={user ? <ExperienceEditor user={user} experienceType="romance" /> : <Navigate to="/login" replace />} />
    <Route path="/proposals/:id/edit" element={user ? <ExperienceEditor user={user} /> : <Navigate to="/login" replace />} />
    <Route path="/analytics" element={user ? <AnalyticsPage user={user} /> : <Navigate to="/login" replace />} />
    <Route path="/settings" element={user ? <SettingsPage user={user} /> : <Navigate to="/login" replace />} />
    <Route path="/admin" element={user ? <AdminPage /> : <Navigate to="/login" replace />} />
    <Route path="/p/:slug" element={<PublicProposal />} />
    <Route path="*" element={<NotFound />} />
  </Routes></Suspense>;
}

function BrandLogo() {
  return <img className="brand-logo" src="/LOGO.png" alt="Just us" />;
}

function Home({ user }: { user: User | null }) {
  return <div className="home-page">
    <header className="site-header">
      <Link to="/" className="brand" aria-label="Just us home"><BrandLogo /></Link>
      <div className="header-actions"><Link to="/surprise-stand" className="header-login">Surprise Stand</Link>{user ? <><Link to="/plans" className="header-login">Plans</Link><Link to="/dashboard" className="button-primary header-cta">My studio <ArrowRight size={15} /></Link></> : <><Link to="/plans" className="header-login">Plans</Link><Link to="/login" className="header-login">Log in</Link><Link to="/register" className="button-primary header-cta">Get started <ArrowRight size={15} /></Link></>}</div>
    </header>
    {!isFirebaseConfigured && <div className="setup-notice">Firebase is not configured. See .env.example to enable accounts and publishing.</div>}
    <main>
      <section className="hero">
        <div className="hero-copy">
          <h1>Make room for<br />the moments<br /><em>that matter.</em></h1>
          <p className="hero-description">Personal experiences for the people who matter most.</p>
          <div className="hero-buttons"><Link to={user ? "/proposals/new" : "/register"} className="button-primary moment-cta">Create your first moment <ArrowRight size={17} /></Link></div>
        </div>
        <div className="hero-template-stack" aria-hidden="true">
          {[1, 2, 3].map((imageNumber) => <div key={imageNumber} className={`hero-template-card hero-template-card-${imageNumber}`}>
            <img src={`/images/${imageNumber}.jfif`} alt="" />
          </div>)}
        </div>
      </section>
      <section id="experiences" className="experience-showcase">
        <div className="section-wrap showcase-content">
          <div className="showcase-title"><h2>Choose your kind<br />of <em>moment.</em></h2></div>
          <div className="theme-gallery static-template-gallery" aria-label="Experience design previews">
            {themes.map((theme) => <article key={theme.id} className="gallery-card">
              <TemplateArtwork template={theme} />
              <div><strong>{theme.name}</strong><small>{theme.tone}</small></div>
            </article>)}
          </div>
        </div>
      </section>
      <section className="final-cta"><div className="final-cta-inner"><h2>Say it in a way<br /><em>they’ll remember.</em></h2><Link to={user ? "/proposals/new" : "/register"} className="button-primary moment-cta">Create your first moment <ArrowRight size={16} /></Link></div></section>
    </main>
    <footer className="site-footer">
      <div className="footer-shortcuts section-wrap">
        <div className="footer-shortcuts-heading">
          <Link to="/" className="brand" aria-label="Just us home"><BrandLogo /></Link>
          <p>Little moments, made personal.</p>
        </div>
        <div className="footer-shortcut-group">
          <h2>Make a moment</h2>
          <Link className="footer-shortcut" to={user ? "/proposals/new" : "/register"}>Romance <ArrowUpRight size={14} /></Link>
          <Link className="footer-shortcut" to={user ? "/apologies/new" : "/register"}>Apology <ArrowUpRight size={14} /></Link>
          <Link className="footer-shortcut" to={user ? "/breakup/new" : "/register"}>A thoughtful goodbye <ArrowUpRight size={14} /></Link>
          <Link className="footer-shortcut" to="/plans">Plans and pricing <ArrowUpRight size={14} /></Link>
          <Link className="footer-shortcut" to="/surprise-stand">Surprise Stand <ArrowUpRight size={14} /></Link>
        </div>
        <div className="footer-shortcut-group">
          <h2>Your account</h2>
          <Link className="footer-shortcut" to={user ? "/dashboard" : "/login"}>{user ? "My studio" : "Log in"} <ArrowUpRight size={14} /></Link>
          {!user && <Link className="footer-shortcut" to="/register">Get started <ArrowUpRight size={14} /></Link>}
        </div>
      </div>
    </footer>
  </div>;
}
function AuthPage({ mode }: { mode: "login" | "register" }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
        if (mode === "register") {
          const phone = phoneNumber.trim();
          if (!phone || !/^\+?[0-9\s().-]{7,20}$/.test(phone) || phone.replace(/\D/g, "").length < 7 || phone.replace(/\D/g, "").length > 15) {
            throw new Error("Enter a valid phone number, including your country code.");
          }
          await register(email, password, name.trim(), phone);
        }
        else await login(email, password);
        navigate("/dashboard", { replace: true });
      }
    } catch (reason) { setError(authMessage(reason)); }
    finally { setBusy(false); }
  };
  const google = async () => { setBusy(true); setError(""); try { await googleLogin(); navigate("/dashboard", { replace: true }); } catch (reason) { setError(authMessage(reason)); } finally { setBusy(false); } };
  return <div className="auth-page">
    <div className="auth-ambient auth-ambient-purple" aria-hidden="true" />
    <div className="auth-ambient auth-ambient-blue" aria-hidden="true" />
    <Link to="/" className="brand auth-brand" aria-label="Just us home"><BrandLogo /></Link>
    <div className="auth-main"><div className="auth-card">
      {notice ? <div className="auth-success" role="status">
        <span className="auth-success-icon"><Check size={34} /></span>
        <h2>Check your inbox</h2>
        <p>{notice}</p>
        <button className="auth-back-link" onClick={() => { setNotice(""); setResetMode(false); }}>Back to login</button>
      </div> : <>
      {resetMode && <span className="auth-reset-icon"><KeyRound size={23} /></span>}
      <h1 className={mode === "login" && !resetMode ? "auth-heading-login" : mode === "register" && !resetMode ? "auth-heading-register" : undefined}>{resetMode ? "Reset Password" : mode === "login" ? "LOGIN" : "SIGN UP"}</h1><p className={`auth-subtitle${mode === "login" && !resetMode ? " auth-subtitle-login" : mode === "register" && !resetMode ? " auth-subtitle-register" : ""}`}>{resetMode ? "Enter your email to receive a reset link." : mode === "login" ? "Sign in to pick up where you left off." : "Create your account. Your next chapter starts here."}</p>
      {!resetMode && <><button className="google-button" onClick={google} disabled={busy}><span className="google-g">G</span> Continue with Google</button><div className="auth-divider"><span /><span /></div></>}
      <form onSubmit={submit}>{mode === "register" && !resetMode && <label>Your name<input required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="How should we call you?" maxLength={70} /></label>}
        {mode === "register" && !resetMode && <label>Phone number<input required type="tel" autoComplete="tel" inputMode="tel" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} placeholder="+233 24 123 4567" maxLength={20} /><span className="auth-phone-note">Used for welcome, plan, and experience update texts.</span></label>}
        <label>Email address<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>
        {!resetMode && <label>Password<div className="password-field"><input required type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" minLength={8} /><button type="button" className="password-visibility" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>}
        {mode === "login" && !resetMode && <button type="button" className="forgot-link" onClick={() => { setResetMode(true); setError(""); }}>Forgot your password?</button>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {resetMode ? <div className="auth-reset-actions">
          <button className="button-primary auth-submit" disabled={busy}>{busy && <LoaderCircle size={16} className="spin" />}Send Link</button>
          <button type="button" className="auth-reset-back" aria-label="Back to sign in" onClick={() => setResetMode(false)}><ArrowLeft size={20} /></button>
        </div> : <button className="button-primary auth-submit" disabled={busy}>{busy && <LoaderCircle size={16} className="spin" />}{mode === "login" ? "Sign in" : "Create my account"} <ArrowRight size={16} /></button>}
      </form>
      {!resetMode && <p className="auth-switch">{mode === "login" ? "New to Just us?" : "Already have an account?"} <Link to={mode === "login" ? "/register" : "/login"}>{mode === "login" ? "Create an account" : "Sign in"}</Link></p>}
      </>}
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

function Dashboard({ user, active = "Overview", experienceFilter }: { user: User; active?: string; experienceFilter?: ExperienceType }) {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "draft" | "published">("all");
  const [stats, setStats] = useState({ views: 0, responses: 0 });
  const [recentResponses, setRecentResponses] = useState<{ proposalId: string; proposalTitle: string; responseType: string; createdAt: number }[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [qrProposal, setQrProposal] = useState<Proposal | null>(null);
  const location = useLocation();
  const reload = async () => {
    setLoading(true); setError("");
    try {
      const all = await fetchProposals(user.uid);
      setProposals(all);
      const [subscription, freeUsage] = await Promise.all([
        fetchSubscription(user.uid),
        fetchSubscriptionUsage(user.uid),
      ]);
      const hasPaidAccess = hasExperiencesAccess(subscription);
      const readable = all.map((proposal, index) => ({
        proposal,
        index,
        allowed: hasPaidAccess || (!isSubscriptionActive(subscription)
          && freeUsage.experienceProposalIds[proposal.experienceType || "romance"] === proposal.id),
      })).filter((entry) => entry.allowed);
      const readableValues = await Promise.all(readable.map(({ proposal }) => fetchAnalytics(proposal.id)));
      const values = all.map(() => ({
        totalViews: 0,
        totalResponses: 0,
        yesResponses: 0,
        responses: [] as { proposalId: string; responseType: string; createdAt: number }[],
      }));
      readable.forEach((entry, index) => { values[entry.index] = readableValues[index]; });
      setStats(values.reduce((sum, item) => ({ views: sum.views + Number(item.totalViews || 0), responses: sum.responses + Number(item.totalResponses ?? item.yesResponses ?? 0) }), { views: 0, responses: 0 }));
      setRecentResponses(values.flatMap((item, index) => item.responses.map((response) => ({
        ...response,
        proposalTitle: all[index]?.title || all[index]?.recipientName || "Personal moment",
      }))).sort((a, b) => b.createdAt - a.createdAt).slice(0, 8));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load your proposals."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void reload(); const state = location.state as { notice?: string } | null; if (state?.notice) { setNotice(state.notice); window.history.replaceState({}, ""); } }, [user.uid]);
  const filtered = useMemo(() => proposals.filter((proposal) => (!experienceFilter || (proposal.experienceType || "romance") === experienceFilter) && (filter === "all" || proposal.status === filter) && `${proposal.title} ${proposal.recipientName} ${proposal.senderName}`.toLowerCase().includes(search.toLowerCase())), [proposals, filter, search, experienceFilter]);
  const sectionName = experienceFilter === "apology" ? "apologies" : experienceFilter === "birthday" ? "birthday moments" : experienceFilter === "closure" ? "breakup notes" : experienceFilter === "page" ? "pages" : "experiences";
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
        const result = await publishProposal(proposal.id, "") as { data: { slug: string } };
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
    <div className="dashboard-title-row"><div><h1>{experienceFilter ? `Your ${sectionName}` : `Good to see you, ${user.displayName?.split(" ")[0] || "friend"}.`}</h1></div><CreateExperienceMenu /></div>
    {notice && <div className="notice-bar"><Check size={16} /> {notice}<button onClick={() => setNotice("")}><X size={15} /></button></div>}
    {error && <div className="inline-error" role="alert">{error}<button onClick={() => setError("")}><X size={14} /></button></div>}
    <div className="stats-grid">
      <Stat icon={<FilePlus2 size={17} strokeWidth={1.6} />} label="Created" value={proposals.length} />
      <Stat icon={<Globe2 size={17} strokeWidth={1.6} />} label="Published" value={proposals.filter((item) => item.status === "published").length} />
      <Stat icon={<Eye size={17} />} label="Visits" value={stats.views} />
      <Stat icon={<MessageCircleHeart size={17} />} label="Responses" value={stats.responses} />
    </div>
    {recentResponses.length > 0 && <section className="dashboard-recent-responses"><h2>Recent recipient responses</h2><ul>{recentResponses.map((response) => <li key={`${response.proposalId}-${response.responseType}-${response.createdAt}`}><span><strong>{response.proposalTitle}</strong><small>{new Date(response.createdAt).toLocaleString()}</small></span><b>{responseLabel(response.responseType)}</b></li>)}</ul></section>}
    <div className="proposal-list-heading"><div><h2>{experienceFilter ? `Your ${sectionName}` : "Your experiences"}</h2></div><Link to="/analytics" className="text-link">View analytics <ArrowRight size={15} /></Link></div>
    <div className="list-tools"><label className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a proposal…" aria-label="Search proposals" /></label><div className="filter-tabs">{(["all", "published", "draft"] as const).map((value) => <button key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{value === "all" ? "All" : value === "published" ? "Published" : "Drafts"}</button>)}</div></div>
    {loading ? <div className="center-loading"><LoaderCircle className="spin" /> Loading experiences…</div> : filtered.length ? <div className="proposal-grid">{filtered.map((proposal) => <ProposalCard key={proposal.id} proposal={proposal} onShare={share} onCopy={copyLink} onWhatsApp={whatsapp} onQrCode={setQrProposal} onPublish={publish} onDuplicate={duplicate} onDelete={remove} />)}</div> : search.trim() || (!experienceFilter && proposals.length) ? <div className="empty-list"><Search size={20} /><h3>No matching experiences</h3></div> : <div className="empty-list"><span className="empty-heart"><Heart size={24} /></span><h3>{experienceFilter === "apology" ? "No apologies yet" : experienceFilter === "birthday" ? "No birthday moments yet" : experienceFilter === "closure" ? "No breakup notes yet" : experienceFilter === "page" ? "Your first page is waiting." : "Your first story is waiting."}</h3><Link to={experienceFilter === "apology" ? "/apologies/new" : experienceFilter === "birthday" ? "/birthday/new" : experienceFilter === "closure" ? "/breakup/new" : experienceFilter === "page" ? "/pages/new" : "/proposals/new"} className="button-primary">Create your first {experienceFilter === "page" ? "page" : experienceFilter === "birthday" ? "birthday moment" : "experience"} <ArrowRight size={16} /></Link></div>}
  </div>{proposals.filter((proposal) => proposal.status === "published").map((proposal) => <ChatLauncher key={proposal.id} proposal={proposal} />)}{qrProposal && <QRCodeDialog proposal={qrProposal} url={linkFor(qrProposal.slug)} onClose={() => setQrProposal(null)} />}</DashboardShell>;
}
function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return <article className="stat-card"><span className="stat-icon">{icon}</span><div><small>{label}</small><strong>{value.toLocaleString()}</strong></div></article>;
}
function responseLabel(responseType: string) {
  const labels: Record<string, string> = {
    yes: "Yes",
    no: "Not right now",
    talk: "Let’s talk",
    "not-now": "Not right now",
    "hear-you": "I forgive you",
    acknowledge: "I’ve read this",
    "need-time": "I need time",
    "no-contact": "Please don’t contact me",
    "thank-you": "Thank you",
    "send-note": "Send a note",
  };
  return labels[responseType] || "Response received";
}
function CreateExperienceMenu() {
  return <details className="create-experience-menu">
    <summary className="button-primary"><Plus size={17} /> Create an experience <ChevronDown size={15} /></summary>
    <div className="create-experience-options">
      <Link to="/proposals/new">Proposal <ArrowUpRight size={14} /></Link>
      <Link to="/apologies/new">Apology <ArrowUpRight size={14} /></Link>
      <Link to="/birthday/new">Birthday <ArrowUpRight size={14} /></Link>
      <Link to="/breakup/new">Breakup <ArrowUpRight size={14} /></Link>
      <Link to="/pages/new">Create a page <ArrowUpRight size={14} /></Link>
    </div>
  </details>;
}
function ProposalCard({ proposal, onShare, onCopy, onWhatsApp, onQrCode, onPublish, onDuplicate, onDelete }: { proposal: Proposal; onShare: (proposal: Proposal) => void; onCopy: (slug: string) => void; onWhatsApp: (proposal: Proposal) => void; onQrCode: (proposal: Proposal) => void; onPublish: (proposal: Proposal) => void; onDuplicate: (proposal: Proposal) => void; onDelete: (proposal: Proposal) => void }) {
  const menuRef = useRef<HTMLDetailsElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (!menuOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) {
        if (menuRef.current) menuRef.current.open = false;
        setMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menuRef.current) {
        menuRef.current.open = false;
        setMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);
  return <article className="proposal-card-item"><div className={`proposal-thumb proposal-thumb-${proposal.experienceType || "romance"}`} style={proposal.backgroundImage ? { backgroundImage: `url("${proposal.backgroundImage}")` } : undefined}><span className={`status-pill ${proposal.status}`}>{proposal.status === "published" ? "Published" : "Draft"}</span></div><div className="proposal-card-body"><h3>{proposal.title || `A note for ${proposal.recipientName}`}</h3><div className="proposal-card-actions"><Link to={`/proposals/${proposal.id}/edit`} className="card-action edit-action">Edit <ArrowUpRight size={14} /></Link>{proposal.status === "published" && <button className="card-action" onClick={() => void onShare(proposal)}><ExternalLink size={14} /> Share</button>}<div className="more-wrap"><details ref={menuRef} onToggle={(event) => setMenuOpen(event.currentTarget.open)}><summary aria-label="More proposal actions" aria-expanded={menuOpen}><MoreHorizontal size={19} aria-hidden="true" /></summary><div className="more-menu"><button onClick={() => window.open(`/p/${proposal.slug}`, "_blank", "noopener") } disabled={proposal.status !== "published"}><ExternalLink size={14} /> Preview</button>{proposal.status === "published" && <><button onClick={() => onCopy(proposal.slug)}><Copy size={14} /> Copy link</button><button onClick={() => onWhatsApp(proposal)}>Share on WhatsApp</button><button onClick={() => onQrCode(proposal)}><QrCode size={14} /> QR code</button></>}<button onClick={() => onPublish(proposal)}>{proposal.status === "published" ? "Unpublish" : "Publish"}</button><button onClick={() => onDuplicate(proposal)}>Make a copy</button><button className="danger" onClick={() => onDelete(proposal)}>Delete</button></div></details></div></div></div></article>;
}
function activePlans(subscription: SubscriptionRecord | null) {
  if (!subscription) return [];
  const now = Date.now();
  const plans = [];
  if (subscription.expiresAt.toMillis() > now) {
    plans.push({
      plan: subscription.plan,
      starterAccess: subscription.starterAccess,
      startedAt: subscription.startedAt,
      expiresAt: subscription.expiresAt,
    });
  }
  const additionalStarterPlan = subscription.additionalStarterPlan;
  if (additionalStarterPlan
    && additionalStarterPlan.startsAt.toMillis() <= now
    && additionalStarterPlan.expiresAt.toMillis() > now) {
    plans.push({
      plan: additionalStarterPlan.plan,
      starterAccess: additionalStarterPlan.starterAccess,
      startedAt: additionalStarterPlan.startedAt,
      expiresAt: additionalStarterPlan.expiresAt,
    });
  }
  if (plans.length) return plans;
  const queuedPlan = subscription.queuedPlan;
  return queuedPlan && queuedPlan.startsAt.toMillis() <= now && queuedPlan.expiresAt.toMillis() > now
    ? [{ ...queuedPlan, startedAt: queuedPlan.startsAt }]
    : [];
}
function activePlan(subscription: SubscriptionRecord | null) {
  return activePlans(subscription)?.[0] || null;
}
function isSubscriptionActive(subscription: SubscriptionRecord | null) {
  return !!activePlans(subscription)?.length;
}
function hasExperiencesAccess(subscription: SubscriptionRecord | null) {
  return !!activePlans(subscription)?.some((plan) => (
    plan.plan === "plus" || plan.plan === "pro"
    || plan.plan === "starter" && plan.starterAccess === "experiences"
  ));
}
function subscriptionName(subscription: SubscriptionRecord) {
  return activePlans(subscription).map((plan) => {
    if (plan.plan === "plus" || plan.plan === "pro") return plan.plan === "plus" ? "Plus · Everything" : "Pro · Everything";
    return plan.starterAccess === "experiences" ? "Starter · The Experiences" : "Starter · The Rizz Room";
  }).join(" + ");
}
function queuedPlanName(subscription: SubscriptionRecord) {
  const plan = subscription.queuedPlan;
  if (!plan) return "";
  if (plan.plan === "plus" || plan.plan === "pro") return plan.plan === "plus" ? "Plus · Everything" : "Pro · Everything";
  return plan.starterAccess === "experiences" ? "Starter · The Experiences" : "Starter · The Rizz Room";
}
function ExperienceEditor({ user, experienceType }: { user: User; experienceType?: ExperienceType }) {
  const { id } = useParams();
  const [loading, setLoading] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    Promise.all([
      fetchSubscription(user.uid),
      fetchSubscriptionUsage(user.uid),
      id ? fetchOwnedProposal(user.uid, id) : Promise.resolve(null),
    ]).then(([subscription, usage, proposal]) => {
      if (!active) return;
      const hasPaidAccess = hasExperiencesAccess(subscription);
      if (id && !proposal) {
        setError("We couldn’t find that experience in your account.");
        return;
      }
      const category = proposal?.experienceType || experienceType || "romance";
      const existingFreeUse = id && usage.experienceProposalIds[category] === id;
      const unusedFreeCategory = !id && !usage.usedExperienceTypes.includes(category);
      setAllowed(!!hasPaidAccess || (!isSubscriptionActive(subscription)
        && (!!existingFreeUse || !!unusedFreeCategory)));
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not check your plan access.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [user.uid, id, experienceType]);
  if (loading) return <div className="full-loading"><LoaderCircle className="spin" /> Checking your access…</div>;
  if (error || !allowed) return <main className="subscription-gate">
    <Heart size={28} />
    <h1>{error ? "We couldn’t open this experience." : "Choose your next moment."}</h1>
    <p>{error || "Your free use for this experience category has been used, or your current plan doesn’t include The Experiences. Explore the plans to keep creating."}</p>
    <div><Link className="button-primary" to="/plans">View plans <ArrowRight size={16} /></Link><Link className="subscription-gate-back" to="/dashboard">Back to your studio</Link></div>
  </main>;
  return <Wizard userId={user.uid} userName={user.displayName || ""} experienceType={experienceType} />;
}
function DashboardShell({ user, active, children, pageClass = "" }: { user: User; active: string; children: React.ReactNode; pageClass?: string }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const sidebarTouchStart = useRef<{ x: number; y: number } | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [subscriptionLoading, setSubscriptionLoading] = useState(true);
  const [subscriptionError, setSubscriptionError] = useState("");
  useEffect(() => {
    let active = true;
    fetchSubscription(user.uid).then((value) => {
      if (active) setSubscription(value);
    }).catch((reason: unknown) => {
      if (active) setSubscriptionError(reason instanceof Error ? reason.message : "Could not load plan status.");
    }).finally(() => {
      if (active) setSubscriptionLoading(false);
    });
    return () => { active = false; };
  }, [user.uid]);
  useEffect(() => {
    if (!mobileOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [mobileOpen]);
  const links = [
    { label: "Overview", to: "/dashboard", icon: <LayoutDashboard size={17} /> },
    { label: "My experiences", to: "/proposals", icon: <Heart size={17} /> },
    { label: "Proposal", to: "/proposals/new", icon: <Heart size={17} /> },
    { label: "Apologies", to: "/apologies", icon: <MessageCircleHeart size={17} /> },
    { label: "Birthdays", to: "/birthdays", icon: <Cake size={17} /> },
    { label: "Breakup", to: "/breakup", icon: <ArrowRight size={17} /> },
    { label: "Pick up lines", to: "/pickup-lines", icon: <Quote size={17} /> },
    { label: "Pages", to: "/pages", icon: <FilePlus2 size={17} /> },
    { label: "Surprise Stand", to: "/surprise-stand", icon: <Store size={17} /> },
    { label: "Analytics", to: "/analytics", icon: <ChartNoAxesColumn size={17} /> },
    { label: "Account settings", to: "/settings", icon: <Settings size={17} /> },
  ];
  const navLink = (link: typeof links[number]) => <Link key={link.label} to={link.to} title={link.label} aria-label={link.label} onClick={() => setMobileOpen(false)} className={`${active === link.label ? "active" : ""} ${link.label === "Proposal" ? "create-nav" : ""}`}>{link.icon}{link.label}</Link>;
  const onSidebarTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    const touch = event.changedTouches[0];
    sidebarTouchStart.current = { x: touch.clientX, y: touch.clientY };
  };
  const onSidebarTouchEnd = (event: React.TouchEvent<HTMLElement>) => {
    const start = sidebarTouchStart.current;
    sidebarTouchStart.current = null;
    if (!start) return;
    const touch = event.changedTouches[0];
    if (start.x - touch.clientX > 60 && Math.abs(start.y - touch.clientY) < Math.abs(start.x - touch.clientX)) {
      setMobileOpen(false);
    }
  };
  return <div className={`dashboard-layout${pageClass ? ` ${pageClass}` : ""}${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>{mobileOpen && <button className="dashboard-backdrop" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />}<aside className={`dashboard-sidebar ${mobileOpen ? "open" : ""}`} aria-label="Dashboard navigation" onTouchStart={onSidebarTouchStart} onTouchEnd={onSidebarTouchEnd}><Link to="/" className="brand dash-brand" aria-label="Just us home"><BrandLogo /></Link><button type="button" className="sidebar-collapse-toggle" onClick={() => {
    if (window.matchMedia("(max-width: 760px)").matches) setMobileOpen(false);
    else setSidebarCollapsed((value) => !value);
  }} aria-label={mobileOpen ? "Close navigation" : sidebarCollapsed ? "Expand navigation" : "Collapse navigation"} title={mobileOpen ? "Close navigation" : sidebarCollapsed ? "Expand navigation" : "Collapse navigation"}>{mobileOpen ? <X size={17} /> : sidebarCollapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}</button><nav>{links.slice(0, 9).map(navLink)}<span className="sidebar-label nav-section-label">MANAGE</span>{links.slice(9).map(navLink)}</nav><div className="dashboard-plan-note">{subscriptionLoading ? <p>Checking your plan…</p> : subscriptionError ? <p role="alert">{subscriptionError}</p> : subscription && isSubscriptionActive(subscription) ? <p><strong>{subscriptionName(subscription)}</strong><br />Access due {activePlan(subscription)!.expiresAt.toDate().toLocaleDateString()}</p> : <p>Free access includes one use of each experience type and one Rizz Room generation.</p>}<Link to="/plans">{subscription && isSubscriptionActive(subscription) ? "Plan details" : "Explore plans"} <ArrowRight size={13} /></Link></div><div className="sidebar-bottom"><Link to="/settings" className="user-badge"><span>{user.displayName?.[0]?.toUpperCase() || user.email?.[0]?.toUpperCase() || "J"}</span><div><strong>{user.displayName || "Your account"}</strong><small>{user.email}</small></div><ChevronDown size={15} /></Link><button className="sign-out" onClick={() => void logout()}><LogOut size={15} /> Sign out</button></div></aside><button className="mobile-menu" onClick={() => setMobileOpen((value) => !value)} aria-label={mobileOpen ? "Close menu" : "Open menu"} aria-expanded={mobileOpen}>{mobileOpen ? <X size={20} /> : <Menu size={20} />}</button>{children}</div>;
}
function PickupLinesPage({ user }: { user: User }) {
  return <DashboardShell user={user} active="Pick up lines"><PickupLines userId={user.uid} /></DashboardShell>;
}
function AnalyticsPage({ user }: { user: User }) {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [data, setData] = useState<Record<string, { totalViews?: number; uniqueViews?: number; yesResponses?: number; totalResponses?: number; responsesByType?: Record<string, number> }>>({});
  const [error, setError] = useState("");
  const [accessMessage, setAccessMessage] = useState("");
  useEffect(() => {
    fetchProposals(user.uid).then(async (items) => {
      setProposals(items);
      const [subscription, freeUsage] = await Promise.all([
        fetchSubscription(user.uid),
        fetchSubscriptionUsage(user.uid),
      ]);
      const readable = items.filter((proposal) => hasExperiencesAccess(subscription)
        || (!isSubscriptionActive(subscription)
          && freeUsage.experienceProposalIds[proposal.experienceType || "romance"] === proposal.id));
      if (!readable.length && items.length) {
        setAccessMessage("Experience analytics require an active Experiences plan, or the free experience created in that category.");
      }
      const entries = await Promise.all(readable.map(async (proposal) => [proposal.id, await fetchAnalytics(proposal.id)] as const));
      setData(Object.fromEntries(entries));
    }).catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load analytics."));
  }, [user.uid]);
  const totals = Object.values(data).reduce((sum, value) => ({ views: sum.views + Number(value.totalViews || 0), responses: sum.responses + Number(value.totalResponses ?? value.yesResponses ?? 0) }), { views: 0, responses: 0 });
  return <DashboardShell user={user} active="Analytics"><div className="dashboard-main"><div className="dashboard-title-row"><div><h1>Your moments, in numbers.</h1></div></div>{error && <div className="inline-error">{error}</div>}{accessMessage && <div className="notice-bar">{accessMessage} <Link to="/plans">View plans</Link></div>}<div className="stats-grid analytics-stats"><Stat icon={<Eye size={17} />} label="Visits" value={totals.views} /><Stat icon={<MessageCircleHeart size={17} />} label="Responses" value={totals.responses} /><Stat icon={<ChartNoAxesColumn size={17} />} label="Published" value={proposals.filter((item) => item.status === "published").length} /></div><div className="analytics-table"><div className="analytics-row analytics-head"><span>EXPERIENCE</span><span>VISITS</span><span>RESPONSES</span><span>RATE</span></div>{proposals.length ? proposals.map((proposal) => { const metrics = data[proposal.id] || {}; const views = Number(metrics.totalViews || 0); const responses = Number(metrics.totalResponses ?? metrics.yesResponses ?? 0); const responseLabels: Record<string, string> = { "hear-you": "I hear you", "need-time": "Needs time", talk: "Wants to talk", acknowledge: "Read", "no-contact": "No contact" }; const responseSummary = Object.entries(metrics.responsesByType || {}).filter(([, count]) => count > 0).map(([type, count]) => `${responseLabels[type] || type}: ${count}`).join(" · "); return <div className="analytics-row" key={proposal.id}><span><strong>{proposal.title || "Untitled experience"}</strong><small>{proposal.status === "published" ? "Published" : "Draft"}{responseSummary ? ` · ${responseSummary}` : ""}</small></span><span>{views}</span><span>{responses}</span><span>{views ? `${((responses / views) * 100).toFixed(1)}%` : "—"}</span></div>; }) : <p className="analytics-empty">Create an experience to see its results.</p>}</div></div></DashboardShell>;
}
function SettingsPage({ user }: { user: User }) {
  const [name, setName] = useState(user.displayName || "");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [loadingSubscription, setLoadingSubscription] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const showAdminLink = user.email?.toLocaleLowerCase("en") === "fotsiemmanuel397@gmail.com";
  useEffect(() => {
    let active = true;
    fetchUserPhoneNumber(user.uid)
      .then((phone) => { if (active) setPhoneNumber(phone); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Could not load your account details."); })
      .finally(() => { if (active) setLoadingProfile(false); });
    return () => { active = false; };
  }, [user.uid]);
  useEffect(() => {
    let active = true;
    fetchSubscription(user.uid).then((value) => {
      if (active) setSubscription(value);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not load your subscription details.");
    }).finally(() => {
      if (active) setLoadingSubscription(false);
    });
    return () => { active = false; };
  }, [user.uid]);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!auth?.currentUser) return;
    const phone = phoneNumber.trim();
    if (phone && (!/^\+?[0-9\s().-]{7,20}$/.test(phone) || phone.replace(/\D/g, "").length < 7 || phone.replace(/\D/g, "").length > 15)) {
      setError("Enter a valid phone number, including your country code.");
      return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      await updateProfile(auth.currentUser, { displayName: name.trim() });
      await saveUserProfile(user, name.trim(), phone);
      setNotice("Your account details are up to date.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save your settings."); }
    finally { setBusy(false); }
  };
  const resendVerification = async () => {
    setVerificationBusy(true); setError(""); setNotice("");
    try {
      await sendEmailVerification(user);
      setNotice(`Verification email sent to ${user.email}. Check your inbox and spam folder, then open the link to verify your email.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send the verification email. Please try again.");
    } finally {
      setVerificationBusy(false);
    }
  };
  const currentPlans = subscription ? activePlans(subscription) || [] : [];
  const currentPlan = currentPlans[0] || null;
  const hasQueuedPlan = subscription?.queuedPlan
    && subscription.queuedPlan.expiresAt.toMillis() > Date.now()
    && subscription.queuedPlan.startsAt.toMillis() > Date.now();
  return <DashboardShell user={user} active="Account settings" pageClass="account-settings-layout"><div className="dashboard-main"><div className="dashboard-title-row"><div><h1 className="account-settings-title">Account settings</h1></div></div><div className="account-settings-grid">
    <section className="subscription-settings-card">
      <div className="subscription-plan-copy">
        <p className="subscription-settings-label">YOUR PLAN</p>
        <h2>{loadingSubscription ? "Checking your subscription…" : currentPlan ? subscriptionName(subscription!) : "Free access"}</h2>
        {currentPlan && <div className="subscription-plan-dates">
          {currentPlans.map((plan, index) => <div key={`${plan.plan}-${plan.starterAccess}-${index}`}>
            <span>{plan.plan === "starter" ? `Starter · ${plan.starterAccess === "experiences" ? "Experiences" : "Rizz Room"}` : plan.plan === "plus" ? "Plus" : "Pro"}</span>
            <strong>Due {plan.expiresAt.toDate().toLocaleDateString()}</strong>
          </div>)}
        </div>}
        {!loadingSubscription && subscription && !currentPlan && <p className="subscription-plan-expired">Previous plan expired {subscription.expiresAt.toDate().toLocaleDateString()}</p>}
        {hasQueuedPlan && subscription?.queuedPlan && <p className="subscription-plan-queued">Next: {queuedPlanName(subscription)} · starts {subscription.queuedPlan.startsAt.toDate().toLocaleDateString()} · due {subscription.queuedPlan.expiresAt.toDate().toLocaleDateString()}</p>}
        {!loadingSubscription && !currentPlan && <p className="subscription-plan-free">One free use per experience category and one Rizz Room generation are available before subscribing.</p>}
        {currentPlan && <p className="subscription-plan-renewal">One-time payment <span>·</span> does not automatically renew</p>}
      </div>
      <Link className="button-primary" to="/plans">{currentPlan ? "View plans" : "Explore packages"} <ArrowRight size={15} /></Link>
    </section>
    <form className="settings-card" onSubmit={save}><label>Your name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={70} required /></label><label>Email address<input value={user.email || ""} disabled /></label>{!user.emailVerified && <div className="verification-action"><p>Your email address is not verified yet.</p><button type="button" className="button-secondary" onClick={() => void resendVerification()} disabled={verificationBusy}>{verificationBusy && <LoaderCircle size={15} className="spin" />} Resend verification email</button></div>}<label>Phone number (optional)<input type="tel" autoComplete="tel" inputMode="tel" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} placeholder="+1 555 123 4567" maxLength={20} /></label>{notice && <p className="form-success">{notice}</p>}{error && <p className="form-error">{error}</p>}<button className="button-primary" disabled={busy || loadingProfile}>{(busy || loadingProfile) && <LoaderCircle size={15} className="spin" />} Save changes</button>{showAdminLink && <Link className="admin-settings-link" to="/admin"><LockKeyhole size={16} /> Open admin portal <ArrowRight size={15} /></Link>}</form>
  </div></div></DashboardShell>;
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
    let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const hadRobots = Boolean(robots);
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.appendChild(robots);
    }
    const previousRobots = robots.content;
    robots.content = "noindex,nofollow,noarchive";
    return () => {
      active = false;
      if (robots) {
        if (hadRobots) robots.content = previousRobots;
        else robots.remove();
      }
    };
  }, [slug]);
  useEffect(() => {
    if (proposal?.experienceType !== "page") return;
    const keepPageOpen = () => window.history.pushState({ pageStay: true }, "", window.location.href);
    window.history.pushState({ pageStay: true }, "", window.location.href);
    window.addEventListener("popstate", keepPageOpen);
    return () => window.removeEventListener("popstate", keepPageOpen);
  }, [proposal?.experienceType, slug]);
  if (loading) return <div className="full-loading"><BrandLogo /><LoaderCircle className="spin" /> Opening your moment…</div>;
  if (!proposal || error) return <div className="unavailable-page"><Heart size={24} /><h1>This moment isn’t here.</h1><p>The link may be private now, or it may have changed. Check with the person who shared it with you.</p><Link to="/" className="button-quiet">Back to Just us <ArrowRight size={16} /></Link></div>;
  return <ProposalExperience proposal={proposal} />;
}
function NotFound() { return <div className="unavailable-page"><Heart size={24} /><h1>That page isn’t here.</h1><Link to="/" className="button-primary">Go home <ArrowRight size={16} /></Link></div>; }

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Bell,
  BriefcaseBusiness,
  Building2,
  Check,
  ChevronRight,
  CircleHelp,
  Clipboard,
  History,
  Layers3,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  Search,
  Send,
  Settings,
  SlidersHorizontal,
  Target,
  TrendingUp,
  Users,
  X,
  Zap,
} from "lucide-react";
import {
  CompanyInfo,
  CompanyResearch,
  ContactInfo,
  OutreachEmail,
  PipelineResult,
  PipelineRunDetails,
  PipelineRunSummary,
  getPipelineRun,
  getPipelineRuns,
} from "@/lib/backendService";
import { PipelineExecutionPanel } from "@/components/PipelineExecutionPanel";
import { useAuth } from "@/lib/auth";

type Icon = typeof LayoutDashboard;

type View = "dashboard" | "accounts" | "signals" | "campaigns" | "history" | "settings";

const navigation: { id: View; label: string; icon: Icon }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "accounts", label: "Target accounts", icon: Target },
  { id: "signals", label: "Research signals", icon: Activity },
  { id: "campaigns", label: "Outreach campaigns", icon: Send },
  { id: "history", label: "Run history", icon: History },
];

export function ScoutXDashboard() {
  const { user, signOut } = useAuth();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [activeNav, setActiveNav] = useState<View>("dashboard");
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [result, setResult] = useState<PipelineResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [selectedCompany, setSelectedCompany] = useState<CompanyInfo | null>(null);
  const [pipelineRuns, setPipelineRuns] = useState<PipelineRunSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyDetail, setHistoryDetail] = useState<PipelineRunDetails | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [selectedRunLoading, setSelectedRunLoading] = useState(false);
  const userName = String(user?.user_metadata?.full_name || user?.email?.split("@")[0] || "SCOUT-X member");
  const userInitials = userName.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "U";

  const refreshHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      setPipelineRuns(await getPipelineRuns());
      setHistoryError(null);
    } catch (requestError) {
      setHistoryError(requestError instanceof Error ? requestError.message : "Unable to load pipeline history.");
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  const contactsByCompany = useMemo(() => indexByCompany(result?.contacts ?? [], "company_name"), [result]);
  const researchByCompany = useMemo(() => indexByCompany(result?.research ?? [], "company_name"), [result]);

  function handlePipelineComplete(nextResult: PipelineResult) {
    setResult(nextResult);
    setHistoryDetail(null);
    setSelectedRunId(null);
    setSelectedCompany(nextResult.companies[0] ?? null);
    void refreshHistory();
  }

  async function openHistoryRun(runId: number) {
    setSelectedRunId(runId);
    setHistoryDetail(null);
    setHistoryError(null);
    setSelectedRunLoading(true);
    try {
      const details = await getPipelineRun(runId);
      setHistoryDetail(details);
      setResult(details);
      setSelectedCompany(details.companies[0] ?? null);
    } catch (requestError) {
      setHistoryError(requestError instanceof Error ? requestError.message : "Unable to load this pipeline run.");
    } finally {
      setSelectedRunLoading(false);
    }
  }

  async function copyEmail(email: OutreachEmail) {
    const content = `Subject: ${email.subject_line}\n\n${email.email_body}`;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedEmail(email.company_name);
      window.setTimeout(() => setCopiedEmail(null), 1800);
    } catch {
      const message = "Clipboard access is unavailable. Select the email text and copy it manually.";
      setError(message);
      setHistoryError(message);
    }
  }

  function changeView(view: View) {
    setActiveNav(view);
    setSidebarOpen(false);
  }

  async function handleSignOut() {
    setAccountMenuOpen(false);
    try {
      await signOut();
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : "Unable to sign out. Please try again.");
    }
  }

  const activeLabel = navigation.find((item) => item.id === activeNav)?.label ?? "Settings";

  return (
    <div className="app-shell">
      <aside className={`sidebar ${isSidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand-row">
          <div className="brand-mark">S</div>
          <span className="brand-name">SCOUT-X<span>.</span></span>
          <button className="icon-button mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Close navigation"><X size={18} /></button>
        </div>
        <div className="workspace-switcher"><span className="workspace-dot" /> My workspace</div>
        <nav className="main-nav" aria-label="Main navigation">
          <p className="nav-caption">Workspace</p>
          {navigation.map(({ id, label, icon: NavIcon }) => (
            <button key={id} className={`nav-item ${activeNav === id ? "nav-active" : ""}`} onClick={() => changeView(id)}>
              <NavIcon size={17} strokeWidth={1.8} /><span>{label}</span>{id === "accounts" && result && <small>{result.companies.length}</small>}{id === "signals" && result && <small>{result.research.length}</small>}{id === "history" && pipelineRuns.length > 0 && <small>{pipelineRuns.length}</small>}
            </button>
          ))}
          <p className="nav-caption nav-caption-lower">Manage</p>
          <button className={`nav-item ${activeNav === "settings" ? "nav-active" : ""}`} onClick={() => changeView("settings")}><Settings size={17} strokeWidth={1.8} /><span>Settings</span></button>
        </nav>
        <div className="sidebar-bottom">
          <div className="usage-label"><span>Monthly enrichment</span><strong>68%</strong></div>
          <div className="usage-track"><span /></div>
          <p className="usage-copy">6,820 of 10,000 credits used</p>
          <div className="user-row"><div className="avatar avatar-dark">{userInitials}</div><div><strong>{userName}</strong><span>Signed in</span></div></div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <button className="icon-button menu-trigger" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={20} /></button>
          <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{activeLabel}</strong></div>
          <div className="topbar-actions"><button className="icon-button" aria-label="Search"><Search size={18} /></button><button className="icon-button notification-button" aria-label="Notifications"><Bell size={18} /><i /></button><div className="account-menu-wrap"><button className="avatar avatar-green account-avatar" aria-label="Account menu" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen((open) => !open)}>{userInitials}</button>{accountMenuOpen && <div className="account-menu"><span className="account-email">{user?.email}</span><button onClick={() => void handleSignOut()}><LogOut size={15} /> Sign out</button></div>}</div></div>
        </header>

        <div className="dashboard-wrap">
          {activeNav !== "dashboard" && <ViewHeader activeNav={activeNav} result={result} />}
          {activeNav === "history" ? <HistoryView runs={pipelineRuns} loading={historyLoading} error={historyError} onRefresh={refreshHistory} selectedRunId={selectedRunId} selectedRunLoading={selectedRunLoading} detail={historyDetail} onSelectRun={openHistoryRun} contactsByCompany={contactsByCompany} selectedCompany={selectedCompany} setSelectedCompany={setSelectedCompany} copiedEmail={copiedEmail} copyEmail={copyEmail} /> : activeNav === "settings" ? <SettingsView apiUrl={process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"} /> : activeNav === "accounts" ? <AccountsView companies={result?.companies ?? []} contactsByCompany={contactsByCompany} selectedCompany={selectedCompany} setSelectedCompany={setSelectedCompany} /> : activeNav === "signals" ? <SignalsView research={result?.research ?? []} /> : activeNav === "campaigns" ? <CampaignsView emails={result?.emails ?? []} copiedEmail={copiedEmail} copyEmail={copyEmail} /> : <>
          <section className="welcome-row"><div><p className="eyebrow">Your workspace</p><h1>Welcome, {userName}<span>.</span></h1><p className="welcome-copy">Here is what is moving across your go-to-market universe.</p></div><button className="outline-button"><CircleHelp size={16} /> Help center</button></section>

          <PipelineExecutionPanel onComplete={handlePipelineComplete} />

          {error && <div className="search-error"><X size={15} /> {error}</div>}
          {result && !error && <div className="search-success"><Check size={15} /> Discovery complete. {result.companies.length} accounts matched your criteria.</div>}

          <section className="metric-grid">
            <Metric icon={Building2} label="Accounts discovered" value={String(result?.companies.length ?? 0)} change={result ? "Live" : "—"} detail="from pipeline" />
            <Metric icon={Activity} label="Active research triggers" value={String(result?.research.length ?? 0).padStart(2, "0")} change={result ? "Live" : "—"} detail="from research" />
            <Metric icon={Send} label="Emails generated" value={String(result?.emails.length ?? 0)} change={result ? "Live" : "—"} detail="from pipeline" />
            <Metric icon={BarChart3} label="Contacts found" value={String(result?.contacts.length ?? 0)} change={result ? "Live" : "—"} detail="decision makers" />
          </section>

          <div className="content-grid">
            <section className="section-block accounts-block"><div className="section-heading"><div><p className="eyebrow">Your pipeline</p><h2>Top target accounts</h2></div><button className="text-button" onClick={() => changeView("accounts")}>View all accounts <ArrowUpRight size={15} /></button></div><div className="company-grid">{(result?.companies ?? []).slice(0, 4).map((company) => <CompanyCard key={company.name} company={company} contact={contactsByCompany[company.name]?.[0]} research={researchByCompany[company.name]?.[0]} selected={selectedCompany?.name === company.name} onSelect={() => setSelectedCompany(company)} />)}{!result && <EmptyState text="Run discovery to populate your target accounts." />}</div></section>
            <SignalsView research={(result?.research ?? []).slice(0, 4)} compact />
          </div>

          <CampaignsView emails={(result?.emails ?? []).slice(0, 1)} copiedEmail={copiedEmail} copyEmail={copyEmail} compact />
          <footer className="footer"><span>SCOUT-X GTM Intelligence</span><span>Data refreshed 2 min ago <span className="live-dot" /></span></footer>
          </>}
        </div>
      </main>
    </div>
  );
}

function Metric({ icon: MetricIcon, label, value, change, detail }: { icon: Icon; label: string; value: string; change: string; detail: string }) {
  return <div className="metric-card"><div className="metric-icon"><MetricIcon size={18} /></div><div className="metric-label">{label}</div><div className="metric-value">{value}</div><div className="metric-change"><TrendingUp size={13} /> {change} <span>{detail}</span></div></div>;
}

function CompanyCard({ company, contact, research, selected, onSelect }: { company: CompanyInfo; contact?: ContactInfo; research?: CompanyResearch; selected: boolean; onSelect: () => void }) {
  const initials = company.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2);
  const trigger = research?.triggers[0] ?? "No trigger recorded";
  return <button className={`company-card ${selected ? "company-selected" : ""}`} onClick={onSelect}><div className="company-card-head"><div className="company-brand"><div className="company-logo" style={{ background: colorFor(company.name) }}>{initials}</div><div><strong>{company.name}</strong><span>{company.website}</span></div></div><span className="score-ring">{contact ? "ICP" : "—"}</span></div><div className="company-category"><BriefcaseBusiness size={13} /> {company.description}</div><div className="company-details"><span><Users size={13} /> {company.size ?? "Size n/a"}</span><span><Zap size={13} /> {trigger}</span></div><div className="company-card-footer"><div className="contact-mini"><div className="avatar avatar-tan">{contact ? contact.full_name.split(" ").map((part) => part[0]).join("") : "—"}</div><span><strong>{contact?.full_name ?? "No contact found"}</strong><small>{contact?.title ?? "Awaiting enrichment"}</small></span></div><Network size={15} className="linkedin-icon" /></div></button>;
}

function indexByCompany<T extends { [key: string]: unknown }>(items: T[], key: string) {
  return items.reduce<Record<string, T[]>>((groups, item) => {
    const company = String(item[key] ?? "");
    if (company) groups[company] = [...(groups[company] ?? []), item];
    return groups;
  }, {});
}

function colorFor(value: string) {
  const colors = ["#315c9a", "#d06d4c", "#b78330", "#31594b", "#7558a6"];
  return colors[value.length % colors.length];
}

function ViewHeader({ activeNav, result }: { activeNav: View; result: PipelineResult | null }) {
  const titles: Record<View, [string, string]> = {
    dashboard: ["Dashboard", "Your GTM intelligence at a glance."],
    accounts: ["Target accounts", "Every account discovered by your latest pipeline run."],
    signals: ["Research signals", "Recent triggers and context from your target market."],
    campaigns: ["Outreach campaigns", "Review and copy personalized drafts generated for your contacts."],
    history: ["Run history", "Open a past search to review its accounts, contacts, signals, and email drafts."],
    settings: ["Settings", "Manage the connection between SCOUT-X and your workspace."],
  };
  const eyebrow = activeNav === "history" ? "Saved discovery results" : result ? `${result.companies.length} accounts in current run` : "No pipeline run yet";
  return <section className="welcome-row page-view-header"><div><p className="eyebrow">{eyebrow}</p><h1>{titles[activeNav][0]}<span>.</span></h1><p className="welcome-copy">{titles[activeNav][1]}</p></div></section>;
}

function HistoryView({
  runs,
  loading,
  error,
  onRefresh,
  selectedRunId,
  selectedRunLoading,
  detail,
  onSelectRun,
  contactsByCompany,
  selectedCompany,
  setSelectedCompany,
  copiedEmail,
  copyEmail,
}: {
  runs: PipelineRunSummary[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  selectedRunId: number | null;
  selectedRunLoading: boolean;
  detail: PipelineRunDetails | null;
  onSelectRun: (runId: number) => void;
  contactsByCompany: Record<string, ContactInfo[]>;
  selectedCompany: CompanyInfo | null;
  setSelectedCompany: (company: CompanyInfo) => void;
  copiedEmail: string | null;
  copyEmail: (email: OutreachEmail) => void;
}) {
  return <div className="history-layout">
    <section className="history-list-panel">
      <div className="section-heading"><div><p className="eyebrow">Saved searches</p><h2>Pipeline runs</h2></div><button className="icon-button" aria-label="Refresh run history" onClick={onRefresh}><History size={16} /></button></div>
      {error && <div className="search-error"><X size={15} /> {error}</div>}
      {loading && <p className="history-message">Loading saved runs…</p>}
      {!loading && !runs.length && <EmptyState text="No saved runs yet. Run discovery to add the first one." />}
      <div className="history-run-list">{runs.map((run) => <button key={run.id} className={`history-run-item ${selectedRunId === run.id ? "history-run-selected" : ""}`} onClick={() => onSelectRun(run.id)}>
        <span className="history-run-date">{new Date(run.created_at).toLocaleString()}</span>
        <strong>{run.criteria}</strong>
        <span className="history-run-open">Open run <ChevronRight size={14} /></span>
      </button>)}</div>
    </section>
    <section className="history-detail-panel">
      {!selectedRunId && <EmptyState text="Choose a saved run to view its results." />}
      {selectedRunId && selectedRunLoading && <p className="history-message">Loading run details…</p>}
      {detail && !selectedRunLoading && <>
        <div className="history-detail-heading"><p className="eyebrow">Saved {new Date(detail.created_at).toLocaleString()}</p><h2>{detail.criteria}</h2><p>{detail.companies.length} accounts · {detail.contacts.length} contacts · {detail.research.length} research reports · {detail.emails.length} email drafts</p></div>
        <AccountsView companies={detail.companies} contactsByCompany={contactsByCompany} selectedCompany={selectedCompany} setSelectedCompany={setSelectedCompany} />
        <section className="section-block full-view-block history-contacts"><div className="section-heading"><div><p className="eyebrow">Decision makers</p><h2>{detail.contacts.length} contacts</h2></div></div>
          {detail.contacts.length ? <div className="history-contact-list">{detail.contacts.map((contact, index) => <div className="history-contact-row" key={`${contact.company_name}-${contact.full_name}-${index}`}><div className="avatar avatar-tan">{contact.full_name.split(" ").map((part) => part[0]).join("")}</div><div><strong>{contact.full_name}</strong><span>{contact.title} · {contact.company_name}</span>{contact.background_context && <small>{contact.background_context}</small>}</div></div>)}</div> : <EmptyState text="No contacts were saved for this run." />}
        </section>
        <SignalsView research={detail.research} />
        <CampaignsView emails={detail.emails} copiedEmail={copiedEmail} copyEmail={copyEmail} />
      </>}
    </section>
  </div>;
}

function AccountsView({ companies, contactsByCompany, selectedCompany, setSelectedCompany }: { companies: CompanyInfo[]; contactsByCompany: Record<string, ContactInfo[]>; selectedCompany: CompanyInfo | null; setSelectedCompany: (company: CompanyInfo) => void }) {
  return <section className="section-block full-view-block"><div className="section-heading"><div><p className="eyebrow">Live pipeline data</p><h2>{companies.length} target accounts</h2></div><button className="outline-button"><SlidersHorizontal size={15} /> Filter accounts</button></div><div className="company-grid">{companies.map((company) => <CompanyCard key={company.name} company={company} contact={contactsByCompany[company.name]?.[0]} selected={selectedCompany?.name === company.name} onSelect={() => setSelectedCompany(company)} />)}{!companies.length && <EmptyState text="Run discovery from the Dashboard to find target accounts." />}</div></section>;
}

function SignalsView({ research, compact = false }: { research: CompanyResearch[]; compact?: boolean }) {
  return <section className={`section-block signals-block ${compact ? "signals-compact" : "full-view-block"}`}><div className="section-heading"><div><p className="eyebrow">Live intelligence</p><h2>Research signals <span className="live-dot" /></h2></div>{!compact && <button className="icon-button" aria-label="Signal settings"><SlidersHorizontal size={17} /></button>}</div><div className="signal-list">{research.map((item, index) => <div className="signal-row" key={`${item.company_name}-${index}`}><div className={`signal-icon signal-${["green", "blue", "amber", "purple"][index % 4]}`}><Activity size={16} /></div><div className="signal-copy"><p><strong>{item.company_name}</strong> {item.triggers.join(" · ")}</p><span>{item.summary}</span></div></div>)}{!research.length && <EmptyState text="Research signals will appear after a discovery run." />}</div>{compact && <button className="view-feed">Open signal feed <ChevronRight size={15} /></button>}</section>;
}

function CampaignsView({ emails, copiedEmail, copyEmail, compact = false }: { emails: OutreachEmail[]; copiedEmail: string | null; copyEmail: (email: OutreachEmail) => void; compact?: boolean }) {
  const visibleEmails = compact ? emails.slice(0, 1) : emails;
  return <section className={`outreach-section ${compact ? "" : "full-view-block"}`}><div className="section-heading"><div><p className="eyebrow">Ready to personalize</p><h2>Generated outreach</h2></div>{compact && <span className="text-button">{emails.length} drafts ready <ArrowUpRight size={15} /></span>}</div><div className="outreach-grid">{visibleEmails.map((item) => <div className="email-card" key={`${item.company_name}-${item.recipient_name}`}><div className="email-card-top"><div className="recipient"><div className="avatar avatar-purple">{item.recipient_name.split(" ").map((part) => part[0]).join("")}</div><div><strong>{item.recipient_name}</strong><span>{item.recipient_title} · {item.company_name}</span></div></div><span className="status-pill"><span /> Draft ready</span></div><div className="email-meta"><span>Subject</span><strong>{item.subject_line}</strong></div><p className="email-preview">{item.email_body}</p><div className="email-actions"><button className="secondary-button" onClick={() => copyEmail(item)}>{copiedEmail === item.company_name ? <Check size={15} /> : <Clipboard size={15} />} {copiedEmail === item.company_name ? "Copied" : "Copy email"}</button><button className="primary-button small-button"><Send size={15} /> Review & send</button></div></div>)}{!visibleEmails.length && <EmptyState text="Generated outreach will appear after the pipeline finds contacts." />}</div></section>;
}

function SettingsView({ apiUrl }: { apiUrl: string }) {
  return <section className="settings-view"><div className="settings-card"><div className="mini-icon"><Network size={17} /></div><div><h2>Backend connection</h2><p>SCOUT-X sends discovery requests to the configured FastAPI service.</p></div><span className="status-pill"><span /> Configured</span></div><div className="settings-field"><label htmlFor="api-url">API base URL</label><input id="api-url" value={apiUrl} readOnly /></div><p className="settings-note">Set <code>NEXT_PUBLIC_API_URL</code> in the frontend environment to change this URL.</p></section>;
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-state"><Layers3 size={18} /><span>{text}</span></div>;
}

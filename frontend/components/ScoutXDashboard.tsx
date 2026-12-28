"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Building2,
  Check,
  ChevronRight,
  CircleAlert,
  Compass,
  Copy,
  ExternalLink,
  History,
  Inbox,
  Lightbulb,
  LogOut,
  Mail,
  MapPin,
  PenLine,
  RefreshCw,
  Search,
  Settings,
  Users,
  X,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  CompanyInfo,
  CompanyResearch,
  ContactInfo,
  OutreachEmail,
  PipelineResult,
  PipelineRunDetails,
  PipelineRunSummary,
  SourceRef,
  getPipelineRun,
  getPipelineRuns,
} from "@/lib/backendService";
import { BrandLockup } from "@/components/BrandMark";
import { PipelineExecutionPanel } from "@/components/PipelineExecutionPanel";
import { useAuth } from "@/lib/auth";

type View = "home" | "accounts" | "signals" | "drafts" | "history" | "settings";
type DraftText = { subject: string; body: string };

const navigation: { id: View; label: string; icon: LucideIcon }[] = [
  { id: "home", label: "Home", icon: Compass },
  { id: "accounts", label: "Accounts", icon: Building2 },
  { id: "signals", label: "Signals", icon: Zap },
  { id: "drafts", label: "Drafts", icon: PenLine },
  { id: "history", label: "History", icon: History },
  { id: "settings", label: "Settings", icon: Settings },
];

const viewCopy: Record<Exclude<View, "home">, { title: string; subtitle: string }> = {
  accounts: {
    title: "Your accounts",
    subtitle: "Companies from your latest search. Tap one to see who to talk to and what’s new with them.",
  },
  signals: {
    title: "What’s new out there",
    subtitle: "Recent news and changes that could make now a good time to reach out.",
  },
  drafts: {
    title: "Your email drafts",
    subtitle: "Make each one sound like you, then copy it into your email app when you’re happy.",
  },
  history: {
    title: "Past searches",
    subtitle: "Everything you’ve scouted before, saved and ready to reopen.",
  },
  settings: {
    title: "Settings",
    subtitle: "Your account and how SCOUT-X connects to its research service.",
  },
};

export function ScoutXDashboard() {
  const { user, signOut } = useAuth();
  const [activeNav, setActiveNav] = useState<View>("home");
  const [result, setResult] = useState<PipelineResult | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editedDrafts, setEditedDrafts] = useState<Record<string, DraftText>>({});
  const [selectedCompanyName, setSelectedCompanyName] = useState<string | null>(null);
  const [pipelineRuns, setPipelineRuns] = useState<PipelineRunSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyDetail, setHistoryDetail] = useState<PipelineRunDetails | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [selectedRunLoading, setSelectedRunLoading] = useState(false);

  const userName = String(user?.user_metadata?.full_name || user?.email?.split("@")[0] || "there");
  const userInitials =
    userName.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "S";

  const refreshHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      setPipelineRuns(await getPipelineRuns());
      setHistoryError(null);
    } catch (requestError) {
      setHistoryError(
        requestError instanceof Error ? requestError.message : "We couldn’t load your past searches.",
      );
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  const contactsByCompany = useMemo(() => indexByCompany(result?.contacts ?? []), [result]);
  const researchByCompany = useMemo(() => indexByCompany(result?.research ?? []), [result]);
  const emailsByCompany = useMemo(() => indexByCompany(result?.emails ?? []), [result]);

  const selectedCompany =
    result?.companies.find((company) => normalize(company.name) === normalize(selectedCompanyName ?? "")) ??
    result?.companies[0] ??
    null;

  function handlePipelineComplete(nextResult: PipelineResult) {
    setResult(nextResult);
    setHistoryDetail(null);
    setSelectedRunId(null);
    setEditedDrafts({});
    setSelectedCompanyName(nextResult.companies[0]?.name ?? null);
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
      setEditedDrafts({});
      setSelectedCompanyName(details.companies[0]?.name ?? null);
    } catch (requestError) {
      setHistoryError(
        requestError instanceof Error ? requestError.message : "We couldn’t open that search.",
      );
    } finally {
      setSelectedRunLoading(false);
    }
  }

  function draftKey(email: OutreachEmail) {
    return `${normalize(email.company_name)}::${normalize(email.recipient_name)}`;
  }

  function getDraft(email: OutreachEmail): DraftText {
    return editedDrafts[draftKey(email)] ?? { subject: email.subject_line, body: email.email_body };
  }

  function updateDraft(email: OutreachEmail, patch: Partial<DraftText>) {
    const key = draftKey(email);
    setEditedDrafts((current) => ({
      ...current,
      [key]: { ...(current[key] ?? { subject: email.subject_line, body: email.email_body }), ...patch },
    }));
  }

  async function copyDraft(email: OutreachEmail) {
    const draft = getDraft(email);
    try {
      await navigator.clipboard.writeText(`Subject: ${draft.subject}\n\n${draft.body}`);
      setCopiedKey(draftKey(email));
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setBanner("Copying didn’t work in this browser. You can select the draft text and copy it by hand.");
    }
  }

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setBanner("Copying didn’t work in this browser. You can select the text and copy it by hand.");
    }
  }

  async function handleSignOut() {
    try {
      await signOut();
    } catch (signOutError) {
      setBanner(signOutError instanceof Error ? signOutError.message : "We couldn’t sign you out. Please try again.");
    }
  }

  function seeAccount(companyName: string) {
    setSelectedCompanyName(companyName);
    setActiveNav("accounts");
  }

  const navCounts: Partial<Record<View, number>> = {
    accounts: result?.companies.length,
    signals: result?.research.length,
    drafts: result?.emails.length,
    history: pipelineRuns.length || undefined,
  };

  const draftHandlers = { getDraft, updateDraft, copyDraft, copiedKey, draftKey };

  return (
    <div className="sx-shell">
      <aside className="sx-sidebar">
        <BrandLockup />
        <nav className="sx-nav" aria-label="Main navigation">
          {navigation.map(({ id, label, icon: NavIcon }) => (
            <button
              key={id}
              type="button"
              className={`sx-nav-item ${activeNav === id ? "sx-nav-active" : ""}`}
              aria-current={activeNav === id ? "page" : undefined}
              onClick={() => setActiveNav(id)}
            >
              <NavIcon size={21} aria-hidden="true" />
              <span>{label}</span>
              {navCounts[id] ? <small className="sx-nav-count">{navCounts[id]}</small> : null}
            </button>
          ))}
        </nav>
        <div className="sx-sidebar-tip">
          <Lightbulb size={20} aria-hidden="true" />
          <p>
            <strong>A little tip</strong>
            The more specific your brief — place, size, what’s changing — the better your matches.
          </p>
        </div>
        <div className="sx-user-card">
          <span className="sx-avatar" aria-hidden="true">{userInitials}</span>
          <span className="sx-user-meta">
            <strong>{userName}</strong>
            <small>{user?.email ?? "Signed in"}</small>
          </span>
          <button type="button" className="sx-icon-button" onClick={() => void handleSignOut()} aria-label="Sign out" title="Sign out">
            <LogOut size={19} aria-hidden="true" />
          </button>
        </div>
      </aside>

      <div className="sx-main-wrap">
        <header className="sx-mobile-topbar">
          <BrandLockup size={38} />
          <button type="button" className="sx-icon-button" onClick={() => void handleSignOut()} aria-label="Sign out">
            <LogOut size={20} aria-hidden="true" />
          </button>
        </header>

        <main className="sx-main">
          {banner && (
            <div className="sx-alert sx-alert-error sx-banner" role="alert">
              <CircleAlert size={20} aria-hidden="true" />
              <div><p>{banner}</p></div>
              <button type="button" className="sx-icon-button" onClick={() => setBanner(null)} aria-label="Dismiss message">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          )}

          {result?.warnings && result.warnings.length > 0 && (
            <div className="sx-alert sx-alert-warning sx-banner" role="status">
              <CircleAlert size={20} aria-hidden="true" />
              <div>
                <strong>A few honest notes on these results:</strong>
                <ul className="sx-warning-list">
                  {result.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {activeNav === "home" && (
            <>
              <header className="sx-page-head">
                <h1>Who are we finding today{userName !== "there" ? `, ${firstName(userName)}` : ""}?</h1>
                <p>Describe the companies you’d love as customers. We’ll find them, spot the right people, and draft your first hello.</p>
              </header>

              <PipelineExecutionPanel onComplete={handlePipelineComplete} />

              {!result && (
                <>
                  <ol className="sx-how" aria-label="How SCOUT-X works">
                    <li>
                      <span className="sx-how-icon sx-tint-mint" aria-hidden="true"><Compass size={22} /></span>
                      <strong>1. Describe who you want</strong>
                      <p>Industry, place, size — plain words are enough.</p>
                    </li>
                    <li>
                      <span className="sx-how-icon sx-tint-amber" aria-hidden="true"><Zap size={22} /></span>
                      <strong>2. We do the digging</strong>
                      <p>Companies, decision-makers and what’s new with them.</p>
                    </li>
                    <li>
                      <span className="sx-how-icon sx-tint-coral" aria-hidden="true"><PenLine size={22} /></span>
                      <strong>3. You review and send</strong>
                      <p>Edit the draft, copy it, and reach out your way.</p>
                    </li>
                  </ol>

                  {pipelineRuns.length > 0 ? (
                    <section className="sx-card sx-recent" aria-label="Recent searches">
                      <div className="sx-section-head">
                        <h2>Pick up a past search</h2>
                        <button type="button" className="sx-text-link" onClick={() => setActiveNav("history")}>
                          See all <ArrowRight size={16} aria-hidden="true" />
                        </button>
                      </div>
                      <div className="sx-recent-list">
                        {pipelineRuns.slice(0, 3).map((run) => (
                          <button
                            key={run.id}
                            type="button"
                            className="sx-recent-item"
                            onClick={() => {
                              setActiveNav("history");
                              void openHistoryRun(run.id);
                            }}
                          >
                            <span>
                              <strong>{run.criteria}</strong>
                              <small>{formatDate(run.created_at)}</small>
                            </span>
                            <ChevronRight size={20} aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    </section>
                  ) : (
                    <EmptyState
                      title="Nothing here yet — and that’s fine"
                      text="Your first search will fill this page with companies, people and ready-to-edit drafts."
                    />
                  )}
                </>
              )}

              {result && (
                <>
                  <section className="sx-result-summary" aria-label="Search summary">
                    <p>
                      We found <strong>{result.companies.length} {plural(result.companies.length, "company", "companies")}</strong>,{" "}
                      <strong>{result.contacts.length} {plural(result.contacts.length, "person", "people")} to talk to</strong> and{" "}
                      <strong>{result.emails.length} {plural(result.emails.length, "draft", "drafts")}</strong> for “{result.criteria}”.
                    </p>
                    <button type="button" className="sx-button sx-button-soft" onClick={() => setActiveNav("drafts")}>
                      <PenLine size={18} aria-hidden="true" /> Review the drafts
                    </button>
                  </section>
                  <AccountExplorer
                    companies={result.companies}
                    contactsByCompany={contactsByCompany}
                    researchByCompany={researchByCompany}
                    emailsByCompany={emailsByCompany}
                    selectedCompany={selectedCompany}
                    onSelect={(company) => setSelectedCompanyName(company.name)}
                    draftHandlers={draftHandlers}
                    onOpenDrafts={() => setActiveNav("drafts")}
                    emptyTitle="No companies came back this time"
                    emptyText="Try widening your brief a little — a bigger area or a broader industry usually helps."
                  />
                </>
              )}
            </>
          )}

          {activeNav !== "home" && (
            <header className="sx-page-head">
              <h1>{viewCopy[activeNav].title}</h1>
              <p>{viewCopy[activeNav].subtitle}</p>
            </header>
          )}

          {activeNav === "accounts" &&
            (result ? (
              <AccountExplorer
                companies={result.companies}
                contactsByCompany={contactsByCompany}
                researchByCompany={researchByCompany}
                emailsByCompany={emailsByCompany}
                selectedCompany={selectedCompany}
                onSelect={(company) => setSelectedCompanyName(company.name)}
                draftHandlers={draftHandlers}
                onOpenDrafts={() => setActiveNav("drafts")}
                searchable
                emptyTitle="No companies match that filter"
                emptyText="Clear the search above to see every account from your latest run."
              />
            ) : (
              <EmptyState
                title="No accounts yet"
                text="Run your first search from Home and the companies we find will live here."
                actionLabel="Start a search"
                onAction={() => setActiveNav("home")}
              />
            ))}

          {activeNav === "signals" &&
            (result && result.research.length ? (
              <SignalsList research={result.research} onSeeAccount={seeAccount} />
            ) : (
              <EmptyState
                title="No signals yet"
                text="When you run a search, we’ll gather recent news and changes for each company and show them here."
                actionLabel="Start a search"
                onAction={() => setActiveNav("home")}
              />
            ))}

          {activeNav === "drafts" &&
            (result && result.emails.length ? (
              <DraftsList emails={result.emails} draftHandlers={draftHandlers} />
            ) : (
              <EmptyState
                title="No drafts yet"
                text="After a search, we’ll write a first email for each person we find. You can edit every word before copying."
                actionLabel="Start a search"
                onAction={() => setActiveNav("home")}
              />
            ))}

          {activeNav === "history" && (
            <div className="sx-history">
              <section className="sx-card sx-history-list" aria-label="Saved searches">
                <div className="sx-section-head">
                  <h2>Saved searches</h2>
                  <button
                    type="button"
                    className="sx-button sx-button-soft sx-button-small"
                    onClick={() => void refreshHistory()}
                    disabled={historyLoading}
                  >
                    <RefreshCw size={16} aria-hidden="true" /> Refresh
                  </button>
                </div>
                {historyError && (
                  <div className="sx-alert sx-alert-error" role="alert">
                    <CircleAlert size={20} aria-hidden="true" />
                    <div><p>{historyError}</p></div>
                  </div>
                )}
                {historyLoading && <p className="sx-muted">Loading your past searches…</p>}
                {!historyLoading && !pipelineRuns.length && (
                  <EmptyState
                    title="No past searches yet"
                    text="Every search you run is saved here automatically, so you can reopen it any time."
                    actionLabel="Run your first search"
                    onAction={() => setActiveNav("home")}
                    compact
                  />
                )}
                <div className="sx-recent-list">
                  {pipelineRuns.map((run) => (
                    <button
                      key={run.id}
                      type="button"
                      className={`sx-recent-item ${selectedRunId === run.id ? "sx-recent-selected" : ""}`}
                      aria-current={selectedRunId === run.id ? "true" : undefined}
                      onClick={() => void openHistoryRun(run.id)}
                    >
                      <span>
                        <strong>{run.criteria}</strong>
                        <small>{formatDate(run.created_at)}</small>
                      </span>
                      <ChevronRight size={20} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </section>

              <section className="sx-history-detail" aria-label="Search details">
                {!selectedRunId && (
                  <EmptyState
                    title="Choose a search to reopen it"
                    text="Pick one from the list and we’ll bring back its companies, signals and drafts."
                  />
                )}
                {selectedRunId && selectedRunLoading && <p className="sx-muted">Opening that search…</p>}
                {historyDetail && !selectedRunLoading && (
                  <>
                    <section className="sx-result-summary">
                      <p>
                        From {formatDate(historyDetail.created_at)} —{" "}
                        <strong>{historyDetail.companies.length} {plural(historyDetail.companies.length, "company", "companies")}</strong>,{" "}
                        <strong>{historyDetail.contacts.length} {plural(historyDetail.contacts.length, "person", "people")}</strong>,{" "}
                        <strong>{historyDetail.emails.length} {plural(historyDetail.emails.length, "draft", "drafts")}</strong>{" "}
                        for “{historyDetail.criteria}”.
                      </p>
                    </section>
                    <AccountExplorer
                      companies={historyDetail.companies}
                      contactsByCompany={contactsByCompany}
                      researchByCompany={researchByCompany}
                      emailsByCompany={emailsByCompany}
                      selectedCompany={selectedCompany}
                      onSelect={(company) => setSelectedCompanyName(company.name)}
                      draftHandlers={draftHandlers}
                      onOpenDrafts={() => setActiveNav("drafts")}
                      emptyTitle="This search saved no companies"
                      emptyText="Try running it again with a slightly wider brief."
                    />
                    {historyDetail.research.length > 0 && (
                      <>
                        <h2 className="sx-subhead">Signals from this search</h2>
                        <SignalsList research={historyDetail.research} onSeeAccount={seeAccount} />
                      </>
                    )}
                    {historyDetail.emails.length > 0 && (
                      <>
                        <h2 className="sx-subhead">Drafts from this search</h2>
                        <DraftsList emails={historyDetail.emails} draftHandlers={draftHandlers} />
                      </>
                    )}
                  </>
                )}
              </section>
            </div>
          )}

          {activeNav === "settings" && (
            <div className="sx-settings">
              <section className="sx-card">
                <h2>Your account</h2>
                <p className="sx-muted">You’re signed in as</p>
                <p className="sx-settings-value">{user?.email ?? userName}</p>
                <button type="button" className="sx-button sx-button-soft" onClick={() => void handleSignOut()}>
                  <LogOut size={18} aria-hidden="true" /> Sign out
                </button>
              </section>
              <section className="sx-card">
                <h2>Research service</h2>
                <p className="sx-muted">
                  SCOUT-X sends your searches to this service. It’s set by whoever runs your workspace,
                  through the <code>NEXT_PUBLIC_API_URL</code> setting.
                </p>
                <div className="sx-settings-url">
                  <input
                    aria-label="Research service address"
                    value={process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"}
                    readOnly
                  />
                  <button
                    type="button"
                    className="sx-button sx-button-soft"
                    onClick={() => void copyText(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000", "api-url")}
                  >
                    {copiedKey === "api-url" ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
                    {copiedKey === "api-url" ? "Copied" : "Copy"}
                  </button>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>

      <nav className="sx-bottom-nav" aria-label="Main navigation">
        {navigation.map(({ id, label, icon: NavIcon }) => (
          <button
            key={id}
            type="button"
            className={`sx-bottom-item ${activeNav === id ? "sx-bottom-active" : ""}`}
            aria-current={activeNav === id ? "page" : undefined}
            onClick={() => setActiveNav(id)}
          >
            <NavIcon size={22} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

type DraftHandlers = {
  getDraft: (email: OutreachEmail) => DraftText;
  updateDraft: (email: OutreachEmail, patch: Partial<DraftText>) => void;
  copyDraft: (email: OutreachEmail) => Promise<void>;
  copiedKey: string | null;
  draftKey: (email: OutreachEmail) => string;
};

function AccountExplorer({
  companies,
  contactsByCompany,
  researchByCompany,
  emailsByCompany,
  selectedCompany,
  onSelect,
  draftHandlers,
  onOpenDrafts,
  searchable = false,
  emptyTitle,
  emptyText,
}: {
  companies: CompanyInfo[];
  contactsByCompany: Record<string, ContactInfo[]>;
  researchByCompany: Record<string, CompanyResearch[]>;
  emailsByCompany: Record<string, OutreachEmail[]>;
  selectedCompany: CompanyInfo | null;
  onSelect: (company: CompanyInfo) => void;
  draftHandlers: DraftHandlers;
  onOpenDrafts: () => void;
  searchable?: boolean;
  emptyTitle: string;
  emptyText: string;
}) {
  const [filter, setFilter] = useState("");
  const visible = companies.filter((company) => {
    if (!filter.trim()) return true;
    const haystack = [
      company.name,
      company.location ?? "",
      company.description,
      ...(contactsByCompany[normalize(company.name)] ?? []).map((contact) => contact.full_name),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(filter.trim().toLowerCase());
  });

  return (
    <div>
      {searchable && companies.length > 0 && (
        <div className="sx-filter">
          <Search size={19} aria-hidden="true" />
          <input
            type="search"
            aria-label="Filter accounts by company, place or person"
            placeholder="Filter by company, place or person…"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
          {filter && (
            <button type="button" className="sx-text-link" onClick={() => setFilter("")}>
              Clear
            </button>
          )}
        </div>
      )}
      {!visible.length ? (
        <EmptyState title={emptyTitle} text={emptyText} />
      ) : (
        <div className="sx-explorer">
          <ul className="sx-account-list">
            {visible.map((company) => {
              const contact = contactsByCompany[normalize(company.name)]?.[0];
              const research = researchByCompany[normalize(company.name)]?.[0];
              const selected = selectedCompany?.name === company.name;
              return (
                <li key={company.name}>
                  <button
                    type="button"
                    className={`sx-account-card ${selected ? "sx-account-selected" : ""}`}
                    aria-pressed={selected}
                    onClick={() => onSelect(company)}
                  >
                    <span className="sx-company-badge" style={{ background: badgeColor(company.name) }} aria-hidden="true">
                      {initials(company.name)}
                    </span>
                    <span className="sx-account-main">
                      <strong>{company.name}</strong>
                      <span className="sx-account-meta">
                        {company.location ? (
                          <span><MapPin size={14} aria-hidden="true" /> {company.location}</span>
                        ) : null}
                        {company.size ? (
                          <span><Users size={14} aria-hidden="true" /> {company.size}</span>
                        ) : null}
                      </span>
                      {research?.triggers[0] && (
                        <span className="sx-account-signal">
                          <Zap size={15} aria-hidden="true" /> {research.triggers[0]}
                        </span>
                      )}
                      <span className="sx-account-contact">
                        {contact ? `${contact.full_name} · ${contact.title}` : "No contact found yet"}
                      </span>
                      {(company.icp_score != null || company.confidence != null) && (
                        <span className="sx-account-badges">
                          {company.icp_score != null && (
                            <span className="sx-score-badge" title="Fit score from the evidence we found">
                              Fit {company.icp_score}/100
                            </span>
                          )}
                          {company.confidence != null && (
                            <span className="sx-confidence-badge">
                              {confidenceLabel(company.confidence)} confidence
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                    <ChevronRight size={20} className="sx-account-chevron" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
          {selectedCompany && (
            <AccountDetail
              company={selectedCompany}
              contacts={contactsByCompany[normalize(selectedCompany.name)] ?? []}
              research={researchByCompany[normalize(selectedCompany.name)]?.[0]}
              email={emailsByCompany[normalize(selectedCompany.name)]?.[0]}
              draftHandlers={draftHandlers}
              onOpenDrafts={onOpenDrafts}
            />
          )}
        </div>
      )}
    </div>
  );
}

function AccountDetail({
  company,
  contacts,
  research,
  email,
  draftHandlers,
  onOpenDrafts,
}: {
  company: CompanyInfo;
  contacts: ContactInfo[];
  research?: CompanyResearch;
  email?: OutreachEmail;
  draftHandlers: DraftHandlers;
  onOpenDrafts: () => void;
}) {
  const website = company.website ? websiteHref(company.website) : null;
  return (
    <article className="sx-card sx-detail" aria-label={`Details for ${company.name}`}>
      <div className="sx-detail-head">
        <span className="sx-company-badge sx-company-badge-large" style={{ background: badgeColor(company.name) }} aria-hidden="true">
          {initials(company.name)}
        </span>
        <div>
          <h3>{company.name}</h3>
          <p className="sx-account-meta">
            {company.location ? <span><MapPin size={14} aria-hidden="true" /> {company.location}</span> : null}
            {company.size ? <span><Users size={14} aria-hidden="true" /> {company.size}</span> : null}
          </p>
        </div>
      </div>
      {company.description && <p className="sx-detail-description">{company.description}</p>}
      {website && (
        <a className="sx-text-link sx-website-link" href={website} target="_blank" rel="noreferrer">
          Visit their website <ExternalLink size={15} aria-hidden="true" />
        </a>
      )}

      {company.icp_score != null && (
        <>
          <h4>Why this score ({company.icp_score}/100)</h4>
          <ul className="sx-reason-list">
            {(company.score_reasons ?? []).map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </>
      )}
      {company.sources && company.sources.length > 0 && (
        <>
          <h4>Sources</h4>
          <SourceLinks sources={company.sources} />
        </>
      )}

      <h4>Who to talk to</h4>
      {contacts.length ? (
        <ul className="sx-contact-list">
          {contacts.map((contact, index) => (
            <li key={`${contact.full_name}-${index}`}>
              <span className="sx-avatar sx-avatar-small" aria-hidden="true">{initials(contact.full_name)}</span>
              <span>
                <strong>{contact.full_name}</strong>
                <small>{contact.title}</small>
                {contact.background_context && <small className="sx-contact-context">{contact.background_context}</small>}
                {contact.confidence != null && (
                  <small>{confidenceLabel(contact.confidence)} confidence</small>
                )}
                {contact.profile_url && (
                  <a className="sx-text-link" href={contact.profile_url} target="_blank" rel="noreferrer">
                    View profile <ExternalLink size={13} aria-hidden="true" />
                  </a>
                )}
                {contact.sources && contact.sources.length > 0 && (
                  <SourceLinks sources={contact.sources} compact />
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sx-muted">We didn’t find a named contact for this company yet.</p>
      )}

      <h4>What’s new</h4>
      {research ? (
        <>
          <p className="sx-detail-description">{research.summary}</p>
          <SignalItems research={research} />
          {research.sources && research.sources.length > 0 && (
            <SourceLinks sources={research.sources} compact />
          )}
        </>
      ) : (
        <p className="sx-muted">No recent signals were found for this company.</p>
      )}

      <h4>Your draft</h4>
      {email ? (
        <>
          <DraftEditor email={email} draftHandlers={draftHandlers} compact />
          <button type="button" className="sx-text-link" onClick={onOpenDrafts}>
            See all drafts <ArrowRight size={15} aria-hidden="true" />
          </button>
        </>
      ) : (
        <p className="sx-muted">No draft was written for this company — usually because no contact was found.</p>
      )}
    </article>
  );
}

function SignalsList({
  research,
  onSeeAccount,
}: {
  research: CompanyResearch[];
  onSeeAccount: (companyName: string) => void;
}) {
  return (
    <ul className="sx-signal-list">
      {research.map((item, index) => (
        <li key={`${item.company_name}-${index}`} className="sx-card sx-signal-card">
          <span className="sx-signal-icon" aria-hidden="true"><Zap size={20} /></span>
          <div className="sx-signal-copy">
            <h3>{item.company_name}</h3>
            <SignalItems research={item} />
            <p>{item.summary}</p>
            <button type="button" className="sx-text-link" onClick={() => onSeeAccount(item.company_name)}>
              See this account <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function DraftsList({ emails, draftHandlers }: { emails: OutreachEmail[]; draftHandlers: DraftHandlers }) {
  return (
    <div className="sx-draft-grid">
      {emails.map((email) => (
        <article key={draftHandlers.draftKey(email)} className="sx-card sx-draft-card">
          <div className="sx-draft-head">
            <span className="sx-avatar" aria-hidden="true">{initials(email.recipient_name)}</span>
            <span>
              <strong>{email.recipient_name}</strong>
              <small>{email.recipient_title} · {email.company_name}</small>
            </span>
          </div>
          <DraftEditor email={email} draftHandlers={draftHandlers} />
        </article>
      ))}
    </div>
  );
}

function DraftEditor({
  email,
  draftHandlers,
  compact = false,
}: {
  email: OutreachEmail;
  draftHandlers: DraftHandlers;
  compact?: boolean;
}) {
  const draft = draftHandlers.getDraft(email);
  const copied = draftHandlers.copiedKey === draftHandlers.draftKey(email);
  const subjectId = `draft-subject-${slug(email.company_name)}-${slug(email.recipient_name)}${compact ? "-detail" : ""}`;
  const bodyId = `draft-body-${slug(email.company_name)}-${slug(email.recipient_name)}${compact ? "-detail" : ""}`;
  return (
    <div className="sx-draft-editor">
      {email.signal_used && (
        <p className="sx-draft-signal">
          <Zap size={15} aria-hidden="true" /> Built on this signal: {email.signal_used}
        </p>
      )}
      <div className="sx-field">
        <label htmlFor={subjectId}>Subject</label>
        <input
          id={subjectId}
          value={draft.subject}
          onChange={(event) => draftHandlers.updateDraft(email, { subject: event.target.value })}
        />
      </div>
      <div className="sx-field">
        <label htmlFor={bodyId}>Email to {email.recipient_name}</label>
        <textarea
          id={bodyId}
          value={draft.body}
          rows={compact ? 7 : 9}
          onChange={(event) => draftHandlers.updateDraft(email, { body: event.target.value })}
        />
      </div>
      <div className="sx-draft-actions">
        <button
          type="button"
          className="sx-button sx-button-primary"
          onClick={() => void draftHandlers.copyDraft(email)}
        >
          {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
          {copied ? "Copied — ready to paste" : "Copy email"}
        </button>
        <span className="sx-draft-hint">
          <Mail size={15} aria-hidden="true" /> Paste it into your own email app to send.
        </span>
      </div>
    </div>
  );
}

function EmptyState({
  title,
  text,
  actionLabel,
  onAction,
  compact = false,
}: {
  title: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}) {
  return (
    <section className={`sx-empty ${compact ? "sx-empty-compact" : ""}`}>
      <span className="sx-empty-icon" aria-hidden="true"><Inbox size={26} /></span>
      <h2>{title}</h2>
      <p>{text}</p>
      {actionLabel && onAction && (
        <button type="button" className="sx-button sx-button-primary" onClick={onAction}>
          {actionLabel} <ArrowRight size={18} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}

function confidenceLabel(confidence: number) {
  if (confidence >= 0.75) return "High";
  if (confidence >= 0.45) return "Medium";
  return "Low";
}

function SourceLinks({ sources, compact = false }: { sources: SourceRef[]; compact?: boolean }) {
  return (
    <ul className={`sx-source-list ${compact ? "sx-source-list-compact" : ""}`}>
      {sources.map((source, index) => (
        <li key={`${source.url}-${index}`}>
          <a href={source.url} target="_blank" rel="noreferrer">
            {source.title || source.url}
            <ExternalLink size={13} aria-hidden="true" />
          </a>
          {source.published_at && <small> · {source.published_at}</small>}
        </li>
      ))}
    </ul>
  );
}

function SignalItems({ research }: { research: CompanyResearch }) {
  const signals = research.signals ?? [];
  if (signals.length > 0) {
    return (
      <ul className="sx-trigger-list">
        {signals.map((signal, index) => (
          <li key={`${signal.text}-${index}`}>
            <Zap size={15} aria-hidden="true" />
            <span>
              {signal.text}
              {signal.source_url && (
                <>
                  {" "}
                  <a href={signal.source_url} target="_blank" rel="noreferrer">
                    {signal.source_title || "Source"}
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                  {signal.published_at && <small> · {signal.published_at}</small>}
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    );
  }
  if (research.triggers.length > 0) {
    return (
      <ul className="sx-trigger-list">
        {research.triggers.map((trigger, index) => (
          <li key={`${trigger}-${index}`}>
            <Zap size={15} aria-hidden="true" /> {trigger}
          </li>
        ))}
      </ul>
    );
  }
  return null;
}

function normalize(value: string) {
  return value.trim().toLowerCase();
}

function indexByCompany<T extends { company_name: string }>(items: T[]) {
  return items.reduce<Record<string, T[]>>((groups, item) => {
    const key = normalize(item.company_name);
    if (key) groups[key] = [...(groups[key] ?? []), item];
    return groups;
  }, {});
}

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "S"
  );
}

function badgeColor(name: string) {
  const colors = ["#cdeede", "#ffe3b3", "#ffd9cc", "#d9e8ff", "#eadcff", "#ffe9a8"];
  let total = 0;
  for (const char of name) total += char.charCodeAt(0);
  return colors[total % colors.length];
}

function websiteHref(website: string) {
  const trimmed = website.trim();
  if (!trimmed) return null;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function firstName(name: string) {
  return name.split(/[\s._-]+/).filter(Boolean)[0] ?? name;
}

function plural(count: number, singular: string, pluralForm: string) {
  return count === 1 ? singular : pluralForm;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

"use client";

import { FormEvent, useState } from "react";
import { Building2, Check, CircleAlert, Mail, Radar, RotateCcw, Users, Zap } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  PipelineProgressEvent,
  PipelineResult,
  PipelineStage,
  runPipelineWithProgress,
} from "@/lib/backendService";

type StageStatus = "pending" | "running" | "completed" | "error";
type StageState = {
  id: PipelineStage;
  label: string;
  hint: string;
  icon: LucideIcon;
  status: StageStatus;
  message: string;
};

const stageDefinitions: Pick<StageState, "id" | "label" | "hint" | "icon">[] = [
  { id: "company_discovery", label: "Finding companies", hint: "Looking for businesses that match your brief", icon: Building2 },
  { id: "contact_finding", label: "Finding the right people", hint: "Spotting the decision-makers to talk to", icon: Users },
  { id: "company_research", label: "Checking what's new", hint: "Gathering recent news and buying signals", icon: Zap },
  { id: "email_generation", label: "Writing your drafts", hint: "Turning the research into friendly first emails", icon: Mail },
];

const examples: { label: string; criteria: string; role: string; offer: string }[] = [
  {
    label: "Fintech startups in Lagos",
    criteria: "Early-stage fintech startups in Lagos that are growing their engineering teams",
    role: "CTO or Head of Engineering",
    offer: "Backend engineering support that helps fintech teams ship payments features faster",
  },
  {
    label: "Logistics companies in West Africa",
    criteria: "Logistics and delivery companies in West Africa with 50 to 500 staff",
    role: "VP of Operations or Head of Logistics",
    offer: "Route planning that cuts failed deliveries for growing dispatch teams",
  },
  {
    label: "B2B SaaS companies hiring sales staff",
    criteria: "B2B SaaS companies in London that are hiring sales and customer success staff",
    role: "VP of Sales or Head of Revenue",
    offer: "Outreach research that helps new sales hires book meetings sooner",
  },
];

function initialStages(): StageState[] {
  return stageDefinitions.map((stage): StageState => ({ ...stage, status: "pending", message: stage.hint }));
}

export function PipelineExecutionPanel({ onComplete }: { onComplete: (result: PipelineResult) => void }) {
  const [criteria, setCriteria] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [offer, setOffer] = useState("");
  const [senderName, setSenderName] = useState("");
  const [senderCompany, setSenderCompany] = useState("");
  const [callToAction, setCallToAction] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [hasRun, setHasRun] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stages, setStages] = useState<StageState[]>(initialStages);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!criteria.trim() || !offer.trim() || isRunning) return;

    setIsRunning(true);
    setHasRun(true);
    setFinished(false);
    setError(null);
    setStages(initialStages());

    try {
      const result = await runPipelineWithProgress(
        {
          criteria: criteria.trim(),
          target_role: targetRole.trim() || "Founder or CTO",
          offer: offer.trim(),
          sender_name: senderName.trim() || undefined,
          sender_company: senderCompany.trim() || undefined,
          call_to_action: callToAction.trim() || undefined,
        },
        (progressEvent: PipelineProgressEvent) => {
          if (progressEvent.type === "stage") {
            setStages((current) =>
              current.map((stage) =>
                stage.id === progressEvent.stage
                  ? { ...stage, status: progressEvent.status, message: progressEvent.message }
                  : stage,
              ),
            );
          } else if (progressEvent.type === "error") {
            if (progressEvent.stage) {
              setStages((current) =>
                current.map((stage) =>
                  stage.id === progressEvent.stage
                    ? { ...stage, status: "error" as const, message: "We hit a bump here." }
                    : stage,
                ),
              );
            }
            setError(progressEvent.message);
          }
        },
      );
      setStages((current) =>
        current.map((stage) => ({ ...stage, status: "completed" as const })),
      );
      setFinished(true);
      onComplete(result);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Something went wrong while scouting. Please try again.",
      );
    } finally {
      setIsRunning(false);
    }
  }

  const completedCount = stages.filter((stage) => stage.status === "completed").length;
  const progressPercent = Math.round((completedCount / stageDefinitions.length) * 100);

  return (
    <section className="sx-brief-card" aria-label="Start a new search">
      <form onSubmit={handleSubmit}>
        <div className="sx-field">
          <label htmlFor="scout-criteria">What kind of companies are you looking for?</label>
          <p className="sx-field-hint" id="scout-criteria-hint">
            Plain words are perfect — industry, place, size, anything that matters to you.
          </p>
          <textarea
            id="scout-criteria"
            aria-describedby="scout-criteria-hint"
            value={criteria}
            onChange={(event) => setCriteria(event.target.value)}
            placeholder="e.g. Early-stage fintech startups in Lagos that are growing their engineering teams"
            rows={3}
            disabled={isRunning}
          />
        </div>

        <div className="sx-example-row">
          <span className="sx-example-label">Need a starting point? Try one:</span>
          <div className="sx-chip-row">
            {examples.map((example) => (
              <button
                key={example.label}
                type="button"
                className="sx-chip"
                disabled={isRunning}
                onClick={() => {
                  setCriteria(example.criteria);
                  setTargetRole(example.role);
                  setOffer(example.offer);
                }}
              >
                {example.label}
              </button>
            ))}
          </div>
        </div>

        <div className="sx-field">
          <label htmlFor="scout-offer">What do you offer?</label>
          <p className="sx-field-hint" id="scout-offer-hint">
            This is what makes your drafts sound like you — what you sell and who it helps.
          </p>
          <textarea
            id="scout-offer"
            aria-describedby="scout-offer-hint"
            value={offer}
            onChange={(event) => setOffer(event.target.value)}
            placeholder="e.g. Route planning that cuts failed deliveries for growing dispatch teams"
            rows={2}
            disabled={isRunning}
            required
          />
        </div>

        <details className="sx-about-you">
          <summary>About you (optional, but it helps)</summary>
          <div className="sx-about-grid">
            <div className="sx-field">
              <label htmlFor="scout-sender-name">Your name</label>
              <input
                id="scout-sender-name"
                value={senderName}
                onChange={(event) => setSenderName(event.target.value)}
                placeholder="e.g. Solomon"
                disabled={isRunning}
              />
            </div>
            <div className="sx-field">
              <label htmlFor="scout-sender-company">Your company</label>
              <input
                id="scout-sender-company"
                value={senderCompany}
                onChange={(event) => setSenderCompany(event.target.value)}
                placeholder="e.g. RouteFlow"
                disabled={isRunning}
              />
            </div>
            <div className="sx-field">
              <label htmlFor="scout-cta">What should the email ask for?</label>
              <input
                id="scout-cta"
                value={callToAction}
                onChange={(event) => setCallToAction(event.target.value)}
                placeholder="e.g. Open to a 15-minute look this week?"
                disabled={isRunning}
              />
            </div>
          </div>
        </details>

        <div className="sx-brief-actions">
          <div className="sx-field sx-field-role">
            <label htmlFor="scout-role">Who do you want to reach?</label>
            <input
              id="scout-role"
              value={targetRole}
              onChange={(event) => setTargetRole(event.target.value)}
              placeholder="e.g. CTO or VP of Engineering"
              disabled={isRunning}
            />
          </div>
          <button className="sx-button sx-button-primary sx-button-big" type="submit" disabled={!criteria.trim() || !offer.trim() || isRunning}>
            {isRunning ? (
              <>
                <span className="sx-spinner" aria-hidden="true" /> Scouting for you…
              </>
            ) : error ? (
              <>
                <RotateCcw size={20} aria-hidden="true" /> Try again
              </>
            ) : (
              <>
                <Radar size={20} aria-hidden="true" /> Start scouting
              </>
            )}
          </button>
        </div>
        {(!criteria.trim() || !offer.trim()) && !isRunning && (
          <p className="sx-brief-note">
            {!criteria.trim()
              ? "Describe the companies above, or tap an example, and we’ll take it from there."
              : "Add what you offer above — that’s what turns a generic draft into a personal one."}
          </p>
        )}
      </form>

      {hasRun && (
        <div className="sx-progress" aria-live="polite">
          <div className="sx-progress-head">
            <h3>
              {error
                ? "We hit a bump"
                : finished
                  ? "All done — here’s what we found"
                  : "Hang tight, we’re on it"}
            </h3>
            <span className="sx-progress-count">
              Step {Math.min(completedCount + (isRunning ? 1 : 0), stageDefinitions.length)} of {stageDefinitions.length}
            </span>
          </div>
          <div
            className="sx-progress-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
            aria-label="Scouting progress"
          >
            <span style={{ width: `${progressPercent}%` }} />
          </div>
          <ol className="sx-stepper">
            {stages.map((stage) => {
              const StageIcon = stage.icon;
              return (
                <li key={stage.id} className={`sx-step sx-step-${stage.status}`}>
                  <span className="sx-step-icon" aria-hidden="true">
                    {stage.status === "completed" ? (
                      <Check size={18} />
                    ) : stage.status === "error" ? (
                      <CircleAlert size={18} />
                    ) : stage.status === "running" ? (
                      <span className="sx-spinner sx-spinner-small" />
                    ) : (
                      <StageIcon size={18} />
                    )}
                  </span>
                  <span className="sx-step-copy">
                    <strong>{stage.label}</strong>
                    <span>{stage.message}</span>
                  </span>
                  <span className="sx-step-status">
                    {stage.status === "running"
                      ? "Working…"
                      : stage.status === "completed"
                        ? "Done"
                        : stage.status === "error"
                          ? "Stopped"
                          : "Up next"}
                  </span>
                </li>
              );
            })}
          </ol>
          {error && (
            <div className="sx-alert sx-alert-error" role="alert">
              <CircleAlert size={20} aria-hidden="true" />
              <div>
                <strong>That search didn’t finish.</strong>
                <p>{error}</p>
                <p>Your brief is still here — check your connection and tap “Try again” when you’re ready.</p>
              </div>
            </div>
          )}
          {finished && !error && (
            <p className="sx-progress-done">Your accounts, signals and drafts are just below. Take a look around.</p>
          )}
        </div>
      )}
    </section>
  );
}

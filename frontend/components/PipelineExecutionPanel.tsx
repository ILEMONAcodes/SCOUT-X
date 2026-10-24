"use client";

import { FormEvent, useState } from "react";
import { Activity, Building2, Check, CircleAlert, Mail, Search, Sparkles, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  PipelineProgressEvent,
  PipelineResult,
  PipelineStage,
  runPipelineWithProgress,
} from "@/lib/backendService";

type StageStatus = "pending" | "running" | "completed" | "error";
type StageState = { id: PipelineStage; label: string; icon: LucideIcon; status: StageStatus; message: string };

const stageDefinitions: Pick<StageState, "id" | "label" | "icon">[] = [
  { id: "company_discovery", label: "Company discovery", icon: Building2 },
  { id: "contact_finding", label: "Decision-makers", icon: Users },
  { id: "company_research", label: "Company signals", icon: Activity },
  { id: "email_generation", label: "Email drafts", icon: Mail },
];

function initialStages(): StageState[] {
  return stageDefinitions.map((stage): StageState => ({ ...stage, status: "pending", message: "Waiting to start" }));
}

export function PipelineExecutionPanel({ onComplete }: { onComplete: (result: PipelineResult) => void }) {
  const [criteria, setCriteria] = useState("Series A FinTech startups in London looking for backend engineers");
  const [targetRole, setTargetRole] = useState("CTO or VP of Engineering");
  const [isRunning, setIsRunning] = useState(false);
  const [hasRun, setHasRun] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stages, setStages] = useState<StageState[]>(initialStages);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!criteria.trim() || isRunning) return;

    setIsRunning(true);
    setHasRun(true);
    setError(null);
    setStages(initialStages());

    try {
      const result = await runPipelineWithProgress(
        { criteria: criteria.trim(), target_role: targetRole.trim() },
        (event: PipelineProgressEvent) => {
          if (event.type === "stage") {
            setStages((current) => current.map((stage) => stage.id === event.stage
              ? { ...stage, status: event.status, message: event.message }
              : stage));
          } else if (event.type === "error") {
            if (event.stage) {
              setStages((current) => current.map((stage) => stage.id === event.stage
                ? { ...stage, status: "error", message: "This stage could not be completed." }
                : stage));
            }
            setError(event.message);
          }
        },
      );
      setStages((current) => current.map((stage) => ({ ...stage, status: "completed" as const })));
      onComplete(result);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to run the pipeline.");
    } finally {
      setIsRunning(false);
    }
  }

  const completedCount = stages.filter((stage) => stage.status === "completed").length;

  return <section className="execution-panel">
    <div className="execution-heading">
      <div className="spark-icon"><Sparkles size={18} /></div>
      <div><p className="eyebrow">SCOUT-X pipeline</p><h2>Find your next best accounts</h2><p>Describe your target market and SCOUT-X will research accounts, decision-makers, and outreach opportunities.</p></div>
    </div>

    <form onSubmit={handleSubmit} className="execution-form">
      <label className="execution-field"><span>Company search criteria</span><div className="input-shell"><Search size={17} /><input value={criteria} onChange={(event) => setCriteria(event.target.value)} placeholder="e.g. Series A FinTech startups in London" aria-label="Company search criteria" /></div></label>
      <label className="execution-field execution-role-field"><span>Decision-maker role</span><div className="input-shell"><Users size={16} /><input value={targetRole} onChange={(event) => setTargetRole(event.target.value)} placeholder="e.g. CTO or VP of Engineering" aria-label="Decision-maker role" /></div></label>
      <button className="primary-button execution-submit" disabled={!criteria.trim() || isRunning}>
        {isRunning ? <><span className="button-spinner" /> Running pipeline</> : <><Sparkles size={16} /> Run pipeline</>}
      </button>
    </form>

    {hasRun && <div className="execution-progress" aria-live="polite">
      <div className="execution-progress-heading"><div><p className="eyebrow">Live execution</p><h3>{error ? "Pipeline stopped" : isRunning ? "Working through your research" : "Pipeline complete"}</h3></div><span className="execution-progress-count">{completedCount} / 4 stages</span></div>
      <div className="execution-progress-track"><span style={{ width: `${(completedCount / stageDefinitions.length) * 100}%` }} /></div>
      <div className="execution-stage-list">{stages.map((stage, index) => {
        const StageIcon = stage.icon;
        return <div className={`execution-stage stage-${stage.status}`} key={stage.id}>
          <div className="execution-stage-icon">{stage.status === "completed" ? <Check size={16} /> : stage.status === "error" ? <CircleAlert size={16} /> : stage.status === "running" ? <span className="button-spinner stage-spinner" /> : <StageIcon size={16} />}</div>
          <div className="execution-stage-copy"><strong>{String(index + 1).padStart(2, "0")} · {stage.label}</strong><span>{stage.message}</span></div>
          <span className="execution-stage-status">{stage.status === "running" ? "In progress" : stage.status === "completed" ? "Complete" : stage.status === "error" ? "Needs attention" : "Queued"}</span>
        </div>;
      })}</div>
      {error && <div className="search-error execution-error"><CircleAlert size={15} /> {error}</div>}
    </div>}
  </section>;
}

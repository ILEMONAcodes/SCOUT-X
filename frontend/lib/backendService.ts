import { fetchWithSupabaseAuth } from "@/lib/supabase";

export type OutreachConfig = {
  criteria: string;
  target_role: string;
  offer?: string;
  sender_name?: string;
  sender_company?: string;
  proof_points?: string;
  call_to_action?: string;
  tone?: string;
  max_companies?: number;
  exclude_companies?: string[];
};

export type SourceRef = {
  title?: string | null;
  url: string;
  published_at?: string | null;
};

export type CompanyInfo = {
  name: string;
  website?: string | null;
  description: string;
  size?: string | null;
  location?: string | null;
  sources?: SourceRef[];
  confidence?: number | null;
  icp_score?: number | null;
  score_reasons?: string[];
  [key: string]: unknown;
};

export type ContactInfo = {
  company_name: string;
  full_name: string;
  title: string;
  background_context?: string | null;
  profile_url?: string | null;
  sources?: SourceRef[];
  confidence?: number | null;
};

export type ResearchSignal = {
  text: string;
  source_url?: string | null;
  source_title?: string | null;
  published_at?: string | null;
};

export type CompanyResearch = {
  company_name: string;
  triggers: string[];
  signals?: ResearchSignal[];
  summary: string;
  sources?: SourceRef[];
  confidence?: number | null;
};

export type OutreachEmail = {
  company_name: string;
  recipient_name: string;
  recipient_title: string;
  subject_line: string;
  email_body: string;
  signal_used?: string | null;
  personalization_basis?: string | null;
};

export type PipelineResult = {
  criteria: string;
  offer?: string | null;
  sender_company?: string | null;
  companies: CompanyInfo[];
  contacts: ContactInfo[];
  research: CompanyResearch[];
  emails: OutreachEmail[];
  warnings?: string[];
};

export type PipelineRunSummary = {
  id: number;
  criteria: string;
  offer?: string | null;
  sender_company?: string | null;
  created_at: string;
};

export type PipelineRunDetails = PipelineRunSummary & PipelineResult;

export type PipelineStage = "company_discovery" | "contact_finding" | "company_research" | "email_generation";

export type PipelineProgressEvent =
  | { type: "stage"; stage: PipelineStage; status: "running" | "completed"; message: string }
  | { type: "completed"; result: PipelineResult }
  | { type: "error"; stage: PipelineStage | null; message: string };

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export async function runPipeline(payload: OutreachConfig): Promise<PipelineResult> {
  const response = await fetchWithSupabaseAuth(`${API_URL}/api/run-pipeline`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let detail = `Pipeline request failed (${response.status})`;
    try {
      const error = (await response.json()) as { detail?: string };
      detail = error.detail ?? detail;
    } catch {
      // Keep the HTTP status when the backend did not return JSON.
    }
    throw new Error(detail);
  }

  return response.json() as Promise<PipelineResult>;
}

export async function runPipelineWithProgress(
  payload: OutreachConfig,
  onProgress: (event: PipelineProgressEvent) => void,
): Promise<PipelineResult> {
  const response = await fetchWithSupabaseAuth(`${API_URL}/api/run-pipeline/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let detail = `Pipeline request failed (${response.status})`;
    try {
      const error = (await response.json()) as { detail?: string };
      detail = error.detail ?? detail;
    } catch {
      // Keep the HTTP status when the backend did not return JSON.
    }
    throw new Error(detail);
  }
  if (!response.body) throw new Error("The backend did not provide a progress stream.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResult: PipelineResult | null = null;

  function readFrame(frame: string) {
    const dataLine = frame.split(/\r?\n/).find((line) => line.startsWith("data:"));
    if (!dataLine) return;
    const event = JSON.parse(dataLine.slice(5).trim()) as PipelineProgressEvent;
    onProgress(event);
    if (event.type === "error") throw new Error(event.message);
    if (event.type === "completed") finalResult = event.result;
  }

  function takeFrame(): string | null {
    const boundary = /\r?\n\r?\n/.exec(buffer);
    if (!boundary || boundary.index === undefined) return null;
    const frame = buffer.slice(0, boundary.index);
    buffer = buffer.slice(boundary.index + boundary[0].length);
    return frame;
  }

  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let frame = takeFrame();
      while (frame !== null) {
        readFrame(frame);
        frame = takeFrame();
      }
      if (done) {
        if (buffer.trim()) readFrame(buffer);
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (!finalResult) throw new Error("The pipeline stream ended before results were returned.");
  return finalResult as PipelineResult;
}

async function apiGet<T>(path: string): Promise<T> {
  const response = await fetchWithSupabaseAuth(`${API_URL}${path}`, { cache: "no-store" });
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const error = (await response.json()) as { detail?: string };
      detail = error.detail ?? detail;
    } catch {
      // Keep the HTTP status when the backend did not return JSON.
    }
    throw new Error(detail);
  }
  return response.json() as Promise<T>;
}

export function getPipelineRuns(): Promise<PipelineRunSummary[]> {
  return apiGet<PipelineRunSummary[]>("/api/pipeline-runs");
}

export function getPipelineRun(runId: number): Promise<PipelineRunDetails> {
  return apiGet<PipelineRunDetails>(`/api/pipeline-runs/${runId}`);
}

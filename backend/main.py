# backend/main.py
import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager
from typing import Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from backend.auth import AuthenticatedUser, get_current_user
from backend.database import (
    OrganizationMemberDB,
    PipelineRunDB,
    SessionLocal,
    apply_rls_context,
    init_db,
    save_pipeline_result,
)
from backend.models import OutreachConfig, PipelineResult
from backend.rate_limit import SlidingWindowRateLimiter
from backend.workflow import OutreachWorkflow

load_dotenv()
logger = logging.getLogger(__name__)

GENERIC_PIPELINE_ERROR = "Something went wrong while running your search. Please try again."


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="SCOUT-X API",
    description="Company discovery, contact research, and personalized GTM outreach pipeline",
    version="1.1.0",
    lifespan=lifespan,
)

allowed_origins = [
    origin.strip()
    for origin in os.getenv("FRONTEND_ORIGINS", "http://localhost:3000").split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
)

# The workflow (and its API keys) is only needed when a search runs, so it
# is created lazily: the API and health endpoint start without agent keys.
_workflow: Optional[OutreachWorkflow] = None


def get_workflow() -> OutreachWorkflow:
    global _workflow
    if _workflow is None:
        _workflow = OutreachWorkflow()
    return _workflow


def _pipeline_runs_per_hour() -> int:
    try:
        return max(1, int(os.getenv("PIPELINE_RUNS_PER_HOUR", "10")))
    except ValueError:
        return 10


# Per-instance guardrail against runaway agent/API cost (see rate_limit.py).
pipeline_rate_limiter = SlidingWindowRateLimiter(limit=_pipeline_runs_per_hour())


def enforce_rate_limit(current_user: AuthenticatedUser) -> None:
    if not pipeline_rate_limiter.allow(str(current_user.id)):
        raise HTTPException(
            status_code=429,
            detail=(
                "You've run quite a few searches in the last hour. "
                "Please wait a bit before scouting again."
            ),
        )


def get_db(current_user: AuthenticatedUser = Depends(get_current_user)):
    db = SessionLocal()
    try:
        apply_rls_context(db, current_user.id)
        yield db
    finally:
        db.close()


@app.get("/")
def health_check():
    return {
        "status": "healthy",
        "service": "SCOUT-X API",
        "pipeline_configured": bool(
            os.getenv("OPENROUTER_API_KEY") and os.getenv("EXA_API_KEY")
        ),
    }


@app.post("/api/run-pipeline", response_model=PipelineResult)
def run_outreach_pipeline(
    config: OutreachConfig,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """Run the pipeline and save the result to the caller's history."""
    enforce_rate_limit(current_user)
    try:
        result = get_workflow().run(config)
        save_pipeline_result(
            result, user_id=current_user.id, organization_id=current_user.organization_id
        )
        return result
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except Exception:
        logger.exception("Pipeline run failed")
        raise HTTPException(status_code=500, detail=GENERIC_PIPELINE_ERROR) from None


@app.post("/api/run-pipeline/stream")
async def run_outreach_pipeline_stream(
    config: OutreachConfig,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """Run the pipeline and stream stage progress followed by the final result."""
    enforce_rate_limit(current_user)

    async def event_stream():
        queue: asyncio.Queue = asyncio.Queue()
        loop = asyncio.get_running_loop()
        active_stage: dict = {"value": None}

        def report(event: dict) -> None:
            if event.get("type") == "stage" and event.get("status") == "running":
                active_stage["value"] = event.get("stage")
            loop.call_soon_threadsafe(queue.put_nowait, event)

        async def execute_pipeline() -> None:
            try:
                result = await run_in_threadpool(get_workflow().run, config, report)
                await run_in_threadpool(
                    lambda: save_pipeline_result(
                        result,
                        user_id=current_user.id,
                        organization_id=current_user.organization_id,
                    )
                )
                report({"type": "completed", "result": result.model_dump(mode="json")})
            except PermissionError as exc:
                report(
                    {"type": "error", "stage": active_stage["value"], "message": str(exc)}
                )
            except Exception:
                logger.exception("Streaming pipeline run failed")
                report(
                    {
                        "type": "error",
                        "stage": active_stage["value"],
                        "message": GENERIC_PIPELINE_ERROR,
                    }
                )

        task = asyncio.create_task(execute_pipeline())
        while True:
            try:
                event = await asyncio.wait_for(queue.get(), timeout=15)
            except asyncio.TimeoutError:
                yield ": keep-alive\n\n"
                continue
            yield f"data: {json.dumps(event)}\n\n"
            if event.get("type") in {"completed", "error"}:
                break
        await task

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/pipeline-runs")
def get_pipeline_runs(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch the caller's runs and runs shared with their organizations."""
    user_orgs = select(OrganizationMemberDB.org_id).where(
        OrganizationMemberDB.user_id == current_user.id
    )
    runs = (
        db.query(PipelineRunDB)
        .filter(
            or_(
                PipelineRunDB.user_id == current_user.id,
                PipelineRunDB.organization_id.in_(user_orgs),
            )
        )
        .order_by(PipelineRunDB.created_at.desc())
        .limit(limit)
        .offset(offset)
        .all()
    )
    return [
        {
            "id": run.id,
            "criteria": run.criteria,
            "offer": getattr(run, "offer", None),
            "sender_company": getattr(run, "sender_company", None),
            "created_at": run.created_at,
        }
        for run in runs
    ]


@app.get("/api/pipeline-runs/{run_id}")
def get_pipeline_run_details(
    run_id: int,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch full details for a specific run, with defaults for older rows."""
    user_orgs = select(OrganizationMemberDB.org_id).where(
        OrganizationMemberDB.user_id == current_user.id
    )
    run = (
        db.query(PipelineRunDB)
        .options(
            selectinload(PipelineRunDB.companies),
            selectinload(PipelineRunDB.contacts),
            selectinload(PipelineRunDB.research),
            selectinload(PipelineRunDB.emails),
        )
        .filter(
            PipelineRunDB.id == run_id,
            or_(
                PipelineRunDB.user_id == current_user.id,
                PipelineRunDB.organization_id.in_(user_orgs),
            ),
        )
        .first()
    )
    if not run:
        raise HTTPException(status_code=404, detail="Pipeline run not found")

    return {
        "id": run.id,
        "criteria": run.criteria,
        "offer": getattr(run, "offer", None),
        "sender_company": getattr(run, "sender_company", None),
        "created_at": run.created_at,
        "warnings": [],
        "companies": [
            {
                "id": c.id,
                "name": c.name,
                "website": c.website,
                "description": c.description or "",
                "size": c.size,
                "location": c.location,
                "sources": getattr(c, "sources", None) or [],
                "confidence": getattr(c, "confidence", None),
                "icp_score": getattr(c, "icp_score", None),
                "score_reasons": getattr(c, "score_reasons", None) or [],
            }
            for c in run.companies
        ],
        "contacts": [
            {
                "id": co.id,
                "company_name": co.company_name,
                "full_name": co.full_name,
                "title": co.title,
                "background_context": co.background_context,
                "profile_url": getattr(co, "profile_url", None),
                "sources": getattr(co, "sources", None) or [],
                "confidence": getattr(co, "confidence", None),
            }
            for co in run.contacts
        ],
        "research": [
            {
                "id": r.id,
                "company_name": r.company_name,
                "triggers": r.triggers or [],
                "signals": getattr(r, "signals", None) or [],
                "summary": r.summary or "",
                "sources": getattr(r, "sources", None) or [],
                "confidence": getattr(r, "confidence", None),
            }
            for r in run.research
        ],
        "emails": [
            {
                "id": e.id,
                "company_name": e.company_name,
                "recipient_name": e.recipient_name,
                "recipient_title": e.recipient_title,
                "subject_line": e.subject_line,
                "email_body": e.email_body,
                "signal_used": getattr(e, "signal_used", None),
                "personalization_basis": getattr(e, "personalization_basis", None),
            }
            for e in run.emails
        ],
    }

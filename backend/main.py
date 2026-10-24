# backend/main.py
import os
import asyncio
import json
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Depends
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from sqlalchemy.orm import Session, selectinload
from sqlalchemy import or_, select

from backend.workflow import OutreachWorkflow
from backend.models import OutreachConfig, PipelineResult
from backend.database import (
    init_db, save_pipeline_result, SessionLocal, PipelineRunDB,
    OrganizationMemberDB, apply_rls_context,
)
from backend.auth import AuthenticatedUser, get_current_user

load_dotenv()

@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield

app = FastAPI(
    title="SCOUT-X API",
    description="Company discovery, contact research, and personalized GTM outreach pipeline",
    version="1.0.0",
    lifespan=lifespan,
)

# Enable CORS so your frontend application can talk to this server smoothly
allowed_origins = [
    origin.strip()
    for origin in os.getenv("FRONTEND_ORIGINS", "http://localhost:3000").split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize the workflow engine globally
workflow = OutreachWorkflow()

# Dependency to get DB session
def get_db(current_user: AuthenticatedUser = Depends(get_current_user)):
    db = SessionLocal()
    try:
        apply_rls_context(db, current_user.id)
        yield db
    finally:
        db.close()

@app.get("/")
def health_check():
    return {"status": "healthy", "service": "SCOUT-X API"}

@app.post("/api/run-pipeline", response_model=PipelineResult)
def run_outreach_pipeline(config: OutreachConfig, current_user: AuthenticatedUser = Depends(get_current_user)):
    """
    Triggers the 4-agent GTM pipeline using strict Pydantic validation.
    """
    try:
        result = workflow.run(config)
        save_pipeline_result(result, user_id=current_user.id, organization_id=current_user.organization_id)
        return result
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/run-pipeline/stream")
async def run_outreach_pipeline_stream(config: OutreachConfig, current_user: AuthenticatedUser = Depends(get_current_user)):
    """Run the pipeline and stream stage progress followed by the final result."""
    async def event_stream():
        queue: asyncio.Queue[dict] = asyncio.Queue()
        loop = asyncio.get_running_loop()
        active_stage: dict[str, str | None] = {"value": None}

        def report(event: dict) -> None:
            if event.get("type") == "stage" and event.get("status") == "running":
                active_stage["value"] = event.get("stage")
            loop.call_soon_threadsafe(queue.put_nowait, event)

        async def execute_pipeline() -> None:
            try:
                result = await run_in_threadpool(workflow.run, config, report)
                await run_in_threadpool(
                    lambda: save_pipeline_result(
                        result, user_id=current_user.id, organization_id=current_user.organization_id
                    )
                )
                report({"type": "completed", "result": result.model_dump(mode="json")})
            except Exception as exc:
                report({"type": "error", "stage": active_stage["value"], "message": str(exc)})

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
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch the caller's runs and runs shared with their organizations."""
    user_orgs = select(OrganizationMemberDB.org_id).where(OrganizationMemberDB.user_id == current_user.id)
    runs = db.query(PipelineRunDB).filter(
        or_(PipelineRunDB.user_id == current_user.id, PipelineRunDB.organization_id.in_(user_orgs))
    ).order_by(PipelineRunDB.created_at.desc()).all()
    return [{"id": r.id, "criteria": r.criteria, "created_at": r.created_at} for r in runs]

@app.get("/api/pipeline-runs/{run_id}")
def get_pipeline_run_details(
    run_id: int,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch full details for a specific run including companies, contacts, research, and emails."""
    user_orgs = select(OrganizationMemberDB.org_id).where(OrganizationMemberDB.user_id == current_user.id)
    run = db.query(PipelineRunDB).options(
        selectinload(PipelineRunDB.companies), selectinload(PipelineRunDB.contacts),
        selectinload(PipelineRunDB.research), selectinload(PipelineRunDB.emails),
    ).filter(
        PipelineRunDB.id == run_id,
        or_(PipelineRunDB.user_id == current_user.id, PipelineRunDB.organization_id.in_(user_orgs)),
    ).first()
    if not run:
        raise HTTPException(status_code=404, detail="Pipeline run not found")

    return {
        "id": run.id,
        "criteria": run.criteria,
        "created_at": run.created_at,
        "companies": [{"id": c.id, "name": c.name, "website": c.website, "description": c.description, "size": c.size, "location": c.location} for c in run.companies],
        "contacts": [{"id": co.id, "company_name": co.company_name, "full_name": co.full_name, "title": co.title, "background_context": co.background_context} for co in run.contacts],
        "research": [{"id": r.id, "company_name": r.company_name, "triggers": r.triggers, "summary": r.summary} for r in run.research],
        "emails": [{"id": e.id, "company_name": e.company_name, "recipient_name": e.recipient_name, "recipient_title": e.recipient_title, "subject_line": e.subject_line, "email_body": e.email_body} for e in run.emails]
    }

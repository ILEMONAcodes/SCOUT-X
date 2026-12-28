# backend/database.py
import os
import json
from datetime import datetime
from pathlib import Path
from uuid import UUID

from sqlalchemy import (
    create_engine, Column, Float, Integer, String, Text, ForeignKey, DateTime, JSON,
    text,
)
from sqlalchemy.engine import make_url
from sqlalchemy.orm import declarative_base, sessionmaker, relationship
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from dotenv import load_dotenv

# Load backend/.env even when this module is imported directly from a script.
load_dotenv(Path(__file__).with_name(".env"))

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError(
        "DATABASE_URL is missing. Add your Supabase PostgreSQL connection URL "
        "to backend/.env."
    )

database_url = make_url(DATABASE_URL)
if database_url.drivername in {"postgres", "postgresql"}:
    database_url = database_url.set(drivername="postgresql+psycopg")

# Supabase requires encrypted Postgres connections. Preserve any sslmode the
# user copied from the dashboard; add require when it is not present.
if database_url.host and "supabase" in database_url.host and "sslmode" not in database_url.query:
    database_url = database_url.update_query_dict({"sslmode": "require"})

engine = create_engine(database_url, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

class PipelineRunDB(Base):
    __tablename__ = "pipeline_runs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(PGUUID(as_uuid=True), ForeignKey("auth.users.id", ondelete="CASCADE"), nullable=False, index=True)
    organization_id = Column(PGUUID(as_uuid=True), ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True)
    criteria = Column(String, index=True)
    offer = Column(Text)
    sender_company = Column(String)
    created_at = Column(DateTime, default=datetime.utcnow)

    companies = relationship("CompanyDB", back_populates="pipeline_run", cascade="all, delete-orphan")
    contacts = relationship("ContactDB", back_populates="pipeline_run", cascade="all, delete-orphan")
    research = relationship("ResearchDB", back_populates="pipeline_run", cascade="all, delete-orphan")
    emails = relationship("EmailDB", back_populates="pipeline_run", cascade="all, delete-orphan")


class OrganizationDB(Base):
    __tablename__ = "organizations"

    id = Column(PGUUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    name = Column(String, nullable=False)


class OrganizationMemberDB(Base):
    __tablename__ = "organization_members"

    org_id = Column(PGUUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), primary_key=True)
    user_id = Column(PGUUID(as_uuid=True), ForeignKey("auth.users.id", ondelete="CASCADE"), primary_key=True)
    role = Column(String, nullable=False, server_default="member")

class CompanyDB(Base):
    __tablename__ = "companies"

    id = Column(Integer, primary_key=True, index=True)
    pipeline_run_id = Column(Integer, ForeignKey("pipeline_runs.id"))
    name = Column(String, index=True)
    website = Column(String)
    description = Column(Text)
    size = Column(String)
    location = Column(String)
    sources = Column(JSON)
    confidence = Column(Float)
    icp_score = Column(Integer)
    score_reasons = Column(JSON)

    pipeline_run = relationship("PipelineRunDB", back_populates="companies")

class ContactDB(Base):
    __tablename__ = "contacts"

    id = Column(Integer, primary_key=True, index=True)
    pipeline_run_id = Column(Integer, ForeignKey("pipeline_runs.id"))
    company_name = Column(String, index=True)
    full_name = Column(String)
    title = Column(String)
    background_context = Column(Text)
    profile_url = Column(String)
    sources = Column(JSON)
    confidence = Column(Float)

    pipeline_run = relationship("PipelineRunDB", back_populates="contacts")

class ResearchDB(Base):
    __tablename__ = "research"

    id = Column(Integer, primary_key=True, index=True)
    pipeline_run_id = Column(Integer, ForeignKey("pipeline_runs.id"))
    company_name = Column(String, index=True)
    triggers = Column(JSON)
    signals = Column(JSON)
    summary = Column(Text)
    sources = Column(JSON)
    confidence = Column(Float)

    pipeline_run = relationship("PipelineRunDB", back_populates="research")

class EmailDB(Base):
    __tablename__ = "emails"

    id = Column(Integer, primary_key=True, index=True)
    pipeline_run_id = Column(Integer, ForeignKey("pipeline_runs.id"))
    company_name = Column(String, index=True)
    recipient_name = Column(String)
    recipient_title = Column(String)
    subject_line = Column(String)
    email_body = Column(Text)
    signal_used = Column(Text)
    personalization_basis = Column(Text)

    pipeline_run = relationship("PipelineRunDB", back_populates="emails")

def init_db():
    """Check connectivity and require the reviewed Supabase migration to exist."""
    required = {"pipeline_runs", "companies", "contacts", "research", "emails", "organizations", "organization_members"}
    with engine.connect() as connection:
        rows = connection.execute(text("""
            SELECT c.relname, c.relrowsecurity
            FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
        """)).all()
    rows = [(name, rls) for name, rls in rows if name in required]
    present = {name for name, _ in rows}
    protected = {name for name, rls in rows if rls}
    missing = required - present
    unprotected = required - protected
    required_columns = {
        ("pipeline_runs", "offer"), ("pipeline_runs", "sender_company"),
        ("companies", "sources"), ("companies", "confidence"),
        ("companies", "icp_score"), ("companies", "score_reasons"),
        ("contacts", "profile_url"), ("contacts", "sources"),
        ("contacts", "confidence"),
        ("research", "signals"), ("research", "sources"),
        ("research", "confidence"),
        ("emails", "signal_used"), ("emails", "personalization_basis"),
    }
    with engine.connect() as connection:
        column_rows = connection.execute(text("""
            SELECT table_name, column_name
            FROM information_schema.columns
            WHERE table_schema = 'public'
        """)).all()
    present_columns = {(table, column) for table, column in column_rows}
    missing_columns = required_columns - present_columns
    if missing or unprotected or missing_columns:
        details = []
        if missing:
            details.append("missing tables: " + ", ".join(sorted(missing)))
        if unprotected:
            details.append("RLS not enabled: " + ", ".join(sorted(unprotected)))
        if missing_columns:
            details.append(
                "missing columns: "
                + ", ".join(f"{t}.{c}" for t, c in sorted(missing_columns))
            )
        raise RuntimeError(
            "Apply the Supabase migrations before starting the API: "
            "202610240001_phase2_auth_multitenancy.sql, then "
            "202612280001_phase3_offer_sources.sql (" + "; ".join(details) + ")."
        )


def apply_rls_context(session, user_id: UUID) -> None:
    """Apply caller claims for this transaction on direct SQLAlchemy connections."""
    claims = {"sub": str(user_id), "role": "authenticated", "aud": "authenticated"}
    session.execute(text("SET LOCAL ROLE authenticated"))
    session.execute(text("SELECT set_config('request.jwt.claim.sub', :uid, true)"), {"uid": str(user_id)})
    session.execute(text("SELECT set_config('request.jwt.claims', :claims, true)"), {"claims": json.dumps(claims)})


def save_pipeline_result(result, *, user_id: UUID, organization_id: UUID | None = None):
    """Persist one validated pipeline result and all of its related records."""
    session = SessionLocal()
    run = PipelineRunDB(
        user_id=user_id,
        organization_id=organization_id,
        criteria=result.criteria,
        offer=getattr(result, "offer", None),
        sender_company=getattr(result, "sender_company", None),
    )
    run.companies = [
        CompanyDB(
            name=company.name,
            website=company.website,
            description=company.description,
            size=company.size,
            location=company.location,
            sources=[source.model_dump() for source in company.sources],
            confidence=company.confidence,
            icp_score=company.icp_score,
            score_reasons=company.score_reasons,
        )
        for company in result.companies
    ]
    run.contacts = [
        ContactDB(
            company_name=contact.company_name,
            full_name=contact.full_name,
            title=contact.title,
            background_context=contact.background_context,
            profile_url=contact.profile_url,
            sources=[source.model_dump() for source in contact.sources],
            confidence=contact.confidence,
        )
        for contact in result.contacts
    ]
    run.research = [
        ResearchDB(
            company_name=research.company_name,
            triggers=research.triggers,
            signals=[signal.model_dump() for signal in research.signals],
            summary=research.summary,
            sources=[source.model_dump() for source in research.sources],
            confidence=research.confidence,
        )
        for research in result.research
    ]
    run.emails = [
        EmailDB(
            company_name=email.company_name,
            recipient_name=email.recipient_name,
            recipient_title=email.recipient_title,
            subject_line=email.subject_line,
            email_body=email.email_body,
            signal_used=email.signal_used,
            personalization_basis=email.personalization_basis,
        )
        for email in result.emails
    ]

    try:
        apply_rls_context(session, user_id)
        if organization_id is not None:
            member = session.execute(text("""
                SELECT 1 FROM public.organization_members
                WHERE org_id = :org_id AND user_id = :user_id
            """), {"org_id": str(organization_id), "user_id": str(user_id)}).first()
            if member is None:
                raise PermissionError("The authenticated user is not a member of the selected organization.")
        session.add(run)
        session.commit()
        return run.id
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()

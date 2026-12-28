"""Validated request/response models for the SCOUT-X pipeline.

Trust rules live here as well as in the agent instructions: every fact the
pipeline returns can carry the sources it came from and a confidence value,
and source URLs must be real http(s) URLs.
"""

from __future__ import annotations

import re
from typing import List, Optional
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator

_URL_RE = re.compile(r"^https?://[^\s]+$", re.IGNORECASE)


def _clean_optional(value: object) -> Optional[str]:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def validate_http_url(value: str) -> str:
    text = value.strip()
    if not _URL_RE.match(text) or not urlparse(text).netloc:
        raise ValueError("URL must be a valid http(s) URL")
    return text


class SourceRef(BaseModel):
    """A web source an agent actually saw while researching."""

    title: Optional[str] = Field(None, description="Title of the source page")
    url: str = Field(..., description="Full http(s) URL of the source")
    published_at: Optional[str] = Field(
        None, description="Publication date as shown by the source, if known"
    )

    @field_validator("url", mode="before")
    @classmethod
    def _url_must_be_http(cls, value: object) -> str:
        return validate_http_url(str(value))

    @field_validator("title", "published_at", mode="before")
    @classmethod
    def _strip_optional(cls, value: object) -> Optional[str]:
        return _clean_optional(value)


class ResearchSignal(BaseModel):
    """One recent signal about a company, with its source when known."""

    text: str = Field(..., description="What changed, in one plain sentence")
    source_url: Optional[str] = Field(None, description="URL supporting this signal")
    source_title: Optional[str] = None
    published_at: Optional[str] = None

    @field_validator("source_url", mode="before")
    @classmethod
    def _source_url_must_be_http(cls, value: object) -> Optional[str]:
        cleaned = _clean_optional(value)
        return validate_http_url(cleaned) if cleaned else None

    @field_validator("source_title", "published_at", mode="before")
    @classmethod
    def _strip_optional(cls, value: object) -> Optional[str]:
        return _clean_optional(value)


class OutreachConfig(BaseModel):
    """Configuration input from the user/frontend to start the pipeline."""

    criteria: str = Field(
        ...,
        min_length=3,
        max_length=500,
        description="Target criteria, e.g. 'Series A fintech startups in Lagos'",
    )
    target_role: str = Field(
        "CTO or Founder", max_length=120, description="Decision-maker title to search for"
    )
    offer: Optional[str] = Field(
        None,
        max_length=600,
        description="What the sender offers and who it helps; drives the email drafts",
    )
    sender_name: Optional[str] = Field(None, max_length=120)
    sender_company: Optional[str] = Field(None, max_length=160)
    proof_points: Optional[str] = Field(
        None, max_length=600, description="Evidence the sender can honestly claim"
    )
    call_to_action: Optional[str] = Field(
        None, max_length=200, description="The small next step the email should ask for"
    )
    tone: str = Field("friendly and direct", max_length=80)
    max_companies: int = Field(8, ge=1, le=10)
    exclude_companies: List[str] = Field(default_factory=list, max_length=50)

    @field_validator("criteria", mode="before")
    @classmethod
    def _strip_criteria(cls, value: object) -> str:
        return str(value).strip()

    @field_validator("target_role", mode="before")
    @classmethod
    def _strip_role(cls, value: object) -> str:
        text = str(value).strip() if value is not None else ""
        return text or "CTO or Founder"

    @field_validator("tone", mode="before")
    @classmethod
    def _strip_tone(cls, value: object) -> str:
        text = str(value).strip() if value is not None else ""
        return text or "friendly and direct"

    @field_validator(
        "offer", "sender_name", "sender_company", "proof_points", "call_to_action",
        mode="before",
    )
    @classmethod
    def _strip_optional(cls, value: object) -> Optional[str]:
        return _clean_optional(value)

    @field_validator("exclude_companies", mode="before")
    @classmethod
    def _clean_exclusions(cls, value: object) -> List[str]:
        if not value:
            return []
        cleaned: List[str] = []
        for item in value:  # type: ignore[union-attr]
            text = str(item).strip()
            if text and text not in cleaned:
                cleaned.append(text)
        return cleaned


class CompanyInfo(BaseModel):
    name: str = Field(..., description="Company name")
    website: Optional[str] = Field(
        None, description="Official website URL, only if actually found"
    )
    description: str = Field("", description="1-sentence description of the company")
    size: Optional[str] = Field(None, description="Estimated company size or headcount")
    location: Optional[str] = Field(None, description="Headquarters location")
    sources: List[SourceRef] = Field(
        default_factory=list, description="Sources supporting this company's details"
    )
    confidence: Optional[float] = Field(
        None, ge=0, le=1, description="How sure the research is about this company (0-1)"
    )
    icp_score: Optional[int] = Field(
        None, ge=0, le=100, description="Explainable fit score computed by SCOUT-X"
    )
    score_reasons: List[str] = Field(
        default_factory=list, description="Plain-language reasons behind icp_score"
    )

    @field_validator("website", mode="before")
    @classmethod
    def _website_must_be_http(cls, value: object) -> Optional[str]:
        cleaned = _clean_optional(value)
        if not cleaned:
            return None
        if not re.match(r"^https?://", cleaned, re.IGNORECASE):
            cleaned = f"https://{cleaned}"
        return validate_http_url(cleaned)

    @field_validator("size", "location", mode="before")
    @classmethod
    def _strip_optional(cls, value: object) -> Optional[str]:
        return _clean_optional(value)


class ContactInfo(BaseModel):
    company_name: str = Field(..., description="Name of the company they work for")
    full_name: str = Field(..., description="Decision-maker's full name")
    title: str = Field(..., description="Job title, e.g., CTO, Founder")
    background_context: Optional[str] = Field(
        None, description="Relevant professional history or context"
    )
    profile_url: Optional[str] = Field(
        None, description="Public profile/company page URL, only if actually found"
    )
    sources: List[SourceRef] = Field(default_factory=list)
    confidence: Optional[float] = Field(None, ge=0, le=1)

    @field_validator("profile_url", mode="before")
    @classmethod
    def _profile_url_must_be_http(cls, value: object) -> Optional[str]:
        cleaned = _clean_optional(value)
        return validate_http_url(cleaned) if cleaned else None

    @field_validator("background_context", mode="before")
    @classmethod
    def _strip_optional(cls, value: object) -> Optional[str]:
        return _clean_optional(value)


class CompanyResearch(BaseModel):
    company_name: str = Field(..., description="Name of the company")
    triggers: List[str] = Field(
        default_factory=list,
        description="Recent news, product updates, or funding triggers found",
    )
    signals: List[ResearchSignal] = Field(
        default_factory=list, description="The same signals, each with its source"
    )
    summary: str = Field("", description="Actionable 2-3 sentence intelligence summary")
    sources: List[SourceRef] = Field(default_factory=list)
    confidence: Optional[float] = Field(None, ge=0, le=1)


class OutreachEmail(BaseModel):
    company_name: str = Field(..., description="Target company name")
    recipient_name: str = Field(..., description="Recipient's name")
    recipient_title: str = Field(..., description="Recipient's title")
    subject_line: str = Field(..., description="Personalized email subject line")
    email_body: str = Field(..., description="The personalized cold email text")
    signal_used: Optional[str] = Field(
        None, description="The specific company signal this draft references"
    )
    personalization_basis: Optional[str] = Field(
        None, description="Why this draft fits this recipient, in one sentence"
    )

    @field_validator("signal_used", "personalization_basis", mode="before")
    @classmethod
    def _strip_optional(cls, value: object) -> Optional[str]:
        return _clean_optional(value)


class PipelineResult(BaseModel):
    """Final unified response returned to the frontend dashboard."""

    criteria: str
    offer: Optional[str] = None
    sender_company: Optional[str] = None
    companies: List[CompanyInfo]
    contacts: List[ContactInfo]
    research: List[CompanyResearch]
    emails: List[OutreachEmail]
    warnings: List[str] = Field(
        default_factory=list,
        description="Honest notes about anything partial, dropped, or unverified",
    )

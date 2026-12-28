from __future__ import annotations

from typing import List

from pydantic import BaseModel, Field

from backend.agents.common import TRUST_INSTRUCTIONS, build_model, build_search_tools
from backend.models import CompanyResearch


class CompanyResearchResponse(BaseModel):
    research: List[CompanyResearch] = Field(..., description="Research findings for the company")


def build_company_researcher():
    from agno.agent import Agent

    return Agent(
        name="Company Researcher",
        model=build_model(),
        tools=build_search_tools(),
        output_schema=CompanyResearchResponse,
        structured_outputs=True,
        instructions=[
            "You will be given ONE company. Use web search to find recent, "
            "verifiable signals: news, product updates, funding, hiring, or expansion.",
            "Return each signal as one plain sentence with its source URL, source "
            "title, and publication date when the source shows one. Mirror the "
            "signal texts in triggers for compatibility.",
            "Provide an actionable 2-3 sentence summary based only on what the "
            "sources say. If nothing recent is verifiable, return empty signals "
            "and say so in the summary rather than inventing a trigger.",
            *TRUST_INSTRUCTIONS,
        ],
    )

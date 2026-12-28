from __future__ import annotations

from typing import List

from pydantic import BaseModel, Field

from backend.agents.common import TRUST_INSTRUCTIONS, build_model, build_search_tools
from backend.models import CompanyInfo


class CompanyFinderResponse(BaseModel):
    companies: List[CompanyInfo] = Field(..., description="List of discovered target companies")


def build_company_finder():
    from agno.agent import Agent

    return Agent(
        name="Company Finder",
        model=build_model(),
        tools=build_search_tools(),
        output_schema=CompanyFinderResponse,
        structured_outputs=True,
        instructions=[
            "Given target criteria, use web search to find real companies that match.",
            "For each company extract name, official website (only if found), a "
            "1-sentence description, size, and location.",
            "Include the sources that support each company and an honest confidence.",
            "Respect the requested maximum number of companies and any exclusions.",
            *TRUST_INSTRUCTIONS,
        ],
    )

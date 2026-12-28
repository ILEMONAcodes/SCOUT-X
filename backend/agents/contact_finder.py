from __future__ import annotations

from typing import List

from pydantic import BaseModel, Field

from backend.agents.common import TRUST_INSTRUCTIONS, build_model, build_search_tools
from backend.models import ContactInfo


class ContactFinderResponse(BaseModel):
    contacts: List[ContactInfo] = Field(..., description="Decision-makers found at the company")


def build_contact_finder():
    from agno.agent import Agent

    return Agent(
        name="Contact Finder",
        model=build_model(),
        tools=build_search_tools(),
        output_schema=ContactFinderResponse,
        structured_outputs=True,
        instructions=[
            "You will be given ONE company and a target role. Use web search to "
            "find real people who currently hold that kind of role at that company.",
            "Extract full name, exact job title, brief background context, and a "
            "public profile or company-page URL only if you actually saw one.",
            "Never guess an email address. Never return a person from a "
            "different company; if you cannot verify anyone, return an empty list.",
            "Include the sources that support each person and an honest confidence.",
            *TRUST_INSTRUCTIONS,
        ],
    )

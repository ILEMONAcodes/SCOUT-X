# backend/workflow.py
from __future__ import annotations
import os
import json
import re
from typing import List, Any, Type, Callable
from pydantic import BaseModel

from backend.models import (
    OutreachConfig,
    CompanyInfo,
    ContactInfo,
    CompanyResearch,
    OutreachEmail,
    PipelineResult,
)

from backend.agents.company_finder import build_company_finder
from backend.agents.contact_finder import build_contact_finder
from backend.agents.company_researcher import build_company_researcher
from backend.agents.email_creator import build_email_creator

def extract_and_parse_json(content: Any) -> Any:
    """Extract JSON from an Agno result, Pydantic model, or raw text."""
    if hasattr(content, "content"):
        content = content.content
    if isinstance(content, BaseModel):
        return content.model_dump()
    if isinstance(content, (dict, list)):
        return content
    if not isinstance(content, str):
        raise ValueError("Agent returned no structured content.")

    # Try standard load first
    try:
        return json.loads(content)
    except json.JSONDecodeError:
        pass

    # Clean markdown code blocks
    cleaned = content
    if "```json" in cleaned:
        cleaned = cleaned.split("```json")[1].split("```")[0].strip()
    elif "```" in cleaned:
        cleaned = cleaned.split("```")[1].split("```")[0].strip()
        
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        pass

    # Regex fallback to find any JSON array or object bracket block
    match = re.search(r'(\[.*\]|\{.*\})', content, re.DOTALL)
    if match:
        try:
            return json.loads(match.group(1))
        except json.JSONDecodeError:
            pass
            
    raise ValueError("Agent response was not valid JSON or structured data.")


def parse_records(content: Any, collection_name: str, model: Type[BaseModel]) -> list:
    """Validate every record from an agent; fail clearly instead of dropping bad rows."""
    payload = extract_and_parse_json(content)
    if isinstance(payload, dict):
        if collection_name in payload:
            payload = payload[collection_name]
        elif len(payload) == 1:
            payload = next(iter(payload.values()))
        else:
            raise ValueError(f"Agent response is missing the '{collection_name}' list.")
    if not isinstance(payload, list):
        raise ValueError(f"Agent response '{collection_name}' must be a list.")
    try:
        return [model.model_validate(item) for item in payload]
    except Exception as exc:
        raise ValueError(f"Agent returned an invalid {collection_name} record: {exc}") from exc

class OutreachWorkflow:
    def __init__(self):
        missing = [key for key in ("OPENROUTER_API_KEY", "EXA_API_KEY") if not os.getenv(key)]
        if missing:
            raise RuntimeError("Missing required backend environment variable(s): " + ", ".join(missing))
        self.company_finder = build_company_finder()
        self.contact_finder = build_contact_finder()
        self.company_researcher = build_company_researcher()
        self.email_creator = build_email_creator()

    def run(
        self,
        config: OutreachConfig,
        progress_callback: Callable[[dict], None] | None = None,
    ) -> PipelineResult:
        print(f"\nRunning OutreachWorkflow for criteria: '{config.criteria}'")

        def report(stage: str, status: str, message: str) -> None:
            if progress_callback:
                progress_callback({"type": "stage", "stage": stage, "status": status, "message": message})

        # -------------------------------------------------------------
        # STEP 1: Company Discovery
        # -------------------------------------------------------------
        report("company_discovery", "running", "Searching for companies that match your criteria.")
        print("Step 1: Discovering target companies...")
        company_prompt = (
            f"Find 5 to 10 companies matching this criteria: {config.criteria}. "
            "Return your response as a valid JSON array of objects with keys: name, website, description, size, location."
        )
        company_res = self.company_finder.run(company_prompt)
        
        companies: List[CompanyInfo] = parse_records(company_res, "companies", CompanyInfo)
        report("company_discovery", "completed", f"Found {len(companies)} matching companies.")
                        
        print(f"Discovered {len(companies)} companies.")

        # -------------------------------------------------------------
        # STEP 2: Contact Finding
        # -------------------------------------------------------------
        report("contact_finding", "running", "Finding decision-makers at the discovered companies.")
        print("Step 2: Finding decision-makers...")
        company_summaries = ", ".join([f"{c.name} ({c.website})" for c in companies])
        contact_prompt = (
            f"For these companies: {company_summaries}, find key decision-makers "
            f"matching the target role: {config.target_role}. "
            "Return as a valid JSON array with keys: company_name, full_name, title, background_context."
        )
        contact_res = self.contact_finder.run(contact_prompt)
        
        contacts: List[ContactInfo] = parse_records(contact_res, "contacts", ContactInfo)
        report("contact_finding", "completed", f"Found {len(contacts)} decision-makers.")
                        
        print(f"Found {len(contacts)} contacts.")

        # -------------------------------------------------------------
        # STEP 3: Company Research & Triggers
        # -------------------------------------------------------------
        report("company_research", "running", "Researching recent company news and buying signals.")
        print("Step 3: Conducting deep research and identifying triggers...")
        research_prompt = (
            f"Perform research and find recent news or product updates for these companies: {company_summaries}. "
            "Return as a valid JSON array with keys: company_name, triggers (list of strings), summary."
        )
        research_res = self.company_researcher.run(research_prompt)
        
        research_list: List[CompanyResearch] = parse_records(research_res, "research", CompanyResearch)
        report("company_research", "completed", f"Collected research for {len(research_list)} companies.")
                        
        print(f"Gathered research for target companies.")

        # -------------------------------------------------------------
        # STEP 4: Email Generation
        # -------------------------------------------------------------
        report("email_generation", "running", "Drafting personalized outreach using the research findings.")
        print("Step 4: Crafting hyper-personalized cold emails...")
        context_payload = {
            "companies": [c.model_dump() for c in companies],
            "contacts": [ct.model_dump() for ct in contacts],
            "research": [r.model_dump() for r in research_list],
        }
        
        email_prompt = (
            f"Using this data payload: {json.dumps(context_payload)}, write short (<120 words) "
            "cold emails. Return as a valid JSON array with keys: company_name, recipient_name, recipient_title, subject_line, email_body."
        )
        email_res = self.email_creator.run(email_prompt)
        
        emails: List[OutreachEmail] = parse_records(email_res, "emails", OutreachEmail)
        report("email_generation", "completed", f"Created {len(emails)} email drafts.")
                        
        print(f"Generated {len(emails)} personalized emails.")

        return PipelineResult(
            criteria=config.criteria,
            companies=companies,
            contacts=contacts,
            research=research_list,
            emails=emails,
        )

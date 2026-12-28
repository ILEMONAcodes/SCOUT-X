"""Workflow/model tests with fake agents — no keys, DB, or agno required."""

import json

import pytest
from pydantic import ValidationError

from backend.models import (
    CompanyInfo,
    OutreachConfig,
    SourceRef,
)
from backend.rate_limit import SlidingWindowRateLimiter
from backend.workflow import OutreachWorkflow, parse_records


class FakeAgent:
    """Records prompts; handler(prompt) returns a payload or raises."""

    def __init__(self, handler):
        self.handler = handler
        self.prompts = []

    def run(self, prompt):
        self.prompts.append(prompt)
        return self.handler(prompt)


def company(name, website=None, **extra):
    return {
        "name": name,
        "website": website,
        "description": f"{name} does useful things.",
        "size": "50-200",
        "location": "Lagos",
        "sources": [{"title": "About", "url": f"https://{website or 'example.com'}/about"}]
        if website
        else [],
        "confidence": 0.9,
        **extra,
    }


def contact(company_name, full_name="Adaeze Okafor"):
    return {
        "company_name": company_name,
        "full_name": full_name,
        "title": "VP Operations",
        "profile_url": "https://example.com/people/adaeze",
        "sources": [{"title": "Team", "url": "https://example.com/team"}],
        "confidence": 0.8,
    }


def research(company_name):
    return {
        "company_name": company_name,
        "triggers": ["Hiring dispatch coordinators"],
        "signals": [
            {
                "text": "Hiring dispatch coordinators",
                "source_url": "https://example.com/jobs",
                "source_title": "Careers",
                "published_at": "2026-12-20",
            }
        ],
        "summary": "Growing fast.",
        "sources": [{"title": "Careers", "url": "https://example.com/jobs"}],
        "confidence": 0.85,
    }


def email(company_name, recipient="Adaeze Okafor"):
    return {
        "company_name": company_name,
        "recipient_name": recipient,
        "recipient_title": "VP Operations",
        "subject_line": "Quick idea",
        "email_body": "Hi Adaeze, saw the hiring news...",
        "signal_used": "Hiring dispatch coordinators",
        "personalization_basis": "Ops leader during a hiring push.",
    }


def make_workflow(companies, contact_handler=None, research_handler=None, email_handler=None):
    def default_contacts(prompt):
        name = prompt.split("Company: ")[1].split("\n")[0].split(" (")[0]
        return {"contacts": [contact(name)]}

    def default_research(prompt):
        name = prompt.split("Company: ")[1].split("\n")[0].split(" (")[0]
        return {"research": [research(name)]}

    def default_email(prompt):
        payload = json.loads(prompt.split(":\n", 1)[1].rsplit("\nConnect", 1)[0])
        return {"emails": [email(payload["company"]["name"], payload["contact"]["full_name"])]}

    agents = {
        "company_finder": FakeAgent(lambda prompt: {"companies": companies}),
        "contact_finder": FakeAgent(contact_handler or default_contacts),
        "company_researcher": FakeAgent(research_handler or default_research),
        "email_creator": FakeAgent(email_handler or default_email),
    }
    return OutreachWorkflow(**agents), agents


CONFIG = OutreachConfig(
    criteria="Logistics companies in West Africa",
    target_role="VP Operations",
    offer="Route planning that cuts failed deliveries",
    sender_name="Solomon",
    sender_company="RouteFlow",
    proof_points="Piloted with two Abuja dispatch teams",
    call_to_action="Open to a 15-minute look?",
)


def test_dedupe_by_domain_exclusions_and_cap():
    companies = [
        company("Alpha Logistics", "alpha.example.com"),
        company("Alpha Logistics Ltd", "https://www.alpha.example.com/home"),
        company("Beta Freight", "beta.example.com"),
        company("Gamma Haulage", "gamma.example.com"),
        company("Delta Movers", "delta.example.com"),
    ]
    workflow, _ = make_workflow(companies)
    config = CONFIG.model_copy(
        update={"exclude_companies": ["beta.example.com"], "max_companies": 2}
    )
    result = workflow.run(config)
    names = [c.name for c in result.companies]
    assert len(names) == 2
    assert "Beta Freight" not in names
    assert sum("Alpha" in name for name in names) == 1


def test_offer_proof_and_cta_reach_email_prompt():
    workflow, agents = make_workflow([company("Alpha Logistics", "alpha.example.com")])
    result = workflow.run(CONFIG)
    prompt = agents["email_creator"].prompts[0]
    assert "Route planning that cuts failed deliveries" in prompt
    assert "Piloted with two Abuja dispatch teams" in prompt
    assert "Open to a 15-minute look?" in prompt
    assert "RouteFlow" in prompt
    assert result.offer == CONFIG.offer
    assert result.emails[0].signal_used == "Hiring dispatch coordinators"
    assert not any("generic" in w for w in result.warnings)


def test_missing_offer_warns_drafts_are_generic():
    workflow, _ = make_workflow([company("Alpha Logistics", "alpha.example.com")])
    result = workflow.run(CONFIG.model_copy(update={"offer": None}))
    assert any("generic" in w for w in result.warnings)
    assert result.emails  # still drafts


def test_partial_failure_keeps_company_and_warns():
    def flaky_contacts(prompt):
        if "Beta" in prompt:
            raise RuntimeError("search exploded")
        name = prompt.split("Company: ")[1].split("\n")[0].split(" (")[0]
        return {"contacts": [contact(name)]}

    workflow, agents = make_workflow(
        [
            company("Alpha Logistics", "alpha.example.com"),
            company("Beta Freight", "beta.example.com"),
        ],
        contact_handler=flaky_contacts,
    )
    result = workflow.run(CONFIG)
    assert {c.name for c in result.companies} == {"Alpha Logistics", "Beta Freight"}
    assert any("Beta Freight" in w for w in result.warnings)
    # Retried once before giving up on Beta.
    beta_prompts = [p for p in agents["contact_finder"].prompts if "Beta" in p]
    assert len(beta_prompts) == 2
    # Alpha still got a draft; Beta (no contact) did not.
    assert [e.company_name for e in result.emails] == ["Alpha Logistics"]


def test_mismatched_contact_and_email_are_dropped():
    def wrong_contacts(prompt):
        return {"contacts": [contact("Somebody Else Ltd"), contact("Alpha Logistics")]}

    def wrong_email(prompt):
        return {"emails": [email("Alpha Logistics", recipient="Wrong Person")]}

    workflow, _ = make_workflow(
        [company("Alpha Logistics", "alpha.example.com")],
        contact_handler=wrong_contacts,
        email_handler=wrong_email,
    )
    result = workflow.run(CONFIG)
    assert [c.full_name for c in result.contacts] == ["Adaeze Okafor"]
    assert result.emails == []
    assert any("didn't belong" in w for w in result.warnings)
    assert any("didn't match" in w for w in result.warnings)


def test_scoring_reasons_and_sort_order():
    strong = company("Strong Co", "strong.example.com")
    weak = {
        "name": "Weak Co",
        "website": None,
        "description": "",
        "sources": [],
        "confidence": 0.2,
    }

    def contacts(prompt):
        if "Weak" in prompt:
            return {"contacts": []}
        return {"contacts": [contact("Strong Co")]}

    def research_handler(prompt):
        if "Weak" in prompt:
            return {"research": [{**research("Weak Co"), "signals": [], "triggers": []}]}
        return {"research": [research("Strong Co")]}

    workflow, _ = make_workflow(
        [weak, strong], contact_handler=contacts, research_handler=research_handler
    )
    result = workflow.run(CONFIG)
    assert [c.name for c in result.companies] == ["Strong Co", "Weak Co"]
    top, bottom = result.companies
    assert top.icp_score > bottom.icp_score
    assert any("website" in r.lower() for r in top.score_reasons)
    assert any("source" in r.lower() for r in top.score_reasons)
    assert any("No named contact" in r for r in bottom.score_reasons)
    # Lists stay aligned with the sorted company order.
    assert result.contacts[0].company_name == "Strong Co"
    assert result.research[0].company_name == "Strong Co"


def test_progress_stages_keep_existing_ids():
    workflow, _ = make_workflow([company("Alpha Logistics", "alpha.example.com")])
    events = []
    workflow.run(CONFIG, progress_callback=events.append)
    stages = [(e["stage"], e["status"]) for e in events]
    assert stages == [
        ("company_discovery", "running"),
        ("company_discovery", "completed"),
        ("contact_finding", "running"),
        ("contact_finding", "completed"),
        ("company_research", "running"),
        ("company_research", "completed"),
        ("email_generation", "running"),
        ("email_generation", "completed"),
    ]


def test_parse_records_variants():
    payload = {"companies": [company("Alpha", "alpha.example.com")]}
    assert parse_records(payload, "companies", CompanyInfo)[0].name == "Alpha"
    assert parse_records(json.dumps(payload), "companies", CompanyInfo)
    assert parse_records(
        "```json\n" + json.dumps(payload) + "\n```", "companies", CompanyInfo
    )
    with pytest.raises(ValueError):
        parse_records({"nope": []}, "companies", CompanyInfo)
    with pytest.raises(ValueError):
        parse_records("not json at all", "companies", CompanyInfo)


def test_config_validation():
    with pytest.raises(ValidationError):
        OutreachConfig(criteria="ab")
    with pytest.raises(ValidationError):
        OutreachConfig(criteria="valid criteria", max_companies=0)
    with pytest.raises(ValidationError):
        OutreachConfig(criteria="valid criteria", max_companies=11)
    config = OutreachConfig(criteria="  padded criteria  ", offer="  ")
    assert config.criteria == "padded criteria"
    assert config.offer is None
    assert config.tone == "friendly and direct"
    assert config.max_companies == 8


def test_source_url_validation():
    assert SourceRef(url="https://example.com/page").url.startswith("https://")
    with pytest.raises(ValidationError):
        SourceRef(url="not-a-url")
    with pytest.raises(ValidationError):
        SourceRef(url="ftp://example.com/file")
    with pytest.raises(ValidationError):
        CompanyInfo(name="X", confidence=1.5)


def test_rate_limiter():
    now = [1000.0]
    limiter = SlidingWindowRateLimiter(limit=2, window_seconds=3600, clock=lambda: now[0])
    assert limiter.allow("user-1")
    assert limiter.allow("user-1")
    assert not limiter.allow("user-1")
    assert limiter.allow("user-2")  # per-user
    now[0] += 3601
    assert limiter.allow("user-1")  # window slid past

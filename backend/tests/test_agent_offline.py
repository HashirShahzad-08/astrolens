"""
OFFLINE checks for the AI Scientist agent (agent.py) and its routes. No network at all.

- Gemini is replaced by FakeGeminiClient, a TEST FAKE that replays scripted answers
  (function calls, text, reports, errors). It never talks to Google.
- The REAL tool functions in tools/ run, but the network underneath them is replaced by
  TEST FIXTURES (made-up planets named "TEST-FIXTURE-...", a made-up SIMBAD object and
  NASA picture). They exist only in this script and are never used by the app.
- Any real network call would fail the test (httpx.get/post are blocked below).

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_agent_offline.py
"""

import copy
import os
import re
import sys
from pathlib import Path
from types import SimpleNamespace

import httpx
from dotenv import dotenv_values

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

# Settings for this test run only (set BEFORE importing the app, so .env does not override them).
# The real Gemini key is never loaded into this process.
FAKE_SERVER_KEY = "fake-server-key-for-offline-tests"
os.environ["GEMINI_API_KEY"] = FAKE_SERVER_KEY
os.environ["GEMINI_MODEL"] = "gemini-test-agent-flash"
os.environ["GEMINI_DAILY_BUDGET"] = "100"
# these tests send many requests from one address: switch the public rate limit (rate_limit.py) off
os.environ["RATE_LIMIT_PER_MINUTE"] = os.environ["RATE_LIMIT_PER_HOUR"] = "1000000"


# ---------- network guard: the test fails loudly if anything tries to go online ----------
def _no_network(*args, **kwargs):
    raise RuntimeError("TEST: real network calls are not allowed in the offline test")


httpx.get = httpx.post = _no_network

from fastapi.testclient import TestClient  # noqa: E402
from google.genai import errors, types  # noqa: E402

import agent  # noqa: E402
import gemini_client  # noqa: E402
import main  # noqa: E402
from schemas import AgentReport, Finding, apply_report_rules  # noqa: E402
from tools import exoplanets, nasa_images, simbad  # noqa: E402

REAL_KEYS = [v for k, v in dotenv_values(BACKEND / ".env").items() if k.endswith("_KEY") and v and len(v) >= 8]

results = []


def check(label: str, condition: bool, info: str = "") -> None:
    results.append(bool(condition))
    print(f"[{'PASS' if condition else 'FAIL'}] {label}  {info}")


# ======================================================================
# TEST FIXTURES - fake data that stands in for the network, in THIS script only.
# The planet names start with "TEST-FIXTURE" so they can never be mistaken for real data.
# ======================================================================
def fixture_planet(name, radius, period, mass=None, provenance=None, spectype=None, host="TEST-FIXTURE-STAR"):
    return {
        "pl_name": name, "hostname": host, "pl_rade": radius, "pl_bmasse": mass,
        "pl_orbper": period, "pl_eqt": None, "pl_insol": None, "st_teff": None, "st_rad": None,
        "sy_dist": None, "disc_year": None, "discoverymethod": None, "ra": None, "dec": None,
        "pl_bmassprov": provenance, "pl_radeerr1": 0.1, "pl_radeerr2": -0.1,
        "pl_bmasseerr1": None, "pl_bmasseerr2": None, "st_spectype": spectype,
    }


# Deliberately NOT in any sorted order: the tools must sort them themselves.
FIXTURE_PLANETS = [
    fixture_planet("TEST-FIXTURE-2 c", 1.20, 9.5),
    fixture_planet("TEST-FIXTURE-1 b", 0.95, 4.0, mass=0.9, provenance="Mass", spectype="M3 V", host="TEST-FIXTURE-M-STAR"),
    fixture_planet("TEST-FIXTURE-3 d", 0.80, 12.0),
    # honesty-rule fixtures (section 9)
    fixture_planet("TEST-FIXTURE-4 e", 1.05, 7.0, mass=0.972, provenance="M-R relationship"),
    fixture_planet("TEST-FIXTURE-5 f", 0.95, 3.0, mass=0.972, provenance="M-R relationship"),
    fixture_planet("TEST-FIXTURE-6 g", 1.0004, 5.0, mass=1.3, provenance=None),
    fixture_planet("TEST-FIXTURE-7 h", 1.0005, 6.0, mass=1.3, provenance="Mass"),
]
FIXTURE_ARCHIVE_URL = "https://exoplanetarchive.ipac.caltech.edu/TAP/sync?query=TEST-FIXTURE"
archive_queries = []  # every ADQL query the REAL tool functions built


def fixture_run_query(adql):
    """TEST FIXTURE for tools.exoplanets.run_query (the only network part of the exoplanet tools)."""
    archive_queries.append(adql)
    names = re.findall(r"'([^']*)'", adql)
    if "pl_name IN" in adql or "pl_name =" in adql:
        rows = [p for p in FIXTURE_PLANETS if p["pl_name"] in names]
    else:  # a search: apply the radius/period filters the REAL tool wrote into the query
        rows = FIXTURE_PLANETS
        for column, operator, number in re.findall(r"(pl_rade|pl_orbper) (<=|>=) ([\d.]+)", adql):
            limit = float(number)
            rows = [p for p in rows if p[column] is not None
                    and (p[column] <= limit if operator == "<=" else p[column] >= limit)]
    return copy.deepcopy(rows), FIXTURE_ARCHIVE_URL  # unsorted, like a server that ignores ORDER BY


def fixture_simbad_query(url, adql, timeout):
    """TEST FIXTURE for tools.simbad._query (one made-up object)."""
    if "FROM basic" in adql:
        return [{"oid": 1, "main_id": "TEST FIXTURE OBJECT", "otype": "G", "ra": 10.0, "dec": 41.0}]
    if "FROM mesDistance" in adql:
        return [{"dist": 1.0, "plus_err": None, "minus_err": None, "unit": "Mpc", "method": "test", "bibcode": "TEST"}]
    return [{"filter": "V", "flux": 3.4, "flux_err": None, "bibcode": "TEST"}]


def fixture_nasa_get(url, params=None, timeout=None):
    """TEST FIXTURE for the NASA Image Library search (one made-up picture)."""
    item = {
        "data": [{"nasa_id": "TEST-FIXTURE-IMAGE", "title": "TEST FIXTURE Orion Nebula picture",
                  "keywords": ["Orion Nebula"], "description": "Made up for the offline test.",
                  "date_created": "2000-01-01T00:00:00Z"}],
        "links": [{"rel": "preview", "href": "https://images-assets.nasa.gov/image/TEST-FIXTURE/thumb.jpg"}],
    }
    return SimpleNamespace(status_code=200, url="https://images-api.nasa.gov/search?q=TEST-FIXTURE",
                           json=lambda: {"collection": {"items": [item]}})


REAL_RUN_QUERY = exoplanets.run_query  # kept to test its timeout handling (with a fake network)
exoplanets.run_query = fixture_run_query
simbad._query = fixture_simbad_query
nasa_images.httpx = SimpleNamespace(get=fixture_nasa_get, TimeoutException=httpx.TimeoutException,
                                    HTTPError=httpx.HTTPError)


# ======================================================================
# TEST FAKE - stands in for google.genai.Client in THIS script only.
# Its answers are scripted below; they are never shown as real data.
# ======================================================================
class FakeGeminiClient:
    def __init__(self, outcomes):
        self.outcomes = list(outcomes)
        self.requests = []  # (contents, config) of every generate_content call
        self.models = self

    def generate_content(self, model, contents, config=None):
        self.requests.append((copy.deepcopy(contents), config))
        if not self.outcomes:
            raise AssertionError("TEST: the fake Gemini client ran out of scripted answers")
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


def use_fake(outcomes, budget=100) -> FakeGeminiClient:
    fake = FakeGeminiClient(outcomes)
    gemini_client.get_client = lambda user_key=None: fake
    gemini_client.time.sleep = lambda seconds: None
    os.environ["GEMINI_DAILY_BUDGET"] = str(budget)
    gemini_client.budget.__init__()  # count from zero again
    archive_queries.clear()
    return fake


def fake_tool_calls(*calls):
    """TEST FAKE answer: Gemini asks for one or more tool calls (name, arguments)."""
    parts = [types.Part(function_call=types.FunctionCall(name=name, args=args)) for name, args in calls]
    return types.GenerateContentResponse(candidates=[types.Candidate(content=types.Content(role="model", parts=parts))])


def fake_text(text="TEST FAKE: research done."):
    """TEST FAKE answer: Gemini is done and replies with text (no tool call)."""
    return types.GenerateContentResponse(
        candidates=[types.Candidate(content=types.Content(role="model", parts=[types.Part(text=text)]))]
    )


def fake_report(findings=None, summary="TEST FAKE summary.", **fields):
    """TEST FAKE structured report (what Gemini would return for AgentReport)."""
    report = AgentReport(
        title="TEST FAKE report", summary=summary,
        findings=findings if findings is not None else [Finding(statement="TEST FAKE finding", kind="interpretation", evidence=[])],
        comparison_notes=fields.get("comparison_notes", []), missing_data=[], limitations=["TEST FAKE"],
        suggested_follow_ups=["TEST FAKE follow-up?"],
    )
    return types.GenerateContentResponse(
        candidates=[types.Candidate(content=types.Content(role="model", parts=[types.Part(text=report.model_dump_json())]))],
        parsed=report,
    )


def api_error(code, status, message):
    error_class = errors.ServerError if code >= 500 else errors.ClientError
    return error_class(code, {"error": {"code": code, "status": status, "message": message}})


def daily_limit():
    return api_error(429, "RESOURCE_EXHAUSTED", "Quota exceeded. quotaId: GenerateRequestsPerDayPerProjectPerModel-FreeTier")


def function_responses(request) -> list:
    """The function responses (tool results) the agent sent to Gemini in one request."""
    contents, _ = request
    return [part.function_response for content in contents if isinstance(content, types.Content)
            for part in (content.parts or []) if part.function_response]


def prompt_text(request) -> str:
    contents, _ = request
    texts = []
    for content in contents:
        if isinstance(content, str):
            texts.append(content)
        elif isinstance(content, types.Content):
            texts += [part.text for part in content.parts or [] if part.text]
    return "\n".join(texts)


client = TestClient(main.app)


# ---------- 1. the loop runs the REAL tool functions and returns real results ----------
print("REAL TOOL FUNCTIONS IN THE LOOP")
fake = use_fake([
    fake_tool_calls(("search_exoplanets", {"min_radius": 0.8, "max_radius": 1.25, "max_period": 15, "limit": 3})),
    fake_tool_calls(("compare_exoplanets", {"names": ["TEST-FIXTURE-1 b", "TEST-FIXTURE-2 c", "TEST-FIXTURE-3 d"]})),
    fake_text(),
    fake_report([
        Finding(statement="TEST-FIXTURE-1 b has a radius of 0.95 $R_\\oplus$.", kind="retrieved", evidence=["call_1"]),
        Finding(statement="It is the closest to Earth's size of the three.", kind="interpretation", evidence=["call_2"]),
    ]),
])
response = client.post("/api/agent/run", json={"question": "Find Earth-sized planets with short periods."})
body = response.json()
check("route answers 200 with the expected fields", response.status_code == 200 and all(
    k in body for k in ("session_id", "steps", "report", "retrieved_data", "notes", "gemini_calls_used")))
check("Gemini chose 2 tools -> 2 steps with ids call_1, call_2",
      [(s["id"], s["tool"]) for s in body["steps"]] == [("call_1", "search_exoplanets"), ("call_2", "compare_exoplanets")])
check("the REAL search_exoplanets built the archive query from Gemini's arguments",
      "pl_rade <= 1.25" in archive_queries[0] and "pl_orbper <= 15.0" in archive_queries[0]
      and "ORDER BY pl_name ASC" in archive_queries[0], archive_queries[0][-80:])
check("no TOP in the query (the archive applies TOP before ORDER BY)", "TOP" not in archive_queries[0])
compared = body["retrieved_data"]["call_2"]["result"]
check("the REAL compare_exoplanets did the ranking in Python",
      compared["ranking_by_earth_radius_closeness"][0] == "TEST-FIXTURE-1 b", str(compared["ranking_by_earth_radius_closeness"]))
sent = function_responses(fake.requests[1])
check("the real result was sent back to Gemini (with its call id)",
      sent and sent[0].response["call_id"] == "call_1" and len(sent[0].response["output"]["planets"]) == 3)
check("search sorted ALL matches in Python, then kept `limit` (3 of 7)",
      [p["pl_name"] for p in body["retrieved_data"]["call_1"]["result"]["planets"]]
      == ["TEST-FIXTURE-1 b", "TEST-FIXTURE-2 c", "TEST-FIXTURE-3 d"]
      and body["retrieved_data"]["call_1"]["result"]["total_matches"] == 7)
check("retrieved_data keeps the source (name, url, retrieved_at)",
      body["retrieved_data"]["call_1"]["source"]["name"] == "NASA Exoplanet Archive"
      and body["retrieved_data"]["call_1"]["source"]["url"] == FIXTURE_ARCHIVE_URL
      and body["retrieved_data"]["call_1"]["source"]["retrieved_at"])
step = body["steps"][0]
check("each step records tool, arguments, summary, duration, error flag",
      step["arguments"]["max_radius"] == 1.25 and "3 of 7 matching planets returned" in step["result_summary"]
      and isinstance(step["duration_ms"], int) and step["error"] is False, step["result_summary"])
check("report is structured, with the LaTeX cleaned up",
      body["report"]["findings"][0]["statement"] == "TEST-FIXTURE-1 b has a radius of 0.95 Earth radii.",
      body["report"]["findings"][0]["statement"])
check("every Gemini request is counted (3 research + 1 report = 4)", body["gemini_calls_used"] == 4 and len(fake.requests) == 4)
check("the report call uses structured output (AgentReport) and no tools",
      fake.requests[3][1].response_schema is AgentReport and not fake.requests[3][1].tools)
check("the research calls declare all five tools",
      sorted(d.name for d in fake.requests[0][1].tools[0].function_declarations) == sorted(agent.TOOLS))
first_session = body["session_id"]

# ---------- 2. parallel function calls ----------
print("\nPARALLEL CALLS")
fake = use_fake([
    fake_tool_calls(("get_exoplanet_details", {"name": "TEST-FIXTURE-1 b"}),
                    ("get_exoplanet_details", {"name": "TEST-FIXTURE-2 c"})),
    fake_text(),
    fake_report(),
])
result = agent.run_agent("Details for two planets")
check("two calls in one Gemini turn -> both run", [s["id"] for s in result["steps"]] == ["call_1", "call_2"]
      and all(not s["error"] for s in result["steps"]))
check("both came from the same Gemini request", result["steps"][0]["requested_in_gemini_call"] == result["steps"][1]["requested_in_gemini_call"])
check("both results go back to Gemini in one reply", len(function_responses(fake.requests[1])) == 2)

# ---------- 3. maximum 6 tool calls ----------
print("\nMAX 6 TOOL CALLS")
detail_call = ("get_exoplanet_details", {"name": "TEST-FIXTURE-1 b"})
fake = use_fake([fake_tool_calls(detail_call)] * 4 + [fake_tool_calls(detail_call, detail_call, detail_call), fake_report()])
result = agent.run_agent("Keep calling tools")
ran = [s for s in result["steps"] if not s["error"]]
skipped = [s for s in result["steps"] if s["error"]]
check("only 6 tool calls run", len(ran) == 6 and result["tool_calls_used"] == 6, f"ran={len(ran)}")
check("the 7th call (asked in parallel) is answered as 'not run', not executed",
      len(skipped) == 1 and "limit of 6 tool calls" in skipped[0]["result_summary"])
check("then the final report is forced (no more research calls)", result["report"] is not None
      and len(fake.requests) == 6 and fake.requests[-1][1].response_schema is AgentReport)
check("a note explains the limit", any("limit of 6 tool calls" in n for n in result["notes"]))

fake = use_fake([fake_tool_calls(detail_call)] * 2 + [fake_report()])
result = agent.run_agent("Keep calling tools, one at a time", max_gemini_calls=3)
check("per-run Gemini limit: research stops early to keep 1 call for the report",
      result["gemini_calls_used"] == 3 and result["report"] is not None and len(fake.requests) == 3,
      f"calls={result['gemini_calls_used']}")

# ---------- 4. unknown tool and bad arguments ----------
print("\nUNKNOWN TOOL AND BAD ARGUMENTS")
fake = use_fake([
    fake_tool_calls(("launch_rocket", {"target": "Mars"}),
                    ("search_exoplanets", {"max_radius": "small"}),
                    ("search_exoplanets", {"radius": 1}),
                    ("search_exoplanets", {"min_radius": 2, "max_radius": 1})),
    fake_text(),
    fake_report(),
])
result = agent.run_agent("Do something odd")
errors_seen = [s for s in result["steps"] if s["error"]]
check("unknown tool -> error result, no crash", result["report"] is not None and errors_seen[0]["tool"] == "launch_rocket"
      and "Unknown tool" in errors_seen[0]["result_summary"])
check("wrong argument type -> error result", "must be a number" in errors_seen[1]["result_summary"], errors_seen[1]["result_summary"])
check("unknown argument -> error result", "Unknown parameter" in errors_seen[2]["result_summary"])
check("tool refuses the input (min > max) -> error result", "Invalid input" in errors_seen[3]["result_summary"],
      errors_seen[3]["result_summary"])
replies = function_responses(fake.requests[1])
check("Gemini receives an 'error' for each, never fake data",
      len(replies) == 4 and all("error" in r.response and "output" not in r.response for r in replies))
check("failed calls are not in retrieved_data", result["retrieved_data"] == {})

# ---------- 5. evidence rules ----------
print("\nEVIDENCE AND LINK RULES")
simbad._cache.clear()
fake = use_fake([
    fake_tool_calls(("get_astronomical_object_information", {"name": "TEST FIXTURE OBJECT"}),
                    ("search_nasa_images", {"query": "Orion Nebula", "limit": 2})),
    fake_text(),
    fake_report(
        [
            Finding(statement="Retrieved with good evidence.", kind="retrieved", evidence=["call_1"]),
            Finding(statement="Retrieved but no evidence at all.", kind="retrieved", evidence=[]),
            Finding(statement="Retrieved with a made-up call id.", kind="retrieved", evidence=["call_99"]),
            Finding(statement="See https://made-up.example.com/fake-page for details.", kind="interpretation", evidence=[]),
        ],
        summary="Data from https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=TEST+FIXTURE+OBJECT and "
                "https://images.nasa.gov/details/TEST-FIXTURE-IMAGE.",
    ),
])
os.environ["SIMBAD_TAP_URLS"] = "https://simbad.cfa.harvard.edu/simbad/sim-tap/sync"
result = agent.run_agent("Tell me about an object")
findings = result["report"]["findings"]
check("'retrieved' with a valid call id stays 'retrieved'", findings[0]["kind"] == "retrieved" and findings[0]["evidence"] == ["call_1"])
check("'retrieved' with NO evidence -> downgraded to 'interpretation'", findings[1]["kind"] == "interpretation")
check("'retrieved' with an invented call id -> id dropped and downgraded",
      findings[2]["kind"] == "interpretation" and findings[2]["evidence"] == [])
check("notes explain the downgrades", sum("shown as an interpretation" in n for n in result["notes"]) == 2)
check("invented URL is removed", "made-up.example.com" not in findings[3]["statement"]
      and "[link removed]" in findings[3]["statement"], findings[3]["statement"])
check("a note says which link was removed", any("made-up.example.com" in n and "Removed a link" in n for n in result["notes"]))
check("URLs that came from tool results are kept",
      "simbad.cfa.harvard.edu/simbad/sim-id" in result["report"]["summary"]
      and "images.nasa.gov/details/TEST-FIXTURE-IMAGE" in result["report"]["summary"], result["report"]["summary"][:80])
check("SIMBAD and NASA image results carry their sources",
      result["retrieved_data"]["call_1"]["source"]["name"] == "SIMBAD (CDS)"
      and result["retrieved_data"]["call_2"]["source"]["name"] == "NASA Image and Video Library")

# ---------- 6. budget and daily limit stop cleanly ----------
print("\nBUDGET AND DAILY LIMIT")
fake = use_fake([fake_tool_calls(detail_call), fake_tool_calls(detail_call), fake_text(), fake_report()], budget=2)
response = client.post("/api/agent/run", json={"question": "Use up the budget"})
body = response.json()
check("server budget used up mid-run -> 429 'gemini_budget_used_up'",
      response.status_code == 429 and body["error"] == "gemini_budget_used_up", body.get("message", ""))
check("... with the steps made so far (2) and no report", len(body["steps"]) == 2 and body["report"] is None)
check("... and the real data gathered so far", sorted(body["retrieved_data"]) == ["call_1", "call_2"])
check("... and a clear note", any("after 2 tool call(s)" in n for n in body["notes"]), body["notes"][-1])
check("no Gemini request was made beyond the budget", len(fake.requests) == 2 and body["gemini_calls_used"] == 2)

fake = use_fake([fake_tool_calls(detail_call), daily_limit()])
response = client.post("/api/agent/run", json={"question": "Hit the daily limit"})
body = response.json()
check("Google daily limit mid-run -> 429 'gemini_daily_limit' with 1 step",
      response.status_code == 429 and body["error"] == "gemini_daily_limit" and len(body["steps"]) == 1)
check("daily limit -> no retry", len(fake.requests) == 2)
check("the stopped run is kept in its session", client.get(f"/api/agent/session/{body['session_id']}").json()["turns"][0]["stopped"] is not None)

fake = use_fake([])
fake.outcomes = [daily_limit()]
response = client.post("/api/agent/run", json={"question": "Daily limit on the first call"})
check("daily limit on the very first call -> 429 with no steps",
      response.status_code == 429 and response.json()["steps"] == [] and response.json()["report"] is None)

# ---------- 7. follow-up sessions keep context ----------
print("\nFOLLOW-UP SESSIONS")
fake = use_fake([
    fake_tool_calls(("get_exoplanet_details", {"name": "TEST-FIXTURE-3 d"})),
    fake_text(),
    fake_report([
        Finding(statement="From the first question.", kind="retrieved", evidence=["call_2"]),
        Finding(statement="From the follow-up.", kind="retrieved", evidence=["call_3"]),
    ]),
])
response = client.post("/api/agent/run", json={"question": "And what about TEST-FIXTURE-3 d?", "session_id": first_session})
body = response.json()
first_prompt = prompt_text(fake.requests[0])
check("follow-up keeps the same session", response.status_code == 200 and body["session_id"] == first_session)
check("Gemini sees the previous question and answer",
      "Find Earth-sized planets with short periods." in first_prompt and "TEST FAKE summary." in first_prompt)
check("Gemini sees the previous tool results (call_1, call_2)", '"call_1"' in first_prompt and '"call_2"' in first_prompt)
check("new tool calls continue the numbering (call_3)", [s["id"] for s in body["steps"]] == ["call_3"])
check("evidence from the earlier question is still valid",
      [f["kind"] for f in body["report"]["findings"]] == ["retrieved", "retrieved"])
check("retrieved_data includes earlier and new results", sorted(body["retrieved_data"]) == ["call_1", "call_2", "call_3"])
session = client.get(f"/api/agent/session/{first_session}").json()
check("GET /api/agent/session/{id} shows both questions", len(session["turns"]) == 2
      and session["turns"][1]["question"] == "And what about TEST-FIXTURE-3 d?")

real_clock = agent.sessions.clock
agent.sessions.clock = lambda: real_clock() + 2 * 60 * 60 + 1  # 2 hours and 1 second later
check("a session expires after 2 hours", client.get(f"/api/agent/session/{first_session}").status_code == 404)
agent.sessions.clock = real_clock

agent.sessions._sessions.clear()
ids = []
for number in range(21):
    use_fake([fake_text(), fake_report()])
    ids.append(agent.run_agent(f"Question {number}")["session_id"])
check("only the last 20 sessions are kept", agent.sessions.get(ids[0]) is None and agent.sessions.get(ids[1]) is not None
      and agent.sessions.count() == 20)

# ---------- 8. input errors and keys ----------
print("\nINPUT ERRORS AND KEYS")
use_fake([])
response = client.post("/api/agent/run", json={"question": "Follow-up", "session_id": "no-such-session"})
check("unknown session id -> 404 'session_not_found'", response.status_code == 404 and response.json()["error"] == "session_not_found")
response = client.post("/api/agent/run", json={"question": "   "})
check("empty question -> 400 'invalid_question'", response.status_code == 400 and response.json()["error"] == "invalid_question")
user_key = "user-test-key-1234567890"
fake = use_fake([fake_text(), fake_report()], budget=0)
response = client.post("/api/agent/run", json={"question": "With my own key"}, headers={"X-Gemini-Key": user_key})
check("own key (X-Gemini-Key) works even when the server budget is 0", response.status_code == 200 and len(fake.requests) == 2)
check("the key is never in the response", user_key not in response.text and FAKE_SERVER_KEY not in response.text
      and not any(k in response.text for k in REAL_KEYS))
check("/api/status counts agent sessions", "agent_sessions" in client.get("/api/status").json())

# ---------- 9. data honesty: sort_by, full precision, ties, provenance, spectral types ----------
print("\nDATA HONESTY")
archive_queries.clear()
ranked = exoplanets.search_exoplanets(max_radius=1.5, limit=3, sort_by="closest_to_earth_radius")
query = archive_queries[-1]
check("sort_by closest: ORDER BY uses only fixed text and validated numbers",
      "ORDER BY ABS(pl_rade - 1.0) ASC, pl_name ASC" in query and "pl_rade <= 1.5" in query
      and "pl_rade IS NOT NULL" in query and "TOP" not in query, query[-75:])
check("sort_by closest: true ranking over all matches (Python re-sorts the unsorted rows)",
      [p["pl_name"] for p in ranked["planets"]] == ["TEST-FIXTURE-6 g", "TEST-FIXTURE-7 h", "TEST-FIXTURE-1 b"]
      and ranked["total_matches"] == 7, str([p["pl_name"] for p in ranked["planets"]]))
check("the result says the ranking is limited to the search limit", "the first 3 are returned" in ranked["sort_note"])
shortest = exoplanets.search_exoplanets(limit=1, sort_by="shortest_period")
largest = exoplanets.search_exoplanets(limit=1, sort_by="largest_radius")
check("sort_by shortest_period and largest_radius",
      shortest["planets"][0]["pl_name"] == "TEST-FIXTURE-5 f" and largest["planets"][0]["pl_name"] == "TEST-FIXTURE-2 c"
      and "ORDER BY pl_orbper ASC" in archive_queries[-2] and "ORDER BY pl_rade DESC" in archive_queries[-1])
sent_before = len(archive_queries)
for bad in ["pl_rade; DROP TABLE pscomppars", "ABS(pl_rade - 1.0)", "random"]:
    try:
        exoplanets.search_exoplanets(sort_by=bad)
        refused = False
    except exoplanets.InvalidInputError:
        refused = True
    check(f"unknown sort_by {bad!r} is refused before any query", refused and len(archive_queries) == sent_before)
_, problem = agent.check_arguments(agent.TOOLS["search_exoplanets"], {"max_radius": "1 OR 1=1"})
check("a text 'number' never reaches the query (agent check)", problem is not None and "must be a number" in problem, problem)
try:
    exoplanets.search_exoplanets(max_radius="1 OR 1=1")
    refused = False
except exoplanets.InvalidInputError:
    refused = True
check("... and the tool itself refuses it too", refused and len(archive_queries) == sent_before)
_, problem = agent.check_arguments(agent.TOOLS["search_exoplanets"], {"sort_by": "biggest"})
check("Gemini's sort_by is checked against the declared options", problem is not None and "must be one of" in problem, problem)
declared = agent.TOOLS["search_exoplanets"].parameters["properties"]["sort_by"]
check("sort_by is declared to Gemini with all four options",
      declared["enum"] == ["name", "closest_to_earth_radius", "shortest_period", "largest_radius"])

compared = exoplanets.compare_exoplanets(["TEST-FIXTURE-4 e", "TEST-FIXTURE-5 f", "TEST-FIXTURE-6 g", "TEST-FIXTURE-7 h"])
by_name = {p["pl_name"]: p for p in compared["planets"]}
check("full precision: ratios are not rounded",
      by_name["TEST-FIXTURE-6 g"]["comparison"]["radius_ratio_vs_smallest"] == 1.0004 / 0.95, 
      str(by_name["TEST-FIXTURE-6 g"]["comparison"]["radius_ratio_vs_smallest"]))
check("exact tie: 0.95 and 1.05 are both exactly 0.05 from 1 Earth radius -> same rank, listed in ties",
      by_name["TEST-FIXTURE-4 e"]["comparison"]["rank_by_earth_radius_closeness"]
      == by_name["TEST-FIXTURE-5 f"]["comparison"]["rank_by_earth_radius_closeness"] == 3
      and compared["ties"] and sorted(compared["ties"][0]["planets"]) == ["TEST-FIXTURE-4 e", "TEST-FIXTURE-5 f"])
check("no fake tie from rounding: 1.0004 and 1.0005 (equal at 3 decimals) keep ranks 1 and 2",
      by_name["TEST-FIXTURE-6 g"]["comparison"]["rank_by_earth_radius_closeness"] == 1
      and by_name["TEST-FIXTURE-7 h"]["comparison"]["rank_by_earth_radius_closeness"] == 2
      and len(compared["ties"]) == 1)
check("duplicate masses from a mass-radius estimate are flagged",
      any("TEST-FIXTURE-4 e" in n and "estimated from a mass-radius relation" in n for n in compared["mass_notes"]),
      compared["mass_notes"][0][:90] if compared["mass_notes"] else "")
check("duplicate masses that are not estimates are not called estimates",
      any("TEST-FIXTURE-6 g" in n and "estimated" not in n for n in compared["mass_notes"]))
check("each planet carries its mass basis and uncertainties",
      by_name["TEST-FIXTURE-4 e"]["mass_basis"] == "estimated from a mass-radius relation, not directly measured"
      and by_name["TEST-FIXTURE-6 g"]["mass_basis"] == "mass value (method not stated in the retrieved data)"
      and by_name["TEST-FIXTURE-7 h"]["mass_basis"] == "measured mass"
      and by_name["TEST-FIXTURE-4 e"]["pl_radeerr1"] == 0.1)

fake = use_fake([
    fake_tool_calls(("compare_exoplanets", {"names": ["TEST-FIXTURE-4 e", "TEST-FIXTURE-6 g", "TEST-FIXTURE-7 h"]}),
                    ("get_exoplanet_details", {"name": "TEST-FIXTURE-1 b"})),
    fake_text(),
    fake_report(
        [
            Finding(statement="TEST-FIXTURE-4 e has a measured mass of 0.972 Earth masses.", kind="retrieved", evidence=["call_1"]),
            Finding(statement="TEST-FIXTURE-6 g has a measured mass of 1.3 Earth masses.", kind="retrieved", evidence=["call_1"]),
            Finding(statement="TEST-FIXTURE-7 h has a measured mass of 1.3 Earth masses.", kind="retrieved", evidence=["call_1"]),
            Finding(statement="TEST-FIXTURE-4 e orbits an M dwarf.", kind="retrieved", evidence=["call_1"]),
            Finding(statement="TEST-FIXTURE-1 b orbits an M dwarf (spectral type M3 V).", kind="retrieved", evidence=["call_2"]),
        ],
        summary="TEST-FIXTURE-4 e is the closest match. Its star is a K dwarf.",
        comparison_notes=["TEST-FIXTURE-1 b orbits an M3 V star."],
    ),
])
result = agent.run_agent("Compare the fixture planets")
f = result["report"]["findings"]
check("'measured' for an M-R estimated mass gets the correct wording",
      "estimated from a mass-radius relation, not directly measured" in f[0]["statement"], f[0]["statement"])
check("'measured' with no provenance -> 'method not stated in the retrieved data'",
      "method not stated in the retrieved data" in f[1]["statement"], f[1]["statement"])
check("'measured' for a real measurement (provenance 'Mass') stays as written",
      f[2]["statement"] == "TEST-FIXTURE-7 h has a measured mass of 1.3 Earth masses.")
check("notes explain the mass-wording corrections", sum("called a mass 'measured'" in n for n in result["notes"]) == 2)
check("spectral type without a retrieved st_spectype -> downgraded to interpretation", f[3]["kind"] == "interpretation")
check("spectral type WITH a retrieved st_spectype stays retrieved", f[4]["kind"] == "retrieved")
check("summary: unsupported spectral-type sentence labelled 'Interpretation:'",
      result["report"]["summary"] == "TEST-FIXTURE-4 e is the closest match. Interpretation: Its star is a K dwarf.",
      result["report"]["summary"])
check("comparison note with a retrieved spectral type is left as is",
      result["report"]["comparison_notes"] == ["TEST-FIXTURE-1 b orbits an M3 V star."])
check("the system instruction contains the new honesty rules",
      all(text in agent.SYSTEM_INSTRUCTION for text in
          ("estimated from a mass-radius relation, not directly measured",
           "method not stated in the retrieved data", "st_spectype", '"Interpretation:"',
           'sort_by="closest_to_earth_radius"', "uncertainties")))

# ---------- 9b. negated "measured" and complete rankings (regressions from the first real report) ----------
print("\nNEGATED 'MEASURED' AND COMPLETE RANKINGS")
# TEST DATA ONLY: rows copied from the scenario in the first real AI Scientist report (real planet
# names, values as reported there). They exist only in this script and are never used by the app.
MR_BASIS = "estimated from a mass-radius relation, not directly measured"


def test_row(name, radius, mass=None, provenance=None):
    basis = None
    if mass is not None:
        basis = MR_BASIS if provenance == "M-R relationship" else ("measured mass" if provenance == "Mass" else None)
    return {"pl_name": name, "hostname": name.rsplit(" ", 1)[0], "pl_rade": radius, "pl_bmasse": mass,
            "pl_bmassprov": provenance, "mass_basis": basis, "st_spectype": None}


SCENARIO = [  # the 10 search results, sorted by closeness to 1.0 Earth radius
    test_row("EPIC 201833600 c", 1.0, 0.972, "M-R relationship"),
    test_row("EPIC 206215704 b", 1.0, 0.972, "M-R relationship"),
    test_row("K2-229 b", 1.0, 0.972, "M-R relationship"),
    test_row("K2-239 c", 1.0, 0.972, "M-R relationship"),
    test_row("Kepler-1417 b", 1.0, 0.972, "M-R relationship"),
    test_row("Kepler-1464 c", 1.0, 0.972, "M-R relationship"),
    test_row("Kepler-392 b", 1.0, 0.972, "M-R relationship"),
    test_row("TOI-2267 b", 1.0, 0.972, "M-R relationship"),
    test_row("Kepler-1800 b", 0.997, 0.97, "M-R relationship"),
    test_row("TOI-214 b", 0.996, 0.8, "Mass"),
]


def run_rules(findings=(), summary="TEST summary.", comparison_notes=(), planets=SCENARIO):
    report = AgentReport(title="TEST", summary=summary,
                         findings=[Finding(statement=t, kind="retrieved", evidence=["call_1"]) for t in findings],
                         comparison_notes=list(comparison_notes), missing_data=[], limitations=[],
                         suggested_follow_ups=[])
    return apply_report_rules(report, {"call_1"}, set(), {"call_1": copy.deepcopy(planets)})


EXACT_SENTENCE = ("EPIC 201833600 c, EPIC 206215704 b, K2-229 b, K2-239 c and Kepler-1417 b all have radii of "
                  "1.0 Earth radii; their masses are estimated from a mass-radius relation rather than directly measured.")
NEGATED = [
    EXACT_SENTENCE,
    "The mass of EPIC 201833600 c (0.972 Earth masses) is not directly measured.",
    "The mass of EPIC 201833600 c is not measured.",
    "EPIC 201833600 c's mass comes from a model instead of being measured.",
    "EPIC 201833600 c has an unmeasured mass; the archive gives a model value.",
    "The mass of EPIC 201833600 c is estimated, not measured.",
    "The mass of EPIC 201833600 c has never been measured.",
    "The mass of EPIC 201833600 c hasn't been measured.",
]
for sentence in NEGATED:
    fixed, notes = run_rules(findings=[sentence])
    check(f"negation is no claim: '{sentence[-48:]}'",
          fixed.findings[0].statement == sentence and not any("called a mass 'measured'" in n for n in notes),
          "; ".join(notes)[:120])
fixed, notes = run_rules(summary=EXACT_SENTENCE)
check("the exact sentence from the real report, in the SUMMARY, is left alone too",
      fixed.summary == EXACT_SENTENCE and not any("measured" in n for n in notes))

WRONG = [
    ("EPIC 201833600 c has a measured mass of 0.972 Earth masses.", "EPIC 201833600 c"),
    ("Kepler-1800 b's mass was measured at 0.97 Earth masses.", "Kepler-1800 b"),
    # a negation in ANOTHER clause does not hide the claim
    ("TOI-214 b is not the largest; K2-229 b has a measured mass of 0.972 Earth masses.", "K2-229 b"),
]
for sentence, planet in WRONG:
    fixed, notes = run_rules(findings=[sentence])
    check(f"real wrong claim still caught: '{sentence[:50]}'",
          MR_BASIS in fixed.findings[0].statement and any(f"for {planet} the archive gives" in n for n in notes),
          "; ".join(notes)[:120])
fixed, notes = run_rules(findings=["TOI-214 b has a measured mass of 0.8 Earth masses."])
check("a correct 'measured' (provenance 'Mass') is still left alone",
      fixed.findings[0].statement == "TOI-214 b has a measured mass of 0.8 Earth masses." and not notes, str(notes))
fixed, notes = run_rules(findings=["TOI-214 b has a measured mass of 0.8 Earth masses, while K2-229 b's mass is "
                                   "estimated, not measured."])
check("measured claim for one planet + negation for another: no false correction",
      not any("called a mass 'measured'" in n for n in notes), str(notes))

# The ranking from the real report: 5 of the 8 planets at exactly 1.0, then TOI-214 b (0.996).
REAL_NOTES = [
    "EPIC 201833600 c, EPIC 206215704 b, K2-229 b, K2-239 c and Kepler-1417 b share an exact tie for rank 1 "
    "(radius 1.0 Earth radii).",
    "TOI-214 b ranks next, with a radius of 0.996 Earth radii.",
]
fixed, notes = run_rules(comparison_notes=REAL_NOTES)
ranking = [n for n in notes if "not mentioned in the ranking" in n]
check("incomplete ranking -> a backend note", len(ranking) == 1, ranking[0][:150] if ranking else str(notes))
check("... naming exactly the 3 other planets at 1.0 and Kepler-1800 b (0.997, closer than TOI-214 b)",
      ranking and ranking[0].startswith("Comparison notes: retrieved planets not mentioned in the ranking: "
                                        "Kepler-1464 c, Kepler-392 b, TOI-2267 b, Kepler-1800 b ("))
check("... and the report text is not changed", fixed.comparison_notes == REAL_NOTES)

COMPLETE_NOTES = [
    "EPIC 201833600 c, EPIC 206215704 b, K2-229 b, K2-239 c, Kepler-1417 b, Kepler-1464 c, Kepler-392 b and "
    "TOI-2267 b share an exact tie for rank 1 (1.0 Earth radii).",
    "Kepler-1800 b (0.997) ranks next, then TOI-214 b (0.996).",
]
fixed, notes = run_rules(comparison_notes=COMPLETE_NOTES)
check("complete ranking (all 10 named) -> no note", not any("not mentioned in the ranking" in n for n in notes), str(notes))
fixed, notes = run_rules(comparison_notes=["Kepler-1800 b ranks first, ahead of TOI-214 b."],
                         planets=[r for r in SCENARIO if r["pl_rade"] < 1.0])
check("only the planets that were retrieved count (2 retrieved, both named) -> no note",
      not any("not mentioned in the ranking" in n for n in notes), str(notes))
fixed, notes = run_rules(comparison_notes=["TOI-214 b has the largest mass of these planets."])
check("no rank or tie words -> no ranking check", not any("not mentioned in the ranking" in n for n in notes))
check("rule 13 (complete rankings) is in the system and report instructions",
      "Never write \"ranks next\" or \"shares rank 1\" unless all retrieved planets were considered" in agent.SYSTEM_INSTRUCTION
      and "rule 13" in agent.REPORT_INSTRUCTIONS)

# ---------- 10. timeouts: never crash the run ----------
print("\nTIMEOUTS")
import httpx2  # noqa: E402  (the HTTP library the Gemini SDK uses)

fake = use_fake([fake_tool_calls(detail_call), httpx2.ReadTimeout("TEST FAKE: Gemini read timeout")])
response = client.post("/api/agent/run", json={"question": "Gemini times out"})
body = response.json()
check("Gemini ReadTimeout (httpx2) -> clean 502 'gemini_unavailable', not a crash",
      response.status_code == 502 and body["error"] == "gemini_unavailable", body.get("message", ""))
check("... message says Gemini did not answer in time", f"did not answer within {gemini_client.timeout_seconds()} seconds" in body["message"])
check("... the steps so far are kept", len(body["steps"]) == 1 and body["report"] is None)
check("... and the failed stage is named", body["failed_stage"] == "Gemini call 2 (research)", body["failed_stage"])

saved_timeout = os.environ.pop("GEMINI_TIMEOUT_SECONDS", None)
default_timeout = gemini_client.timeout_seconds()
os.environ["GEMINI_TIMEOUT_SECONDS"] = "30"
from_env = gemini_client.timeout_seconds()
os.environ["GEMINI_TIMEOUT_SECONDS"] = "not a number"
bad_value = gemini_client.timeout_seconds()
os.environ.pop("GEMINI_TIMEOUT_SECONDS")
if saved_timeout is not None:
    os.environ["GEMINI_TIMEOUT_SECONDS"] = saved_timeout
check("GEMINI_TIMEOUT_SECONDS: default 90, read from .env, bad value -> 90",
      (default_timeout, from_env, bad_value) == (90, 30, 90), f"{default_timeout}, {from_env}, {bad_value}")

fake = use_fake([fake_tool_calls(detail_call), httpx2.RemoteProtocolError("TEST FAKE: dropped"), fake_text(), fake_report()])
result = agent.run_agent("Connection drops once")
check("agent: one dropped Gemini connection -> retried, report produced (retry counted: 4 calls)",
      result["report"] is not None and result["gemini_calls_used"] == 4, str(result["gemini_calls_used"]))
fake = use_fake([fake_tool_calls(detail_call), httpx2.RemoteProtocolError("TEST FAKE"), httpx2.ReadError("TEST FAKE")])
response = client.post("/api/agent/run", json={"question": "Connection drops twice"})
body = response.json()
check("agent: dropped twice -> clear 502 with the steps so far and a note saying 'connection dropped twice'",
      response.status_code == 502 and len(body["steps"]) == 1
      and any("connection dropped twice" in note for note in body["notes"]), body.get("message", ""))

def fixture_timeout(adql):
    raise httpx.ReadTimeout("TEST FIXTURE: archive read timeout")

exoplanets.run_query = fixture_timeout
fake = use_fake([fake_tool_calls(("search_exoplanets", {"max_radius": 1.2})), fake_text(), fake_report()])
result = agent.run_agent("Archive times out")
exoplanets.run_query = fixture_run_query
check("tool ReadTimeout -> error result for that step, the run continues to a report",
      result["steps"][0]["error"] and "did not answer in time" in result["steps"][0]["result_summary"]
      and result["report"] is not None, result["steps"][0]["result_summary"])

attempts = []
def fixture_slow_get(url, params=None, timeout=None):
    attempts.append(timeout)
    raise httpx.ReadTimeout("TEST FIXTURE: archive read timeout")

exoplanets.httpx = SimpleNamespace(get=fixture_slow_get, TimeoutException=httpx.TimeoutException, HTTPError=httpx.HTTPError)
exoplanets.run_query = REAL_RUN_QUERY
outcome = agent.execute_tool_call("search_exoplanets", {"max_radius": 1.2})
exoplanets.run_query = fixture_run_query
exoplanets.httpx = httpx
check("real run_query: timeout -> 1 retry, then a clear error step",
      len(attempts) == 2 and outcome["error"] and "no answer within 30 seconds" in outcome["summary"], outcome["summary"])

fake = use_fake([fake_tool_calls(detail_call), RuntimeError("TEST FAKE: something unexpected with secret-looking text")])
response = client.post("/api/agent/run", json={"question": "Something unexpected"})
body = response.json()
check("unexpected error -> clean 500 'agent_failed' with the steps so far",
      response.status_code == 500 and body["error"] == "agent_failed" and len(body["steps"]) == 1, body.get("message", ""))
check("... the message names the stage and type only (not the error's text)",
      "RuntimeError" in body["message"] and "secret-looking" not in response.text)
session = client.get(f"/api/agent/session/{body['session_id']}")
check("... and the session is not stuck 'running'", session.json()["running"] is False)

# ---------- 11. live stream: POST /api/agent/stream (Server-Sent Events) ----------
print("\nLIVE STREAM (SSE)")
import json  # noqa: E402


def read_stream(response) -> list[tuple[str, dict]]:
    """Split a Server-Sent Events body into (event name, data) pairs."""
    events = []
    for block in response.text.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines())
        events.append((lines["event"], json.loads(lines["data"])))
    return events


fake = use_fake([
    fake_tool_calls(("search_exoplanets", {"max_radius": 1.25, "limit": 3})),
    fake_tool_calls(("get_exoplanet_details", {"name": "TEST-FIXTURE-1 b"}), ("search_exoplanets", {"min_radius": 5, "max_radius": 1})),
    fake_text(),
    fake_report([Finding(statement="TEST-FIXTURE-1 b has a radius of 0.95.", kind="retrieved", evidence=["call_1"])]),
])
response = client.post("/api/agent/stream", json={"question": "Stream: Earth-sized planets"})
events = read_stream(response)
names = [name for name, _ in events]
check("stream answers 200 as text/event-stream",
      response.status_code == 200 and response.headers["content-type"].startswith("text/event-stream"))
check("events come in order: start, (status, step_started, step)..., report, done",
      names[0] == "start" and names[-2:] == ["report", "done"] and "error" not in names, " ".join(names))
steps = [data for name, data in events if name == "step"]
started = [data["id"] for name, data in events if name == "step_started"]
check("one 'step' event per tool call, ids call_1..call_3, each after its 'step_started'",
      [s["id"] for s in steps] == ["call_1", "call_2", "call_3"] == started
      and all(names.index("step_started") < names.index("step") for _ in [0]), str([s["id"] for s in steps]))
check("step events carry tool, arguments, summary, duration and ok",
      all({"tool", "arguments", "result_summary", "duration_ms", "ok", "error"} <= set(s) for s in steps)
      and steps[0]["arguments"] == {"max_radius": 1.25, "limit": 3})
check("a failed tool call is a step with ok = false (the stream goes on)",
      steps[2]["ok"] is False and steps[2]["error"] is True and steps[0]["ok"] is True, steps[2]["result_summary"])
check("'status' events name each Gemini call",
      [d["stage"] for n, d in events if n == "status"][:1] == ["Gemini call 1 (research)"]
      and [d["stage"] for n, d in events if n == "status"][-1] == "Gemini call 4 (report)")
report_event = events[-2][1]
check("the 'report' event is the same result as /api/agent/run (report, retrieved_data, notes, calls used)",
      report_event["report"]["title"] == "TEST FAKE report" and sorted(report_event["retrieved_data"]) == ["call_1", "call_2"]
      and report_event["gemini_calls_used"] == 4 and "notes" in report_event
      and report_event["session_id"] == events[0][1]["session_id"])
stream_session = events[0][1]["session_id"]

fake = use_fake([fake_tool_calls(detail_call), fake_text(), fake_report()])
response = client.post("/api/agent/stream", json={"question": "Stream follow-up", "session_id": stream_session})
events = read_stream(response)
check("follow-up in the same session: start says follow_up, ids continue (call_4)",
      events[0][1] == {"session_id": stream_session, "question": "Stream follow-up", "follow_up": True}
      and [d["id"] for n, d in events if n == "step"] == ["call_4"])

fake = use_fake([fake_tool_calls(detail_call), httpx2.ReadTimeout("TEST FAKE: Gemini read timeout")])
response = client.post("/api/agent/stream", json={"question": "Stream: Gemini times out"})
events = read_stream(response)
names = [name for name, _ in events]
error_event = events[-2][1]
check("Gemini timeout mid-stream -> step, then 'error', then 'done' (no 'report')",
      names[0] == "start" and names[-2:] == ["error", "done"] and "report" not in names and "step" in names, " ".join(names))
check("... the error event has a clear message, status 502, the failed stage and the steps so far",
      error_event["error"] == "gemini_unavailable" and error_event["status"] == 502
      and "did not answer within" in error_event["message"] and error_event["failed_stage"] == "Gemini call 2 (research)"
      and len(error_event["steps"]) == 1, error_event["message"])

fake = use_fake([fake_tool_calls(detail_call), fake_text(), fake_report()], budget=2)
events = read_stream(client.post("/api/agent/stream", json={"question": "Stream: budget"}))
check("server budget used up -> 'error' event 'gemini_budget_used_up' (429) with the steps so far",
      events[-2][0] == "error" and events[-2][1]["error"] == "gemini_budget_used_up" and events[-2][1]["status"] == 429
      and len(events[-2][1]["steps"]) == 1, events[-2][1].get("message", ""))

fake = use_fake([RuntimeError("TEST FAKE: unexpected secret-looking text")])
response = client.post("/api/agent/stream", json={"question": "Stream: unexpected"})
events = read_stream(response)
check("unexpected error -> 'error' event 'agent_failed' (500), no exception text leaked",
      [n for n, _ in events] == ["start", "status", "error", "done"] and events[2][1]["error"] == "agent_failed"
      and "secret-looking" not in response.text)

fake = use_fake([])
response = client.post("/api/agent/stream", json={"question": "   "})
check("empty question -> normal JSON 400 before any stream (no Gemini call)",
      response.status_code == 400 and response.json()["error"] == "invalid_question" and fake.requests == [])
response = client.post("/api/agent/stream", json={"question": "x", "session_id": "no-such-session"})
check("unknown session -> normal JSON 404", response.status_code == 404 and response.json()["error"] == "session_not_found")
response = client.post("/api/agent/stream", json={"question": "x"}, headers={"X-Gemini-Key": "bad key with spaces"})
check("bad X-Gemini-Key header -> 400, and the header value is never echoed",
      response.status_code == 400 and "spaces" not in response.text)

fake = use_fake([fake_tool_calls(detail_call), fake_text(), fake_report()], budget=0)
user_key = "TEST-FAKE-USER-KEY-STREAM-0000"
response = client.post("/api/agent/stream", json={"question": "Stream with my key"}, headers={"X-Gemini-Key": user_key})
events = read_stream(response)
check("own key via X-Gemini-Key works on the stream (server budget 0 is not used) and is never sent back",
      events[-2][0] == "report" and user_key not in response.text)

response = client.get("/api/status", headers={"Origin": "http://localhost:5173"})
check("GET /api/status allows the page's origin (CORS) and has calls_left_today",
      response.headers.get("access-control-allow-origin") == "http://localhost:5173"
      and "calls_left_today" in response.json()["gemini"])

print(f"\n{sum(results)}/{len(results)} checks passed")
sys.exit(0 if all(results) else 1)

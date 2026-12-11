"""
OFFLINE checks for the Report Fact-Checker (fact_checker.py) and how it is attached
to agent answers. No network at all, no real Gemini.

- Part A checks fact_checker directly with TEST FIXTURES: made-up planets named
  "TEST-FIXTURE-..." and a hand-written report. They exist only in this script.
- Part B runs the real agent with a TEST FAKE Gemini client (scripted answers) and the
  real exoplanet tools on fixture rows, to check that "fact_check" reaches
  /api/agent/run, the live stream's "report" event and follow-up answers, and that a
  crash inside the checker only adds a note.

Run from the project root:
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_fact_checker.py
"""

import copy
import json
import os
import re
import sys
from pathlib import Path

import httpx

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

# Settings for this test run only (set BEFORE importing the app). The real key is never loaded.
os.environ["GEMINI_API_KEY"] = "fake-server-key-for-offline-tests"
os.environ["GEMINI_MODEL"] = "gemini-test-factcheck-flash"
os.environ["GEMINI_DAILY_BUDGET"] = "100"


def _no_network(*args, **kwargs):
    raise RuntimeError("TEST: real network calls are not allowed in the offline test")


httpx.get = httpx.post = _no_network

from fastapi.testclient import TestClient  # noqa: E402
from google.genai import types  # noqa: E402

import agent  # noqa: E402
import fact_checker  # noqa: E402
import gemini_client  # noqa: E402
import main  # noqa: E402
from schemas import AgentReport, Finding  # noqa: E402
from tools import exoplanets  # noqa: E402

results = []


def check(label: str, condition: bool, info: str = "") -> None:
    results.append(bool(condition))
    print(f"[{'PASS' if condition else 'FAIL'}] {label}  {info}")


def numbers_of(fact_check, section):
    """{written text: result} for one section of a fact-check."""
    found = next(s for s in fact_check["sections"] if s["section"] == section)
    return {n["text"]: n for n in found["numbers"]}, [i["text"] for i in found["ignored"]]


# ======================================================================
# TEST FIXTURES - made-up planets (names start with TEST-FIXTURE), shaped like real tool results.
# ======================================================================
def fixture_planet(name, radius, period, mass=None, year=None, host="TEST-FIXTURE-STAR"):
    return {
        "pl_name": name, "hostname": host, "pl_rade": radius, "pl_bmasse": mass, "pl_orbper": period,
        "pl_eqt": 250.4, "pl_insol": None, "st_teff": 2566, "st_rad": 0.12, "sy_dist": 12.43,
        "disc_year": year, "pl_radeerr1": 0.12, "pl_radeerr2": -0.11,
        "pl_bmasseerr1": None, "pl_bmasseerr2": None,
    }


RETRIEVED = {
    "call_1": {"tool": "search_exoplanets", "arguments": {"limit": 2},
               "result": {"planets": [fixture_planet("TEST-FIXTURE-1 e", 0.920, 6.099, mass=0.692, year=2017),
                                      fixture_planet("TEST-FIXTURE-1 d", 0.788, 4.05)],
                          "count": 2, "total_matches": 37,
                          "source": {"name": "TEST FIXTURE", "url": "https://example.invalid/test"}}},
    "call_2": {"tool": "get_exoplanet_details", "arguments": {"name": "TEST-FIXTURE-9 b"},
               "result": {"found": True,
                          "planet": fixture_planet("TEST-FIXTURE-9 b", 1.34, 112.3, host="TEST-FIXTURE-OTHER-STAR"),
                          "source": {"name": "TEST FIXTURE", "url": "https://example.invalid/test"}}},
}

print("\n=== A1. Matching values, uncertainties, counts ===")
REPORT = {
    "title": "TEST FIXTURE report",
    "summary": ("We found 37 matching planets (call_1). TEST-FIXTURE-1 e has a radius of 0.92 Earth radii "
                "(+0.12 / -0.11) and an orbital period of 6.1 days."),
    "findings": [
        {"statement": "TEST-FIXTURE-1 d has a radius of 0.788 Earth radii and an orbital period of 4.05 days.",
         "kind": "retrieved", "evidence": ["call_1"]},
        # planted WRONG number (the real period is 6.099 days)
        {"statement": "TEST-FIXTURE-1 e orbits its star in 7.5 days.", "kind": "retrieved", "evidence": ["call_1"]},
        # a number that belongs to a DIFFERENT planet (0.92 is TEST-FIXTURE-1 e's radius, not 9 b's)
        {"statement": "TEST-FIXTURE-9 b has a radius of 0.92 Earth radii.", "kind": "retrieved", "evidence": ["call_2"]},
        # rounding: 0.9 is fine for 0.920 (written to 1 decimal); 0.93 is not (written to 2 decimals)
        {"statement": "TEST-FIXTURE-1 e is about 0.9 Earth radii across; TEST-FIXTURE-1 d is 0.80 Earth radii.",
         "kind": "retrieved", "evidence": ["call_1"]},
        {"statement": "TEST-FIXTURE-1 e has a radius of 0.93 Earth radii.", "kind": "retrieved", "evidence": ["call_1"]},
        # a derived ratio and difference (computed from two retrieved radii)
        {"statement": "TEST-FIXTURE-1 e is 1.17 times larger than TEST-FIXTURE-1 d and was discovered in 2017.",
         "kind": "interpretation", "evidence": ["call_1"]},
        # call ids, list numbering, a year that is not a discovery year, Earth's reference value
        {"statement": "1. According to call_2 (a 2019 study), TEST-FIXTURE-9 b is the farthest from 1 Earth radius.",
         "kind": "interpretation", "evidence": ["call_2"]},
        # quantity words: star temperature vs. planet equilibrium temperature
        {"statement": "The star TEST-FIXTURE-STAR has an effective temperature of 2566 K; "
                      "TEST-FIXTURE-1 e has an equilibrium temperature of 250 K.", "kind": "retrieved",
         "evidence": ["call_1"]},
    ],
    "comparison_notes": ["TEST-FIXTURE-1 e is 0.13 Earth radii larger than TEST-FIXTURE-1 d."],
    "missing_data": [], "limitations": ["TEST"], "suggested_follow_ups": [],
}
report_before = copy.deepcopy(REPORT)
fc = fact_checker.fact_check_report(REPORT, RETRIEVED)
print(json.dumps(fc["summary"]))
check("the report itself is not changed", REPORT == report_before)
check("result has ok, summary and one section per text", fc["ok"] and len(fc["sections"]) == 1 + 8 + 1)

summary_numbers, _ = numbers_of(fc, "summary")
check("37 (total_matches computed by the tool) is verified",
      summary_numbers["37"]["status"] == "verified" and summary_numbers["37"]["matched"]["field"] == "total_matches")
check("0.92 matches TEST-FIXTURE-1 e's pl_rade",
      summary_numbers["0.92"]["status"] == "verified"
      and summary_numbers["0.92"]["matched"] == {"call_id": "call_1", "planet": "TEST-FIXTURE-1 e",
                                                 "field": "pl_rade", "retrieved_value": 0.92})
check("uncertainties (+0.12 / -0.11) match pl_radeerr1 / pl_radeerr2",
      summary_numbers["+0.12"]["matched"]["field"] == "pl_radeerr1"
      and summary_numbers["-0.11"]["matched"]["field"] == "pl_radeerr2")
check("6.1 days matches pl_orbper 6.099 (rounded to 1 decimal)",
      summary_numbers["6.1"]["status"] == "verified" and summary_numbers["6.1"]["matched"]["retrieved_value"] == 6.099)
check("the '1' inside the planet name is not read as a number", "1" not in summary_numbers)

f1, _ = numbers_of(fc, "finding 1")
check("finding 1: radius and period of TEST-FIXTURE-1 d verified",
      f1["0.788"]["status"] == f1["4.05"]["status"] == "verified"
      and f1["0.788"]["matched"]["planet"] == "TEST-FIXTURE-1 d")

texts = {"summary": REPORT["summary"], **{f"finding {i}": f["statement"] for i, f in enumerate(REPORT["findings"], 1)},
         **{f"comparison note {i}": n for i, n in enumerate(REPORT["comparison_notes"], 1)}}
check("every number's start/end point at exactly its text in the report (for inline marks)",
      all(texts[sec["section"]][n["start"]:n["end"]] == n["text"] for sec in fc["sections"] for n in sec["numbers"]))

print("\n=== A2. Planted wrong number and a different planet's value ===")
f2, _ = numbers_of(fc, "finding 2")
check("planted wrong number 7.5 days is UNVERIFIED", f2["7.5"]["status"] == "unverified" and f2["7.5"]["matched"] is None,
      f2["7.5"]["note"])
f3, _ = numbers_of(fc, "finding 3")
check("0.92 written for TEST-FIXTURE-9 b is UNVERIFIED (it is another planet's value)",
      f3["0.92"]["status"] == "unverified" and f3["0.92"]["matched"] is None)
check("... and the note says what it matched instead",
      "TEST-FIXTURE-1 e" in f3["0.92"]["note"] and "pl_rade" in f3["0.92"]["note"], f3["0.92"]["note"])

print("\n=== A3. Rounding tolerance ===")
f4, _ = numbers_of(fc, "finding 4")
check("0.9 (1 decimal) is accepted for 0.920", f4["0.9"]["status"] == "verified")
check("0.80 (2 decimals) is NOT accepted for 0.788 (that rounds to 0.79)", f4["0.80"]["status"] == "unverified",
      f4["0.80"]["note"])
f5, _ = numbers_of(fc, "finding 5")
check("0.93 (2 decimals) is NOT accepted for 0.920", f5["0.93"]["status"] == "unverified")

print("\n=== A4. Derived ratio and difference ===")
f6, _ = numbers_of(fc, "finding 6")
check("1.17 times = 0.920 / 0.788 is DERIVED", f6["1.17"]["status"] == "derived", f6["1.17"]["note"])
check("... and shows which two retrieved values it came from",
      [v["planet"] for v in f6["1.17"]["matched"]["from"]] == ["TEST-FIXTURE-1 e", "TEST-FIXTURE-1 d"]
      and f6["1.17"]["matched"]["field"] == "pl_rade" and f6["1.17"]["matched"]["operation"] == "ratio")
check("discovery year 2017 is checked and verified (matches disc_year of the sentence's subject)",
      f6["2017"]["status"] == "verified" and f6["2017"]["matched"]["field"] == "disc_year")
note1, _ = numbers_of(fc, "comparison note 1")
check("0.13 Earth radii larger = 0.920 - 0.788 is DERIVED (difference)",
      note1["0.13"]["status"] == "derived" and note1["0.13"]["matched"]["operation"] == "difference")

print("\n=== A4b. No chance matches with many planets ===")
# 60 made-up planets with spread-out radii: with so many values, SOME pair has almost any ratio.
MANY = {"call_1": {"tool": "search_exoplanets", "result": {"planets": [
    fixture_planet(f"TEST-FIXTURE-M{i} b", round(0.5 + i * 0.041, 3), 10 + i) for i in range(60)]}}}
chance = fact_checker.fact_check_report({"summary": (
    "TEST-FIXTURE-M3 b is 1.37 times larger. TEST-FIXTURE-M4 b has a radius of 0.664 Earth radii.")}, MANY)
chance_numbers, _ = numbers_of(chance, "summary")
check("a ratio with only ONE planet named is not 'derived' by a chance pair",
      chance_numbers["1.37"]["status"] == "unverified", chance_numbers["1.37"]["note"])
check("a sentence that starts with a planet name is a new sentence (0.664 is M4 b's, not M3 b's)",
      chance_numbers["0.664"]["status"] == "verified"
      and chance_numbers["0.664"]["matched"]["planet"] == "TEST-FIXTURE-M4 b")

print("\n=== A5. Ignored: call ids, list numbering, other years, Earth's reference ===")
f7, f7_ignored = numbers_of(fc, "finding 7")
check("nothing in finding 7 is checked as a measurement", f7 == {}, str(list(f7)))
check("call_2 is not even listed as a number", "2" not in f7_ignored, str(f7_ignored))
check("'1.' list numbering, the year 2019 and '1 Earth radius' are listed as ignored",
      sorted(f7_ignored) == ["1", "1", "2019"], str(f7_ignored))

f8, _ = numbers_of(fc, "finding 8")
check("2566 K matches the star's st_teff, 250 K the planet's pl_eqt",
      f8["2566"]["matched"]["field"] == "st_teff" and f8["250"]["matched"]["field"] == "pl_eqt")

s = fc["summary"]
check("overall summary adds up", s["checked"] == s["verified"] + s["derived"] + s["unverified"]
      and s == {"checked": 17, "verified": 11, "derived": 2, "unverified": 4, "ignored": 3}, json.dumps(s))

print("\n=== A7. False alarms from a real run (Day 5 Stage 5) ===")
# TEST FIXTURE. The SENTENCES below were copied from a real AstroLens report (a run where 6 of
# 7 "unverified" numbers were false alarms); "..." gaps in the copied fragments were filled in by
# hand. The planet VALUES are hand-written to match what those sentences say. They are NOT real
# archive data, live only in this test script, and the app never imports them.
REAL_RUN_TIED = ["Kepler-1800 b", "Kepler-1417 b", "TEST-FIXTURE-T3 b", "TEST-FIXTURE-T4 b",
                 "TEST-FIXTURE-T5 b", "TEST-FIXTURE-T6 b", "TEST-FIXTURE-T7 b"]  # 7 planets tied at 1.0 R_Earth


def real_run_planet(name, radius, period, mass, err=(0.12, -0.11)):
    planet = fixture_planet(name, radius, period, mass=mass, host=f"{name[:-2]}-HOST")
    planet["pl_radeerr1"], planet["pl_radeerr2"] = err
    return planet


REAL_RUN_DATA = {"call_1": {"tool": "search_exoplanets", "arguments": {"max_radius_earth": 1.2, "limit": 10},
                            "result": {"planets": [
                                real_run_planet("K2-229 b", 1.164, 0.584216, 2.55),
                                real_run_planet("TOI-214 b", 0.996, 9.69593, 1.4, err=(0.05, -0.05)),
                                *[real_run_planet(name, 1.0, 20.3505213 if name == "Kepler-1417 b" else 30.0 + i, 0.972)
                                  for i, name in enumerate(REAL_RUN_TIED)],
                                real_run_planet("TEST-FIXTURE-T8 b", 0.81, 3.3, None)],
                                "count": 10, "total_matches": 37,
                                "source": {"name": "TEST FIXTURE", "url": "https://example.invalid/test"}}}}
REAL_RUN_REPORT = {"summary": "", "comparison_notes": [], "findings": [{"kind": "retrieved", "evidence": ["call_1"], "statement": s} for s in [
    # --- sentences from the real run (the 6 false alarms must now be verified) ---
    "Among the retrieved planets, periods range from 0.584216 days for K2-229 b to 20.3505213 days for Kepler-1417 b.",
    "There are eight planets in the top 10 search sample with radii near Earth's.",
    "The closest planets in the top 10 search sample are Kepler-1800 b, TOI-214 b and K2-229 b.",
    "TOI-214 b is the closest match (radius 0.996 Earth radii +0.05 / -0.05).",
    "The seven planets tied at 1.0 Earth radii share an identical estimated mass of 0.972 Earth masses, "
    "whereas K2-229 b has a measured mass of 2.55 Earth masses.",
    # --- negative tests: these must STAY unverified ---
    "K2-229 b has an orbital period of 20.3505 days.",                       # 6: another planet's value
    "Kepler-1417 b has a radius of 3.33 Earth radii.",                       # 7: matches nothing
    "Earth's orbital period of 365.25 days is much longer than any retrieved period.",  # 8: Earth, not retrieved
    "There are eight planets in the top 12 search sample.",                  # 9: wrong count
    "TOI-214 b is the closest match (radius 0.996 Earth radii +0.07 / -0.05).",  # 10: wrong uncertainty
    "Kepler-1417 b and K2-229 b both have a radius of 0.996 Earth radii.",   # 11: only ONE planet has 0.996
    "Kepler-1417 b is listed, with 20.3505213 days for K2-229 b.",           # 12: bound to the wrong planet
]]}
real = fact_checker.fact_check_report(REAL_RUN_REPORT, REAL_RUN_DATA)
r1, _ = numbers_of(real, "finding 1")
check("1: '20.3505213 days for Kepler-1417 b' is bound to Kepler-1417 b, not K2-229 b (named earlier)",
      r1["20.3505213"]["status"] == "verified" and r1["20.3505213"]["matched"]["planet"] == "Kepler-1417 b",
      r1["20.3505213"]["note"])
check("1: '0.584216 days for K2-229 b' still verified for K2-229 b",
      r1["0.584216"]["status"] == "verified" and r1["0.584216"]["matched"]["planet"] == "K2-229 b")
r2, _ = numbers_of(real, "finding 2")
r3, _ = numbers_of(real, "finding 3")
check("2: 'top 10 search sample' (twice) is a verified count, not TOI-214 b's period 9.69593",
      r2["10"]["status"] == r3["10"]["status"] == "verified"
      and r2["10"]["matched"]["field"] in ("count", "number of planets returned", "limit (search argument)")
      and r2["10"]["note"].startswith("Count of retrieved results"), r2["10"]["note"])
r4, _ = numbers_of(real, "finding 4")
check("3: '+0.05 / -0.05' after TOI-214 b's radius are its radius uncertainties",
      r4["+0.05"]["status"] == r4["-0.05"]["status"] == "verified"
      and r4["+0.05"]["matched"]["field"] == "pl_radeerr1" and r4["-0.05"]["matched"]["field"] == "pl_radeerr2"
      and r4["+0.05"]["note"].startswith("Uncertainty of TOI-214 b radius"), r4["+0.05"]["note"])
check("3: ... and 0.996 itself verified as TOI-214 b's radius", r4["0.996"]["matched"]["planet"] == "TOI-214 b")
r5, _ = numbers_of(real, "finding 5")
check("4: 0.972 'share an identical estimated mass' is verified as shared by the 7 tied planets",
      r5["0.972"]["status"] == "verified" and r5["0.972"]["matched"]["shared_by"] == sorted(REAL_RUN_TIED)
      and r5["0.972"]["note"].startswith("Value shared by 7 retrieved planets"), r5["0.972"]["note"])
check("4: ... and K2-229 b's measured mass 2.55 is still verified for K2-229 b",
      r5["2.55"]["status"] == "verified" and r5["2.55"]["matched"]["planet"] == "K2-229 b")
check("the 6 real-run numbers that were false alarms are now all verified (findings 1-5)",
      all(n["status"] == "verified" for sec in real["sections"][1:6] for n in sec["numbers"]),
      str([(n["text"], n["status"]) for sec in real["sections"][1:6] for n in sec["numbers"] if n["status"] != "verified"]))

r = {i: numbers_of(real, f"finding {i}")[0] for i in range(6, 13)}
check("KEEP: 'K2-229 b has an orbital period of 20.3505 days' stays unverified (it is Kepler-1417 b's)",
      r[6]["20.3505"]["status"] == "unverified" and "Kepler-1417 b" in r[6]["20.3505"]["note"], r[6]["20.3505"]["note"])
check("KEEP: a number that matches no retrieved value stays unverified",
      r[7]["3.33"]["status"] == "unverified" and r[7]["3.33"]["note"] == "Not found in the retrieved data.")
check("KEEP: Earth's 365.25 days stays unverified, with the reason 'Earth reference value'",
      r[8]["365.25"]["status"] == "unverified"
      and r[8]["365.25"]["note"] == "Earth reference value, not from the retrieved data.", r[8]["365.25"]["note"])
check("KEEP: 'top 12 search sample' (10 were returned) stays unverified",
      r[9]["12"]["status"] == "unverified" and "No retrieved count" in r[9]["12"]["note"], r[9]["12"]["note"])
check("KEEP: a wrong uncertainty (+0.07) after a value stays unverified",
      r[10]["+0.07"]["status"] == "unverified", r[10]["+0.07"]["note"])
check("KEEP: 'both have 0.996' (only ONE retrieved planet has 0.996) stays unverified",
      r[11]["0.996"]["status"] == "unverified", r[11]["0.996"]["note"])
check("KEEP: '20.3505213 days for K2-229 b' is bound to K2-229 b and stays unverified",
      r[12]["20.3505213"]["status"] == "unverified", r[12]["20.3505213"]["note"])
phrasing = fact_checker.fact_check_report({"summary": (
    "TEST FIXTURE: we looked at a sample of 10, out of 37 matching, and 10 planets were compared.")}, REAL_RUN_DATA)
phrasing_numbers, _ = numbers_of(phrasing, "summary")
check("count phrasing 'sample of 10', 'out of 37 matching', '10 planets' are verified counts",
      len(phrasing_numbers) == 2 and all(n["status"] == "verified" and n["matched"]["planet"] is None
                                         for n in phrasing["sections"][0]["numbers"]),
      str([(n["text"], n["status"], n["note"]) for n in phrasing["sections"][0]["numbers"]]))
check("verified still always points at a retrieved value (planet field or count)",
      all(n["matched"] and n["matched"]["call_id"] == "call_1" for sec in real["sections"] for n in sec["numbers"]
          if n["status"] == "verified"))

print("\n=== A6. Failure fallback (a bug inside the checker) ===")
REAL_CHECK = fact_checker.fact_check_report


def broken_check(report, retrieved):
    raise ZeroDivisionError("TEST: simulated bug in the fact-checker")


fact_checker.fact_check_report = broken_check
result, note = fact_checker.safe_fact_check(REPORT, RETRIEVED)
fact_checker.fact_check_report = REAL_CHECK
check("a crash returns ok=False instead of raising", result["ok"] is False and result["error"] == "ZeroDivisionError")
check("... with a plain note", note and "could not run" in note, note)
check("no report -> no fact-check", fact_checker.safe_fact_check(None, RETRIEVED) == (None, None))


# ======================================================================
# Part B - attached to real agent answers (TEST FAKE Gemini, fixture archive rows)
# ======================================================================
FIXTURE_ROWS = [  # what the fake archive returns for any query (copied each time)
    {**fixture_planet("TEST-FIXTURE-1 e", 0.920, 6.099, mass=0.692, year=2017), "ra": None, "dec": None,
     "discoverymethod": None, "pl_bmassprov": "Mass", "st_spectype": None},
    {**fixture_planet("TEST-FIXTURE-1 d", 0.788, 4.05), "ra": None, "dec": None,
     "discoverymethod": None, "pl_bmassprov": None, "st_spectype": None},
]
exoplanets.run_query = lambda adql: (copy.deepcopy(FIXTURE_ROWS), "https://example.invalid/TEST-FIXTURE")


class FakeGeminiClient:
    """TEST FAKE for google.genai.Client: replays scripted answers, never talks to Google."""
    def __init__(self, outcomes):
        self.outcomes, self.models = list(outcomes), self

    def generate_content(self, model, contents, config=None):
        if not self.outcomes:
            raise AssertionError("TEST: the fake Gemini client ran out of scripted answers")
        return self.outcomes.pop(0)


def use_fake(outcomes):
    fake = FakeGeminiClient(outcomes)  # one fake per question, so its answers are used up in order
    gemini_client.get_client = lambda user_key=None: fake
    gemini_client.budget.__init__()


def fake_tool_call(name, args):
    part = types.Part(function_call=types.FunctionCall(name=name, args=args))
    return types.GenerateContentResponse(candidates=[types.Candidate(content=types.Content(role="model", parts=[part]))])


def fake_text(text="TEST FAKE: research done."):
    return types.GenerateContentResponse(
        candidates=[types.Candidate(content=types.Content(role="model", parts=[types.Part(text=text)]))])


def fake_report(statement):
    report = AgentReport(title="TEST FAKE report", summary="TEST FAKE summary.",
                         findings=[Finding(statement=statement, kind="retrieved", evidence=["call_1"])],
                         comparison_notes=[], missing_data=[], limitations=["TEST FAKE"], suggested_follow_ups=[])
    return types.GenerateContentResponse(
        candidates=[types.Candidate(content=types.Content(role="model", parts=[types.Part(text=report.model_dump_json())]))],
        parsed=report)


def compare_run(statement):
    return [fake_tool_call("compare_exoplanets", {"names": ["TEST-FIXTURE-1 e", "TEST-FIXTURE-1 d"]}),
            fake_text(), fake_report(statement)]


client = TestClient(main.app)

print("\n=== B1. POST /api/agent/run carries fact_check ===")
use_fake(compare_run("TEST-FIXTURE-1 e has a radius of 0.92 Earth radii, 1.168 times that of TEST-FIXTURE-1 d."))
response = client.post("/api/agent/run", json={"question": "TEST: compare the fixture planets"})
body = response.json()
check("run succeeds", response.status_code == 200, "" if response.status_code == 200 else f"{response.status_code} {str(body)[:600]}")
fc = body.get("fact_check") or {}
check("fact_check is attached", fc.get("ok") is True and fc["summary"]["checked"] == 2, json.dumps(fc.get("summary")))
numbers, _ = numbers_of(fc, "finding 1")
check("1.168 times matches compare_exoplanets' own radius_ratio_vs_smallest (tool-computed, verified)",
      numbers["1.168"]["status"] == "verified"
      and numbers["1.168"]["matched"]["field"] == "radius_ratio_vs_smallest", numbers["1.168"]["note"])
check("report text unchanged by the fact-check",
      body["report"]["findings"][0]["statement"].startswith("TEST-FIXTURE-1 e has a radius of 0.92"))
session_id = body["session_id"]

print("\n=== B2. Follow-up answers are fact-checked too (against the whole session's data) ===")
use_fake([fake_text("TEST FAKE: the earlier data is enough."),
          fake_report("TEST-FIXTURE-1 d has a radius of 0.788 Earth radii and a period of 9.9 days.")])
response = client.post("/api/agent/run", json={"question": "TEST: and the smaller one?", "session_id": session_id})
follow = response.json()
numbers, _ = numbers_of(follow["fact_check"], "finding 1")
check("follow-up: 0.788 verified from call_1 of the earlier question",
      numbers["0.788"]["status"] == "verified" and numbers["0.788"]["matched"]["call_id"] == "call_1")
check("follow-up: wrong period 9.9 days unverified", numbers["9.9"]["status"] == "unverified")
session = client.get(f"/api/agent/session/{session_id}").json()
check("the session keeps each turn's fact_check", all(t.get("fact_check", {}).get("ok") for t in session["turns"]))

print("\n=== B3. Live stream: the 'report' event carries fact_check ===")
use_fake(compare_run("TEST-FIXTURE-1 e has a radius of 0.92 Earth radii."))
with client.stream("POST", "/api/agent/stream", json={"question": "TEST: stream it"}) as stream:
    text = "".join(stream.iter_text())
events = {m.group(1): json.loads(m.group(2)) for m in re.finditer(r"event: (\w+)\ndata: (.*)\n", text)}
check("stream has a report event with fact_check",
      "report" in events and events["report"].get("fact_check", {}).get("summary", {}).get("verified") == 1)

print("\n=== B4. A crash inside the fact-checker only adds a note ===")
fact_checker.fact_check_report = broken_check
use_fake(compare_run("TEST-FIXTURE-1 e has a radius of 0.92 Earth radii."))
response = client.post("/api/agent/run", json={"question": "TEST: checker is broken"})
fact_checker.fact_check_report = REAL_CHECK
body = response.json()
check("the answer still arrives with its report", response.status_code == 200 and body["report"] is not None)
check("fact_check says it failed", body["fact_check"]["ok"] is False)
check("notes explain it", any("fact-check could not run" in n for n in body["notes"]), str(body["notes"]))

print("\n=== B5. The new uncertainty rule is in the agent's instructions ===")
check("rule 12 (rankings within uncertainty) in the system instruction",
      "within each other's uncertainty" in agent.SYSTEM_INSTRUCTION and "never present a ranking" in agent.SYSTEM_INSTRUCTION)
check("and in the report instructions", "smaller than their measurement uncertainties" in agent.REPORT_INSTRUCTIONS)

print(f"\n{sum(results)}/{len(results)} checks passed")
sys.exit(0 if all(results) else 1)

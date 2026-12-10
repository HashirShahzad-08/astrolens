"""
LIVE test of the AI Scientist agent: real Gemini + real NASA Exoplanet Archive.

It only runs when RUN_LIVE_GEMINI=1 is set (otherwise it prints SKIPPED).
It uses AT MOST 8 Gemini calls (retries included) from today's free quota, and with
the server key they also count towards GEMINI_DAILY_BUDGET. The API key is never printed.

Run from the project root (PowerShell):
  $env:RUN_LIVE_GEMINI = "1"
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_agent_live.py
"""

import json
import sys
import traceback
from pathlib import Path

from gemini_helpers import LIVE, hide_key

if not LIVE:
    print("SKIPPED: this test calls Gemini up to 8 times. Set RUN_LIVE_GEMINI=1 to run it.")
    sys.exit(0)

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from agent import AgentStopped, run_agent  # noqa: E402

QUESTION = (
    "Find Earth-sized exoplanets with orbital periods under 15 days "
    "and compare the two closest to Earth in size."
)
MAX_GEMINI_CALLS = 8


def show(result: dict) -> None:
    print(f"\nGemini calls used: {result['gemini_calls_used']} (max {MAX_GEMINI_CALLS}), "
          f"tool calls: {result['tool_calls_used']}, model: {result['model']}")
    print("\nSTEPS (Gemini chose these tools; the backend ran them on real data):")
    for step in result["steps"]:
        status = "ERROR" if step["error"] else "ok"
        print(f"  {step['id']} [{status}, {step['duration_ms']} ms] {step['tool']}({json.dumps(step['arguments'])})")
        print(f"      -> {step['result_summary']}")
    if result["report"]:
        report = result["report"]
        print(f"\nREPORT: {report['title']}\n{report['summary']}\n\nFindings:")
        for finding in report["findings"]:
            print(f"  [{finding['kind'].upper()}] {finding['statement']}  evidence={finding['evidence']}")
        for field in ("comparison_notes", "missing_data", "limitations", "suggested_follow_ups"):
            print(f"\n{field}:")
            for item in report[field]:
                print(f"  - {item}")
    print("\nSOURCES (attached by the backend, not written by Gemini):")
    for call_id, record in result["retrieved_data"].items():
        source = record["source"] or {}
        print(f"  {call_id}: {source.get('name')}, retrieved {source.get('retrieved_at')}")
    print("\nNOTES:")
    for note in result["notes"]:
        print(f"  - {note}")


def where(error: BaseException) -> str:
    """File, line and function where an error was raised (the root cause if it was wrapped).
    Only code locations are printed: no variable values, so no key can appear."""
    while error.__cause__ is not None:
        error = error.__cause__
    frames = traceback.extract_tb(error.__traceback__)
    if not frames:
        return "(no traceback)"
    own = [f for f in frames if "astrolens" in f.filename.lower()] or frames  # prefer our own code
    lines = [f"{Path(f.filename).name}:{f.lineno} in {f.name}()" for f in own[-4:]]
    last = frames[-1]
    if last not in own[-4:]:
        lines.append(f"(raised in {Path(last.filename).name}:{last.lineno} in {last.name}())")
    return "\n    ".join(lines)


print("QUESTION:", QUESTION)
try:
    result = run_agent(QUESTION, max_gemini_calls=MAX_GEMINI_CALLS)
except AgentStopped as stopped:
    print(f"\nSTOPPED during: {stopped.partial.get('failed_stage')}")
    print(f"  error type: {stopped.partial.get('error_type')}")
    print(f"  message: {hide_key(stopped.message)}")
    print(f"  where:\n    {where(stopped)}")
    show(stopped.partial)
    sys.exit(1)
except Exception as error:  # anything else: show the type and location, never a key
    print(f"\nFAILED: {type(error).__name__}: {hide_key(str(error))[:400]}")
    print(f"  where:\n    {where(error)}")
    sys.exit(1)

show(result)
ok = result["report"] is not None and result["gemini_calls_used"] <= MAX_GEMINI_CALLS and result["steps"]
print(f"\n{'PASS' if ok else 'FAIL'}: report written, {len(result['steps'])} tool step(s), "
      f"{result['gemini_calls_used']} Gemini call(s)")
sys.exit(0 if ok else 1)

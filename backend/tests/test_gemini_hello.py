"""
Send a tiny prompt to Gemini to confirm our key and GEMINI_MODEL work.

LIVE test: uses exactly ONE Gemini call, and only runs when RUN_LIVE_GEMINI=1.

Run from the project root (PowerShell):
  $env:RUN_LIVE_GEMINI = "1"
  backend\\.venv\\Scripts\\python.exe backend\\tests\\test_gemini_hello.py
"""

from gemini_helpers import generate_once, require_live

require_live()
response, model_name = generate_once("Say hello in one sentence")
print(f"{model_name} replied: {response.text.strip()}")

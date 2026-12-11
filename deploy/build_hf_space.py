"""Build a clean folder for the Hugging Face Space (plain Python, cross-platform).

Usage:  python deploy/build_hf_space.py
Output: ../astrolens-hf-space  (next to the repo, outside git, never committed)

It copies only the backend files the app needs, plus the Dockerfile, README.md and
.dockerignore from deploy/huggingface/. It never copies .env, .venv, tests or caches,
then scans the result for secrets and FAILS if it finds any. Matches are never printed.
"""
import re
import shutil
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
BACKEND = REPO / "backend"
KIT = REPO / "deploy" / "huggingface"
OUT = REPO.parent / "astrolens-hf-space"

# Everything main.py imports (checked by hand): these files plus the tools/ package.
BACKEND_FILES = ["main.py", "gemini_client.py", "agent.py", "schemas.py",
                 "fact_checker.py", "rate_limit.py", "requirements.txt"]
KIT_FILES = ["Dockerfile", "README.md", ".dockerignore"]
SKIP_DIRS = {"__pycache__", "tests", ".venv", "venv"}
KEY_PATTERNS = [re.compile(p) for p in (r"AIza", r"AQ\.", r"hf_[A-Za-z0-9]{20,}")]


def env_values():
    """Values from backend/.env (length >= 8), used only for the scan. Never printed."""
    vals = []
    env = BACKEND / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = line.strip()
            if "=" in line and not line.startswith("#"):
                v = line.split("=", 1)[1].strip().strip("\"'")
                if len(v) >= 8:
                    vals.append(v)
    return vals


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()
    copied = []

    for name in BACKEND_FILES:
        shutil.copy2(BACKEND / name, OUT / name)
        copied.append(name)
    for src in sorted((BACKEND / "tools").rglob("*")):
        rel = src.relative_to(BACKEND)
        if src.is_dir() or SKIP_DIRS & set(rel.parts) or src.suffix == ".pyc":
            continue
        (OUT / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, OUT / rel)
        copied.append(rel.as_posix())
    for name in KIT_FILES:
        shutil.copy2(KIT / name, OUT / name)
        copied.append(name)

    # Secret scan of the OUTPUT folder. Only file names are reported, never the match.
    secrets = env_values()
    bad = []
    for f in OUT.rglob("*"):
        if f.is_file():
            text = f.read_text(encoding="utf-8", errors="ignore")
            if any(p.search(text) for p in KEY_PATTERNS) or any(v in text for v in secrets):
                bad.append(f.relative_to(OUT).as_posix())
    if bad:
        shutil.rmtree(OUT)
        sys.exit("FAILED: key-like text found in: " + ", ".join(bad) + " (output folder deleted)")

    print(f"Built {OUT}")
    for name in copied:
        print("  ", name)
    print(f"{len(copied)} files, secret scan clean.")


if __name__ == "__main__":
    main()

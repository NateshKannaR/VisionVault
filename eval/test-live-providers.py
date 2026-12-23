"""Opt-in end-to-end inference contract. Sends only the synthetic task below."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))
import main

failures = skips = 0
for name, configured, provider in [
    ("ollama", main.OLLAMA_HOST, main.plan_with_ollama),
    ("openrouter", main.openrouter_key, main.plan_with_openrouter),
    ("gemini", main.gemini_key, main.plan_with_gemini),
]:
    if not configured:
        print("NOT TESTED", name, "missing endpoint or credentials")
        skips += 1
        continue
    try:
        request = main.AgentStepRequest(task="Type optics into the search box", require_ai=True,
            marks=[main.Mark(id=101, role="input:search", label="Search")])
        plan = provider(request)
        if not plan or (plan.action.type, plan.action.target, plan.action.value) != ("type", 101, "optics"):
            raise ValueError("no usable search action")
        print("PASS", name, plan.usage)
    except Exception as error:
        print("FAIL", name, type(error).__name__, "no verified provider action")
        failures += 1
sys.exit(1 if failures else 2 if skips else 0)

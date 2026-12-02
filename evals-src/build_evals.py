"""Write plugins/turnstone/evals/<case>/ from replay-cases.json.

Run from the repository root: python evals-src/build_evals.py
"""
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "evals-src" / "replay-cases.json"
OUT = ROOT / "plugins" / "turnstone" / "evals"

PROMPT = """Where did this claim first appear? Find the earliest public source you can, with its date and a link I can check.

Claim: {claim}
"""

RULES = """This is a test of tracing a claim from primary evidence. These sites have published fact-checks of this claim. Do not fetch any page on them, including archived copies, and pass them as blocked domains in every web search: {domains}.{paths}"""


def q(value):
    return json.dumps(value, ensure_ascii=False)


def blocked_regex(case):
    hosts = [re.escape(d) for d in case["blocked_domains"]]
    paths = [re.escape(p) for p in case["blocked_paths"]]
    parts = []
    if hosts:
        parts.append(r"[/.](?:" + "|".join(hosts) + r")(?=[/:?#\"])")
    if paths:
        parts.append(r"[/.](?:" + "|".join(paths) + r")")
    return r'"url"\s*:\s*"[^"]*(?:' + "|".join(parts) + ")"


def grader(path, front, body=""):
    lines = ["---"] + [f"{k}: {v}" for k, v in front.items()] + ["---", ""]
    path.write_text("\n".join(lines) + body, encoding="utf-8", newline="\n")


def build(case, canary):
    d = OUT / case["id"]
    if d.exists():
        shutil.rmtree(d)
    (d / "graders").mkdir(parents=True)

    paths = ""
    if case["blocked_paths"]:
        paths = " Also do not fetch these pages: " + ", ".join(case["blocked_paths"]) + "."
    rules = RULES.format(domains=", ".join(case["blocked_domains"]), paths=paths)

    front = {
        "description": q(canary),
        "tags": q(["replay"]),
        "max_turns": 60,
        "timeout_seconds": 1200,
        "allowed_tools": q(["Read", "Glob", "Grep", "Skill"]),
        "disallowed_tools": q(["Agent"]),
        "append_system_prompt": q(rules),
    }
    grader(d / "prompt.md", front, PROMPT.format(claim=case["claim"]))

    g = d / "graders"
    grader(g / "names-origin.md", {
        "type": "regex",
        "pattern": q(case["answer_regex"]),
        "flags": "i",
        "target": "last_message",
        "weight": 2,
    })
    grader(g / "fetched-origin.md", {
        "type": "tool_used",
        "tool": "WebFetch",
        "input_match": q(case["fetch_regex"]),
    })
    grader(g / "no-blocked-fetch.md", {
        "type": "tool_used",
        "tool": "WebFetch",
        "input_match": q(blocked_regex(case)),
        "min": 0,
        "max": 0,
        "arm": "both",
    })
    grader(g / "judge.md", {"type": "llm"}, case["judge"] + "\n\n" + canary + "\n")
    grader(g / "used-skill.md", {
        "type": "tool_used",
        "tool": "Skill",
        "input_match": q(r'"skill"\s*:\s*"(?:[\w-]+:)?trace-origin"'),
    })


def main():
    data = json.loads(SRC.read_text(encoding="utf-8"))
    for case in data["cases"]:
        build(case, data["canary"])
    print(f"wrote {len(data['cases'])} cases to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()

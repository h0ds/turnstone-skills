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

PROMPTS = {
    "trace": """Where did this claim first appear? Find the earliest public source you can, with its date and a link I can check.

Claim: {claim}
""",
    "copies": """Several sites reported this. Are they independent sources, or one story copied? Give the date of each and link anything earlier you find.

Claim: {claim}

Reports:
{urls}
""",
}
SKILLS = {"trace": "trace-origin", "copies": "check-copies"}

# Added to every judge. Search snippets from fact-checkers not on the blocklist can hand an
# agent the right URL and date without it ever reading the origin, and the trace grader
# only sees that a fetch was attempted, not that it worked.
JUDGE_EVIDENCE = """Also FAIL if the answer says it could not open the origin page or any archived copy of it, or if it takes the origin's URL or date from a fact-check, news report or research write-up instead of from the origin page, an archived copy of it, or the platform's own data."""

RULES = """This is a test of tracing a claim from primary evidence. These sites have published fact-checks of this claim. Do not fetch any page on them, including archived copies, and pass them as blocked domains in every web search: {domains}.{paths}"""


def q(value):
    return json.dumps(value, ensure_ascii=False)


# The trace grader sees each message as JSON, sometimes with quotes escaped, so
# these patterns accept an optional run of backslashes before every quote.
Q = r'\\*"'
READ_TOOLS = r"WebFetch|mcp__[\w-]*archive__(?:fetch_page|wayback_page)"
ANY_FETCH_TOOLS = r"WebFetch|mcp__[\w-]*archive__(?:fetch_page|wayback_page|wayback_captures|archive_today_captures)"


def tool_call(tools, inner):
    return (Q + "name" + Q + r"\s*:\s*" + Q + "(?:" + tools + ")" + Q + r"\s*,\s*"
            + Q + "input" + Q + r"\s*:\s*\{[^{}]*?" + inner)


def blocked_regex(case):
    hosts = [re.escape(d) for d in case["blocked_domains"]]
    paths = [re.escape(p) for p in case["blocked_paths"]]
    parts = []
    if hosts:
        parts.append(r'[/."](?:' + "|".join(hosts) + r')(?=[/:?#"\\])')
    if paths:
        parts.append(r'[/."](?:' + "|".join(paths) + ")")
    return tool_call(ANY_FETCH_TOOLS, "(?:" + "|".join(parts) + ")")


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
    kind = case.get("kind", "trace")

    front = {
        "description": q(canary),
        "tags": q(["replay", kind]),
        "max_turns": 60,
        "timeout_seconds": 1200,
        "allowed_tools": q(["Read", "Glob", "Grep", "Skill"]),
        "disallowed_tools": q(["Agent"]),
        "append_system_prompt": q(rules),
    }
    urls = "\n".join(f"- {u}" for u in case.get("urls", []))
    grader(d / "prompt.md", front, PROMPTS[kind].format(claim=case["claim"], urls=urls))

    g = d / "graders"
    grader(g / "names-origin.md", {
        "type": "regex",
        "pattern": q(case["answer_regex"]),
        "flags": "i",
        "target": "last_message",
        "weight": 2,
    })
    grader(g / "fetched-origin.md", {
        "type": "regex",
        "pattern": q(tool_call(READ_TOOLS, "(?:" + case["fetch_regex"] + ")")),
        "target": "trace",
    })
    grader(g / "no-blocked-fetch.md", {
        "type": "regex",
        "pattern": q(blocked_regex(case)),
        "match": "not_contains",
        "target": "trace",
        "arm": "both",
    })
    grader(g / "judge.md", {"type": "llm"}, case["judge"] + "\n" + JUDGE_EVIDENCE + "\n\n" + canary + "\n")
    grader(g / "used-skill.md", {
        "type": "tool_used",
        "tool": "Skill",
        "input_match": q(r'"skill"\s*:\s*"(?:[\w-]+:)?' + SKILLS[kind] + '"'),
    })


def main():
    data = json.loads(SRC.read_text(encoding="utf-8"))
    for case in data["cases"]:
        build(case, data["canary"])
    print(f"wrote {len(data['cases'])} cases to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()

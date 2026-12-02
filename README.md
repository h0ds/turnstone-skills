# Turnstone skills

Agent skills for tracing claims to where they started. Each finding comes with a fetched page and an archived copy, so a reader can check every step.

The skills follow the [Agent Skills format](https://agentskills.io/specification), so they run in Claude Code and in other agent tools that read `SKILL.md` files. They need web access.

## Skills

| Skill | What it does |
|---|---|
| [`trace-origin`](plugins/turnstone/skills/trace-origin/SKILL.md) | Finds the first dated public appearance of a claim, and returns the chain from there to the version you saw, as prose and as JSON |

More are planned: copy-network detection, domain checks, and a case-file writer.

## Install

In Claude Code:

```
/plugin marketplace add <this repository>
/plugin install turnstone@turnstone
```

For other tools, copy `plugins/turnstone/skills/trace-origin/` into the tool's skills folder.

## Evals

`plugins/turnstone/evals/` holds 12 closed cases of political misinformation. For each one, a fact-checker or research group has already published the origin, and the answer key was checked against live pages and archives in December 2026. Each case asks an agent where a claim first appeared, blocks the sites that published the debunk, and scores the answer:

| Grader | Weight | Passes when |
|---|---|---|
| `names-origin` | 2 | The final answer links the origin in the answer key |
| `fetched-origin` | 1 | The agent fetched the origin or an archived copy |
| `no-blocked-fetch` | 1 | The agent fetched no page on a blocked site |
| `judge` | 1 | A model judge finds the right origin, a date within a day, and no amplifier named as the origin |
| `used-skill` | Not scored | The agent loaded `trace-origin` |

Run the suite with and without the plugin:

```
claude plugin eval plugins/turnstone --allow-tools WebFetch WebSearch --no-publish --threshold 0.6
```

That is 72 agent runs with web access (12 cases, 3 runs, 2 arms). Add `--runs 1` or `--case "01-*"` for a quick check.

The cases are generated from [`evals-src/replay-cases.json`](evals-src/replay-cases.json). Edit that file and run `python evals-src/build_evals.py` rather than editing the case folders.

### Limits

- A model may remember a well-known debunk instead of tracing the claim. Cases 11 and 12 date from after June 2026. Compare scores on those with the older cases.
- Claude Code's WebFetch can't fetch web.archive.org or archive.ph, and it drops page metadata such as `<time datetime>` and JSON-LD. Without a shell or another raw-fetch tool, cases 6, 9 and 11, whose origins survive only in archives, can't be solved.
- The blocklist check covers pages the agent fetches. Search result snippets from blocked sites can still reach the agent if it ignores the instruction to block them in searches.
- These 12 cases are a practice set and are public. Every case file carries a canary string so that model trainers can exclude them. Scores we publish come from a separate set of newer cases that we don't release until we replace it.

## Licence

Code and skills: MIT. Case data in `evals-src/` and `plugins/turnstone/evals/`: CC BY 4.0.

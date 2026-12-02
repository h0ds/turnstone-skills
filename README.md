# Turnstone skills

Agent skills for tracing claims to where they started. Each finding comes with a fetched page and an archived copy, so a reader can check every step.

The skills follow the [Agent Skills format](https://agentskills.io/specification), so they run in Claude Code and in other agent tools that read `SKILL.md` files. They need web access.

## Skills

| Skill | What it does |
|---|---|
| [`trace-origin`](plugins/turnstone/skills/trace-origin/SKILL.md) | Finds the first dated public appearance of a claim, and returns the chain from there to the version you saw, as prose and as JSON |
| [`check-copies`](plugins/turnstone/skills/check-copies/SKILL.md) | Works out whether several sources are independent or one text copied, translated or rewritten, dates each group of copies, and counts the independent sources |

More are planned: domain checks and a case-file writer.

## Archive server

The plugin starts a small MCP server, [`servers/archive/server.mjs`](plugins/turnstone/servers/archive/server.mjs), with no dependencies beyond Node 18 or later. Summarising fetch tools drop the metadata that dates a page, and some refuse archive sites. This server returns pages as served. It has seven tools:

| Tool | What it returns |
|---|---|
| `fetch_page` | A live page's text or HTML, with its JSON-LD dates, date meta tags, `<time datetime>` values and `og:description` |
| `wayback_captures` | Wayback Machine captures of a URL or URL prefix, from the CDX API |
| `wayback_page` | One capture, raw, with the same metadata as `fetch_page` |
| `archive_today_captures` | archive.today captures of a URL, trying its mirror hosts in turn |
| `decode_post_id` | The time encoded in an X or Bluesky post ID |
| `domain_registration` | A domain's registration events from RDAP, including second-level registries such as us.com |
| `compare_pages` | For 2 to 12 pages, live or archived: each article's publish date, how much wording each pair shares and the passage they share, and groups of copies with the earliest-dated member |

`compare_pages` compares each article's paragraphs, not the whole page, so a site's menus and footers don't count as copying. Overlap is the share of the shorter text's 5-word runs that the other text also has. Translations score near zero, so the skill tells the agent to compare those by reading them.

It refuses local and private network addresses. Other MCP clients can run it with `node plugins/turnstone/servers/archive/server.mjs`.

`node tests/archive-server.mjs` checks every tool against live endpoints, using times from the eval cases' answer keys. `node tests/compare.mjs` checks the comparison offline, and `node tests/leaks.mjs` checks that no skill names a domain, account or post from the eval answer keys.

## Install

In Claude Code:

```
/plugin marketplace add <this repository>
/plugin install turnstone@turnstone
```

For other tools, copy the skill folders in `plugins/turnstone/skills/` into the tool's skills folder.

## Evals

`plugins/turnstone/evals/` holds 13 closed cases of political misinformation. For each one, a fact-checker or research group has already published the origin, and the answer key was checked against live pages and archives in December 2026. Cases 1 to 12 ask an agent where a claim first appeared. Case 13 gives it four reports of one claim and asks whether they are independent. Every case blocks the sites that published the debunk, and scores the answer:

| Grader | Weight | Passes when |
|---|---|---|
| `names-origin` | 2 | The final answer links the origin in the answer key |
| `fetched-origin` | 1 | The agent fetched the origin or an archived copy, with WebFetch, `fetch_page` or `wayback_page` |
| `no-blocked-fetch` | 1 | The agent fetched no page on a blocked site, with any fetch or archive tool |
| `judge` | 1 | A model judge finds the right origin, a date within a day, and no amplifier named as the origin |
| `used-skill` | Not scored | The agent loaded `trace-origin`, or `check-copies` in case 13 |

Run the suite with and without the plugin:

```
claude plugin eval plugins/turnstone --mocks off --allow-tools WebFetch WebSearch mcp__plugin_turnstone_archive --no-publish --threshold 0.6
```

`--mocks off` starts the real archive server. It runs as you, outside the eval sandbox. The run without the plugin has neither the skill nor the server, so the difference between the two measures both.

That is 78 agent runs with web access (13 cases, 3 runs, 2 arms). Add `--runs 1` or `--case "01-*"` for a quick check.

The cases are generated from [`evals-src/replay-cases.json`](evals-src/replay-cases.json). Edit that file and run `python evals-src/build_evals.py` rather than editing the case folders. `node tests/graders.mjs` then checks the grader patterns against sample trace lines.

### Limits

- A model may remember a well-known debunk instead of tracing the claim. Cases 11 and 12 date from after June 2026. Compare scores on those with the older cases.
- Claude Code's WebFetch can't fetch web.archive.org or archive.ph, and it drops page metadata such as `<time datetime>` and JSON-LD. Without the archive server, a shell or another raw-fetch tool, the agent can't read the origins of cases 6, 9 and 11, which survive only in archives.
- `fetched-origin` passes when the agent *tries* to fetch the origin, even if the fetch fails. The judge is told to fail an answer that says it couldn't open the origin, or that takes the origin's URL or date from someone else's write-up.
- The blocklists name the fact-checkers that published each case's debunk, not every one that wrote about it. Search snippets from the others can still give an agent the origin's URL and date. In the first full run (2 December 2026, before the judge rule above), the run without the plugin passed cases 6, 9 and 11 this way, without reading any of the three origins.
- Case 12's origin is a small Telegram channel that web search doesn't index. The sites that search all of Telegram block scripts, so neither arm found it in the first run.
- Case 13 has no control: every report in it is a copy, so a skill that always answered "one source" would pass. It needs a case where the reports are independent.
- These 13 cases are a practice set and are public. Every case file carries a canary string so that model trainers can exclude them. Scores we publish come from a separate set of newer cases that we don't release until we replace it.

## Licence

Code and skills: MIT. Case data in `evals-src/` and `plugins/turnstone/evals/`: CC BY 4.0.

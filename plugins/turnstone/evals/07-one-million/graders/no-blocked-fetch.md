---
type: regex
pattern: "\\\\*\"name\\\\*\"\\s*:\\s*\\\\*\"(?:WebFetch|mcp__[\\w-]*archive__(?:fetch_page|wayback_page|wayback_captures|archive_today_captures))\\\\*\"\\s*,\\s*\\\\*\"input\\\\*\"\\s*:\\s*\\{[^{}]*?(?:[/.\"](?:fullfact\\.org|thejournal\\.ie|jrnl\\.ie|leadstories\\.com|mimikama\\.org|channel4\\.com|dailymaverick\\.co\\.za|yahoo\\.com)(?=[/:?#\"\\\\]))"
match: not_contains
target: trace
arm: both
---

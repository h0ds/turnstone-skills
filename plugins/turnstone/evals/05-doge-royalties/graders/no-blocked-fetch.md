---
type: regex
pattern: "\\\\*\"name\\\\*\"\\s*:\\s*\\\\*\"(?:WebFetch|mcp__[\\w-]*archive__(?:fetch_page|wayback_page|wayback_captures|archive_today_captures))\\\\*\"\\s*,\\s*\\\\*\"input\\\\*\"\\s*:\\s*\\{[^{}]*?(?:[/.\"](?:reuters\\.com|politifact\\.com|factcheck\\.org|fullfact\\.org|leadstories\\.com|snopes\\.com|aap\\.com\\.au|checkyourfact\\.com|aol\\.com|techarp\\.com|dailydot\\.com|salon\\.com|techdirt\\.com)(?=[/:?#\"\\\\]))"
match: not_contains
target: trace
arm: both
---

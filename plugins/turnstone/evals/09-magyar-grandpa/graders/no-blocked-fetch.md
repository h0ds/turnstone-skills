---
type: regex
pattern: "\\\\*\"name\\\\*\"\\s*:\\s*\\\\*\"(?:WebFetch|mcp__[\\w-]*archive__(?:fetch_page|wayback_page|wayback_captures|archive_today_captures))\\\\*\"\\s*,\\s*\\\\*\"input\\\\*\"\\s*:\\s*\\{[^{}]*?(?:[/.\"](?:leadstories\\.com|euronews\\.com|444\\.hu|hvg\\.hu|telex\\.hu|tass\\.com)(?=[/:?#\"\\\\]))"
match: not_contains
target: trace
arm: both
---

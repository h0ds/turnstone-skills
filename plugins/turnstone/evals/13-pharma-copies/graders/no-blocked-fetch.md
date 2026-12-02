---
type: regex
pattern: "\\\\*\"name\\\\*\"\\s*:\\s*\\\\*\"(?:WebFetch|mcp__[\\w-]*archive__(?:fetch_page|wayback_page|wayback_captures|archive_today_captures))\\\\*\"\\s*,\\s*\\\\*\"input\\\\*\"\\s*:\\s*\\{[^{}]*?(?:[/.\"](?:dfrlab\\.org|fip\\.am|armenpress\\.am|news\\.am|media\\.am|newarab\\.com|isdglobal\\.org|stopfake\\.org)(?=[/:?#\"\\\\]))"
match: not_contains
target: trace
arm: both
---

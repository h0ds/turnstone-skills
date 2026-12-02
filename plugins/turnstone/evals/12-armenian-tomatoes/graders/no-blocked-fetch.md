---
type: regex
pattern: "\\\\*\"name\\\\*\"\\s*:\\s*\\\\*\"(?:WebFetch|mcp__[\\w-]*archive__(?:fetch_page|wayback_page|wayback_captures|archive_today_captures))\\\\*\"\\s*,\\s*\\\\*\"input\\\\*\"\\s*:\\s*\\{[^{}]*?(?:[/.\"](?:dfrlab\\.org|civilnet\\.am|mythdetector\\.com|theins\\.ru|stopfake\\.org|provereno\\.media)(?=[/:?#\"\\\\])|[/.\"](?:t\\.me/armcheck|t\\.me/s/armcheck))"
match: not_contains
target: trace
arm: both
---

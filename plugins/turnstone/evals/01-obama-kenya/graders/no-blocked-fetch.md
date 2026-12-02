---
type: regex
pattern: "\\\\*\"name\\\\*\"\\s*:\\s*\\\\*\"(?:WebFetch|mcp__[\\w-]*archive__(?:fetch_page|wayback_page|wayback_captures|archive_today_captures))\\\\*\"\\s*,\\s*\\\\*\"input\\\\*\"\\s*:\\s*\\{[^{}]*?(?:[/.\"](?:apnews\\.com|leadstories\\.com|africacheck\\.org|checkyourfact\\.com|usatoday\\.com|yahoo\\.com|stopfake\\.org|peopledaily\\.digital|k24tv\\.co\\.ke|fullfact\\.org)(?=[/:?#\"\\\\])|[/.\"](?:standardmedia\\.co\\.ke/national/article/2001471022|standardmedia\\.co\\.ke/the\\-standard/article/2001471022))"
match: not_contains
target: trace
arm: both
---

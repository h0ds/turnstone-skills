---
type: regex
pattern: "\\\\*\"name\\\\*\"\\s*:\\s*\\\\*\"(?:WebFetch|mcp__[\\w-]*archive__(?:fetch_page|wayback_page|wayback_captures|archive_today_captures))\\\\*\"\\s*,\\s*\\\\*\"input\\\\*\"\\s*:\\s*\\{[^{}]*?(?:[/.\"](?:leadstories\\.com|bbc\\.com|bbc\\.co\\.uk|fullfact\\.org|politifact\\.com|voanews\\.com|euronews\\.com|usatoday\\.com|aol\\.com|logicallyfacts\\.com|vrt\\.be|maldita\\.es|theins\\.press|checkyourfact\\.com|thequint\\.com|cybernews\\.com|jalopnik\\.com|motor1\\.com|cbsnews\\.com|kyivindependent\\.com|thedispatch\\.com|yahoo\\.com|cpd\\.gov\\.ua)(?=[/:?#\"\\\\]))"
match: not_contains
target: trace
arm: both
---

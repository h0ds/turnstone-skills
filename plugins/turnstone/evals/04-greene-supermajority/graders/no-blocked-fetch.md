---
type: regex
pattern: "\\\\*\"name\\\\*\"\\s*:\\s*\\\\*\"(?:WebFetch|mcp__[\\w-]*archive__(?:fetch_page|wayback_page|wayback_captures|archive_today_captures))\\\\*\"\\s*,\\s*\\\\*\"input\\\\*\"\\s*:\\s*\\{[^{}]*?(?:[/.\"](?:reuters\\.com|politifact\\.com|leadstories\\.com|snopes\\.com|usatoday\\.com|checkyourfact\\.com|dailycaller\\.com|aol\\.com|totalnews\\.com|newsbreak\\.com|yahoo\\.com|allsides\\.com|pennsylvaniaexpres\\.com|sportskeeda\\.com)(?=[/:?#\"\\\\])|[/.\"](?:x\\.com/snopes/status/1860185788257890678|x\\.com/PolitiFact/status/1862967668271120815|twitter\\.com/snopes/status/1860185788257890678|twitter\\.com/PolitiFact/status/1862967668271120815))"
match: not_contains
target: trace
arm: both
---

---
type: regex
pattern: "\\\\*\"name\\\\*\"\\s*:\\s*\\\\*\"(?:WebFetch|mcp__[\\w-]*archive__(?:fetch_page|wayback_page|wayback_captures|archive_today_captures))\\\\*\"\\s*,\\s*\\\\*\"input\\\\*\"\\s*:\\s*\\{[^{}]*?(?:[/.\"](?:factcheck\\.afp\\.com|correctiv\\.org|vrt\\.be|open\\.online|maldita\\.es|demagog\\.org\\.pl|observador\\.pt|mimikama\\.org|orf\\.at|cpd\\.gov\\.ua|ukranews\\.com|unn\\.ua|nabu\\.gov\\.ua|perma\\.cc)(?=[/:?#\"\\\\])|[/.\"](?:english\\.nv\\.ua/nation/nv\\-warns\\-of\\-fake\\-website\\-copying\\-nv\\-ua\\-to\\-spread\\-false\\-news\\-50644589\\.html))"
match: not_contains
target: trace
arm: both
---

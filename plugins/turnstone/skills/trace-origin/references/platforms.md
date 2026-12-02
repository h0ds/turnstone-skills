# Getting times and archive copies, by platform

Endpoints change. If one of these fails, say so in the report and use the next option. Never guess a time because an endpoint failed.

The Turnstone archive tools already call most of these endpoints for you. This file says what each endpoint returns, and what to do without those tools.

## Websites

- **Page metadata.** Look for JSON-LD `datePublished` and `dateModified`, `<meta property="article:published_time">`, and `<time datetime="...">`. Fetch the raw HTML for this. Summarising fetch tools such as Claude Code's WebFetch strip these tags, and asking for them by name doesn't bring them back. If you have no raw fetch, try the options below.
- **WordPress sites.** `https://<site>/wp-json/wp/v2/posts?slug=<slug>` returns `date_gmt` for a post. The slug is the last part of the article's path. Many small lookalike and satire sites run WordPress. Big outlets often turn this off.
- **Feeds.** `https://<site>/feed/` or `/rss` lists recent posts with `pubDate`.
- **Sitemaps.** `https://<site>/sitemap.xml` or `/sitemap_index.xml` often gives `lastmod` per URL.
- **Domain age.** `https://rdap.org/domain/<domain>` returns the registration date under `events`. A domain registered days before the story is a strong sign of a site set up for it.

## Wayback Machine

Claude Code's WebFetch can't fetch web.archive.org or archive.ph. Use an archive tool or `curl` from a shell instead, as SKILL.md step 5 says.

- Earliest captures: `https://web.archive.org/cdx/search/cdx?url=<url>&output=json&limit=5`
- Captures in a date range: add `&from=20240101&to=20240131`.
- Every captured page on a site under a path: `url=<site>/<path>*` or `&matchType=prefix`. Broad prefix queries on big sites time out (HTTP 504). Narrow them with `from` and `to`, add `&filter=original:.*<word>.*`, or page through with `&showResumeKey=true`.
- Drop repeat captures of identical content: `&collapse=digest`.
- Open a capture: `https://web.archive.org/web/<timestamp>/<url>`. Add `id_` after the timestamp (`/web/20240101000000id_/<url>`) for the page as captured, without the Wayback toolbar. This also opens captures that the CDX lists with a status other than 200. Bodies may come back gzip-compressed, so use `curl --compressed`.
- A CDX row for an X post with type `application/json`, no status, and a timestamp equal to the post time is a record the archive took from X's API. It is a valid archive copy of the post, but not a capture of the page.
- Archived X and other script-heavy pages are often blank, but the raw capture's `og:description` meta tag usually holds the post's full text. Fetch the `id_` version and read that tag. It also gets round fetch tools that won't quote long passages.

A capture time proves the page existed then. The page may be older.

## archive.today

- List of captures: `https://archive.ph/timemap/<url>`
- Newest capture: `https://archive.ph/newest/<url>`

archive.today often has readable copies of X and Facebook posts where the Wayback copy is blank. It may show a CAPTCHA to automated tools. If it does, report the archive link as a lead.

## X (Twitter)

- Pages need a login, so fetching x.com directly usually fails.
- **Post time from the ID.** The post ID holds the time: milliseconds since the Unix epoch = (ID >> 22) + 1288834974657. Use a code tool to decode it. Don't decode it by hand. Mark decoded times as inferred unless another source confirms them.
- **Embed data.** `https://cdn.syndication.twimg.com/tweet-result?id=<id>&token=a` returns `created_at`, the author's current handle, any links, and `edit_control`. The current handle there may differ from the one in the URL, which shows a rename. The oEmbed endpoint (`publish.twitter.com/oembed`) returned HTTP 402 or an empty body in December 2026.
- **Edited posts.** If `edit_control.edit_tweet_ids` lists more than one ID, the first ID is the first appearance. Fetch its embed data too. The wording may differ from the version that spread.
- **Account bio.** Query the Wayback CDX for `x.com/<user>` or `twitter.com/<user>` near the post date. The raw capture's `og:description` holds the bio, which may say the account is satire.
- **Archives.** Query the Wayback CDX for both `twitter.com/<user>/status/<id>` and `x.com/<user>/status/<id>`.
- Accounts rename. A post URL with the old handle still resolves by ID. Report both handles.

## Bluesky

- `https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=at://<handle>/app.bsky.feed.post/<post-id>` returns the post with `createdAt`. The post ID is the last part of the bsky.app URL.
- Search (`app.bsky.feed.searchPosts`) returned HTTP 403 without a login in December 2026.

## Telegram

- Public channel, one post: `https://t.me/<channel>/<number>?embed=1`. The raw HTML has a `<time datetime="...">` with the full post time in UTC. A summarising fetch shows only the visible time, such as "Jul 22 at 14:08", without the year.
- Recent posts in a channel: `https://t.me/s/<channel>`. Add `?before=<number>` to page back.
- Post numbers rise over time within a channel, so a lower number is an earlier post.
- Forwarded posts show "Forwarded from" with the source channel. Follow it.
- Telegram has no public search across channels. tgstat.com and tgstat.ru index many public channels and can find a phrase across them.

## Facebook and Instagram

- Most pages need a login. Use archived copies, and the dates that fact-checks or news reports quote, marked as leads.
- A page's transparency section shows when the page was created and its name changes, when you can reach it.

## YouTube

- The watch page metadata has `uploadDate` and `datePublished`.

## PDFs and documents

- The document's own front matter (title page, imprint, edition notes) gives the publication date and edition.
- PDF properties (CreationDate, ModDate) show when the file was made, which may differ from publication.
- A URL path like `/uploads/2023/06/` shows when the file was uploaded, not when the document was written.

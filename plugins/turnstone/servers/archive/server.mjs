#!/usr/bin/env node
// Turnstone archive server: a zero-dependency MCP server (stdio, JSON-RPC 2.0)
// that fetches raw pages and archive data for tracing claims.
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { gunzipSync } from "node:zlib";
import { createInterface } from "node:readline";

const VERSION = "0.2.0";
const UA = "Mozilla/5.0 (compatible; turnstone-archive/0.2)";
const MAX_BYTES = 5_000_000;
const TIMEOUT_MS = 45_000;
const DEFAULT_CHARS = 20_000;

// ---------- network ----------

function privateAddress(ip) {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return privateAddress(v.slice(7));
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

async function checkUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error(`not a valid URL: ${raw}`); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("only http and https URLs are allowed");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("local addresses are not allowed");
  }
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addrs.some((a) => privateAddress(a.address))) throw new Error("private network addresses are not allowed");
  return u;
}

async function get(raw, { accept, timeoutMs = TIMEOUT_MS } = {}) {
  let url = raw;
  for (let hop = 0; hop < 8; hop++) {
    await checkUrl(url);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "user-agent": UA, accept: accept ?? "text/html,application/json;q=0.9,*/*;q=0.8" },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location"), url).href;
      continue;
    }
    const chunks = [];
    let size = 0;
    let truncated = false;
    for await (const chunk of res.body ?? []) {
      size += chunk.length;
      if (size > MAX_BYTES) { truncated = true; break; }
      chunks.push(chunk);
    }
    let bytes = Buffer.concat(chunks);
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      try { bytes = gunzipSync(bytes); } catch { /* not actually gzip */ }
    }
    return { requested_url: raw, final_url: url, status: res.status, headers: res.headers, bytes, truncated };
  }
  throw new Error("too many redirects");
}

function decode(bytes, contentType) {
  const head = bytes.subarray(0, 2048).toString("latin1");
  const charset = (contentType?.match(/charset=([\w-]+)/i)?.[1] ??
    head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? "utf-8").toLowerCase();
  try { return new TextDecoder(charset).decode(bytes); } catch { return new TextDecoder("utf-8").decode(bytes); }
}

function isText(contentType, bytes) {
  if (/text|json|xml|javascript/i.test(contentType ?? "")) return true;
  return !bytes.subarray(0, 512).includes(0);
}

// ---------- HTML metadata ----------

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function unescapeHtml(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    out[m[1].toLowerCase()] = unescapeHtml(m[3] ?? m[4] ?? m[5] ?? "");
  }
  return out;
}

const DATE_KEYS = ["datePublished", "dateCreated", "uploadDate", "dateModified"];
const META_DATES = {
  "article:published_time": "published", "og:published_time": "published", "article:modified_time": "modified",
  "og:updated_time": "modified", date: "published", pubdate: "published", "dc.date": "published",
  "dc.date.issued": "published", "dcterms.created": "published", "parsely-pub-date": "published",
  "sailthru.date": "published", datepublished: "published", datemodified: "modified",
};

function walkJsonLd(node, found) {
  if (Array.isArray(node)) { node.forEach((n) => walkJsonLd(n, found)); return; }
  if (!node || typeof node !== "object") return;
  const type = Array.isArray(node["@type"]) ? node["@type"].join(",") : node["@type"];
  for (const k of DATE_KEYS) {
    if (typeof node[k] === "string") found.push({ value: node[k], source: `JSON-LD ${type ? type + " " : ""}${k}` });
  }
  for (const v of Object.values(node)) if (v && typeof v === "object") walkJsonLd(v, found);
}

function extractMetadata(html) {
  const meta = { title: null, canonical: null, description: null, og_description: null, dates: [], time_elements: [] };
  meta.title = unescapeHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? "") || null;
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walkJsonLd(JSON.parse(m[1].trim()), meta.dates); } catch { meta.dates.push({ value: null, source: "JSON-LD block that failed to parse" }); }
  }
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property ?? a.name ?? a.itemprop ?? "").toLowerCase();
    if (!a.content) continue;
    if (META_DATES[key]) meta.dates.push({ value: a.content, source: `meta ${key}` });
    else if (key === "og:description") meta.og_description = a.content;
    else if (key === "description") meta.description = a.content;
  }
  for (const m of html.matchAll(/<time\b[^>]*>([\s\S]*?)<\/time>/gi)) {
    const a = attrs(m[0].slice(0, m[0].indexOf(">") + 1));
    if (a.datetime) meta.time_elements.push({ datetime: a.datetime, text: htmlToText(m[1]).slice(0, 80) });
    if (meta.time_elements.length >= 20) break;
  }
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    if ((a.rel ?? "").toLowerCase() === "canonical") { meta.canonical = a.href ?? null; break; }
  }
  return meta;
}

function htmlToText(html) {
  return unescapeHtml(
    html.replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|article|section|blockquote)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  ).replace(/[ \t\f\v\r]+/g, " ").replace(/ *\n[\s]*/g, "\n").trim();
}

function findIn(text, pattern, maxMatches = 20) {
  let re;
  try { re = new RegExp(pattern, "gi"); } catch (e) { throw new Error(`bad find pattern: ${e.message}`); }
  const out = [];
  for (const m of text.matchAll(re)) {
    out.push(text.slice(Math.max(0, m.index - 200), m.index + m[0].length + 200));
    if (out.length >= maxMatches || m[0].length === 0) break;
  }
  return out;
}

async function pageResult(url, args, extra = {}) {
  const r = await get(url);
  const contentType = r.headers.get("content-type");
  const result = {
    requested_url: r.requested_url, final_url: r.final_url, status: r.status, content_type: contentType,
    fetched_at: new Date().toISOString(), ...extra,
  };
  const archiveOrig = r.headers.get("x-archive-orig-date") ?? r.headers.get("memento-datetime");
  if (archiveOrig) result.archive_header_date = archiveOrig;
  if (!isText(contentType, r.bytes)) {
    result.note = `binary content (${r.bytes.length} bytes) not returned`;
    return result;
  }
  const body = decode(r.bytes, contentType);
  const html = /html/i.test(contentType ?? "") || /^\s*</.test(body);
  const max = Math.min(Math.max(args.max_chars ?? DEFAULT_CHARS, 500), 200_000);
  const mode = args.mode ?? "text";
  if (html) result.metadata = extractMetadata(body);
  if (args.find) result.matches = findIn(body, args.find);
  if (mode !== "metadata") {
    const content = mode === "html" || !html ? body : htmlToText(body);
    result.content = content.slice(0, max);
    result.content_truncated = content.length > max || r.truncated;
  }
  return result;
}

// ---------- archives ----------

function tsToIso(ts) {
  const p = ts.padEnd(14, "0");
  return `${p.slice(0, 4)}-${p.slice(4, 6)}-${p.slice(6, 8)}T${p.slice(8, 10)}:${p.slice(10, 12)}:${p.slice(12, 14)}Z`;
}

async function waybackCaptures(args) {
  const q = new URL("https://web.archive.org/cdx/search/cdx");
  q.searchParams.set("url", args.url);
  q.searchParams.set("output", "json");
  q.searchParams.set("limit", String(Math.min(args.limit ?? 10, 500)));
  if (args.from) q.searchParams.set("from", args.from);
  if (args.to) q.searchParams.set("to", args.to);
  if (args.prefix) q.searchParams.set("matchType", "prefix");
  if (args.filter) q.searchParams.set("filter", args.filter);
  if (args.collapse_digest) q.searchParams.set("collapse", "digest");
  if (args.latest_first) q.searchParams.set("sort", "reverse");
  const r = await get(q.href, { accept: "application/json" });
  const text = decode(r.bytes, r.headers.get("content-type"));
  if (r.status !== 200) return { query_url: q.href, status: r.status, error: text.slice(0, 500) };
  const rows = text.trim() ? JSON.parse(text) : [];
  const [head, ...data] = rows;
  const captures = data.map((row) => {
    const c = Object.fromEntries(head.map((k, i) => [k, row[i]]));
    return {
      timestamp: c.timestamp, captured_at: tsToIso(c.timestamp), original: c.original, mimetype: c.mimetype,
      status: c.statuscode, digest: c.digest, length: c.length,
      replay_url: `https://web.archive.org/web/${c.timestamp}/${c.original}`,
      raw_url: `https://web.archive.org/web/${c.timestamp}id_/${c.original}`,
    };
  });
  return { query_url: q.href, count: captures.length, captures,
    note: "A capture time shows the page existed then. It is not the publish time." };
}

// archive.today answers on several hosts, and one is often unreachable when another works.
const ARCHIVE_TODAY_HOSTS = ["archive.ph", "archive.li", "archive.is", "archive.today"];

async function archiveTodayCaptures(args) {
  const failures = [];
  let r, q;
  for (const host of ARCHIVE_TODAY_HOSTS) {
    q = `https://${host}/timemap/${args.url}`;
    try {
      r = await get(q, { accept: "application/link-format,text/plain,*/*", timeoutMs: 15_000 });
      break;
    } catch (e) {
      failures.push(`${host}: ${e?.cause?.code ?? e?.message ?? e}`);
    }
  }
  if (!r) throw new Error(`no archive.today host answered (${failures.join("; ")})`);
  const text = decode(r.bytes, r.headers.get("content-type"));
  if (r.status !== 200) return { query_url: q, status: r.status, captures: [], note: text.slice(0, 300) };
  const captures = [];
  for (const m of text.matchAll(/<([^>]+)>;\s*rel="[^"]*memento[^"]*";\s*datetime="([^"]+)"/g)) {
    captures.push({ url: m[1], captured_at: new Date(m[2]).toISOString() });
  }
  return { query_url: q, count: captures.length, captures };
}

// ---------- IDs and domains ----------

const X_EPOCH = 1288834974657n;
const TID_ALPHABET = "234567abcdefghijklmnopqrstuvwxyz";

function decodePostId(args) {
  const id = String(args.id).trim();
  if (args.platform === "x") {
    if (!/^\d{15,20}$/.test(id)) throw new Error("an X post ID is 15 to 20 digits");
    const ms = (BigInt(id) >> 22n) + X_EPOCH;
    return { platform: "x", id, posted_at: new Date(Number(ms)).toISOString(), method: "(id >> 22) + 1288834974657 ms" };
  }
  if (args.platform === "bluesky") {
    if (!/^[2-7a-z]{13}$/.test(id)) throw new Error("a Bluesky post ID (TID) is 13 base32-sortable characters");
    let v = 0n;
    for (const ch of id) v = v * 32n + BigInt(TID_ALPHABET.indexOf(ch));
    const us = v >> 10n;
    return { platform: "bluesky", id, posted_at: new Date(Number(us / 1000n)).toISOString(),
      method: "TID: top 53 bits are microseconds since the Unix epoch",
      note: "The TID is set by the posting client, so it can be wrong. Prefer createdAt from the API." };
  }
  throw new Error("platform must be x or bluesky");
}

async function domainRegistration(args) {
  const domain = String(args.domain).trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
  let q = `https://rdap.org/domain/${domain}`;
  let r = await get(q, { accept: "application/rdap+json,application/json" });
  const labels = domain.split(".");
  if (r.status === 404 && labels.length >= 3) {
    // Second-level registries such as us.com and uk.com (CentralNic) are missing from the IANA bootstrap.
    const sld = labels.slice(-2).join(".");
    q = `https://rdap.centralnic.com/${sld}/domain/${domain}`;
    r = await get(q, { accept: "application/rdap+json,application/json" });
  }
  const text = decode(r.bytes, r.headers.get("content-type"));
  if (r.status !== 200) return { query_url: q, status: r.status, note: text.slice(0, 300) };
  const d = JSON.parse(text);
  return {
    query_url: q, final_url: r.final_url, domain: d.ldhName ?? domain,
    events: (d.events ?? []).map((e) => ({ action: e.eventAction, date: e.eventDate })),
    registrar: d.entities?.find((e) => e.roles?.includes("registrar"))?.vcardArray?.[1]?.find((f) => f[0] === "fn")?.[3] ?? null,
    nameservers: (d.nameservers ?? []).map((n) => n.ldhName),
    status: d.status ?? [],
  };
}

// ---------- copies ----------

const SHINGLE = 5;
const COPY_AT = 0.5;
const SHARES_AT = 0.2;
const MIN_WORDS = 50;

const tokens = (s) => s.match(/[\p{L}\p{N}]+/gu) ?? [];

// The article's own paragraphs, so that menus and footers shared by every page on a site
// don't count as copying, and a copy isn't diluted by its new site's boilerplate.
export function mainText(html) {
  const clean = html.replace(/<(script|style|noscript|svg|template|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, " ");
  const article = [...clean.matchAll(/<article\b[\s\S]*?<\/article>/gi)].map((m) => m[0]).sort((a, b) => b.length - a.length)[0];
  for (const [scope, from] of [[article, "paragraphs in <article>"], [clean, "paragraphs"]]) {
    if (!scope) continue;
    const paras = [...scope.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
      .map((m) => htmlToText(m[1]).replace(/\s+/g, " ").trim())
      .filter((p) => tokens(p).length >= 6);
    const text = paras.join("\n");
    if (tokens(text).length >= 80) return { text, from };
  }
  return { text: htmlToText(article ?? clean), from: article ? "<article>" : "whole page" };
}

function shingleList(words) {
  const lower = words.map((w) => w.toLowerCase());
  const out = [];
  for (let i = 0; i + SHINGLE <= lower.length; i++) out.push(lower.slice(i, i + SHINGLE).join(" "));
  return out;
}

// Share of the shorter text's 5-word runs that also appear in the other text, and the
// longest stretch of the first text made of shared runs.
export function overlap(aWords, bWords) {
  const a = shingleList(aWords);
  const b = shingleList(bWords);
  const aSet = new Set(a);
  const bSet = new Set(b);
  const small = aSet.size <= bSet.size ? aSet : bSet;
  const large = small === aSet ? bSet : aSet;
  let shared = 0;
  for (const s of small) if (large.has(s)) shared++;
  let best = [0, -1];
  let start = -1;
  for (let i = 0; i <= a.length; i++) {
    if (i < a.length && bSet.has(a[i])) { if (start < 0) start = i; continue; }
    if (start >= 0 && i - start > best[1] - best[0] + 1) best = [start, i - 1];
    start = -1;
  }
  const passage = best[1] >= 0 ? aWords.slice(best[0], Math.min(best[1] + SHINGLE, best[0] + 60)).join(" ") : null;
  return { overlap: small.size ? shared / small.size : 0, passage };
}

function publishedDate(meta) {
  const ld = meta.dates.find((d) => d.value && /datePublished|dateCreated|uploadDate/.test(d.source) && d.source.startsWith("JSON-LD"));
  const tag = meta.dates.find((d) => d.value && d.source.startsWith("meta") && META_DATES[d.source.slice(5)] === "published");
  const pick = ld ?? tag;
  if (pick) return { value: pick.value, source: pick.source };
  const t = meta.time_elements[0];
  return t ? { value: t.datetime, source: "first <time datetime>" } : null;
}

const WAYBACK = /^https?:\/\/web\.archive\.org\/web\/(\d{4,14})[a-z_]*\/(.+)$/i;

async function comparePage(url, n) {
  const page = { n, url };
  const wb = url.match(WAYBACK);
  const fetchUrl = wb ? `https://web.archive.org/web/${wb[1]}id_/${wb[2]}` : url;
  if (wb) page.archive_captured_at = tsToIso(wb[1]);
  try {
    const r = await get(fetchUrl);
    page.status = r.status;
    page.final_url = r.final_url;
    if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
    const contentType = r.headers.get("content-type");
    const body = decode(r.bytes, contentType);
    if (!/html/i.test(contentType ?? "") && !/^\s*</.test(body)) throw new Error(`not an HTML page (${contentType})`);
    const meta = extractMetadata(body);
    const { text, from } = mainText(body);
    const words = tokens(text);
    Object.assign(page, {
      title: meta.title, published: publishedDate(meta), text_from: from, words: words.length,
      sha256: createHash("sha256").update(words.join(" ").toLowerCase()).digest("hex"),
      opening: words.slice(0, 25).join(" "),
    });
    if (words.length < MIN_WORDS) page.warning = `only ${words.length} words of article text; overlap with this page means little`;
    return { page, words };
  } catch (e) {
    page.error = String(e?.cause?.code ?? e?.message ?? e);
    return { page, words: null };
  }
}

async function comparePages(args) {
  const urls = [...new Set(args.urls ?? [])];
  if (urls.length < 2 || urls.length > 12) throw new Error("give between 2 and 12 distinct URLs");
  const got = await Promise.all(urls.map((u, i) => comparePage(u, i + 1)));
  const pairs = [];
  const parent = got.map((_, i) => i);
  const root = (i) => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  let below = 0;
  for (let i = 0; i < got.length; i++) {
    for (let j = i + 1; j < got.length; j++) {
      if (!got[i].words || !got[j].words) continue;
      const { overlap: o, passage } = overlap(got[i].words, got[j].words);
      if (o < SHARES_AT) { below++; continue; }
      pairs.push({ pages: [i + 1, j + 1], overlap: Math.round(o * 100) / 100, verdict: o >= COPY_AT ? "copy" : "shares passages", shared_passage: passage });
      if (o >= COPY_AT) parent[root(j)] = root(i);
    }
  }
  const groups = new Map();
  got.forEach((g, i) => { if (g.words) groups.set(root(i), [...(groups.get(root(i)) ?? []), i + 1]); });
  const time = (n) => Date.parse(got[n - 1].page.published?.value ?? "");
  return {
    pages: got.map((g) => g.page),
    pairs,
    pairs_below_threshold: below,
    groups: [...groups.values()].map((members) => {
      const dated = members.filter((n) => !Number.isNaN(time(n))).sort((a, b) => time(a) - time(b));
      return { pages: members, earliest_published: dated[0] ?? null, undated: members.filter((n) => !dated.includes(n)) };
    }),
    method: `Overlap is the share of the shorter text's ${SHINGLE}-word runs that the other text also has. ${COPY_AT} or more: copy. ${SHARES_AT} to ${COPY_AT}: shares passages. Pages in a group are copies of each other, directly or through another member. A translation scores near 0; compare translations by reading them.`,
    note: "Overlap shows shared wording, not who copied whom. Order a group by publish time, and check that time against each page's first archive capture.",
  };
}

// ---------- MCP ----------

const pageProps = {
  mode: { type: "string", enum: ["text", "html", "metadata"], description: "text (default): visible text plus metadata. html: raw HTML plus metadata. metadata: metadata only, the cheapest." },
  find: { type: "string", description: "Optional regular expression, case-insensitive. Returns each match in the raw body with 200 characters either side. Use it to pull one tag or phrase out of a large page." },
  max_chars: { type: "number", description: "Maximum characters of content to return. Default 20000." },
};

const TOOLS = [
  {
    name: "fetch_page",
    description: "Fetch a live web page or API URL as it is served, without summarising it. Returns the status, final URL after redirects, and page metadata: JSON-LD datePublished/dateModified, article:published_time and other date meta tags, <time datetime> values (Telegram post times are here), og:description, canonical URL and title. Use it when a summarising fetch tool drops dates or metadata, or refuses a site.",
    inputSchema: { type: "object", properties: { url: { type: "string" }, ...pageProps }, required: ["url"] },
    run: (a) => pageResult(a.url, a),
  },
  {
    name: "wayback_captures",
    description: "List Wayback Machine captures of a URL from the CDX API, oldest first unless latest_first is set. Each capture has its time, status, type, and replay and raw URLs. Use prefix with from/to to list pages on a site in a date range; broad prefix queries on big sites time out.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "URL or URL prefix, with or without scheme" },
        from: { type: "string", description: "Earliest capture, any prefix of YYYYMMDDhhmmss" },
        to: { type: "string", description: "Latest capture, any prefix of YYYYMMDDhhmmss" },
        limit: { type: "number", description: "Maximum captures to return. Default 10, maximum 500." },
        prefix: { type: "boolean", description: "Match every URL that starts with url" },
        filter: { type: "string", description: "CDX filter, e.g. statuscode:200 or original:.*tomato.*" },
        collapse_digest: { type: "boolean", description: "Drop captures whose content is identical to the previous one" },
        latest_first: { type: "boolean", description: "Return the newest captures first" },
      },
      required: ["url"],
    },
    run: waybackCaptures,
  },
  {
    name: "wayback_page",
    description: "Fetch one Wayback Machine capture raw (the id_ form, without the Wayback toolbar), with the same metadata extraction as fetch_page. Opens captures with any status, including JSON records of X posts. For blank script-heavy captures such as X posts, the og_description in metadata usually holds the full post text.",
    inputSchema: {
      type: "object",
      properties: { url: { type: "string", description: "The original URL" }, timestamp: { type: "string", description: "Capture timestamp from wayback_captures" }, ...pageProps },
      required: ["url", "timestamp"],
    },
    run: (a) => pageResult(`https://web.archive.org/web/${a.timestamp}id_/${a.url}`, a,
      { capture_timestamp: a.timestamp, captured_at: tsToIso(a.timestamp), replay_url: `https://web.archive.org/web/${a.timestamp}/${a.url}` }),
  },
  {
    name: "archive_today_captures",
    description: "List archive.today (archive.ph) captures of a URL from its timemap. archive.today often holds readable copies of X and Facebook posts. It may refuse automated requests; if so, report its links as leads.",
    inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
    run: archiveTodayCaptures,
  },
  {
    name: "decode_post_id",
    description: "Work out when a post was made from its ID. X (Twitter) status IDs encode the time to the millisecond. Bluesky post IDs (the last part of a bsky.app post URL) encode the time the client set. Report decoded times as inferred unless platform data confirms them.",
    inputSchema: {
      type: "object",
      properties: { platform: { type: "string", enum: ["x", "bluesky"] }, id: { type: "string" } },
      required: ["platform", "id"],
    },
    run: async (a) => decodePostId(a),
  },
  {
    name: "domain_registration",
    description: "Look up a domain's registration events (registered, last changed, expires), registrar and name servers through RDAP. A domain registered days before a story appeared on it suggests a site set up for the story.",
    inputSchema: { type: "object", properties: { domain: { type: "string" } }, required: ["domain"] },
    run: domainRegistration,
  },
  {
    name: "compare_pages",
    description: "Fetch 2 to 12 pages (live URLs or Wayback replay URLs) and measure how much of each article's text the others repeat word for word. Returns each page's publish date and where it was read, a hash and the opening words of the text compared, every pair that shares at least a fifth of its 5-word runs with the passage they share, and groups of copies with the earliest-dated member. Use it to tell whether several sources are one story copied or independent reports.",
    inputSchema: {
      type: "object",
      properties: { urls: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 12, description: "Pages to compare. A web.archive.org/web/<timestamp>/<url> address is read as that capture." } },
      required: ["urls"],
    },
    run: comparePages,
  },
];

function send(msg) { process.stdout.write(JSON.stringify(msg) + "\n"); }

async function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined || id === null) return;
  try {
    if (method === "initialize") {
      return send({ jsonrpc: "2.0", id, result: {
        protocolVersion: params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "turnstone-archive", version: VERSION },
      } });
    }
    if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
    if (method === "tools/list") {
      return send({ jsonrpc: "2.0", id, result: { tools: TOOLS.map(({ run, ...t }) => t) } });
    }
    if (method === "tools/call") {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return send({ jsonrpc: "2.0", id, error: { code: -32602, message: `unknown tool ${params?.name}` } });
      try {
        const out = await tool.run(params.arguments ?? {});
        return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(out, null, 1) }] } });
      } catch (e) {
        return send({ jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: String(e?.cause?.code ?? e?.message ?? e) }] } });
      }
    }
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: `method not found: ${method}` } });
  } catch (e) {
    send({ jsonrpc: "2.0", id, error: { code: -32603, message: String(e?.message ?? e) } });
  }
}

// Tests set this before importing the module, to use its functions without serving stdin.
if (!process.env.TURNSTONE_ARCHIVE_NO_SERVE) {
  createInterface({ input: process.stdin }).on("line", (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }); }
    handle(msg);
  });
}

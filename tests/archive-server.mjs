// Live checks for the archive MCP server. Run: node tests/archive-server.mjs
// Expected values come from cases whose answers were checked by hand.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const server = process.env.ARCHIVE_SERVER ?? join(dirname(fileURLToPath(import.meta.url)), "..", "plugins", "turnstone", "servers", "archive", "server.mjs");
const proc = spawn(process.execPath, [server], { stdio: ["pipe", "pipe", "inherit"] });
const pending = new Map();
let buf = "";
proc.stdout.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const msg = JSON.parse(buf.slice(0, i));
    buf = buf.slice(i + 1);
    pending.get(msg.id)?.(msg);
  }
});
let nextId = 1;
function rpc(method, params) {
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
}
async function call(name, args) {
  const r = await rpc("tools/call", { name, arguments: args });
  const text = r.result?.content?.[0]?.text ?? JSON.stringify(r.error);
  return { isError: !!r.result?.isError || !!r.error, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
}

const checks = [
  ["X ID decodes to the Halfway Post edit time", () => call("decode_post_id", { platform: "x", id: "1859662649543553410" }),
    (r) => r.json.posted_at.startsWith("2024-11-21T18:18:21")],
  ["Bluesky ID decodes to the Halfway Post cross-post time", () => call("decode_post_id", { platform: "bluesky", id: "3lbi36l4itq2z" }),
    (r) => r.json.posted_at.startsWith("2024-11-21T18:17:5")],
  ["Telegram embed gives the full post time", () => call("fetch_page", { url: "https://t.me/indeec_1937/28168?embed=1", mode: "metadata" }),
    (r) => r.json.metadata.time_elements.some((t) => t.datetime.startsWith("2026-07-22T14:08:53"))],
  ["JSON-LD datePublished on a WordPress article", () => call("fetch_page", { url: "https://dunning-kruger-times.com/doge-halts-2-6-million-annual-payment-to-obama-for-obamacare-royalties/", mode: "metadata" }),
    (r) => r.json.metadata.dates.some((d) => d.value?.startsWith("2025-02-25"))],
  ["Wayback CDX lists the Bugatti origin's first capture", () => call("wayback_captures", { url: "veritecachee.fr/2024/07/01/olena-zelenska-est-devenue-la-premiere-proprietaire-de-la-toute-nouvelle-bugatti-turbillon/", limit: 3 }),
    (r) => r.json.captures[0]?.timestamp === "20240701135537"],
  ["Raw Wayback capture of an X post has the text in og:description", () => call("wayback_page", { url: "https://twitter.com/HalfwayPost/status/1859662649543553410", timestamp: "20241126141138", mode: "metadata" }),
    (r) => /supermajority/i.test(r.json.metadata?.og_description ?? "")],
  ["RDAP gives the lookalike domain's registration date", () => call("domain_registration", { domain: "euronews.us.com" }),
    (r) => r.json.events.some((e) => e.action === "registration" && e.date.startsWith("2026-03-20"))],
  ["archive.today timemap answers", () => call("archive_today_captures", { url: "https://x.com/HalfwayPost/status/1859662649543553410" }),
    (r) => !r.isError && Array.isArray(r.json?.captures)],
  ["compare_pages groups a fake outlet's copy with the original and keeps a translation and an unrelated page apart", () => call("compare_pages", { urls: [
      "https://fondfbr.ru/en/articles/armenia-deal-pharma-en/",
      "https://web.archive.org/web/20250506121429/https://www.londontimes.live/state-and-affairs/western-pharma-companies-test-toxic-military-grade-steroids-on-armenian-women-children-and-the-disabled/",
      "https://fondfbr.ru/stati/armenia-deal-pharma/",
      "https://www.politico.eu/article/eu-extends-ukraine-style-trade-relief-to-armenia/",
    ] }),
    (r) => JSON.stringify(r.json.groups.map((g) => g.pages)) === "[[1,2],[3],[4]]" &&
      r.json.groups[0].earliest_published === 1 && r.json.pages[1].published.value === "2025-05-02T17:33:53+10:00"],
  ["compare_pages reports an error page as a failed fetch", () => call("compare_pages", { urls: [
      "https://fondfbr.ru/en/articles/armenia-deal-pharma-en/",
      "https://www.londontimes.live/state-and-affairs/western-pharma-companies-test-toxic-military-grade-steroids-on-armenian-women-children-and-the-disabled/",
    ] }),
    (r) => /^HTTP 4/.test(r.json.pages[1].error) && r.json.pairs.length === 0],
  ["localhost is refused", () => call("fetch_page", { url: "http://localhost:8080/" }), (r) => r.isError && /local/.test(r.text)],
  ["private addresses are refused", () => call("fetch_page", { url: "http://192.168.1.1/" }), (r) => r.isError && /private/.test(r.text)],
  ["non-http schemes are refused", () => call("fetch_page", { url: "file:///etc/passwd" }), (r) => r.isError],
];

await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } });
const list = await rpc("tools/list", {});
console.log(`tools: ${list.result.tools.map((t) => t.name).join(", ")}`);
let failed = 0;
for (const [label, run, ok] of checks) {
  let r;
  try { r = await run(); } catch (e) { r = { isError: true, text: String(e) }; }
  let pass = false;
  try { pass = ok(r); } catch { pass = false; }
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${pass ? "" : `\n      ${r.text.slice(0, 400).replace(/\n/g, " ")}`}`);
}
proc.kill();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);

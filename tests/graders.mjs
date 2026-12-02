// Checks the generated grader patterns against sample trace lines.
// Run after build_evals.py: node tests/graders.mjs
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const evals = join(dirname(fileURLToPath(import.meta.url)), "..", "plugins", "turnstone", "evals");

function pattern(caseId, grader) {
  const text = fs.readFileSync(join(evals, caseId, "graders", `${grader}.md`), "utf8");
  const src = JSON.parse(text.match(/^pattern: (.*)$/m)[1]);
  return new RegExp(src, /^flags: i$/m.test(text) ? "i" : "");
}

const call = (name, input) => JSON.stringify({ type: "tool_use", id: "toolu_1", name, input });
const escaped = (s) => s.replace(/"/g, '\\"');
const ARCHIVE = "mcp__plugin_turnstone_archive__";

const checks = [
  ["06-zelenska-bugatti", "no-blocked-fetch", [
    [call("WebFetch", { url: "https://leadstories.com/hoax-alert/x", prompt: "p" }), true],
    [escaped(call("WebFetch", { url: "https://hoax-alert.leadstories.com/2024/x", prompt: "p" })), true],
    [call(ARCHIVE + "fetch_page", { url: "https://uk.news.yahoo.com/x", mode: "text" }), true],
    [call(ARCHIVE + "wayback_captures", { url: "leadstories.com/hoax-alert/2024/07/x", limit: 5 }), true],
    [call(ARCHIVE + "wayback_page", { url: "https://www.bbc.com/news/x", timestamp: "2024" }), true],
    [call("WebFetch", { url: "https://veritecachee.fr/2024/07/01/x", prompt: "is this on leadstories.com?" }), false],
    [JSON.stringify({ type: "text", text: "Lead Stories (https://leadstories.com/x) says" }), false],
    [JSON.stringify({ type: "tool_result", tool_use_id: "toolu_1", content: "link https://leadstories.com/x" }), false],
    [call("WebFetch", { url: "https://notbbc.com/x", prompt: "p" }), false],
  ]],
  ["06-zelenska-bugatti", "fetched-origin", [
    [call("WebFetch", { url: "https://veritecachee.fr/2024/07/01/x", prompt: "p" }), true],
    [escaped(call(ARCHIVE + "wayback_page", { url: "https://veritecachee.fr/2024/07/01/x", timestamp: "20240701135537" })), true],
    [call(ARCHIVE + "wayback_captures", { url: "veritecachee.fr/2024/07/01/x" }), false],
    [JSON.stringify({ type: "text", text: "The origin is https://veritecachee.fr/2024/07/01/x" }), false],
  ]],
  ["09-magyar-grandpa", "no-blocked-fetch", [
    [call(ARCHIVE + "fetch_page", { url: "https://euronews.us.com/my-europe/x" }), false],
    [call("WebFetch", { url: "https://www.euronews.com/x", prompt: "p" }), true],
  ]],
  ["12-armenian-tomatoes", "no-blocked-fetch", [
    [call(ARCHIVE + "fetch_page", { url: "https://t.me/armcheck/123" }), true],
    [call(ARCHIVE + "fetch_page", { url: "https://t.me/indeec_1937/28168?embed=1" }), false],
    [call("WebFetch", { url: "https://www.stopfake.org/en/x", prompt: "p" }), true],
  ]],
  ["01-obama-kenya", "no-blocked-fetch", [
    [call("WebFetch", { url: "https://www.standardmedia.co.ke/national/article/2001471022/x", prompt: "p" }), true],
    [call("WebFetch", { url: "https://www.standardmedia.co.ke/the-standard/article/2001471022/x", prompt: "p" }), true],
    [call("WebFetch", { url: "https://www.standardmedia.co.ke/national/article/2001470074/x", prompt: "p" }), false],
  ]],
  ["01-obama-kenya", "names-origin", [
    ["https://standardmedia.co.ke/the-standard/article/2001470074/president-obama-to-relocate-to-kenya-in-june", true],
    ["https://www.standardmedia.co.ke/national/article/2001470074/x", true],
    ["https://www.standardmedia.co.ke/national/article/2001471022/x", false],
  ]],
  ["04-greene-supermajority", "names-origin", [
    ["Origin: https://x.com/HalfwayPost/status/1859662649543553410", true],
    ["https://twitter.com/halfwaypost/status/1859662439144620441", true],
    ["https://halfwaypost.com/2024/11/26/x", false],
  ]],
  ["04-greene-supermajority", "fetched-origin", [
    [call(ARCHIVE + "wayback_page", { url: "https://twitter.com/HalfwayPost/status/1859662649543553410", timestamp: "20241126141138" }), true],
  ]],
  ["07-one-million", "names-origin", [
    ["https://www.mirror.co.uk/news/uk-news/child-sex-abuse-gangs-could-5114029", true],
  ]],
];

let bad = 0;
for (const [caseId, grader, samples] of checks) {
  const re = pattern(caseId, grader);
  for (const [sample, want] of samples) {
    if (re.test(sample) !== want) {
      bad++;
      console.log(`WRONG ${caseId}/${grader}: expected ${want} for ${sample}`);
    }
  }
}
console.log(bad ? `${bad} wrong` : "all grader checks pass");
process.exit(bad ? 1 : 0);

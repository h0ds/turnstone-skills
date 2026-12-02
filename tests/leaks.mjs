// Fails if a skill names a domain, account or post ID from the eval answer keys,
// which would hand the eval its answers. Run: node tests/leaks.mjs
import fs from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { cases } = JSON.parse(fs.readFileSync(join(root, "evals-src", "replay-cases.json"), "utf8"));

// Literal fragments of each answer pattern that identify an answer: domains, IDs and account names.
const PLATFORMS = new Set(["x.com", "twitter.com", "t.me", "medium.com", "web.archive.org", "archive.org"]);
const answers = new Set();
for (const c of cases) {
  for (const src of [c.answer_regex, c.fetch_regex]) {
    const plain = src.replace(/\\\./g, ".").replace(/\(\?:[^)]*\)\??|[\\^$*+?()[\]{}|]/g, " ");
    const frags = [...plain.matchAll(/[\w.@-]{4,}/g)].map((m) => m[0].toLowerCase().replace(/^[.@-]+|[.-]+$/g, ""));
    frags.forEach((f, i) => {
      const domain = /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}$/.test(f);
      // "com" is what's left of a host written as an alternation, such as (?:x|twitter)\.com.
      const handle = frags.length === 1 || PLATFORMS.has(frags[i - 1]) || frags[i - 1] === "com";
      if (PLATFORMS.has(f) || !(domain || handle || /\d{5,}/.test(f) || f.includes("_"))) return;
      answers.add(f);
    });
  }
  // The judges name the traps too: accounts and sites that copied or spread the claim.
  for (const m of c.judge.matchAll(/@[\w]{3,}|\b[\w-]+\.(?:[a-z]{2,}\.)?[a-z]{2,}\b/gi)) {
    const f = m[0].toLowerCase().replace(/^@/, "");
    if (!PLATFORMS.has(f) && !/^\d/.test(f)) answers.add(f);
  }
}

const skillFiles = [];
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".md")) skillFiles.push(p);
  }
};
for (const d of [join(root, "plugins", "turnstone", "skills"), join(root, "drafts")]) if (fs.existsSync(d)) walk(d);

let bad = 0;
for (const f of skillFiles) {
  const text = fs.readFileSync(f, "utf8").toLowerCase();
  for (const a of answers) {
    if (text.includes(a)) {
      bad++;
      console.log(`LEAK ${f.slice(root.length + 1)}: ${a}`);
    }
  }
}
console.log(bad ? `${bad} leaks` : `no answer fragments in ${skillFiles.length} skill files (${answers.size} fragments checked)`);
process.exit(bad ? 1 : 0);

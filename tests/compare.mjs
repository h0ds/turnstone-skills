// Offline checks of the archive server's copy comparison. Run: node tests/compare.mjs
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

process.env.TURNSTONE_ARCHIVE_NO_SERVE = "1";
const server = process.env.ARCHIVE_SERVER ?? join(dirname(fileURLToPath(import.meta.url)), "..", "plugins", "turnstone", "servers", "archive", "server.mjs");
const { mainText, overlap } = await import(pathToFileURL(server).href);

// Distinct made-up words, so overlap comes only from text the test shares on purpose.
const text = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(" ");
const sentences = (s) => s.match(/(?:\S+ ){0,11}\S+/g).map((x) => `${x}.`);
const page = (body, chrome) =>
  `<html><head><title>t</title></head><body><nav><p>${chrome} menu link one two three four five six</p></nav>` +
  `<article>${sentences(body).map((s) => `<p>${s}</p>`).join("")}</article>` +
  `<footer><p>${chrome} footer about contact privacy terms cookies newsletter</p></footer></body></html>`;
const words = (s) => s.match(/[\p{L}\p{N}]+/gu);

const story = text("a", 300);

// The article's paragraphs, without the site's menu and footer.
const m = mainText(page(story, "siteone"));
assert.equal(m.from, "paragraphs in <article>");
assert.ok(!m.text.includes("siteone"), "menu and footer are dropped");
assert.equal(words(m.text).length, 300);

// The same story on two sites with different chrome is a copy.
const copy = overlap(words(mainText(page(story, "siteone")).text), words(mainText(page(story, "sitetwo")).text));
assert.equal(copy.overlap, 1);
assert.ok(copy.passage.startsWith("a0 a1 a2"));

// A copy with a cut paragraph and a new ending is still a copy.
const trimmed = `${text("a", 200)} ${text("new", 60)}`;
assert.ok(overlap(words(story), words(trimmed)).overlap > 0.7);

// A page that lifts a third of the story shares passages, and the shared passage is the lifted text.
const lifted = `${text("b", 100)} ${text("a", 100)} ${text("c", 100)}`;
const part = overlap(words(story), words(lifted));
assert.ok(part.overlap > 0.2 && part.overlap < 0.5, `partial overlap ${part.overlap}`);
assert.ok(part.passage.startsWith("a0 a1"));

// A rewrite or translation shares no 5-word runs.
const other = overlap(words(story), words(text("z", 300)));
assert.equal(other.overlap, 0);
assert.equal(other.passage, null);

// Pages without enough paragraph text fall back to the whole page.
assert.equal(mainText("<html><body><div>short page with no paragraphs</div></body></html>").from, "whole page");

console.log("all compare checks pass");

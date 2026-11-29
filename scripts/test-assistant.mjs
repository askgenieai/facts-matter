#!/usr/bin/env node
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const { createEngine } = require("../js/assistant-engine.js");

const kb = JSON.parse(fs.readFileSync(path.join(ROOT, "data/assistant-kb.json"), "utf8"));
const engine = createEngine(kb, { root: "./" });

const tests = [
  "What happened to 4021 Cedar Creek Dr?",
  "Who is Carol Ussery?",
  "How do I file a complaint?",
  "What is triple-stacking?",
  "What is a correction instrument?"
];

let failed = 0;
for (const q of tests) {
  const out = engine.answer(q);
  const text = String(out.html || "").replace(/<[^>]+>/g, " ");
  const checks = [];
  if (q.includes("4021")) {
    checks.push(["Vallejo", /vallejo/i.test(text)]);
    checks.push(["202400223442", /202400223442/.test(text)]);
    checks.push(["triple-stack", /triple-stack/i.test(text)]);
    checks.push(["not legal advice", /not legal advice/i.test(text)]);
  } else if (q.includes("Carol")) {
    checks.push(["Ussery", /ussery/i.test(text)]);
    checks.push(["244917", /244917/.test(text)]);
    checks.push(["both sides", /both sides/i.test(text)]);
  } else if (q.includes("complaint")) {
    checks.push(["NMLS", /nmls/i.test(text)]);
    checks.push(["CFPB", /cfpb/i.test(text)]);
    checks.push(["IC3", /ic3/i.test(text)]);
    checks.push(["not legal advice", /not legal advice/i.test(text)]);
  } else if (q.includes("triple")) {
    checks.push(["Vallejo", /vallejo/i.test(text)]);
    checks.push(["202400223442", /202400223442/.test(text)]);
    checks.push(["202500047911", /202500047911/.test(text)]);
    checks.push(["shelf link", /carolcorp\/triple-stacking/.test(out.html)]);
  } else if (q.includes("correction")) {
    checks.push(["later filing", /later filing/i.test(text)]);
    checks.push(["paper over", /paper over/i.test(text)]);
    checks.push(["40 faces", /\b40\b/.test(text)]);
    checks.push(["not a cure", /not a cure/i.test(text)]);
    checks.push(["Find Your Name", /carolcorp\/#find-your-name/.test(out.html)]);
    checks.push(["corrections shelf", /carolcorp\/corrections/.test(out.html)]);
    checks.push(["Fight Back", /carolcorp\/#fight-back/.test(out.html)]);
  }
  const miss = checks.filter((c) => !c[1]).map((c) => c[0]);
  if (miss.length) {
    failed += 1;
    console.error("FAIL", q, "missing:", miss.join(", "));
    console.error(text.slice(0, 500));
  } else {
    console.log("PASS", q, "→", out.id);
  }
}

if (failed) {
  process.exit(1);
}
console.log("All five required questions passed.");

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
  "What is a correction instrument?",
  "Who is BMG?",
  "Who is UWM?",
  "Who is McCarthy Holthus?",
  "Who is SN Servicing?",
  "What did Carol Ussery do?",
  "What is PMG Fund 1?",
  "Who is Cenlar?",
  "Who is MERS?",
  "Who is Nick Zuetel?",
  "Who is David Schneider?",
  "Who is Zaky?"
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
    checks.push(["entity route", out.id === "entity"]);
    checks.push(["not address ask", !/tell me your address/i.test(text)]);
    checks.push(["not alias dump", !/also named/i.test(text)]);
    if (/what did/i.test(q)) {
      checks.push(["2010 foreclosure", /2010/i.test(text)]);
    }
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
  } else if (q.includes("BMG")) {
    checks.push(["entity route", out.id === "entity"]);
    checks.push(["Black Mann", /black mann/i.test(text)]);
    checks.push(["Flower Mound or 2905", /flower mound|2905/i.test(text)]);
    checks.push(["deeds of trust", /deeds of trust/i.test(text)]);
    checks.push(["substitute trustee", /substitute trustee/i.test(text)]);
    checks.push(["2500 families", /2,500|2500/i.test(text)]);
    checks.push(["not address ask", !/tell me your address/i.test(text)]);
    checks.push(["not alias dump", !/also named/i.test(text)]);
  } else if (q.includes("What did Carol Ussery")) {
    checks.push(["entity route", out.id === "entity"]);
    checks.push(["Ussery", /ussery/i.test(text)]);
    checks.push(["244917", /244917/.test(text)]);
    checks.push(["both sides", /both sides/i.test(text)]);
    checks.push(["2010 foreclosure", /2010/i.test(text)]);
    checks.push(["not address ask", !/tell me your address/i.test(text)]);
    checks.push(["not alias dump", !/also named/i.test(text)]);
  } else if (q.includes("PMG Fund 1")) {
    checks.push(["entity route", out.id === "entity"]);
    checks.push(["Fund 1", /fund/i.test(text)]);
    checks.push(["buyer or assignee", /buyer|assignee|takes those assignments/i.test(text)]);
    checks.push(["not CarolCorp catch-all only", /fund i|form d|0001974172/i.test(text)]);
    checks.push(["not address ask", !/tell me your address/i.test(text)]);
    checks.push(["not alias dump", !/also named/i.test(text)]);
  } else if (q.includes("Cenlar")) {
    checks.push(["entity route", out.id === "entity"]);
    checks.push(["sub-servicer", /sub-?servicer/i.test(text)]);
    checks.push(["UWM", /uwm/i.test(text)]);
    checks.push(["not address ask", !/tell me your address/i.test(text)]);
  } else if (q.includes("MERS")) {
    checks.push(["entity route", out.id === "entity"]);
    checks.push(["electronic", /electronic registration|assignment chain/i.test(text)]);
    checks.push(["not address ask", !/tell me your address/i.test(text)]);
  } else if (q.includes("Zuetel")) {
    checks.push(["entity route", out.id === "entity"]);
    checks.push(["document prep", /document prep/i.test(text)]);
    checks.push(["not invent", !/i will not invent/i.test(text)]);
    checks.push(["not address ask", !/tell me your address/i.test(text)]);
  } else if (q.includes("Schneider")) {
    checks.push(["entity route", out.id === "entity"]);
    checks.push(["SEC", /sec/i.test(text)]);
    checks.push(["not address ask", !/tell me your address/i.test(text)]);
  } else if (q.includes("Zaky")) {
    checks.push(["entity route", out.id === "entity"]);
    checks.push(["Church Road", /church/i.test(text)]);
    checks.push(["previous owner", /previous owner|seller/i.test(text)]);
    checks.push(["not invent", !/i will not invent/i.test(text)]);
    checks.push(["not address ask", !/tell me your address/i.test(text)]);
  } else if (q.includes("UWM")) {
    checks.push(["entity route", out.id === "entity"]);
    checks.push(["United Wholesale", /united wholesale/i.test(text)]);
    checks.push(["Holdings or UWMC", /holdings|uwmc/i.test(text)]);
    checks.push(["not address ask", !/tell me your address/i.test(text)]);
  } else if (q.includes("McCarthy")) {
    checks.push(["entity route", out.id === "entity"]);
    checks.push(["foreclosure", /foreclosure/i.test(text)]);
    checks.push(["not address ask", !/tell me your address/i.test(text)]);
  } else if (q.includes("SN Servicing")) {
    checks.push(["entity route", out.id === "entity"]);
    checks.push(["SN Servicing", /sn servicing/i.test(text)]);
    checks.push(["CarolCorp paper or FBLIC", /carolcorp|fblic|august rei/i.test(text)]);
    checks.push(["not address ask", !/tell me your address/i.test(text)]);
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

const talkEngine = createEngine(kb, { root: "./" });
const talk = [
  ["What happened to my property?", (html, text) => {
    const links = (html.match(/<a /g) || []).length;
    return [
      ["ask address", /tell me your address/i.test(text)],
      ["few links", links <= 1]
    ];
  }],
  ["Who is CarolCorp?", (html, text) => {
    const links = (html.match(/<a /g) || []).length;
    return [
      ["Ussery", /ussery/i.test(text)],
      ["both sides", /both sides/i.test(text)],
      ["Frisco or NMLS", /frisco|244917/i.test(text)],
      ["few links", links <= 2]
    ];
  }],
  ["Who is BMG?", (html, text) => {
    const links = (html.match(/<a /g) || []).length;
    return [
      ["Black Mann", /black mann/i.test(text)],
      ["Flower Mound", /flower mound|2905/i.test(text)],
      ["deeds of trust", /deeds of trust/i.test(text)],
      ["2500", /2,500|2500/i.test(text)],
      ["few links", links <= 2],
      ["not address ask", !/tell me your address/i.test(text)],
      ["not alias dump", !/also named/i.test(text)]
    ];
  }],
  ["What did Carol Ussery do?", (html, text) => {
    const links = (html.match(/<a /g) || []).length;
    return [
      ["both sides", /both sides/i.test(text)],
      ["NMLS", /244917/.test(text)],
      ["few links", links <= 2],
      ["not address ask", !/tell me your address/i.test(text)],
      ["not alias dump", !/also named/i.test(text)]
    ];
  }],
  ["What is PMG Fund 1?", (html, text) => {
    const links = (html.match(/<a /g) || []).length;
    return [
      ["Fund", /fund/i.test(text)],
      ["buyer or Form D", /buyer|form d|0001974172/i.test(text)],
      ["few links", links <= 2],
      ["not address ask", !/tell me your address/i.test(text)],
      ["not alias dump", !/also named/i.test(text)]
    ];
  }],
  ["What should I do?", (html, text) => {
    const links = (html.match(/<a /g) || []).length;
    return [
      ["title", /title|clerk/i.test(text)],
      ["steps", /<ol>/i.test(html) || /1\./.test(text)],
      ["lawyer", /lawyer/i.test(text)],
      ["not legal advice", /not legal advice/i.test(text)],
      ["no agency dump", !/consumerfinance\.gov/.test(html) && !/ic3\.gov/.test(html)],
      ["few links", links <= 2]
    ];
  }]
];

for (const [q, fn] of talk) {
  const out = talkEngine.answer(q);
  const text = String(out.html || "").replace(/<[^>]+>/g, " ");
  const checks = fn(out.html || "", text);
  const miss = checks.filter((c) => !c[1]).map((c) => c[0]);
  if (miss.length) {
    failed += 1;
    console.error("FAIL", q, "missing:", miss.join(", "));
    console.error(text.slice(0, 500));
  } else {
    console.log("PASS", q, "→", out.id, "conversational");
  }
}

if (failed) {
  process.exit(1);
}
console.log("All required questions passed.");

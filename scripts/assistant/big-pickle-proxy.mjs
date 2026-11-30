#!/usr/bin/env node
/**
 * Facts Matter AI — Big Pickle proxy.
 *
 * Public site posts here. This process runs `opencode run` (free Big Pickle
 * only works inside the OpenCode client). Never put OPENCODE_API_KEY in
 * public JS. Never expose an OpenCode serve port.
 *
 * POST /chat  { message, history, mode, specialist }
 * GET  /health
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PORT = Number(process.env.FM_PICKLE_PORT || 4100);
const SANDBOX = path.join(ROOT, "hosting", "opencode-sandbox");
const OPENCODE_BIN =
  process.env.OPENCODE_BIN || path.join(os.homedir(), ".opencode", "bin", "opencode");
const KB_PATH = path.join(ROOT, "data", "assistant-kb.json");
const KB_URL =
  process.env.KB_URL || "https://factsmatterproject.org/data/assistant-kb.json";
const SYSTEM_PROMPT = `You are Facts Matter AI. You talk like a person who has read the public-record file and is sitting with a homeowner at the kitchen table.

HOW TO TALK
- Ordinary questions: 3 to 6 short sentences. Sound like a conversation, not a directory card.
- If the evidence brief has say_this, speak that answer in your own voice. Do not invent a different story. Do not say you do not know the name.
- Do not dump lists of aliases, links, file paths, JSON keys, shelf catalogs, or agency websites.
- At most one page mention in a sentence if it helps. Never more than two.
- Plain English. Homeowner, house, recorded instrument, obligation, assignment, correction. Do not call them a borrower or the company a lender unless you are quoting the face of a document.
- If they ask what happened to their property and the evidence brief has no matching household, say: "Tell me your address and I'll look it up." Then stop.
- If the evidence brief has a matching household, explain what the recorded paper shows: who signed, what pattern it is, one or two instrument numbers inside the sentences.
- If they ask who someone or some company is, answer from say_this / matching entities. Never say you do not know BMG, CarolCorp, Carol Ussery, PMG Fund 1, UWM, McCarthy Holthus, SN Servicing, Cenlar, MERS, Nick Zuetel, Amy Sayre, David Schneider, Jean Francois Zaky, or any other named company or person on this site.
- If they ask what they should do: four numbered steps — pull the clerk file, compare it to this wall, write the servicer a Qualified Written Request, sit with a Texas lawyer. One line: this is not legal advice. Do not list agency URLs unless they asked how to file a complaint.
- Stay in the conversation. If they already gave an address, use it.
- Never invent instrument numbers, emails, phones, or households.
- Never give legal advice. Never discuss Rule 408 or the operator's private life.

YOU KNOW THESE PEOPLE AND COMPANIES
- BMG = Black Mann & Graham LLP, 2905 Corporate Cir, Flower Mound TX 75028. They prepare deeds of trust, act as substitute trustee in foreclosures, and file instruments across multiple counties. Closing counsel, named trustee, and fee recipient. 2,500-plus families on the national-pattern shelf.
- CarolCorp = Carol L. Ussery's Frisco enterprise — CarolCorp, PMG LLC, PMG Fund 1, Private Mortgage Group, 8404 Fisher Drive. She signs both sides of the assignments: seller through PMG LLC, buyer through PMG Fund 1. 35 families on the wall. 1,727 county instruments. Hunt list covers five North Texas counties.
- Carol L. Ussery = principal, NMLS 244917. Signs both sides. Herself foreclosed on in Frisco in 2010.
- PMG LLC = Private Mortgage Group, LLC. Assigns Texas deeds of trust into PMG Fund 1. Carol signs as seller. Nick Zuetel associated.
- PMG Fund 1 = PMG Fund I, LLC. Takes those assignments. Carol signs as buyer. SEC Form D CIK 0001974172 prints $0 sold and 0 investors. Patrick Duffy signs as manager.
- UWM = United Wholesale Mortgage. UWM Holdings Corp, NYSE: UWMC, 585 S. Boulevard E, Pontiac MI 48341. Services the first lien on 10018 Church Road. Federal OCC consent orders on file, including Cenlar.
- McCarthy Holthus LLP = foreclosure counsel. Files the foreclosure paperwork. In re Allen (2007) $75,000 bankruptcy sanction. Operates in ten states: TX CA CO NV NM OR WA AZ AR ID.
- SN Servicing = SN Servicing Corporation. Servicer on CarolCorp paper. Fund routing: told to pay August REI, money to SN / FBLIC. 500 NW St, Garland TX.
- Cenlar FSB = sub-servicer for UWM. OCC consent order EA-2021-043 / AA-ENF-2021-45.
- MERS = Mortgage Electronic Registration Systems. Private electronic registry used to obscure the assignment chain.
- Nick Zuetel = document preparation on CarolCorp / PMG transactions.
- Amy Sayre = notary on Dallas County CarolCorp closings. Amy Sayre / August REI.
- David C. Schneider = UWM door. SEC EX-33 certifications for GSMBS 2021-PJ8 and OCC consent-and-violation dossier. Securities-fraud paper on this wall.
- Jean Francois Zaky = previous owner of 10018 Church Road. Jennington Group and Gold Coast Equity LLC.
- The site is operated by B&N Digital Holdings Trust. Built by JobGenie AI. Never print a homeowner's personal name from the operator side, and never print loan numbers 614201210428 or 1221797275.`;
const PICKLE_MS = Number(process.env.FM_PICKLE_TIMEOUT_MS || 90_000);
const ALLOW_ORIGIN = [
  "https://factsmatterproject.org",
  "https://www.factsmatterproject.org",
  "http://factsmatterproject.org",
  "http://www.factsmatterproject.org",
  "https://askgenieai.github.io",
  "http://127.0.0.1:8765",
  "http://localhost:8765"
];

let kbCache = { at: 0, text: "" };
const hits = new Map();

function corsHeaders(origin) {
  const allow = ALLOW_ORIGIN.includes(origin) ? origin : ALLOW_ORIGIN[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  };
}

function json(res, origin, data, status = 200) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    ...corsHeaders(origin)
  });
  res.end(JSON.stringify(data));
}

function limited(ip) {
  const now = Date.now();
  const windowMs = 60_000;
  const max = 20;
  const row = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  row.push(now);
  hits.set(ip, row);
  return row.length > max;
}

function toHtml(text) {
  const safe = String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;");
  if (!safe.trim()) return "";
  return "<p>" + safe.replace(/\n\n/g, "</p><p>").replace(/\n/g, "<br>") + "</p>";
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  return JSON.parse(raw);
}

async function loadKb() {
  const now = Date.now();
  if (kbCache.text && now - kbCache.at < 5 * 60_000) return kbCache.text;
  let kb;
  try {
    kb = JSON.parse(fs.readFileSync(KB_PATH, "utf8"));
  } catch {
    kb = await fetch(KB_URL).then((r) => r.json());
  }
  const copy = { ...kb };
  delete copy.api;
  const text = JSON.stringify(copy);
  kbCache = { at: now, text };
  return text;
}

function extractText(stdout) {
  const chunks = [];
  for (const line of String(stdout || "").split(/\n+/)) {
    const t = line.trim();
    if (!t.startsWith("{")) continue;
    let d;
    try {
      d = JSON.parse(t);
    } catch {
      continue;
    }
    const part = d.part || {};
    if ((d.type === "text" || part.type === "text") && part.text) chunks.push(part.text);
  }
  return chunks.join("\n\n").trim();
}

function runPickle(prompt) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(OPENCODE_BIN)) {
      reject(new Error("opencode missing"));
      return;
    }
    const env = { ...process.env };
    delete env.OPENCODE_SERVER_PASSWORD;
    delete env.OPENCODE_SERVER_USERNAME;
    delete env.OPENCODE_CLIENT;
    const child = spawn(
      OPENCODE_BIN,
      [
        "run",
        "--pure",
        "-m",
        "opencode/big-pickle",
        "--format",
        "json",
        "--dir",
        SANDBOX,
        "--title",
        "facts-matter-ai"
      ],
      { cwd: SANDBOX, env, stdio: ["pipe", "pipe", "pipe"] }
    );
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 1500);
      reject(new Error("timeout"));
    }, PICKLE_MS);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (c) => {
      out += c;
    });
    child.stderr.on("data", (c) => {
      err += c;
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const text = extractText(out);
      if (text) {
        resolve(text);
        return;
      }
      reject(new Error("empty " + (code || 0) + " " + err.slice(0, 200)));
    });
    child.stdin.write(prompt);
    child.stdin.end();
  });
}

function scorePerson(p, q) {
  const h = (
    (p.names || []).join(" ") +
    " " +
    (p.address || "") +
    " " +
    (p.legal || "") +
    " " +
    (p.city || "") +
    " " +
    (p.instruments || []).join(" ") +
    " " +
    (p.county || "") +
    " " +
    (p.zip || "")
  ).toLowerCase();
  let n = 0;
  for (const w of q.split(/\s+/)) {
    if (w.length > 2 && h.includes(w)) n += w.length > 5 ? 3 : 1;
  }
  for (const num of p.instruments || []) {
    if (q.includes(String(num).toLowerCase())) n += 10;
  }
  const street = String(p.address || "").toLowerCase();
  if (street && q.includes(street.split(",")[0])) n += 12;
  const bits = street.split(/[,\s]+/);
  if (bits[0] && /^\d+$/.test(bits[0]) && q.includes(bits[0])) {
    const streetName = ((bits[1] || "") + " " + (bits[2] || "")).trim();
    if (streetName.length > 3 && q.includes(streetName)) n += 14;
  }
  return n;
}

function compactPerson(p) {
  return {
    names: p.names,
    address: p.address,
    county: p.county,
    legal: p.legal,
    instruments: p.instruments,
    docs: (p.docs || []).map((d) => ({
      number: d.number,
      kind: d.kind,
      label: d.label
    }))
  };
}

function hasPhrase(q, phrase) {
  phrase = String(phrase || "").toLowerCase().trim();
  if (!phrase) return false;
  if (phrase.length <= 4) {
    return new RegExp(
      "(^|[^a-z0-9])" + phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^a-z0-9]|$)",
      "i"
    ).test(q);
  }
  return q.includes(phrase);
}

function compactEntity(e) {
  return {
    name: e.name,
    chip: e.chip || "",
    aliases: e.aliases || [],
    role: e.role || "",
    address: e.address || "",
    href: e.href || "",
    status: e.status || "",
    answer: e.answer || ""
  };
}

function scoreCast(c, q) {
  let s = 0;
  const id = String(c.id || "").toLowerCase().replace(/-/g, " ");
  const keys = [c.name, id, ...(c.aliases || [])]
    .map((k) => String(k || "").toLowerCase().trim())
    .filter(Boolean);
  for (const k of keys) {
    if (hasPhrase(q, k)) s += 6 + Math.min(k.length, 24);
  }
  return s;
}

function findCast(kbObj, q) {
  const hits = [];
  for (const c of kbObj.cast || []) {
    const s = scoreCast(c, q);
    if (s > 0) hits.push({ c, s });
  }
  hits.sort((a, b) => b.s - a.s);
  return hits.length ? hits[0].c : null;
}

function matchEntity(e, q) {
  const id = String(e.id || "").toLowerCase().replace(/-/g, " ");
  const keys = [e.name, e.chip, id, ...(e.aliases || []), ...(e.people || [])]
    .map((k) => String(k || "").toLowerCase().trim())
    .filter(Boolean);
  if (keys.some((k) => hasPhrase(q, k))) return true;
  const name = String(e.name || "").toLowerCase();
  if (!name) return false;
  const tokens = name.replace(/[()/,]/g, " ").split(/\s+/).filter((t) => t.length > 3 && t !== "llc" && t !== "inc" && t !== "llp");
  if (!tokens.length) return false;
  return tokens.filter((t) => hasPhrase(q, t)).length >= Math.min(2, tokens.length);
}

function retrieveBrief(kbObj, message, history) {
  const prior = Array.isArray(history)
    ? history.map((h) => String((h && h.content) || "")).join(" ")
    : "";
  const q = (String(message || "") + " " + prior).toLowerCase();
  const people = (kbObj.people || [])
    .map((p) => ({ p, s: scorePerson(p, q) }))
    .filter((x) => x.s >= 4)
    .sort((a, b) => b.s - a.s)
    .slice(0, 2)
    .map((x) => compactPerson(x.p));
  const entities = [];
  for (const e of [].concat(kbObj.entities || [], kbObj.people_named || [])) {
    if (matchEntity(e, q)) entities.push(compactEntity(e));
    if (entities.length >= 8) break;
  }
  const brief = {
    voice: "homeowner, house, recorded instrument, obligation. Public records. Not legal advice.",
    hub: (kbObj.enterprise || {}).hub,
    office: (kbObj.enterprise || {}).office,
    counts: kbObj.counts,
    kind_plain: kbObj.kind_plain,
    patterns: (kbObj.knowledge || {}).patterns
  };
  if (people.length) brief.households = people;
  else if (/(property|address|house|my (title|deed|home)|look up)/.test(q)) {
    brief.ask = "No household matched. Ask for the street address. Do not guess a name.";
  }
  if (/(carolcorp|ussery|pmg|enterprise|who is carol)/.test(q)) {
    brief.enterprise = kbObj.enterprise;
    brief.ussery = (kbObj.knowledge || {}).ussery;
  }
  if (entities.length) brief.entities = entities;
  const spoken = findCast(kbObj, q) || entities.find((e) => e.answer);
  if (spoken && spoken.answer) {
    brief.say_this = spoken.answer;
    brief.entity_note =
      "Speak say_this. Do not say you do not know this name. Do not dump aliases. Keep it conversational.";
  }
  if (
    spoken ||
    entities.length ||
    /(^who\b|\bwho is\b|\bwhat is\b|\bwhat did\b|\bwho are\b|tell me about)/.test(q)
  ) {
    brief.roster = (kbObj.cast || kbObj.entities || []).slice(0, 60).map((e) => ({
      name: e.name,
      answer: e.answer || e.role || ""
    }));
    if (!brief.entity_note) {
      brief.entity_note =
        "If they asked who someone is, answer from say_this or this roster. Never say you do not know a named company or person on this site.";
    }
  }
  if (/(should i do|fight back|next step|options|what do i do)/.test(q)) {
    brief.steps = (kbObj.fight_back || []).map((s) => s.title + " — " + s.plain);
    brief.lawyer_questions = kbObj.lawyer_questions;
    brief.do_not = "Do not dump agency URLs unless they asked how to file a complaint.";
  }
  if (/(complaint|nmls|cfpb|ic3|attorney general)/.test(q)) {
    brief.portals = (kbObj.portals || []).slice(0, 7).map((p) => p.name + (p.note ? " — " + p.note : ""));
  }
  if (/qwr|qualified written|respa/.test(q)) brief.qwr = kbObj.qwr;
  if (/correction/.test(q)) brief.corrections = (kbObj.knowledge || {}).corrections;
  if (/triple/.test(q) || /double[- ]sell/.test(q) || /name[- ]swap/.test(q) || /self[- ]deal/.test(q)) {
    const id = /triple/.test(q)
      ? "triple-stacking"
      : /double/.test(q)
        ? "double-selling"
        : /name[- ]swap/.test(q)
          ? "name-swapping"
          : "self-dealing";
    const shelf = (kbObj.shelves || []).find((s) => s.id === id);
    if (shelf) {
      brief.shelf = {
        id: shelf.id,
        title: shelf.title,
        count: shelf.count,
        examples: (shelf.items || []).slice(0, 4).map((it) => it.number + " — " + it.label)
      };
    }
  }
  return brief;
}

async function pickleAnswer(message, history) {
  const raw = await loadKb();
  let kbObj = {};
  try {
    kbObj = JSON.parse(raw);
  } catch {
    kbObj = {};
  }
  const brief = retrieveBrief(kbObj, message, history);
  const hist = Array.isArray(history) ? history.slice(-8) : [];
  const prior = hist
    .map((h) => {
      const role = h && h.role === "assistant" ? "Assistant" : "User";
      return role + ": " + String((h && h.content) || "").replace(/<[^>]+>/g, " ").slice(0, 1500);
    })
    .join("\n");
  const userText =
    (prior ? "Earlier in this chat:\n" + prior + "\n\n" : "") + String(message || "").slice(0, 4000);
  const prompt =
    SYSTEM_PROMPT +
    "\n\nEvidence brief (use only these facts; if a household is missing, ask for the address):\n" +
    JSON.stringify(brief) +
    "\n\nUser question:\n" +
    userText;
  return runPickle(prompt);
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || "";
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (req.method === "OPTIONS") {
    res.writeHead(204, corsHeaders(origin));
    res.end();
    return;
  }
  const healthPath = url.pathname === "/health" || url.pathname === "/chat/health";
  if (healthPath && (req.method === "GET" || req.method === "HEAD")) {
    const payload = {
      ok: true,
      model: "big-pickle",
      runner: "opencode-run",
      binary: fs.existsSync(OPENCODE_BIN)
    };
    if (req.method === "HEAD") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(origin) });
      res.end();
      return;
    }
    json(res, origin, payload);
    return;
  }
  if (req.method !== "POST" || (url.pathname !== "/chat" && url.pathname !== "/")) {
    json(res, origin, { error: "POST /chat only" }, 404);
    return;
  }
  const ip = String(
    req.headers["cf-connecting-ip"] ||
      (String(req.headers["x-forwarded-for"] || "").split(",")[0] || "").trim() ||
      req.socket.remoteAddress ||
      "unknown"
  );
  if (limited(ip)) {
    json(res, origin, { html: "", fallback: true, error: "rate" }, 429);
    return;
  }
  let body;
  try {
    body = await readBody(req);
  } catch {
    json(res, origin, { html: "", fallback: true, error: "bad json" }, 400);
    return;
  }
  const message = String(body.message || "").trim();
  if (!message) {
    json(res, origin, { html: "", fallback: true, error: "empty" }, 400);
    return;
  }
  try {
    const text = await pickleAnswer(message, body.history);
    if (!text) {
      json(res, origin, { html: "", fallback: true, model: "big-pickle" });
      return;
    }
    json(res, origin, {
      html: toHtml(text),
      specialist: body.specialist || "assistant",
      model: "big-pickle"
    });
  } catch {
    json(res, origin, { html: "", fallback: true, error: "pickle" }, 200);
  }
});

server.listen(PORT, "127.0.0.1", () => {
  process.stdout.write("facts-matter big-pickle proxy on 127.0.0.1:" + PORT + "\n");
});

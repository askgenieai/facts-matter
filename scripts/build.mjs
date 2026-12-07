#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { everettEvidenceHtml as everettEvidenceHtmlInner } from "./everett-html.mjs";
import { shellpointEvidenceHtml } from "./shellpoint-html.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const evidenceTitles = require("../js/evidence-title.js");
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));

const OFFLINE_IDS = new Set([
  "everett",
  "haynes-boone",
  "jernigan",
  "bergreen",
  "powers",
  "chapter-13",
  "chapter-13-34868"
]);

function isBmgDoorOffline() {
  try {
    return !!((site && site.nav) || []).some((item) => item.id === "bmg" && item.offline);
  } catch {
    return false;
  }
}

function isBmgDoorPath(n) {
  const x = String(n || "")
    .replace(/\/index\.html$/, "")
    .replace(/\/+$/, "")
    .split("#")[0];
  return x === "bmg" || x === "uwm/bmg";
}

function isOfflineHref(href) {
  const n = String(href || "")
    .replace(/^\.\//, "")
    .replace(/^(\.\.\/)+/, "")
    .replace(/^\/+/, "");
  if (/(?:^|\/)everett(?:\/|$)/.test(n)) return true;
  if (/(?:^|\/)how-to-check-your-judge(?:\/|$)/.test(n)) return true;
  if (/(?:^|\/)pride-over-people(?:\/|$)/.test(n)) return true;
  if (/(?:^|\/)lawsuits\/chapter-13(?:-34868)?(?:\/|$)/.test(n)) return true;
  if (n.includes("files/everett")) return true;
  if (n.includes("files/lawsuits/chapter-13")) return true;
  if (isBmgDoorOffline() && isBmgDoorPath(n)) return true;
  return false;
}

function isOfflineEntity(e) {
  if (!e) return false;
  if (e.offline) return true;
  if (OFFLINE_IDS.has(e.id)) return true;
  if ((e.targets || []).includes("everett")) return true;
  if (isOfflineHref(e.href)) return true;
  return false;
}

function isOfflineCase(c) {
  return !!(c && (c.offline || c.id === "chapter-13" || c.id === "chapter-13-34868"));
}

function isOfflinePerson(p) {
  if (!p) return false;
  if (p.offline) return true;
  if (isOfflineHref(p.href)) return true;
  const name = String(p.name || "").toLowerCase();
  if (name.includes("everett") && name.includes("judge")) return true;
  if (name.includes("jernigan")) return true;
  if (name.includes("bergreen")) return true;
  if (name === "thomas powers" || name.includes("trustee powers")) return true;
  if (name.includes("haynes and boone")) return true;
  return false;
}

function isOfflinePrompt(row) {
  const text = Array.isArray(row) ? row.join(" ") : String(row || "");
  return /judge\s+everett|scott\s+w\.?\s+everett/i.test(text);
}

function liveEntities() {
  return (entitiesSpec.entities || []).filter((e) => !isOfflineEntity(e));
}

function filterSchemeGraphFile() {
  const p = path.join(ROOT, "data/scheme-graph.json");
  if (!fs.existsSync(p)) return;
  const g = JSON.parse(fs.readFileSync(p, "utf8"));
  const nodes = (g.nodes || []).filter((n) => !isOfflineEntity(n) && !OFFLINE_IDS.has(n.id));
  const keep = new Set(nodes.map((n) => n.id));
  const edges = (g.edges || []).filter((e) => keep.has(e.source) && keep.has(e.target));
  g.nodes = nodes;
  g.edges = edges;
  g.count = nodes.length;
  g.connections = edges.length;
  fs.writeFileSync(p, JSON.stringify(g, null, 2) + "\n");
}

const site = readJson("content/site.json");
const assignments = readJson("content/assignments.json");
const players = readJson("content/players.json");
const cases = readJson("content/cases.json");
const patterns = readJson("content/patterns.json");
let documents = { docs: [] };
try {
  documents = readJson("content/documents.json");
} catch {
  documents = { docs: [] };
}
let wall = { groups: [], missing: [] };
try {
  wall = readJson("content/wall.json");
} catch {
  wall = { groups: [], missing: [] };
}
let scamWalk = { steps: [] };
try {
  scamWalk = readJson("content/scam-walk.json");
} catch {
  scamWalk = { steps: [] };
}
let watchSpec = { targets: {}, home: {} };
try {
  watchSpec = readJson("content/watch.json");
} catch {
  watchSpec = { targets: {}, home: {} };
}
let uwmWall = { groups: [] };
try {
  uwmWall = readJson("content/uwm-wall.json");
} catch {
  uwmWall = { groups: [] };
}
let scrapeFeeds = {};
try {
  scrapeFeeds = readJson("content/scrape-feeds.json");
} catch {
  scrapeFeeds = {};
}
let sentLog = { sent: [], upcoming: [] };
try {
  sentLog = readJson("content/sent-log.json");
} catch {
  sentLog = { sent: [], upcoming: [] };
}
let carolcorpPressure = {};
try {
  carolcorpPressure = readJson("content/carolcorp-pressure.json");
} catch {
  carolcorpPressure = {};
}
let carolcorpFilings = { filings: [] };
try {
  carolcorpFilings = readJson("content/carolcorp-agency-filings.json");
} catch {
  carolcorpFilings = { filings: [] };
}
let carolcorpAttorney = {};
try {
  carolcorpAttorney = readJson("content/carolcorp-attorney.json");
} catch {
  carolcorpAttorney = {};
}
let carolcorpForensics = {};
try {
  carolcorpForensics = readJson("content/carolcorp/forensics.json");
} catch {
  try {
    carolcorpForensics = readJson("content/colony/forensics.json");
  } catch {
    carolcorpForensics = {};
  }
}
let bmgHunter = { cases: [], scans: [] };
try {
  bmgHunter = readJson("content/bmg-plaintiff-hunter.json");
} catch {
  bmgHunter = { cases: [], scans: [] };
}
let shellpointLib = {
  enforcement: [],
  class_actions_packed: [],
  class_actions_named: [],
  transfer_file: [],
  counties: [],
  receipts: [],
  totals: {},
  regulatory: []
};
try {
  shellpointLib = readJson("content/shellpoint.json");
} catch {
  /* packed mill library optional at rebuild */
}
try {
  shellpointLib.bymel = readJson("content/bymel.json");
} catch {
  shellpointLib.bymel = { podcasts: [], youtube: [], winwin: [], guests: [], honesty: {} };
}
let homeownerList = { people: [] };
try {
  homeownerList = readJson("content/homeowners.json");
} catch {
  homeownerList = { people: [] };
}
let reels = {};
try {
  reels = readJson("content/reels.json");
} catch {
  reels = {};
}
let intros = {};
try {
  intros = readJson("content/intros.json");
} catch {
  intros = {};
}
let outreachAgents = { agents: [] };
try {
  outreachAgents = readJson("content/outreach/agents.json");
} catch {
  outreachAgents = { agents: [] };
}
let outreachState = { agents: [] };
try {
  outreachState = readJson("content/outreach/state.json");
} catch {
  outreachState = { agents: [] };
}
let outreachLog = { sends: [] };
try {
  outreachLog = readJson("content/outreach/log.json");
} catch {
  outreachLog = { sends: [] };
}
let legalTeam = {};
try {
  legalTeam = readJson("content/legal-team.json");
} catch {
  legalTeam = {};
}
let assistantSpec = {};
try {
  assistantSpec = readJson("content/assistant.json");
} catch {
  assistantSpec = {};
}
let castSpec = { cast: [] };
try {
  castSpec = readJson("content/cast.json");
} catch {
  castSpec = { cast: [] };
}
let education = { articles: [] };
try {
  education = readJson("content/education.json");
} catch {
  education = { articles: [] };
}
let warState = {};
try {
  warState = readJson("content/war-room/state.json");
} catch {
  warState = {};
}
let warLog = { events: [] };
try {
  warLog = readJson("content/war-room/log.json");
} catch {
  warLog = { events: [] };
}
let intelFeed = { items: [] };
try {
  intelFeed = readJson("content/intelligence/feed.json");
} catch {
  intelFeed = { items: [] };
}
let challengeLog = { exchanges: [] };
try {
  challengeLog = readJson("content/challenges/log.json");
} catch {
  challengeLog = { exchanges: [] };
}
let colonyAgents = { agents: [], loop: [], rails: [] };
try {
  colonyAgents = readJson("content/colony/agents.json");
} catch {
  colonyAgents = { agents: [], loop: [], rails: [] };
}
let colonyPublic = {};
try {
  colonyPublic = readJson("content/colony/public.json");
} catch {
  colonyPublic = {};
}
let householdsPublic = { households: [], summary: {} };
try {
  householdsPublic = readJson("content/colony/households-public.json");
} catch {
  householdsPublic = { households: [], summary: {} };
}
let opsConfig = {};
try {
  opsConfig = readJson("content/ops.json");
} catch {
  opsConfig = {};
}
let shellpointOps = {};
try {
  shellpointOps = readJson("content/shellpoint-ops.json");
} catch {
  shellpointOps = {};
}
let donate = {};
try {
  donate = readJson("content/donate.json");
} catch {
  donate = {};
}
let investigators = { agencies: [] };
try {
  investigators = readJson("content/investigators.json");
} catch {
  investigators = { agencies: [] };
}
let entitiesSpec = { entities: [], groups: [] };
try {
  entitiesSpec = readJson("content/entities.json");
} catch {
  entitiesSpec = { entities: [], groups: [] };
}
let escalationSpec = { weeks: [] };
try {
  escalationSpec = readJson("content/escalation.json");
} catch {
  escalationSpec = { weeks: [] };
}
let survivalSpec = { agents: [] };
try {
  survivalSpec = readJson("content/survival.json");
} catch {
  survivalSpec = { agents: [] };
}
let incentiveSpec = { levels: [] };
try {
  incentiveSpec = readJson("content/incentive.json");
} catch {
  incentiveSpec = { levels: [] };
}
let budgetPublic = { balance: 0, donations_total: 0, spent_today: 0 };
try {
  budgetPublic = readJson("content/colony/budget-public.json");
} catch {
  budgetPublic = { balance: 0, donations_total: 0, spent_today: 0 };
}
let headlinesSpec = { lines: [], interval_ms: 6500 };
try {
  headlinesSpec = readJson("content/headlines.json");
} catch {
  headlinesSpec = { lines: [], interval_ms: 6500 };
}
let homeChains = { carolcorp: [], uwm: [] };
try {
  homeChains = readJson("content/home-chains.json");
} catch {
  homeChains = { carolcorp: [], uwm: [] };
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const PUBLIC_VENDOR_RE =
  /\b(Twilio|Quo|SendGrid|Crawl4AI|crawl4ai|Big Pickle|OpenCode|Telnyx|Apify|TinyFish|tinyfish|Gemini|Elfsight|Groq|OpenPhone|Playwright)\b/gi;

function dropPublicKey(k) {
  return (
    k === "tinyfish" ||
    k === "tinyfish_keyed" ||
    k === "crawl4ai_installed" ||
    k === "backup" ||
    k === "twilio_ready" ||
    k === "telnyx_ready" ||
    k === "quo_ready" ||
    k === "sendgrid_ready" ||
    k === "email_wired" ||
    k === "email_live" ||
    k === "household_email_gated" ||
    k === "apify_ran" ||
    k === "gemini_keyed" ||
    k === "scrape_engine" ||
    k === "stealth" ||
    k === "async" ||
    k === "credits"
  );
}

function sanitizePublicText(s) {
  if (typeof s !== "string") return s;
  let out = s;
  if (/_crawl_web|async_crawler_strategy|ACS-GOTO|\.venv-py312/i.test(out)) {
    return "index loaded or scan error";
  }
  out = out
    .replace(/I'm Big Pickle, the Facts Matter AI/gi, "I'm Facts Matter AI")
    .replace(/\bBig Pickle\b/gi, "Facts Matter AI")
    .replace(/TEXT \(Quo\)/gi, "TEXT")
    .replace(/TEXT \/ Quo/gi, "TEXT")
    .replace(/\(Quo\)/g, "")
    .replace(/Quo TEXT/gi, "TEXT")
    .replace(/\d+ Quo texts/gi, function (m) { return m.replace(/Quo /i, ""); })
    .replace(/EMAIL \(Twilio Email wired[^)]*\)/gi, "EMAIL")
    .replace(/EMAIL \(SendGrid not wired\)/gi, "EMAIL")
    .replace(/VOICE \(Twilio not wired\)/gi, "VOICE")
    .replace(/WIRED — Twilio Email, live send gated/gi, "PENDING")
    .replace(/ACTIVE — Quo, \d+ sent/gi, "ACTIVE")
    .replace(/PENDING — Twilio not wired/gi, "PENDING")
    .replace(/WIRED \(live send gated\)/gi, "PENDING")
    .replace(/ACTIVE \(Quo\)/gi, "ACTIVE")
    .replace(/PENDING \(Twilio not wired\)/gi, "PENDING")
    .replace(/Twilio Email wired — live send gated/gi, "")
    .replace(/live send gated/gi, "")
    .replace(/SendGrid not wired/gi, "")
    .replace(/Twilio not wired/gi, "")
    .replace(/Twilio Email/gi, "")
    .replace(/Twilio AUTH_TOKEN/gi, "")
    .replace(/AUTH_TOKEN/g, "")
    .replace(/OPENCODE_API_KEY/g, "")
    .replace(/TINYFISH_API_KEY/g, "")
    .replace(
      /\b(COURTLISTENER_TOKEN|GEMINI_API_KEY|SENDGRID_API_KEY|QUO_API_KEY|TWILIO_AUTH_TOKEN|TWILIO_API_KEY|TWILIO_API_SECRET|APIFY_TOKEN|COLONY_NTFY_TOPIC|HUNTER_API_KEY|PDL_API_KEY|SERPAPI_KEY|REDDIT_CLIENT_ID|REDDIT_CLIENT_SECRET)\b/g,
      "token"
    )
    .replace(/needs token/gi, "pending")
    .replace(/Gemini 2\.5 Flash(?:-Lite)?/gi, "ops brain")
    .replace(/Gemini 3\.5 Flash(?:-Lite)?/gi, "ops brain")
    .replace(/engine Crawl4AI;?\s*/gi, "")
    .replace(/engine urllib;?\s*/gi, "")
    .replace(/backup idle[^;]*/gi, "backup idle")
    .replace(/set TINYFISH_API_KEY[^;]*/gi, "")
    .replace(/ntfy skipped[^;]*/gi, "")
    .replace(/no COLONY_NTFY_TOPIC/gi, "")
    .replace(/free at agent\.tinyfish\.ai/gi, "")
    .replace(PUBLIC_VENDOR_RE, "")
    .replace(/\(\s*\)/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([.,;])/g, "$1")
    .replace(/\s+—\s+—/g, " —")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s;]+|[\s;]+$/g, "");
  return out;
}

function publicChannelLists(rec) {
  const ch = (rec && rec.channels) || {};
  const active = [];
  const pending = [];
  const rows = [
    ["text", "TEXT"],
    ["email", "EMAIL"],
    ["voice", "VOICE"]
  ];
  if (rec && rec.channels) {
    for (const [key, label] of rows) {
      if (ch[key]) active.push(label);
      else pending.push(label);
    }
  } else {
    active.push("TEXT");
    pending.push("EMAIL", "VOICE");
  }
  return { active, pending };
}

function sanitizePublicValue(v, key) {
  if (v == null) return v;
  if (typeof v === "string") {
    if (key === "engine" && /crawl4ai|tinyfish/i.test(v)) return "LIVE";
    if (key === "mail" && /twilio|sendgrid/i.test(v)) return "email";
    return sanitizePublicText(v);
  }
  if (Array.isArray(v)) return v.map((item) => sanitizePublicValue(item));
  if (typeof v === "object") {
    const out = {};
    for (const [k, val] of Object.entries(v)) {
      if (dropPublicKey(k)) continue;
      const next = sanitizePublicValue(val, k);
      if (next !== undefined) out[k] = next;
    }
    if (out.channels && typeof out.channels === "object") {
      const lists = publicChannelLists(out);
      out.channels_active = lists.active;
      out.channels_pending = lists.pending;
    }
    return out;
  }
  return v;
}

colonyPublic = sanitizePublicValue(colonyPublic);
colonyAgents = sanitizePublicValue(colonyAgents);
opsConfig = sanitizePublicValue(opsConfig);
escalationSpec = sanitizePublicValue(escalationSpec);
survivalSpec = sanitizePublicValue(survivalSpec);
incentiveSpec = sanitizePublicValue(incentiveSpec);
watchSpec = sanitizePublicValue(watchSpec);
sentLog = sanitizePublicValue(sentLog);
intelFeed = sanitizePublicValue(intelFeed);
assistantSpec = sanitizePublicValue(assistantSpec);
legalTeam = sanitizePublicValue(legalTeam);
if (site.disclaimer_ops) site.disclaimer_ops = sanitizePublicText(site.disclaimer_ops);
if (site.disclaimer_ticker) site.disclaimer_ticker = sanitizePublicText(site.disclaimer_ticker);

function publicLabel(s, extra) {
  extra = extra || {};
  let t = String(s ?? "");
  if (extra.evidence) t = evidenceTitles.title(t, extra);
  return evidenceTitles.stripPii(t);
}

function evidenceLabel(item, groupId) {
  return publicLabel(item && item.label, {
    evidence: true,
    filename: item && item.filename,
    href: item && item.href,
    group: groupId || (item && item.group) || "",
    number: item && item.number
  });
}

function entityItemHay(it) {
  return [it.label, it.filename, it.grantor, it.grantee, it.legal, it.number, it.subdir]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function countEntityOn(groups, ent, groupKey) {
  const want = new Set(ent[groupKey] || []);
  const aliases = (ent.aliases || []).map((a) => String(a).toLowerCase()).filter(Boolean);
  let n = 0;
  for (const g of groups || []) {
    const inGroup = want.has(g.id);
    for (const it of g.items || []) {
      if (inGroup) {
        n += 1;
        continue;
      }
      const hay = entityItemHay(it);
      if (aliases.some((a) => hay.includes(a))) n += 1;
    }
  }
  return n;
}

function computeEntityCounts() {
  for (const e of entitiesSpec.entities || []) {
    const cc = countEntityOn(wall.groups || [], e, "groups_wall");
    const uw = countEntityOn(uwmWall.groups || [], e, "groups_uwm");
    e.counts = { carolcorp: cc, uwm: uw, total: cc + uw };
  }
  entitiesSpec.entity_count = (entitiesSpec.entities || []).length;
}

function entityHref(ent, root) {
  const href = ent.href || "";
  if (href.startsWith("rocket/") || href.startsWith("everett/")) return `${root}${href}`;
  const cc = (ent.counts && ent.counts.carolcorp) || 0;
  const uw = (ent.counts && ent.counts.uwm) || 0;
  if (uw > cc && uw > 0) return `${root}uwm/?entity=${encodeURIComponent(ent.id)}#evidence-wall`;
  if (cc > 0) return `${root}carolcorp/?entity=${encodeURIComponent(ent.id)}#evidence-wall`;
  if (href) return `${root}${href}`;
  return `${root}entities/#${encodeURIComponent(ent.id)}`;
}

computeEntityCounts();

const wallByKey = {};
for (const g of wall.groups || []) {
  for (const it of g.items || []) {
    if (it.filename) wallByKey[it.filename] = it;
    if (it.number) wallByKey[it.number] = it;
  }
}

function docsFor(prefix) {
  return (documents.docs || [])
    .filter((d) => d.path.startsWith(prefix))
    .map((d) => {
      const m = d.filename && d.filename.match(/(20\d{2}-\d{4,6}|20\d{10,15})/);
      const hit = wallByKey[d.filename] || (m && wallByKey[m[1]]);
      const row = hit ? { ...d, label: hit.label } : d;
      return {
        ...row,
        label: publicLabel(row.label, {
          evidence: true,
          filename: row.filename,
          href: row.href
        })
      };
    });
}

function publicFileHref(root, href) {
  if (!href) return "";
  if (/^https?:/i.test(href)) return href;
  return `${root || ""}${href}`;
}

function proofHtml(root) {
  const cards = [
    {
      src: "img/proof/carolcorp/01-assignment-face.jpg",
      href: "files/carolcorp/assignments/Dallas-202400223442-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf",
      kicker: "Dallas 202400223442",
      title: "Assignment of Deed of Trust",
      cap: "PMG LLC assigns to PMG Fund 1. Instrument 202400223442. Vallejo / Zavala, Hubbard Hill, Garland."
    },
    {
      src: "img/proof/carolcorp/02-both-sides-sign.jpg",
      href: "files/carolcorp/assignments/Dallas-202400223442-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf",
      kicker: "Same instrument — page 2",
      title: "Carol Ussery signs both sides",
      cap: "Carol Ussery, Managing Member of Private Mortgage Group, LLC, transferring into PMG Fund 1, LLC — which she also controls."
    },
    {
      src: "img/proof/carolcorp/02c-assignment-p4.jpg",
      href: "files/carolcorp/assignments/Dallas-202400223442-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf",
      kicker: "Dallas County clerk",
      title: "Instrument Number 202400223442",
      cap: "John F. Warren, Dallas County Clerk. Recorded November 4, 2024. Unofficial copy on the clerk stamp."
    },
    {
      src: "img/proof/carolcorp/03-promissory-note.jpg",
      href: "files/carolcorp/case-exhibits/6J_Promissory_Note_3pg.pdf",
      kicker: "6J — Promissory Note",
      title: "The note — $652,000 to CarolCorp",
      cap: "February 8, 2021. Dallas County property. CarolCorp, Inc. on the face."
    },
    {
      src: "img/proof/carolcorp/04-note-signature.jpg",
      href: "files/carolcorp/case-exhibits/6J_Promissory_Note_3pg.pdf",
      kicker: "6J — page 3",
      title: "Note signature page",
      cap: "Originator Michael Shasteen, NMLS 1098861. Everett Financial dba Supreme. The face prints [Sign Original Only]."
    },
    {
      src: "img/proof/carolcorp/05-title-chain.jpg",
      href: "files/carolcorp/case-exhibits/1A_Title_Chain_Defects_SHORT_2pg.pdf",
      kicker: "1A — Title chain defects",
      title: "Wrong number on the release",
      cap: "Release of lien 202100293843 prints 0000315790. The deed of trust and the note print a different number."
    },
    {
      src: "img/proof/carolcorp/06-title-chain-2.jpg",
      href: "files/carolcorp/case-exhibits/1A_Title_Chain_Defects_SHORT_2pg.pdf",
      kicker: "1A — page 2",
      title: "Renewal rider vs the note",
      cap: "Rider names a UWM account. Original note to the Zakys dated February 11. The note on this file is February 8."
    },
    {
      src: "img/proof/carolcorp/07-assignment-chain.jpg",
      href: "files/carolcorp/case-exhibits/1N_Assignment_Chain_7pg.pdf",
      kicker: "1N — Assignment chain",
      title: "Three assignments, each with a defect",
      cap: "CarolCorp → ICM 202100086404. Security deed dated February 8; deed of trust recorded February 23."
    },
    {
      src: "img/proof/carolcorp/07b-assignment-chain-p2.jpg",
      href: "files/carolcorp/case-exhibits/1N_Assignment_Chain_7pg.pdf",
      kicker: "1N — signature",
      title: "Carol L. Ussery on Church Road",
      cap: "Signed for CarolCorp, Inc. February 15, 2021. Notary Amy Sayre. Instrument 202100086404."
    },
    {
      src: "img/proof/carolcorp/10-icm-church-rd.jpg",
      href: "files/carolcorp/icm/Dallas-202100086404-CarolCorp-to-ICM-assignment.pdf",
      kicker: "Dallas 202100086404",
      title: "CarolCorp → ICM — Dallas County property",
      cap: "Corporation Assignment of Mortgage / Security Deed. Dallas, TX 75238."
    },
    {
      src: "img/proof/carolcorp/10c-icm-p3.jpg",
      href: "files/carolcorp/icm/Dallas-202100086404-CarolCorp-to-ICM-assignment.pdf",
      kicker: "Same instrument — signature",
      title: "Carol L. Ussery wet signature",
      cap: "By: Carol L. Ussery for CarolCorp, Inc. Acknowledged February 15, 2021. Amy Sayre notary."
    },
    {
      src: "img/proof/carolcorp/08-warranty-deed.jpg",
      href: "files/carolcorp/case-exhibits/6P_Warranty_Deed_3pg.pdf",
      kicker: "6P — Warranty deed",
      title: "Warranty Deed with Vendor's Lien",
      cap: "Jean-Francois Zaky and Lydia Zaky. $652,000 payable to CarolCorp, Inc. Dallas County property."
    },
    {
      src: "img/proof/carolcorp/09-deed-of-trust.jpg",
      href: "files/carolcorp/case-exhibits/6Q_Deed_of_Trust_16pg.pdf",
      kicker: "6Q — Deed of Trust",
      title: "Deed of Trust — CarolCorp, Inc.",
      cap: "February 8, 2021. After recording return to 8404 Fisher Drive, Frisco."
    }
  ];
  const figs = cards
    .map((c, i) => {
      const href = publicFileHref(root, c.href);
      const img = `${root}${c.src}`;
      const eager = i < 4;
      return `<figure class="proof-card">
        <a class="proof-shot" href="${esc(href)}" data-viewer="pdf"><img src="${esc(img)}" alt="${esc(c.title)}" width="1600" height="2070" loading="${eager ? "eager" : "lazy"}"${eager ? ' fetchpriority="high"' : ""}></a>
        <figcaption>
          <p class="proof-kicker">${esc(c.kicker)}</p>
          <strong>${esc(c.title)}</strong>
          <p>${esc(c.cap)}</p>
          <a class="btn" href="${esc(href)}" data-viewer="pdf">Open the PDF</a>
        </figcaption>
      </figure>`;
    })
    .join("");
  return `<section class="proof-hero" id="proof">
    <p class="kicker">The documents</p>
    <h2>Proof. Recorded. Signed.</h2>
    <p class="lede-inline">Carol L. Ussery signs both sides. The note. The title chain. The deeds. Instrument numbers on the clerk stamp. Open any page.</p>
    <div class="proof-grid">${figs}</div>
  </section>`;
}

function isPdfHref(href) {
  return /\.pdf(?:$|[?#])/i.test(href || "");
}

function isImageHref(href) {
  return /\.(png|jpe?g|gif|webp)(?:$|[?#])/i.test(href || "");
}

function viewerKind(href) {
  if (isPdfHref(href)) return "pdf";
  if (isImageHref(href)) return "image";
  return "";
}

function fileButton(href) {
  if (!href) return "";
  const kind = viewerKind(href);
  if (kind) return `<a class="btn ghost" href="${esc(href)}" data-viewer="${kind}">Open</a>`;
  return `<a class="btn ghost" href="${esc(href)}" download>Download</a>`;
}

function fileTextLink(href, label) {
  if (!href) return `<span class="status">PDF forthcoming</span>`;
  const kind = viewerKind(href);
  if (kind) return `<a href="${esc(href)}" data-viewer="${kind}">${esc(label)}</a>`;
  return `<a href="${esc(href)}" download>${esc(label)}</a>`;
}

function docList(items, emptyText) {
  if (!items.length) {
    return `<p class="empty">${esc(emptyText)}</p>`;
  }
  return `<ul class="docs">${items
    .map((d) => {
      const href = publicFileHref(d.root || "", d.href);
      const shown = publicLabel(d.label, { evidence: true, filename: d.filename, href: d.href });
      return `<li>
      <div><strong>${esc(shown)}</strong><span class="meta">${esc(d.type || d.meta || "")}</span></div>
      ${d.href ? fileButton(href) : `<span class="status">${esc(d.status || "PDF forthcoming")}</span>`}
    </li>`;
    })
    .join("")}</ul>`;
}

function wallList(items, root, groupId) {
  if (!items.length) return `<p class="empty">No files in this shelf.</p>`;
  return `<ul class="docs wall-docs">${items
    .map((d) => {
      const shown = evidenceLabel(d, groupId);
      const hay = evidenceTitles
        .stripPii(
          [shown, d.label, d.number, d.filename, d.grantor, d.grantee, d.legal, d.county, d.subdir]
            .filter(Boolean)
            .join(" ")
        )
        .toLowerCase();
      const href = publicFileHref(root, d.href);
      const kind = viewerKind(href);
      const btn = d.href
        ? fileButton(href)
        : `<span class="status">${esc(d.status || "PDF forthcoming")}</span>`;
      const meta = [d.county, d.number].filter(Boolean).join(" · ");
      const title =
        d.href && kind
          ? `<a class="doc-title" href="${esc(href)}" data-viewer="${kind}"><strong>${esc(shown)}</strong></a>`
          : `<strong>${esc(shown)}</strong>`;
      return `<li data-hay="${esc(hay)}">
      <div>${title}${meta ? `<span class="meta">${esc(meta)}</span>` : ""}</div>
      ${btn}
    </li>`;
    })
    .join("")}</ul>`;
}

const WALL_CHIPS = {
  "case-exhibits": "99 court exhibits",
  "self-dealing": "36 self-deals",
  "carolcorp-icm": "CarolCorp → ICM",
  "icm-fblic": "ICM → FBLIC",
  "fblic-releases": "FBLIC releases",
  hoinvest400: "HOInvest400",
  "carolcorp-fund1": "CarolCorp → Fund 1",
  "double-selling": "Double-selling",
  "triple-stacking": "Triple-stacking",
  "name-swapping": "Name-swapping",
  corrections: "Corrections",
  "sn-self-dealing": "SN self-dealing",
  notary: "Notary",
  "sec-form-d": "Form D",
  enterprise: "Enterprise",
  exhibits: "Decoded exhibits",
  "active-cases": "Active cases",
  agency: "Agency filings",
  prosecution: "Prosecution",
  foreclosures: "Foreclosures",
  "county-dallas": "Dallas index",
  "county-collin": "Collin index",
  "county-denton": "Denton index"
};

function entityChipsHtml(wallKey, root) {
  const chips = liveEntities()
    .filter((e) => e.chip && e.counts && e.counts[wallKey] > 0)
    .sort((a, b) => b.counts[wallKey] - a.counts[wallKey]);
  if (!chips.length) return "";
  const groupKey = wallKey === "uwm" ? "groups_uwm" : "groups_wall";
  const buttons = chips
    .map((e) => {
      const needles = (e.aliases || []).map((a) => String(a).toLowerCase()).join("|");
      const groups = (e[groupKey] || []).join("|");
      return `<a class="chip" href="${esc(entityHref(e, root))}" data-entity="${esc(e.id)}" data-needles="${esc(needles)}" data-groups="${esc(groups)}">${esc(e.chip)} <span class="n">${e.counts[wallKey]}</span></a>`;
    })
    .join("");
  return `<div class="wall-filters entity-filters" role="toolbar" aria-label="Filter by entity">
      <button type="button" class="chip is-on" data-entity="all">All entities</button>
      ${buttons}
    </div>`;
}

function dumpStageHtml() {
  if (!fs.existsSync(path.join(ROOT, "js/dump.js"))) return "";
  return `<div class="dump-stage" data-dump-stage hidden>
    <p class="dump-count"></p>
    <p class="dump-note"></p>
    <div class="dump-board-wrap">
      <svg class="dump-strings" aria-hidden="true"></svg>
      <div class="dump-board"></div>
    </div>
  </div>`;
}

function wallHtml(root) {
  const groups = wall.groups || [];
  const dumpToggle = fs.existsSync(path.join(ROOT, "js/dump.js"))
    ? `<div class="wall-view-toggle" role="group" aria-label="Wall view">
      <button type="button" class="chip view-chip is-on" data-wall-view="list">List view</button>
      <button type="button" class="chip view-chip" data-wall-view="dump">Dump view</button>
    </div>`
    : "";
  const filters = `<div class="wall-bar">
    ${dumpToggle}
    <div class="wall-filters" role="toolbar" aria-label="Filter the wall">
      <button type="button" class="chip is-on" data-wall="all">All <span class="n">${groups.reduce((n, g) => n + g.items.length, 0)}</span></button>
      ${groups
        .map(
          (g) =>
            `<button type="button" class="chip" data-wall="${esc(g.id)}">${esc(WALL_CHIPS[g.id] || g.title)} <span class="n">${g.items.length}</span></button>`
        )
        .join("")}
    </div>
    ${entityChipsHtml("carolcorp", root)}
    <form class="wall-search" role="search" onsubmit="return false">
      <input type="search" id="wall-q" placeholder="Filter by instrument, name, or legal" aria-label="Filter this wall">
    </form>
  </div>`;
  const body = groups
    .map(
      (g) => `<section class="wall-group" id="${esc(g.id)}" data-group="${esc(g.id)}">
      <h2>${esc(g.title)} <span class="count">${g.items.length}</span></h2>
      <p class="lede-inline">${esc(g.lede)}</p>
      ${wallList(g.items, root, g.id)}
    </section>`
    )
    .join("");
  const missing = (wall.missing || []).length
    ? `<section class="panel"><h2>Not in this backup</h2><ul>${(wall.missing || []).map((m) => `<li>${esc(m)}</li>`).join("")}</ul></section>`
    : "";
  return filters + dumpStageHtml() + body + missing;
}

function scamWalkHtml(root) {
  if (!fs.existsSync(path.join(ROOT, "js/walk.js"))) return "";
  const steps = scamWalk.steps || [];
  if (!steps.length) return "";
  const panels = steps
    .map((s, idx) => {
      const final = s.final;
      const docs = (s.docs || [])
        .map((d) => {
          const href = /^https?:/i.test(d.href || "") ? d.href : publicFileHref(root, d.href);
          const kind = viewerKind(href);
          const img = `${root}${d.src}`;
          const open = href
            ? `<a class="sw-open" href="${esc(href)}"${kind ? ` data-viewer="${kind}"` : ' target="_blank" rel="noopener"'}>Open the document</a>`
            : "";
          return `<figure class="sw-doc">
            <a href="${esc(href || img)}"${kind ? ` data-viewer="${kind}"` : ""}><img src="${esc(img)}" alt="${esc(d.caption || "")}" loading="${idx === 0 ? "eager" : "lazy"}"></a>
            <figcaption>${esc(d.caption || "")} ${open}</figcaption>
          </figure>`;
        })
        .join("");
      const stamp = s.stamp ? `<p class="sw-stamp">${esc(s.stamp)}</p>` : "";
      const ctas = (s.ctas || [])
        .map((c) => {
          const href = /^#/.test(c.href) || /^https?:/i.test(c.href) ? c.href : root + c.href;
          const dump = c.dump ? ` data-sw-dump="${esc(c.dump)}"` : "";
          const ai = c.ai ? ` data-sw-ai="1"` : "";
          return `<a class="btn" href="${esc(href)}"${dump}${ai}>${esc(c.label)}</a>`;
        })
        .join("");
      return `<article class="sw-step${idx === 0 ? " is-on" : ""}" data-step="${s.n}"${final ? " data-sw-final" : ""}${idx ? " hidden" : ""}>
        <p class="sw-kicker">${esc(s.kicker || "")}</p>
        <h2>${esc(s.headline || "")}</h2>
        <p class="sw-body">${esc(s.body || "")}</p>
        ${stamp}
        <div class="sw-docs sw-docs-${Math.min((s.docs || []).length, 3)}">${docs}</div>
        ${ctas ? `<p class="sw-ctas">${ctas}</p>` : ""}
      </article>`;
    })
    .join("");
  return `<section class="scam-walk" id="scam-walk" data-scam-walk>
    <div class="scam-walk-inner">
    <div class="sw-progress">
      <p class="sw-progress-label">STEP 1 OF 7</p>
      <div class="sw-bar" aria-hidden="true"><span class="sw-bar-fill"></span></div>
    </div>
    <p class="kicker">${esc(scamWalk.kicker || "CarolCorp")}</p>
    <h2 class="sw-title">${esc(scamWalk.title || "How the scam works")}</h2>
    <p class="lede-inline">${esc(scamWalk.lede || "")}</p>
    <div class="sw-track">${panels}</div>
    <p class="sw-nav">
      <button type="button" class="btn ghost" data-sw-prev>Back</button>
      <button type="button" class="btn" data-sw-next>Next</button>
    </p>
    <p class="sw-hint">Scroll, click Next, or use the arrow keys.</p>
    </div>
  </section>`;
}

function shareUrlFor(id) {
  return `${site.canonical}carolcorp/?h=${encodeURIComponent(id)}#find-your-name`;
}

function uwmWallHtml(root) {
  const groups = uwmWall.groups || [];
  const total = groups.reduce((n, g) => n + (g.items || []).length, 0);
  const filters = `<div class="wall-bar">
    <div class="wall-filters" role="toolbar" aria-label="Filter the wall">
      <button type="button" class="chip is-on" data-wall="all">All <span class="n">${total}</span></button>
      ${groups
        .map(
          (g) =>
            `<button type="button" class="chip" data-wall="${esc(g.id)}">${esc(evidenceTitles.shelfTitle(g.id, g.title))} <span class="n">${(g.items || []).length}</span></button>`
        )
        .join("")}
    </div>
    ${entityChipsHtml("uwm", root)}
    <form class="wall-search" role="search" onsubmit="return false">
      <input type="search" id="wall-q" placeholder="Filter by filename or folder" aria-label="Filter this wall">
    </form>
  </div>`;
  const body = groups
    .map(
      (g) => `<section class="wall-group" id="${esc(g.id)}" data-group="${esc(g.id)}">
      <h2>${esc(evidenceTitles.shelfTitle(g.id, g.title))} <span class="count">${(g.items || []).length}</span></h2>
      <p class="lede-inline">${esc(g.lede || "")}</p>
      ${uwmShelfBody(g, root)}
    </section>`
    )
    .join("");
  return filters + body;
}

function uwmShelfBody(group, root) {
  const items = group.items || [];
  const buckets = new Map();
  for (const it of items) {
    const k = it.subdir || "";
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(it);
  }
  const keys = [...buckets.keys()].sort((a, b) => a.localeCompare(b));
  if (keys.length <= 1) return wallList(items, root, group.id);
  return keys
    .map((k) => {
      const arr = buckets.get(k);
      const title = k || "Root";
      return `<div class="folder-group">
      <h3>${esc(title)} <span class="count">${arr.length}</span></h3>
      ${wallList(arr, root, group.id)}
    </div>`;
    })
    .join("");
}

function uwmJump(groups) {
  if (!groups.length) return "";
  return `<p class="section-jump">${groups
    .map((g) => `<a href="${esc(g.id)}/">${esc(evidenceTitles.shelfTitle(g.id, g.title))}</a>`)
    .join(" · ")}</p>`;
}

const FOLDER_KIND_ORDER = [
  "Deed of Trust",
  "Deed",
  "Assignment",
  "Correction",
  "Cancellation",
  "Release",
  "Appointment",
  "Affidavit",
  "Lis Pendens",
  "Modification",
  "Power of Attorney",
  "Other"
];

function folderHtml(docs, root) {
  if (!docs.length) return `<p class="empty">No recorded instruments for this property are on the wall yet.</p>`;
  const groups = new Map();
  for (const d of docs) {
    const k = d.kind || "Other";
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(d);
  }
  const ordered = FOLDER_KIND_ORDER.filter((k) => groups.has(k)).concat(
    [...groups.keys()].filter((k) => !FOLDER_KIND_ORDER.includes(k))
  );
  const n = docs.length;
  const body = ordered
    .map(
      (k) => `<div class="folder-group">
      <h3>${esc(k)} <span class="count">${groups.get(k).length}</span></h3>
      ${wallList(groups.get(k), root)}
    </div>`
    )
    .join("");
  return `<div class="homeowner-folder">
    <p class="folder-label">${n} recorded instrument${n === 1 ? "" : "s"} on this property</p>
    ${body}
  </div>`;
}

function homeownerDefectLine(p) {
  const docs = p.docs || [];
  const n = docs.length;
  const blob = docs
    .map((d) => [d.label, d.kind, d.type, d.filename].filter(Boolean).join(" "))
    .join(" ")
    .toLowerCase();
  const assignN = docs.filter((d) => /assign/i.test(`${d.kind || ""} ${d.type || ""} ${d.label || ""}`)).length;
  if (/ussery both sides|both sides/.test(blob) || /self-deal/.test(blob)) {
    return "Carol Ussery appears on both sides of a recorded assignment on this property.";
  }
  if (/name-swap|name swapping|name swap/.test(blob)) {
    return "A name-swap appears on a recorded instrument for this property.";
  }
  if (/double-sell|double selling|double-sale/.test(blob)) {
    return "Competing assignments were recorded on this property.";
  }
  if (/triple-stack|triple stacking/.test(blob)) {
    return "Stacked assignments were recorded on this property.";
  }
  if (/correction/.test(blob)) {
    return "A correction instrument was recorded on this property after earlier paper.";
  }
  if (/cancel/.test(blob)) {
    return "A cancellation was recorded on this property after an assignment.";
  }
  if (assignN >= 2) {
    return `${assignN} assignments were recorded on this property.`;
  }
  if (n) return "County clerk instruments for this property are listed below.";
  return "No packed instruments for this property are on the wall yet.";
}

function homeownerChipsHtml(people) {
  const chips = [];
  for (const p of people || []) {
    const names = p.names && p.names.length ? p.names : [];
    for (const name of names) {
      chips.push(
        `<a class="fm-name-chip" href="#${esc(p.id)}" title="${esc((p.address || "").trim())}">${esc(name)}</a>`
      );
    }
  }
  if (!chips.length) return "";
  return `<div class="fm-name-chips" role="navigation" aria-label="Homeowners on this page">${chips.join("")}</div>`;
}

function findNameHtml(root, opts = {}) {
  const people = opts.people != null ? opts.people : homeownerList.people || [];
  const cards = people
    .map((p) => {
      const name = (p.names || []).join(" & ");
      const n = (p.docs || []).length;
      const countLine = n
        ? `${n} instrument${n === 1 ? "" : "s"} recorded on this property`
        : "No packed instruments on this property yet";
      return `<article class="homeowner-card" data-hay="${esc(p.hay || "")}" id="${esc(p.id)}">
      <div class="card-head">
        <h2>${esc(name)}</h2>
        <button type="button" class="copy-link" data-share="${esc(shareUrlFor(p.id))}">Copy link</button>
      </div>
      <p class="addr">${esc(p.address || "")}</p>
      <p class="fm-count">${esc(countLine)}</p>
      <p class="fm-plain">${esc(homeownerDefectLine(p))}</p>
      <p class="meta">${esc(p.county || "")} County${p.legal ? " · " + esc(p.legal) : ""}</p>
      ${folderHtml(p.docs || [], root)}
    </article>`;
    })
    .join("");
  const emptyNote = opts.emptyNote
    ? `<p class="fm-find-empty">${esc(opts.emptyNote)}</p>`
    : "";
  return `<form class="find-form" role="search" onsubmit="return false">
      <label for="find-name">Find your property — name or address</label>
      <input id="find-name" type="search" placeholder="Name or street" autocomplete="off">
    </form>
    ${homeownerChipsHtml(people)}
    ${emptyNote}
    <p class="empty" id="find-status"></p>
    <p class="fm-find-jump" id="find-jump" hidden><a href="#evidence-wall">See matching files in the evidence wall</a></p>
    <div id="find-results">${cards}</div>
    ${donatePromptHtml(root, "find_your_name")}`;
}

const TARGET_FIND_EMPTY =
  "No packed household folders are on this page yet. Type a name or street to search the evidence below. The 35 Dallas and Denton household folders are on the CarolCorp page.";

function findPropertySectionHtml(root, opts = {}) {
  const people = opts.people != null ? opts.people : homeownerList.people || [];
  const lede =
    opts.lede ||
    homeownerList.note ||
    "Search by homeowner name or street. Each result is a folder of the clerk-pulled instruments on that property — the same PDFs as the wall below.";
  const copyBit = people.length
    ? " Copy the link on a result and send it. That URL opens this household’s folder with no search again."
    : "";
  const wallSearch = opts.wallSearch ? ` data-page-find="wall"` : "";
  return `<section class="find-block" id="find-your-name"${wallSearch}>
    <p class="fm-find-kicker">Find your property</p>
    <h2>Find Your Property</h2>
    <p class="lede-inline">${esc(lede)}${esc(copyBit)}</p>
    ${findNameHtml(root, { people, emptyNote: people.length ? "" : opts.emptyNote || TARGET_FIND_EMPTY })}
  </section>`;
}

function targetIdentityHtml(id, lede) {
  const t = (watchSpec.targets || {})[id] || {};
  const title = t.title || id;
  const addr = t.subtitle || "";
  const names = t.legal_names || "";
  return `<section class="hero fm-target-id" id="target-identity">
    <p class="kicker">Who this page is about</p>
    <h1>${esc(title)}</h1>
    ${names ? `<p class="fm-target-names">${esc(names)}</p>` : ""}
    ${addr ? `<p class="fm-target-addr">${esc(addr)}</p>` : ""}
    ${lede ? `<p class="lede">${esc(lede)}</p>` : ""}
  </section>`;
}

function targetTabBarHtml() {
  return `<div class="fm-tab-bar" role="tablist" aria-label="Evidence or watching">
    <button type="button" class="fm-tab-btn is-on" role="tab" id="tab-evidence" aria-controls="panel-evidence" aria-selected="true" data-tab="evidence">Evidence</button>
    <span class="fm-tab-sep" aria-hidden="true">·</span>
    <button type="button" class="fm-tab-btn" role="tab" id="tab-watch" aria-controls="panel-watch" aria-selected="false" data-tab="watch">We're Watching</button>
  </div>`;
}

function targetTabsHtml({ evidence, watch }) {
  return `<div class="fm-target-tabs" data-target-tabs data-active="evidence">
    ${targetTabBarHtml()}
    <div class="fm-tab-panel is-evidence" id="panel-evidence" role="tabpanel" aria-labelledby="tab-evidence" data-tab-panel="evidence">
      ${evidence}
    </div>
    <div class="fm-tab-panel is-watch" id="panel-watch" role="tabpanel" aria-labelledby="tab-watch" data-tab-panel="watch" hidden>
      ${watch}
    </div>
  </div>`;
}

function killOpenButton(root, href) {
  if (!href) return "";
  if (/^https?:/i.test(href) && !/\.pdf(?:$|[?#])/i.test(href)) {
    return `<a class="btn fm-kills-open" href="${esc(href)}" target="_blank" rel="noopener">OPEN</a>`;
  }
  const full = publicFileHref(root, href);
  const kind = viewerKind(full);
  if (kind) return `<a class="btn fm-kills-open" href="${esc(full)}" data-viewer="${kind}">OPEN</a>`;
  return `<a class="btn fm-kills-open" href="${esc(full)}">OPEN</a>`;
}

function pressureBannerHtml() {
  const spec = carolcorpPressure || {};
  if (spec.complaints_filed == null) return "";
  const nComplaints = Number(spec.complaints_filed) || 0;
  const nAgencies = Number(spec.agencies_notified) || 0;
  const complaintWord = nComplaints === 1 ? "complaint" : "complaints";
  const status = spec.notice_status || "NO RESPONSE";
  const noticePrefix = "CarolCorp notice:";
  return `<section class="fm-pressure" id="pressure" data-pressure="carolcorp">
    <p class="fm-pressure-kicker">${esc(spec.kicker || "REGULATORY PRESSURE")}</p>
    <ul class="fm-pressure-counts">
      <li><strong>${esc(String(nComplaints))}</strong> regulatory ${complaintWord} filed</li>
      <li><strong>${esc(String(nAgencies))}</strong> agencies notified</li>
      <li>${esc(noticePrefix)} <strong>${esc(status)}</strong></li>
    </ul>
    ${spec.banner_note ? `<p class="fm-pressure-note">${esc(spec.banner_note)}</p>` : ""}
  </section>`;
}

function writePressureData() {
  const spec = JSON.parse(JSON.stringify(carolcorpPressure || {}));
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "carolcorp-pressure.json"), JSON.stringify(sanitizePublicValue(spec)));
}

function writeAgencyFilingsData() {
  const spec = JSON.parse(JSON.stringify(carolcorpFilings || { filings: [] }));
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "carolcorp-agency-filings.json"), JSON.stringify(sanitizePublicValue(spec)));
}

function writeBmgHunterData() {
  const spec = JSON.parse(JSON.stringify(bmgHunter || { cases: [], scans: [] }));
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "bmg-plaintiff-hunter.json"), JSON.stringify(sanitizePublicValue(spec)));
}

function bmgHunterHtml(root) {
  const spec = bmgHunter || {};
  const cases = spec.cases || [];
  if (!cases.length) return "";
  const items = cases
    .map((row) => {
      const open = row.href ? killOpenButton(root, row.href) : "";
      return `<li data-case="${esc(row.id || "")}" data-outreach="${esc(row.outreach || "LOCATED")}">
        <p class="fm-hunter-name">${esc(row.name || "")}</p>
        <p class="fm-hunter-meta">${esc(row.year || "")} · ${esc(row.court || "")} · ${esc(row.number || "")}</p>
        <p class="fm-hunter-about">${esc(row.about || "")}</p>
        <p class="fm-hunter-out">${esc(row.status || "")}</p>
        <span class="fm-hunter-pill" data-outreach-pill data-status="${esc(row.outreach || "LOCATED")}">${esc(row.outreach || "LOCATED")}</span>
        ${open}
      </li>`;
    })
    .join("");
  const queue = (spec.queue || [])
    .slice(0, 5)
    .map((q) => `<li>${esc(q)}</li>`)
    .join("");
  const payload = JSON.stringify({
    cases: cases.map((c) => ({
      id: c.id,
      scan: c.scan,
      outreach: c.outreach || "LOCATED"
    })),
    scans: spec.scans || [],
    queue: spec.queue || [],
    attorneys_contacted: spec.attorneys_contacted || 0
  }).replace(/</g, "\\u003c");
  return `<section class="fm-hunter" data-bmg-hunter id="former-plaintiffs" aria-label="Former plaintiffs active search">
    <div class="fm-hunter-scan" aria-hidden="true"></div>
    <div class="fm-hunter-inner">
      <p class="fm-hunter-kicker"><span class="fm-hunter-dot" aria-hidden="true"></span>${esc(spec.kicker || "FORMER PLAINTIFFS — ACTIVE SEARCH")} · <span data-hunter-clock>00:00:00</span></p>
      <h2>${esc(spec.heading || "Former plaintiffs — active search")}</h2>
      ${spec.lede ? `<p class="fm-hunter-lede">${esc(spec.lede)}</p>` : ""}
      <div class="fm-hunter-counts">
        <div>CASES FOUND:<strong data-hunter-found>0</strong></div>
        <div>ATTORNEYS CONTACTED:<strong data-hunter-attorneys>0</strong></div>
      </div>
      <p class="fm-hunter-status">SCANNING <span data-hunter-source>PACER</span>...</p>
      <ol class="fm-hunter-cases">${items}</ol>
      <div class="fm-hunter-queue">
        <p class="fm-hunter-queue-kicker">NEXT UP</p>
        <ol data-hunter-queue>${queue}</ol>
      </div>
      <script type="application/json" data-hunter-json>${payload}</script>
    </div>
  </section>`;
}

function agencyFilingsHtml(root) {
  const spec = carolcorpFilings || {};
  const filings = spec.filings || [];
  if (!filings.length) return "";
  const items = filings
    .map((row) => {
      const href = publicFileHref(root, row.href || "");
      const thumb = publicFileHref(root, row.thumb || "");
      const kind = viewerKind(href);
      const viewer = kind ? ` data-viewer="${kind}"` : "";
      const shot = thumb
        ? `<a class="fm-filings-shot" href="${esc(href)}"${viewer}><img src="${esc(thumb)}" alt="${esc(row.agency || "Agency filing")}" width="640" height="800" loading="lazy"></a>`
        : "";
      return `<li>
        ${shot}
        <div class="fm-filings-body">
          <p class="fm-filings-agency">${esc(row.agency || "")}</p>
          <p class="fm-filings-meta"><time datetime="${esc(row.at || "")}">${esc(row.when || "")}</time> · ${esc(row.type || "")}</p>
          <p class="fm-filings-id">${esc(row.confirmation || "")}</p>
        </div>
        <span class="fm-filings-status" data-status="${esc(row.status || "FILED")}">${esc(row.status || "FILED")}</span>
        ${killOpenButton(root, row.href || "")}
      </li>`;
    })
    .join("");
  return `<section class="fm-filings" id="agency-filings">
    <div class="fm-filings-inner">
      <p class="fm-filings-kicker">${esc(spec.kicker || "AGENCY FILINGS")}</p>
      <h2>${esc(spec.heading || "Every complaint is real and filed.")}</h2>
      ${spec.lede ? `<p class="fm-filings-lede">${esc(spec.lede)}</p>` : ""}
      <ol class="fm-filings-list">${items}</ol>
    </div>
  </section>`;
}

function writeCarolcorpAttorneyData() {
  const spec = JSON.parse(JSON.stringify(carolcorpAttorney || {}));
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "carolcorp-attorney.json"), JSON.stringify(sanitizePublicValue(spec)));
}

function carolcorpAttorneyHtml(root) {
  const spec = carolcorpAttorney || {};
  if (!spec.name) return "";
  const facts = (spec.facts || [])
    .map((f) => `<li><span>${esc(f.label || "")}</span><strong>${esc(f.value || "")}</strong></li>`)
    .join("");
  const hits = (spec.hits || [])
    .map(
      (h) => `<article class="fm-atty-hit" data-hit="${esc(h.id || "")}">
        <p class="fm-atty-hit-kicker">${esc(h.kicker || "")}</p>
        <h3>${esc(h.heading || "")}</h3>
        <p>${esc(h.text || "")}</p>
      </article>`
    )
    .join("");
  const links = (spec.links || [])
    .map((l) => {
      const raw = String(l.href || "");
      const abs = /^https?:/i.test(raw) || raw.startsWith("mailto:");
      const href = abs ? raw : `${root}${raw}`;
      const extra = abs ? ` target="_blank" rel="noopener"` : "";
      return `<a class="btn ghost" href="${esc(href)}"${extra}>${esc(l.label || "")}</a>`;
    })
    .join("");
  return `<section class="fm-atty" id="carol-attorney">
    <div class="fm-atty-inner">
      <p class="fm-atty-kicker">${esc(spec.kicker || "CAROL'S ATTORNEY")}</p>
      <h2>${esc(spec.heading || spec.name)}</h2>
      ${spec.lede ? `<p class="fm-atty-lede">${esc(spec.lede)}</p>` : ""}
      <ul class="fm-atty-facts">${facts}</ul>
      <div class="fm-atty-hits">${hits}</div>
      <p class="fm-atty-links">${links}</p>
    </div>
  </section>`;
}

function forensicHtml() {
  const spec = carolcorpForensics || {};
  if (!spec.title && !spec.kicker) return "";
  const facts = [
    ["PDFs scanned", spec.documents_scanned || 0],
    ["Sayre text hits", spec.sayre_text_hits || 0],
    ["Images extracted", spec.images_extracted || 0],
    ["Indicator groups", (spec.indicators || []).length]
  ]
    .map(([k, v]) => `<li><span>${esc(k)}</span><strong>${esc(v)}</strong></li>`)
    .join("");
  const items = (spec.indicators || [])
    .map(
      (it) => `<article class="fm-forensic-item">
      <h3>${esc(it.title || it.code || "Indicator")}</h3>
      <p>${esc(it.detail || "")}</p>
    </article>`
    )
    .join("");
  const files = (spec.files || [])
    .filter((f) => f.sayre_text)
    .slice(0, 12)
    .map((f) => esc(f.name))
    .join(" · ");
  return `<section class="fm-forensic" id="forensic-notary">
    <p class="fm-forensic-kicker">${esc(spec.kicker || "FORENSIC ANALYSIS — NOTARIZATION ANOMALIES")}</p>
    <h2>${esc(spec.title || "AI Analysis — Amy Sayre Notarization Anomalies")}</h2>
    <p class="fm-forensic-lede">${esc(spec.method || "")}</p>
    <ul class="fm-forensic-facts">${facts}</ul>
    ${items || "<p class='fm-forensic-note'>This pass extracted notary faces and compared image hashes. No identical-hash group packed yet.</p>"}
    ${files ? `<p class="fm-forensic-files">Sayre-text PDFs: ${files}</p>` : ""}
    <p class="fm-forensic-note">${esc(spec.disclaimer || "Indicators from scan comparison. Not a courtroom finding of forgery. Not legal advice.")}</p>
  </section>`;
}

const MEDIA_SENT_RE =
  /personalized tip|shrake|elliott|kiel|casady|brand|ambrogi|texas lawbook|propublica|gothamist|lawsites|lawnext|texas observer|lise olsen|above the law|reuters legal|bloomberg law|texas lawyer|fix the court/i;

function isMediaSentRow(row) {
  return MEDIA_SENT_RE.test(`${row.id || ""} ${row.text || ""}`);
}

function sentLogHtml(pageId) {
  let sent = sentLog.sent || [];
  let upcoming = sentLog.upcoming || [];
  const spec = scrapeFeeds[pageId] || {};
  if (pageId === "everett") {
    sent = sent.filter(isMediaSentRow);
    if (Array.isArray(spec.upcoming) && spec.upcoming.length) upcoming = spec.upcoming;
  }
  if (!sent.length && !upcoming.length) return "";
  const sentItems = sent
    .map(
      (row) => `<li data-status="DELIVERED">
        <span class="fm-sent-mark" aria-hidden="true">✓</span>
        <time datetime="${esc(row.at || "")}">${esc(row.when || "")}</time>
        <span class="fm-sent-text">${esc(row.text || "")}</span>
      </li>`
    )
    .join("");
  const upcomingItems = upcoming
    .map(
      (row) => `<li data-status="QUEUED">
        <span class="fm-sent-mark" aria-hidden="true">⏳</span>
        <time>${esc(row.when || "")}</time>
        <span class="fm-sent-text">${esc(row.text || "")}</span>
      </li>`
    )
    .join("");
  return `<div class="fm-sent" id="sent-log">
      <p class="fm-sent-kicker">${esc(sentLog.kicker || "SENT LOG")}</p>
      ${sentLog.lede ? `<p class="fm-sent-lede">${esc(sentLog.lede)}</p>` : ""}
      <ul class="fm-sent-list">${sentItems}</ul>
      ${
        upcomingItems
          ? `<p class="fm-sent-kicker fm-sent-next">UPCOMING</p>
      <ul class="fm-sent-list fm-sent-soon">${upcomingItems}</ul>`
          : ""
      }
    </div>`;
}

function scrapeFeedHtml(id) {
  const spec = scrapeFeeds[id];
  if (!spec) return "";
  const payload = {
    id: spec.id || id,
    counties: spec.counties || [],
    totals: spec.totals || [],
    script: spec.script || []
  };
  const json = JSON.stringify(payload).replace(/</g, "\\u003c");
  const desks = (spec.desks || [])
    .map((d) => {
      const status = d.status || "QUEUED";
      return `<li data-desk="${esc(d.id)}" data-status="${esc(status)}">
        <strong>${esc(d.name)}</strong>
        <span>${esc(d.org)}</span>
        <em data-desk-status>${esc(status)}</em>
      </li>`;
    })
    .join("");
  const counties = (spec.counties || [])
    .map(
      (c) => `<li data-county="${esc(c.id)}" data-state="idle">
        <span class="fm-scrape-county-name">${esc(c.label)}</span>
        <span class="fm-scrape-track"><span class="fm-scrape-bar" data-county-bar></span></span>
        <span class="fm-scrape-county-n" data-county-n>0</span>
        <span class="fm-scrape-check" aria-hidden="true">✓</span>
      </li>`
    )
    .join("");
  const totals = (spec.totals || [])
    .map(
      (t) => `<div><span>${esc(t.label)}</span><strong data-total="${esc(t.id)}">0${esc(t.suffix || "")}</strong></div>`
    )
    .join("");
  const sub =
    spec.sub ||
    "Named desks. County clerks. The machine is sending the file. The feed does not stop.";
  const open = spec.log_open || "Connecting to public-records desk...";
  const sentBlock = sentLogHtml(id);
  const sentFirst = id !== "everett";
  return `<section class="fm-scrape" data-scrape="${esc(id)}" id="live-scrape" aria-label="Live evidence dispatch">
    <div class="fm-scrape-scan" aria-hidden="true"></div>
    <div class="fm-scrape-inner">
      <p class="fm-scrape-kicker"><span class="fm-scrape-dot" aria-hidden="true"></span>${esc(spec.kicker || "LIVE DISPATCH")} · <span class="fm-scrape-clock" data-scrape-clock>00:00:00</span> · IN PROGRESS</p>
      <h2 class="fm-scrape-title">${esc(spec.headline || spec.entity || "Sending evidence")}</h2>
      <p class="fm-scrape-sub">${esc(sub)}</p>
      ${sentFirst ? sentBlock : ""}
      ${desks ? `<ul class="fm-scrape-desks">${desks}</ul>` : ""}
      <div class="fm-scrape-log" data-scrape-log role="log" aria-live="polite">
        <p class="fm-scrape-line is-live"><span class="fm-scrape-ts">--:--:--</span><span class="fm-scrape-msg">${esc(open)}</span><span class="fm-scrape-cursor" aria-hidden="true">█</span></p>
      </div>
      <ul class="fm-scrape-counties">${counties}</ul>
      <div class="fm-scrape-totals">${totals}</div>
      <script type="application/json" data-scrape-json>${json}</script>
      ${sentFirst ? "" : sentBlock}
    </div>
  </section>`;
}

function receiptsHtml(id, root) {
  const spec = scrapeFeeds[id] || {};
  const receipts = spec.receipts || [];
  if (!receipts.length) return "";
  const kicker = spec.receipts_kicker || "BMG'S OWN RECEIPTS";
  const heading = spec.receipts_heading || "We're showing you what BMG filed.";
  const lede = spec.receipts_lede || "Their own documents first. Then the analysis.";
  const items = receipts
    .map((k, i) => {
      const n = String(i + 1).padStart(2, "0");
      return `<li class="fm-kills-item">
        <span class="fm-kills-n">${n}</span>
        <p class="fm-kills-title">${esc(k.title)}</p>
        ${killOpenButton(root, k.href)}
      </li>`;
    })
    .join("");
  return `<section class="fm-kills fm-receipts" id="bmg-receipts">
    <p class="fm-kills-kicker">${esc(kicker)}</p>
    <h2>${esc(heading)}</h2>
    <p class="fm-kills-lede">${esc(lede)}</p>
    <ol class="fm-kills-list">${items}</ol>
  </section>`;
}

function extraFilingsAsItems(filings) {
  return (filings || []).map((f, i) => {
    const href = String(f.href || "");
    const filename = href.split("/").pop() || `more-${i}.pdf`;
    return {
      id: `bmg-more-${i}`,
      label: f.title || filename,
      filename,
      href,
      kind: "pdf"
    };
  });
}

function bmgShelfOrdered(group, extraFilings) {
  const items = [...(group.items || [])];
  const leadNames = [
    "5K_State_Bar_Supplement_8pg.pdf",
    "5M_SEC_Complaint_13pg.pdf",
    "Hegar_v_Black_Mann_Graham_03-20-00391-CV_Opinion.pdf",
    "5L_Public_Record_Sources_3pg.pdf"
  ];
  const byName = new Map(items.map((it) => [it.filename, it]));
  const lead = leadNames.map((n) => byName.get(n)).filter(Boolean);
  const leadSet = new Set(leadNames);
  const rest = items.filter((it) => !leadSet.has(it.filename));
  const seen = new Set(items.map((it) => it.href));
  const extra = extraFilingsAsItems(extraFilings).filter((it) => it.href && !seen.has(it.href));
  return { ...group, items: [...lead, ...rest, ...extra] };
}

function killShotsHtml(id, root) {
  const spec = scrapeFeeds[id] || {};
  const kills = spec.kills || [];
  if (!kills.length) return "";
  const kicker = spec.kills_kicker || "TOP 5 KILL SHOTS";
  const lede =
    spec.kills_lede ||
    (kills.length === 5
      ? "These five hit first. The library below does not end."
      : "These hit first. The library below does not end.");
  const items = kills
    .map((k, i) => {
      const n = String(i + 1).padStart(2, "0");
      return `<li class="fm-kills-item">
        <span class="fm-kills-n">${n}</span>
        <p class="fm-kills-title">${esc(k.title)}</p>
        ${killOpenButton(root, k.href)}
      </li>`;
    })
    .join("");
  return `<section class="fm-kills" id="kill-shots">
    <p class="fm-kills-kicker">${esc(kicker)}</p>
    <h2>The worst evidence. Open it.</h2>
    <p class="fm-kills-lede">${esc(lede)}</p>
    <ol class="fm-kills-list">${items}</ol>
  </section>`;
}

function targetAssaultHtml(id, root) {
  if (!scrapeFeeds[id]) return "";
  return `${scrapeFeedHtml(id)}
  ${receiptsHtml(id, root)}
  ${killShotsHtml(id, root)}`;
}

function everettEvidenceHtml(root) {
  return everettEvidenceHtmlInner(root, { esc, killOpenButton, publicFileHref, docList });
}

function targetAgentsHtml(root) {
  return `${escalationHtml(root)}
  ${survivalHtml(root)}
  ${incentiveHtml(root)}`;
}

function fightBackHtml(root) {
  const letter = `${root}files/homeowners/templates/Lien-Release-Request-CarolCorp.pdf`;
  const tips = site.tips;
  const nextNotify = `${site.canonical}carolcorp/?notify=1#drop-it-in`;
  const nextContact = `${site.canonical}carolcorp/?contact=1#contact-us`;
  return `<section class="fight-back" id="fight-back">
    <h2>How to Fight Back</h2>
    <p class="lede-inline">You found your name. Here's what to do next.</p>

    <article class="fight-step" id="get-title-report">
      <p class="step-kicker">Step 1</p>
      <h3>Get your title report</h3>
      <p>Call your title company, or open your county clerk’s website. Ask for a full title search on your house. Download every deed, deed of trust, assignment, correction, and release they have. Then sit those files next to the instruments you just pulled from this site. If a number is on this site and missing from their report, that is the point.</p>
      <p class="links">
        <a href="https://dallas.tx.publicsearch.us/">Dallas County clerk</a>
        <a href="https://collin.tx.publicsearch.us/">Collin County clerk</a>
        <a href="https://denton.tx.publicsearch.us/">Denton County clerk</a>
      </p>
    </article>

    <article class="fight-step" id="file-complaints">
      <p class="step-kicker">Step 2</p>
      <h3>File complaints</h3>
      <p>Each of these offices takes a packet. Attach the instruments from your folder. Write the instrument numbers on the first page. Keep a copy of what you sent.</p>
      <ul class="agency-list">
        <li>
          <a href="https://www.nmlsconsumeraccess.org">NMLS Consumer Access</a>
          <p>Search Carol Ussery, NMLS ID 244917. Save the record. File the consumer complaint from that site.</p>
        </li>
        <li>
          <a href="https://www.sos.state.tx.us/statdoc/npcomp.shtml">Texas Secretary of State — Notary complaint</a>
          <p>Use the Notary Public Unit portal. Texas makes you notarize the complaint itself. Attach the recorded page with the notary block.</p>
        </li>
        <li>
          <a href="https://collincountyda.com/">Collin County District Attorney</a>
          <p>CarolCorp sits in Frisco. Send a printed packet marked real estate fraud to 2100 Bloomdale Rd, Suite 100, McKinney, TX 75071. Phone 972-548-4323. Email <a href="mailto:DAInfo@collincountytx.gov">DAInfo@collincountytx.gov</a>. If the house is in Dallas or Denton, send the same packet to that county’s DA too.</p>
        </li>
        <li>
          <a href="https://www.texasattorneygeneral.gov/consumer-protection/file-consumer-complaint">Texas Attorney General — Consumer Protection</a>
          <p>File a consumer complaint. Attach the assignment and the title report.</p>
        </li>
        <li>
          <a href="https://www.sec.gov/tcr">SEC tip form</a>
          <p>PMG Fund 1 is a Regulation D offering. Use the SEC Tips, Complaints &amp; Referrals form. Name PMG Fund 1 and CarolCorp. Attach the Form D from the wall.</p>
        </li>
        <li>
          <a href="https://www.ic3.gov">FBI IC3</a>
          <p>File for wire fraud. Same packet. Save the IC3 confirmation number.</p>
        </li>
      </ul>
    </article>

    <article class="fight-step" id="lien-release">
      <p class="step-kicker">Step 3</p>
      <h3>Demand a lien release</h3>
      <p>Download the letter. Type your name, your street, and the instrument number from your folder. Print it. Mail it certified, return receipt requested, to CarolCorp Inc, 8404 Fisher Dr, Frisco, TX 75033. Keep the green card. The letter asks them to file a release under Texas Finance Code §343.108.</p>
      <p><a class="btn" href="${esc(letter)}" data-viewer="pdf">Open the letter</a></p>
    </article>

    <article class="fight-step teaser" id="drop-it-in">
      <p class="step-kicker">Step 4 — Use AI to scan your documents</p>
      <h3>Drop It In — Fight Back with Artificial Intelligence</h3>
      <p>Upload your mortgage documents to an AI scanner that reads every page, finds the defects, identifies the crimes, and tells you exactly what's wrong and what to do about it. Built by a homeowner who went through this and decoded the entire operation.</p>
      <p class="soon teaser-soon">Coming soon</p>
      <p class="flash" id="flash-notify" hidden>Got it. We will email you when Drop It In is ready.</p>
      <form class="compact-form" action="https://formsubmit.co/${esc(tips)}" method="POST">
        <input type="hidden" name="_subject" value="Drop It In — notify me">
        <input type="hidden" name="_next" value="${esc(nextNotify)}">
        <input type="hidden" name="_captcha" value="false">
        <input class="honey" type="text" name="_honey" tabindex="-1" autocomplete="off">
        <label for="notify-email">Notify me when it's ready</label>
        <div class="compact-row">
          <input id="notify-email" name="email" type="email" required placeholder="you@example.com" autocomplete="email">
          <button class="btn" type="submit">Notify me</button>
        </div>
      </form>
    </article>

    <article class="fight-step" id="talk-to-a-lawyer">
      <p class="step-kicker">Step 5</p>
      <h3>Talk to a lawyer</h3>
      <p>Bring the folder from this site and the title report. Ask these five questions:</p>
      <ol>
        <li>Is this assignment valid if the same person signed on both sides?</li>
        <li>Do I have a quiet title action?</li>
        <li>Was my deed of trust properly conveyed?</li>
        <li>Is there a Texas Deceptive Trade Practices Act (DTPA) claim for the title defect?</li>
        <li>Can I recover attorney fees under Texas Property Code?</li>
      </ol>
    </article>

    <article class="fight-step" id="contact-us">
      <p class="step-kicker">Step 6</p>
      <h3>Contact us</h3>
      <p>Have questions? Found something we missed? Email us at <a href="mailto:${esc(tips)}">${esc(tips)}</a>.</p>
      <p class="flash" id="flash-contact" hidden>Received. Thank you.</p>
      <form action="https://formsubmit.co/${esc(tips)}" method="POST">
        <input type="hidden" name="_subject" value="Facts Matter — How to Fight Back">
        <input type="hidden" name="_next" value="${esc(nextContact)}">
        <input type="hidden" name="_captcha" value="false">
        <input class="honey" type="text" name="_honey" tabindex="-1" autocomplete="off">
        <label for="contact-name">Name</label>
        <input id="contact-name" name="name" type="text" required autocomplete="name">
        <label for="contact-email">Email</label>
        <input id="contact-email" name="email" type="email" required autocomplete="email">
        <label for="contact-message">What did you find?</label>
        <textarea id="contact-message" name="message" required></textarea>
        <button class="btn" type="submit">Send</button>
      </form>
    </article>

    ${donatePromptHtml(root, "fight_back")}

    <p class="empty">This page is a how-to for a homeowner who just found a recorded instrument on the house. It is not legal advice. A Texas lawyer should read your chain before you file a lawsuit.</p>
  </section>`;
}

function doorChainRows(key, root) {
  const byId = Object.fromEntries(liveEntities().map((e) => [e.id, e]));
  return (homeChains[key] || []).map((row) => {
    const ent = row.id ? byId[row.id] : null;
    let href = "";
    if (row.href) {
      href =
        row.href.startsWith("http") || row.href.startsWith("mailto:") || row.href.startsWith("#")
          ? row.href
          : `${root}${row.href}`;
    } else if (ent) {
      href = entityHref(ent, root);
    } else {
      href = `${root}entities/`;
    }
    return { name: row.name, role: row.role, href };
  });
}

function doorChainHtml(rows, title) {
  if (!rows.length) return "";
  const items = rows
    .map((row) => {
      const inner = `<span class="door-chain-name">${esc(row.name)}</span><span class="door-chain-dash"> — </span><span class="door-chain-role">${esc(row.role)}</span>`;
      return `<li>${row.href ? `<a href="${esc(row.href)}">${inner}</a>` : inner}</li>`;
    })
    .join("");
  return `<div class="door-chain-wrap">
      <p class="door-chain-kicker">Named chain — ${rows.length} names</p>
      <ul class="door-chain" aria-label="${esc(title)} named chain">${items}</ul>
    </div>`;
}

function doorGrid(doors, root) {
  return `<section class="doors" aria-label="Sections">${doors
    .map((d, i) => {
      const num = String(i + 1).padStart(2, "0");
      const hold = d.locked || /LOADING|DEPLOYING|STANDBY/i.test(d.badge || d.status || "");
      const badge = d.badge
        ? `<span class="door-badge${hold ? " is-hold" : ""}">${esc(d.badge)}</span>`
        : "";
      const stats = (d.stats || []).length
        ? `<ul class="door-stats">${d.stats.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>`
        : "";
      const status = d.status
        ? `<p class="door-status${hold ? " is-hold" : ""}">${esc(d.status)}</p>`
        : "";
      const links = (d.links || []).length
        ? `<p class="door-links">${d.links
            .map((l) => {
              const href =
                l.href.startsWith("http") || l.href.startsWith("mailto:") || l.href.startsWith("#")
                  ? l.href
                  : `${root}${l.href}`;
              return `<a href="${esc(href)}">${esc(l.label)}</a>`;
            })
            .join("")}</p>`
        : "";
      const featured = d.featured ? " featured" : "";
      const target = d.target ? " is-target" : "";
      const chain = doorChainHtml(d.chain || [], d.title);
      const chainBlock = chain ? `\n      ${chain}` : "";
      const head = `<span class="door-num">${num}</span>${badge}
      <div><h2>${esc(d.title)}</h2><p>${esc(d.summary)}</p></div>`;
      if (d.locked) {
        return `<article class="door locked${featured}${target}" aria-disabled="true">
      ${head}
      ${stats}
      ${status}${chainBlock}
      <span class="soon">${esc(d.soon || "Content loading")}</span>
    </article>`;
      }
      return `<article class="door${featured}${target}">
      <a class="door-main" href="${esc(root)}${esc(d.href)}">
      ${head}
      ${stats}
      ${status}
      </a>${chainBlock}
      ${links}
    </article>`;
    })
    .join("")}</section>`;
}

function donateReturnUrl(amount) {
  const tier = amount == null || amount === "" ? "custom" : String(amount);
  return `${site.canonical}donate/thanks/?tier=${encodeURIComponent(tier)}`;
}

function paypalDonateForm({ amount, id, compact } = {}) {
  const pp = donate.paypal || {};
  const business = pp.business || site.tips;
  const currency = pp.currency || "USD";
  const item = pp.item_name || "Facts Matter — B&N Digital Holdings Trust";
  const hostedMap = pp.hosted_button_ids || {};
  const isCustom = amount == null || amount === "custom";
  const hostedKey = isCustom ? "custom" : String(amount);
  const hosted = hostedMap[hostedKey] || hostedMap[id] || "";
  const amt = isCustom ? "" : Number(amount).toFixed(2);
  const ret = donateReturnUrl(isCustom ? "custom" : amount);
  const cancel = `${site.canonical}donate/`;
  const btnLabel = isCustom ? "Donate" : `Donate $${Number(amount)}`;
  const img = compact
    ? "https://www.paypalobjects.com/en_US/i/btn/btn_donate_SM.gif"
    : "https://www.paypalobjects.com/en_US/i/btn/btn_donateCC_LG.gif";
  const formId = id || (isCustom ? "custom" : String(amount));
  if (hosted) {
    return `<form class="paypal-donate" action="https://www.paypal.com/donate" method="post" target="_top" data-donate-form="${esc(formId)}">
      <input type="hidden" name="hosted_button_id" value="${esc(hosted)}">
      <input type="hidden" name="return" value="${esc(ret)}">
      <input type="hidden" name="cancel_return" value="${esc(cancel)}">
      <input type="image" src="${esc(img)}" name="submit" title="PayPal — the safer, easier way to pay online" alt="${esc(btnLabel)}">
      <img alt="" src="https://www.paypal.com/en_US/i/scr/pixel.gif" width="1" height="1">
    </form>`;
  }
  const amountField = isCustom
    ? `<input type="hidden" name="amount" value="" data-donate-amount>`
    : `<input type="hidden" name="amount" value="${esc(amt)}">`;
  const customFields = isCustom
    ? `<label class="donate-custom-label" for="donate-custom-amt">Custom amount (USD)</label>
    <div class="compact-row">
      <input id="donate-custom-amt" class="donate-custom-input" type="number" min="1" step="1" inputmode="decimal" placeholder="Amount" required>
      <button class="btn" type="submit">${esc(btnLabel)}</button>
    </div>`
    : `<input type="image" src="${esc(img)}" name="submit" title="PayPal — the safer, easier way to pay online" alt="${esc(btnLabel)}">`;
  return `<form class="paypal-donate${isCustom ? " paypal-donate-custom" : ""}" action="https://www.paypal.com/cgi-bin/webscr" method="post" target="_top" data-donate-form="${esc(formId)}"${isCustom ? " data-donate-custom" : ""}>
    <input type="hidden" name="cmd" value="_donations">
    <input type="hidden" name="business" value="${esc(business)}">
    <input type="hidden" name="item_name" value="${esc(item)}">
    <input type="hidden" name="item_number" value="${esc(formId)}">
    <input type="hidden" name="currency_code" value="${esc(currency)}">
    <input type="hidden" name="no_recurring" value="${esc(pp.no_recurring || "1")}">
    <input type="hidden" name="no_shipping" value="1">
    <input type="hidden" name="rm" value="1">
    ${amountField}
    <input type="hidden" name="return" value="${esc(ret)}" data-donate-return>
    <input type="hidden" name="cancel_return" value="${esc(cancel)}">
    ${customFields}
    <img alt="" src="https://www.paypal.com/en_US/i/scr/pixel.gif" width="1" height="1">
  </form>`;
}

function donateGridHtml() {
  const tiers = donate.tiers || [];
  const cards = tiers
    .map(
      (t) => `<article class="donate-card" id="donate-${esc(t.id)}">
      <p class="donate-amt">$${esc(String(t.amount))}</p>
      <h3>${esc(t.label)}</h3>
      <p>${esc(t.perk)}</p>
      ${paypalDonateForm({ amount: t.amount, id: t.id })}
    </article>`
    )
    .join("");
  return `<div class="donate-grid">
    ${cards}
    <article class="donate-card donate-card-custom" id="donate-custom">
      <p class="donate-amt">Custom</p>
      <h3>Give what you can</h3>
      <p>Any amount keeps the scanners and the wall online.</p>
      ${paypalDonateForm({ amount: null, id: "custom" })}
    </article>
  </div>`;
}

function donateSectionHtml() {
  const title = donate.title || "Keep the Machine Running";
  const lede = donate.lede || "";
  const legal = donate.legal || site.disclaimer_donate || "";
  return `<section class="donate-block" id="keep-running" data-donate>
    <h2>${esc(title)}</h2>
    <p class="lede-inline">${esc(lede)}</p>
    ${donateGridHtml()}
    <p class="empty donate-legal">${esc(legal)}</p>
  </section>`;
}

function donatePromptHtml(root, key) {
  const text =
    (donate.prompts || {})[key] || "If this helped you, help the next person.";
  const hidden = key === "find_your_name" ? " hidden" : "";
  const id = key === "find_your_name" ? "find-donate" : "fight-donate";
  return `<aside class="donate-prompt" id="${id}" data-donate${hidden}>
    <p class="donate-prompt-copy">${esc(text)}</p>
    <p><a class="btn" href="${esc(root)}donate/">Donate</a></p>
    ${paypalDonateForm({ amount: 5, id: "scan", compact: true })}
  </aside>`;
}

function thanksHtml(root) {
  const tips = site.tips;
  const nextUpload = `${site.canonical}donate/thanks/?sent=1&form=upload`;
  const nextWatch = `${site.canonical}donate/thanks/?sent=1&form=watch`;
  const legal = donate.legal || site.disclaimer_donate || "";
  return `<section class="donate-thanks" data-donate data-thanks>
    <p class="kicker">Thank you</p>
    <h1>Keep the Machine Running</h1>
    <p class="lede" data-thanks-msg>${esc(donate.thanks || "Your donation keeps Facts Matter running. The AI is working right now.")}</p>
    <p class="empty" id="thanks-tier"></p>
    <p class="flash" id="flash" hidden>Received. The operator inbox has it. The AI review queue is next. Nothing goes on the public wall until it is verified.</p>
    <div class="thanks-pick" id="thanks-pick" hidden>
      <p>If PayPal did not pass the amount, pick the gift you sent. This unlocks the matching form.</p>
      <div class="thanks-pick-btns">
        <button class="btn" type="button" data-set-tier="2">$2</button>
        <button class="btn" type="button" data-set-tier="5">$5</button>
        <button class="btn" type="button" data-set-tier="10">$10</button>
        <button class="btn" type="button" data-set-tier="25">$25</button>
        <button class="btn" type="button" data-set-tier="50">$50</button>
      </div>
    </div>
    <section class="thanks-panel" id="thanks-upload" hidden>
      <h2>Send your documents</h2>
      <p>Upload mortgage documents for AI analysis. Files go to the operator inbox. They are not a filed complaint and they stay off the public wall until the Builder five-step check. This is not legal advice.</p>
      <form action="https://formsubmit.co/${esc(tips)}" method="POST" enctype="multipart/form-data">
        <input type="hidden" name="_subject" value="Facts Matter — donor document scan">
        <input type="hidden" name="_next" value="${esc(nextUpload)}">
        <input type="hidden" name="_captcha" value="false">
        <input class="honey" type="text" name="_honey" tabindex="-1" autocomplete="off">
        <label for="donor-name">Name</label>
        <input id="donor-name" name="name" type="text" required autocomplete="name">
        <label for="donor-email">Email</label>
        <input id="donor-email" name="email" type="email" required autocomplete="email">
        <label for="donor-address">Property address</label>
        <input id="donor-address" name="address" type="text">
        <label for="donor-county">County</label>
        <input id="donor-county" name="county" type="text">
        <label for="donor-message">What should the scan look for</label>
        <textarea id="donor-message" name="message"></textarea>
        <label for="donor-file">PDF of the mortgage documents</label>
        <input id="donor-file" name="attachment" type="file" accept="application/pdf">
        <label><input type="checkbox" name="not_legal_advice" value="yes" required> I understand this is not legal advice and not a filed complaint.</label>
        <button class="btn" type="submit">Send documents</button>
      </form>
    </section>
    <section class="thanks-panel" id="thanks-watch" hidden>
      <h2>Add a property to the watch list</h2>
      <p>Your address joins the monitoring waitlist and the outreach rotation queue. Recruiter stays off until the mailbox is armed. This is not legal advice.</p>
      <form action="https://formsubmit.co/${esc(tips)}" method="POST">
        <input type="hidden" name="_subject" value="Facts Matter — donor watch list">
        <input type="hidden" name="_next" value="${esc(nextWatch)}">
        <input type="hidden" name="_captcha" value="false">
        <input class="honey" type="text" name="_honey" tabindex="-1" autocomplete="off">
        <label for="watch-name">Name</label>
        <input id="watch-name" name="name" type="text" required autocomplete="name">
        <label for="watch-email">Email</label>
        <input id="watch-email" name="email" type="email" required autocomplete="email">
        <label for="watch-address">Property address</label>
        <input id="watch-address" name="address" type="text" required>
        <label for="watch-county">County</label>
        <input id="watch-county" name="county" type="text">
        <label for="watch-notes">Anything we should watch for</label>
        <textarea id="watch-notes" name="message"></textarea>
        <button class="btn" type="submit">Add to watch list</button>
      </form>
    </section>
    <p class="empty">${esc(legal)}</p>
    <p><a class="btn ghost" href="${esc(root)}donate/">Give again</a> <a class="btn ghost" href="${esc(root)}">Back to the doors</a></p>
  </section>`;
}

function schemeSvg(root) {
  root = root || "../";
  const cols = (entitiesSpec.groups || [])
    .map((g) => {
      const nodes = liveEntities().filter((e) => e.group === g.id);
      if (!nodes.length) return "";
      const boxes = nodes
        .map((e) => {
          const n = (e.counts && e.counts.total) || 0;
          const count = n
            ? `<span class="scheme-n">${n}</span>`
            : `<span class="scheme-n is-zero">0</span>`;
          const sub = n ? `${e.status || ""} · ${n} on the wall` : `${e.status || ""} · map / hunt`;
          return `<a class="box scheme-node" href="${esc(entityHref(e, root))}" data-entity-id="${esc(e.id)}"><strong>${esc(e.name)}</strong><span>${esc(sub)}</span>${count}</a>`;
        })
        .join("");
      return `<div class="scheme-col"><h3>${esc(g.title)}</h3><div class="scheme-nodes">${boxes}</div></div>`;
    })
    .filter(Boolean)
    .join("");
  return `<section class="scheme-live" data-scheme-graph>
    <p class="scheme-kicker">Interactive entity map — click a name for instruments and connections</p>
    <div id="scheme-graph" class="scheme-graph" aria-label="Interactive CarolCorp entity map"></div>
    <aside id="scheme-graph-panel" class="scheme-graph-panel" hidden></aside>
    <p class="scheme-graph-legend"><span><i style="background:#ff3b3b"></i>originators</span><span><i style="background:#e6c35a"></i>people</span><span><i style="background:#7cff9a"></i>servicers</span><span><i style="background:#6aa6ff"></i>UWM chain</span></p>
  </section>
  <div class="scheme scheme-map" id="enterprise-map" role="navigation" aria-label="Enterprise map">
    <p class="scheme-kicker">Enterprise map — every name opens that company's documents</p>
    <div class="flow">
      <a class="box scheme-node" href="${esc(root)}carolcorp/?entity=pmg-llc#evidence-wall"><strong>CarolCorp / PMG LLC</strong><span>Originating entity. Carol L. Ussery signs.</span></a>
      <div class="arrow" aria-hidden="true">→</div>
      <a class="box scheme-node" href="${esc(root)}carolcorp/?entity=ussery#evidence-wall"><strong>Self-dealing assignment</strong><span>Same hand on both sides of the recorded transfer.</span></a>
      <div class="arrow" aria-hidden="true">→</div>
      <a class="box scheme-node" href="${esc(root)}carolcorp/?entity=pmg-fund-1#evidence-wall"><strong>PMG Fund I, LLC</strong><span>Assignee. SEC Form D: $0 sold, 0 investors.</span></a>
      <div class="arrow" aria-hidden="true">→</div>
      <a class="box scheme-node" href="${esc(root)}carolcorp/?entity=sn-servicing#evidence-wall"><strong>SN Servicing / trustees</strong><span>Collection, substitute trustee, foreclosure mill.</span></a>
    </div>
    <div class="scheme-grid">${cols}</div>
    <p class="empty" style="margin:1rem 0 0">Click a name. The evidence wall filters to that entity's packed documents. Zero means the name is on this map or the Hunt list and the PDF face is not packed yet. Recorded Dallas and Denton assignments sit in the Assignments door.</p>
  </div>`;
}

const DOOR_IDS = new Set(["home", "carolcorp", "uwm", "rocket", "lawsuits", "press", "homeowners", "legal", "war-room", "intelligence", "challenge", "rights", "colony", "ops", "donate", "investigators", "bmg", "mccarthy", "cenlar", "entities", "search", "fight-back", "everett"]);

function sourceBanner() {
  return `<p class="source-banner">All content is sourced from public records. <span class="source-banner-rest">See something wrong? <a href="mailto:${esc(site.tips)}">Let us know</a>.</span></p>`;
}

function disclaimerFooter(root, current) {
  const main = esc(site.disclaimer || "").replace(
    "contact us with documentation",
    `<a href="mailto:${esc(site.tips)}">contact us with documentation</a>`
  );
  const wall = current === "carolcorp" ? site.disclaimer_wall : "";
  const extra =
    current === "legal" || current === "challenge"
      ? site.disclaimer_legal
      : current === "war-room"
        ? site.disclaimer_war
        : current === "colony"
          ? site.disclaimer_colony
          : current === "ops"
            ? site.disclaimer_ops
            : current === "donate"
              ? site.disclaimer_donate
              : "";
  return `<footer class="site-footer" role="contentinfo">
    <div class="site-footer-inner">
      <p class="site-footer-kicker">Disclaimer</p>
      <ul class="site-footer-meta">
        <li>Operated by ${esc(site.operator || "B&N Digital Holdings Trust")}</li>
        <li>Built by ${esc(site.builder || "JobGenie AI")}</li>
        <li>All content sourced from public records</li>
        <li>This is not legal advice</li>
        <li>Contact: <a href="mailto:${esc(site.tips)}">${esc(site.tips)}</a></li>
        <li><a href="${esc(root)}unsubscribe/">Unsubscribe</a></li>
      </ul>
      <p>${main}</p>
      ${wall ? `<p>${esc(wall)}</p>` : ""}
      ${extra ? `<p>${esc(extra)}</p>` : ""}
      <p>Have a documented story? <a href="${esc(root)}submit/">Submit it</a>. Contact: <a href="mailto:${esc(site.tips)}">${esc(site.tips)}</a>. <a href="${esc(root)}unsubscribe/">Unsubscribe</a>.</p>
      <p class="footer-donate"><a class="btn ghost donate-btn-sm" href="${esc(root)}donate/">Donate</a></p>
      <p class="site-footer-legal">${esc(site.disclaimer_copy || "")}</p>
    </div>
  </footer>`;
}

function assistantDockHtml() {
  return `<div class="fm-assist" data-fm-assist>
    <section class="fm-assist-panel" id="fm-assist-panel" role="dialog" aria-label="Facts Matter AI">
      <header class="fm-assist-head">
        <span class="fm-assist-live"><span class="fm-assist-dot" aria-hidden="true"></span> LIVE</span>
        <button type="button" class="fm-assist-title" aria-expanded="false" aria-controls="fm-assist-log">
          <strong>FACTS MATTER AI</strong>
          <span class="fm-assist-sub">Ask about these documents.</span>
        </button>
        <button class="fm-assist-toggle" type="button" aria-label="Open chat">+</button>
      </header>
      <div class="fm-assist-log" id="fm-assist-log" role="log" aria-live="polite"></div>
      <div class="fm-assist-prompts"></div>
      <form class="fm-assist-form">
        <label class="skip" for="fm-assist-q">Your question</label>
        <input class="fm-assist-input" id="fm-assist-q" name="q" type="text" required autocomplete="off" enterkeyhint="send" placeholder="Ask an address or a question">
        <button class="btn fm-assist-send" type="submit">Ask</button>
      </form>
      <p class="fm-assist-foot">Not legal advice. Public records only.</p>
    </section>
  </div>`;
}

function layout({ root, title, description, current, crumb, body, extraHead, extraScript, lead = "" }) {
  const NAV_LABEL = {
    carolcorp: "CarolCorp / Carol Ussery",
    uwm: "United Wholesale Mortgage / Cenlar",
    shellpoint: "Shellpoint / NewRez",
    rocket: "Rocket Mortgage",
    bmg: "Black Mann & Graham"
  };
  const COMPANY_NAV = new Set(["carolcorp", "uwm", "shellpoint", "rocket", "bmg", "mccarthy"]);
  const navVisible = (n) => !n.offline && n.id !== "everett" && !isOfflineHref(n.href);
  const navLink = (n) => {
    if (n.locked) return `<span class="nav-locked">${esc(NAV_LABEL[n.id] || n.label)}</span>`;
    const href = root + n.href;
    const cur =
      current === n.id || (n.id === "uwm" && current === "cenlar") ? ' aria-current="page"' : "";
    return `<a href="${esc(href)}"${cur}>${esc(NAV_LABEL[n.id] || n.label)}</a>`;
  };
  const companyNav = site.nav.filter((n) => COMPANY_NAV.has(n.id) && navVisible(n)).map(navLink).join("\n        ");
  const toolNav = site.nav.filter((n) => !COMPANY_NAV.has(n.id) && navVisible(n)).map(navLink).join("\n        ");
  const banner = `    ${sourceBanner()}\n`;
  const homeClass = current === "home" ? " is-home" : "";
  return `<!DOCTYPE html>
<html lang="en" class="command-center${homeClass}" data-root="${esc(root)}" data-canonical="${esc(site.canonical)}" data-visit-webhook="${esc(site.visit_webhook || "")}" data-track-url="${esc(site.track_url || "")}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)} — FACTS MATTER</title>
  <meta name="description" content="${esc(description || site.description)}">
  <link rel="icon" href="${esc(root)}favicon.svg" type="image/svg+xml">
  <meta name="theme-color" content="#07090b">
  <link rel="stylesheet" href="${esc(root)}css/site.css?v=20261207c">
  <link rel="stylesheet" href="${esc(root)}css/command.css?v=20261207c">
  ${body.includes("data-scheme-graph") || body.includes("id=\"forensic-notary\"") ? `  <link rel="stylesheet" href="${esc(root)}css/scheme-graph.css?v=20261202a">\n  ` : ""}${extraHead || ""}
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="mast">
    <a class="wordmark" href="${esc(root)}">FACTS MATTER</a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav">Menu</button>
    <nav class="nav" id="site-nav">
      <div class="nav-companies">
        ${companyNav}
      </div>
      <div class="nav-tools">
        ${toolNav}
        <form class="search-form" action="${esc(root)}search/" method="get" role="search">
          <input type="search" name="q" placeholder="Search" aria-label="Search the archive">
          <button type="submit">Search</button>
        </form>
      </div>
    </nav>
  </header>
  <main id="main">
${lead ? `  ${lead}\n` : ""}${banner}    <div class="wrap">
      ${crumb || ""}
      ${body}
    </div>
  </main>
  ${disclaimerFooter(root, current)}
  ${assistantDockHtml()}
  ${extraScript || ""}
  <script>
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("${esc(root)}sw.js").catch(function () {});
  }
  </script>
  <script src="${esc(root)}js/site.js?v=20261130s"></script>${body.includes("data-scheme-graph") ? `\n  <script src="${esc(root)}js/scheme-graph.js?v=20261202a"></script>` : ""}${body.includes("data-headlines") ? `\n  <script src="${esc(root)}js/headlines.js"></script>` : ""}
  <script src="${esc(root)}js/entities.js"></script>
  <script src="${esc(root)}js/pdf-viewer.js"></script>
  <script src="${esc(root)}js/assistant-engine.js?v=20261203a"></script>
  <script src="${esc(root)}js/assistant.js?v=20261130p"></script>${body.includes("data-evidence-carousel") ? `\n  <script src="${esc(root)}js/evidence-carousel.js?v=20261130j"></script>` : ""}${body.includes("data-intro") ? `\n  <script src="${esc(root)}js/intro.js"></script>` : ""}${body.includes("data-reel") ? `\n  <script src="${esc(root)}js/reel.js"></script>` : ""}${body.includes("data-dump-stage") ? `\n  <script src="${esc(root)}js/evidence-title.js?v=20261203b"></script>\n  <script src="${esc(root)}js/dump.js?v=20261203a"></script>` : ""}${body.includes("data-scrape") ? `\n  <script src="${esc(root)}js/scrape-feed.js?v=20261202a"></script>` : ""}${body.includes("data-shellpoint-mill") ? `\n  <script src="${esc(root)}js/shellpoint.js?v=20261205a"></script>` : ""}${body.includes("data-bmg-hunter") ? `\n  <script src="${esc(root)}js/bmg-hunter.js?v=20261201c"></script>` : ""}${body.includes("data-scam-walk") ? `\n  <script src="${esc(root)}js/walk.js"></script>` : ""}${body.includes("data-watch") || (lead && String(lead).includes("data-watch")) ? `\n  <script src="${esc(root)}js/watch.js?v=20261130o"></script>` : ""}${body.includes("data-escalation") || (lead && String(lead).includes("data-escalation")) ? `\n  <script src="${esc(root)}js/escalation.js"></script>` : ""}${body.includes("data-survival") || (lead && String(lead).includes("data-survival")) ? `\n  <script src="${esc(root)}js/survival.js"></script>` : ""}${body.includes("data-incentive") || (lead && String(lead).includes("data-incentive")) ? `\n  <script src="${esc(root)}js/incentive.js"></script>` : ""}${body.includes("data-outreach-ticker") ? `\n  <script src="${esc(root)}js/ticker.js?v=20261130n"></script>` : ""}${body.includes("data-outreach") && !body.includes("data-outreach-ticker") ? `\n  <script src="${esc(root)}js/outreach.js"></script>` : ""}${body.includes("data-legal-chat") ? `\n  <script src="${esc(root)}js/legal-team.js"></script>` : ""}${body.includes("data-war-room") ? `\n  <script src="${esc(root)}js/war-room.js"></script>` : ""}${body.includes("data-intel") ? `\n  <script src="${esc(root)}js/intelligence.js"></script>` : ""}${body.includes("data-colony") ? `\n  <script src="${esc(root)}js/colony.js"></script>` : ""}${body.includes("data-ops") ? `\n  <script src="${esc(root)}js/ops.js?v=20261130n"></script>` : ""}${body.includes("data-donate") ? `\n  <script src="${esc(root)}js/donate.js"></script>` : ""}
</body>
</html>
`;
}

function crumb(root, parts) {
  const bits = [`<a href="${esc(root)}">Home</a>`];
  let href = root;
  for (const p of parts) {
    if (p.href) {
      href = root + p.href;
      bits.push(`<a href="${esc(href)}">${esc(p.label)}</a>`);
    } else bits.push(esc(p.label));
  }
  return `<p class="crumb">${bits.join(" / ")}</p>`;
}

const CAROL_DOORS = [
  { href: "scheme/", title: "Scheme map", summary: "The pipeline from CarolCorp / PMG LLC into PMG Fund 1 and the servicing mill." },
  { href: "players/", title: "Players", summary: "Every named person and entity with a role on the public record." },
  { href: "assignments/", title: "36 assignments", summary: "Dallas and Denton self-dealing assignments. One-click PDFs when loaded." },
  { href: "icm/", title: "CarolCorp / ICM / FBLIC", summary: "CarolCorp to ICM and ICM to FBLIC on three properties." },
  { href: "fblic-releases/", title: "FBLIC releases", summary: "Family Benefit Life Insurance Company releases on the three-county index." },
  { href: "hoinvest400/", title: "HOInvest400", summary: "FBLIC transfers into HOInvest400 LLC." },
  { href: "sos/", title: "SOS filings", summary: "Texas Secretary of State records for each entity." },
  { href: "sec-form-d/", title: "SEC Form D", summary: "Fund I Form D / D/A: $0 sold, 0 investors, against assigned volume." },
  { href: "double-selling/", title: "Double-selling", summary: "Zamora, Angon, Fuentes — the same paper assigned more than once." },
  { href: "triple-stacking/", title: "Triple-stacking", summary: "Vallejo — three layers on one file." },
  { href: "name-swapping/", title: "Name-swapping", summary: "Carcamo — identity movement on the recorded chain." },
  { href: "sn-self-dealing/", title: "SN self-dealing", summary: "SN Servicing assignments with the same hand on both sides." },
  { href: "notary/", title: "Notary defects", summary: "Wrong-county acknowledgments and blank notary blocks that still recorded." },
  { href: "corrections/", title: "Correction agreements", summary: "HSTX / CarolCorp / PMG correction affidavits on the recorded chain." }
];

const UWM_LEGACY_DOORS = [
  { href: "ghost-stamps/", title: "Ghost stamps", summary: "Endorsement stamps that do not belong on the instrument." },
  { href: "escrow/", title: "Escrow", summary: "Escrow analyses, surplus, and short-pays." },
  { href: "payment-theft/", title: "Payment theft", summary: "Payments that left the homeowner and did not credit the file." },
  { href: "manufactured-defaults/", title: "Manufactured defaults", summary: "Default notices built on a file that was being paid." },
  { href: "transfer-of-lien/", title: "Blank Transfer of Lien", summary: "Transfer of Lien with blanks still on the face." },
  { href: "securitization/", title: "RCKT 2025-CES1", summary: "Securitization into RCKT MORTGAGE TRUST 2025-CES1." }
];

const UWM_EVIDENCE_DOORS = (uwmWall.groups || []).map((g) => ({
  href: g.id + "/",
  title: evidenceTitles.shelfTitle(g.id, g.title),
  summary: g.lede || ""
}));

const ROCKET_DOORS = [
  { href: "closing/", title: "Closing documents", summary: "Closing-file defects on the second-lien instrument." },
  { href: "constitutional/", title: "Constitutional issues", summary: "Constitutional claims reserved for this door." },
  { href: "securitization/", title: "Securitization without notice", summary: "Transfer into a trust without notice to the homeowner." }
];

const HOME_DOORS = [
  { href: "find-your-name/", title: "Find your name", summary: "Search by homeowner name or street. The same wall documents, filtered to your property." },
  { href: "check-title/", title: "Check your title", summary: "County clerk links and a plain-language search path." },
  { href: "defective-assignment/", title: "What a defective assignment looks like", summary: "How to read the face of a recorded assignment." },
  { href: "what-to-do/", title: "What to do", summary: "A step-by-step path. Not legal advice." },
  { href: "templates/", title: "Templates", summary: "QWR, AG, NMLS, notary, quiet title — files added later." },
  { href: "ask-ai/", title: "What to ask AI", summary: "Prompts a homeowner can use on their own documents." }
];

function placeholderFolder(root, folder, label) {
  const live = docsFor(folder).map((d) => ({ ...d, root, type: d.type }));
  return `<section class="panel">
    <h2>${esc(label)}</h2>
    ${docList(live, "Folder is ready. PDFs load in the next pass. Drop files into files/" + folder + " and rebuild.")}
  </section>`;
}

function outreachHtml(root) {
  const spec = outreachAgents.agents || [];
  if (!spec.length) return "";
  const byId = Object.fromEntries((outreachState.agents || []).map((a) => [a.id, a]));
  const active = outreachState.active_id || (spec[0] && spec[0].id);
  const panels = spec
    .map((agent) => {
      const row = byId[agent.id] || {};
      const status = row.status || "idle";
      const on = agent.id === active;
      const queue = (row.queue || []).map((q) => `<li>${esc(q.org || "")}</li>`).join("") || "<li>Queue empty</li>";
      const draft = row.draft || {};
      const target = (row.target && row.target.org) || "—";
      return `<article class="ops-panel${on ? " is-on" : ""}" data-agent="${esc(agent.id)}" data-status="${esc(status)}" aria-expanded="${on ? "true" : "false"}">
      <div class="ops-top">
        <span class="ops-name">${esc(agent.name)}</span>
        <span class="ops-status" data-status="${esc(status)}">${esc(status)}</span>
      </div>
      <p class="ops-row"><span>Target</span><span class="ops-target">${esc(target)}</span></p>
      <p class="ops-row"><span>Last sent</span><span class="ops-last">${esc(row.last_sent || "—")}</span></p>
      <p class="ops-row"><span>Sent</span><span class="ops-count">${esc(String(row.sent_count || 0))}</span></p>
      <p class="ops-label">Next in queue</p>
      <ol class="ops-queue">${queue}</ol>
      <div class="ops-draft">
        <p class="ops-draft-subject">${esc(draft.subject || "")}</p>
        <pre class="ops-draft-body">${esc(draft.body || "")}</pre>
      </div>
    </article>`;
    })
    .join("");
  const stateJson = JSON.stringify(outreachState).replace(/</g, "\\u003c");
  return `<section class="ops" data-outreach aria-label="Public-records desk">
    <div class="ops-head">
      <p class="ops-kicker">Public-records desk</p>
      <h2>Six agents, live</h2>
      <p class="ops-meta">Published press offices and complaint units. Public records only. <a href="${esc(root)}outreach/">Sent log</a></p>
      <p class="ops-smtp">${outreachState.smtp_ready ? "Mailbox ready" : "Composing — send waits on a Facts Matter mailbox"}</p>
      <p class="ops-updated"></p>
    </div>
    <div class="ops-grid">${panels}</div>
    <script type="application/json" class="ops-state">${stateJson}</script>
  </section>`;
}

function outreachLogHtml() {
  const rows = outreachLog.sends || [];
  if (!rows.length) {
    return `<p class="empty">No notices have been sent yet. The desk composes to published press and complaint offices. Sends start when a Facts Matter mailbox is configured.</p>`;
  }
  const body = rows
    .slice()
    .reverse()
    .map(
      (r) => `<tr>
      <td>${esc((r.at || "").replace("T", " ").slice(0, 16))}</td>
      <td>${esc(r.agent || "")}</td>
      <td>${esc(r.org || "")}</td>
      <td>${esc(r.subject || "")}</td>
      <td>${r.url ? `<a href="${esc(r.url)}">Evidence</a>` : ""}</td>
    </tr>`
    )
    .join("");
  return `<div class="table-wrap"><table>
    <thead><tr><th>When (UTC)</th><th>Agent</th><th>Office</th><th>Subject</th><th></th></tr></thead>
    <tbody>${body}</tbody>
  </table></div>`;
}

function chatHtml(mode) {
  const challenge = mode === "challenge";
  const prompts = challenge
    ? [
        ["This instrument number is wrong", "The instrument number on the wall is wrong"],
        ["That assignment is valid", "That assignment is valid because both sides can be the same person"],
        ["Form D matches the assignments", "The Form D sold amount matches the recorded assignments"],
        ["Take this down", "Take this down"],
        ["I'll sue", "I will sue this site"]
      ]
    : [
        ["What's wrong with my title?", "What's wrong with my title?"],
        ["I want to file a complaint", "I want to file a complaint"],
        ["I want to demand a lien release", "I want to demand a lien release"],
        ["What should I do?", "What should I do?"],
        ["Find more on my property", "Find more on my property"]
      ];
  const btns = prompts
    .map(([label, ask]) => `<button type="button" data-ask="${esc(ask)}">${esc(label)}</button>`)
    .join("");
  const ph = challenge ? "Name the instrument or the claim" : "Name, street, or instrument number";
  const inputId = challenge ? "challenge-q" : "legal-q";
  return `<div class="chat" data-legal-chat="${esc(mode)}">
    <div class="chat-bar"><span>${challenge ? "Public challenge" : "Facts Matter AI"}</span><span class="chat-who">Standing by</span></div>
    <div class="chat-log" aria-live="polite"></div>
    <div class="chat-prompts">${btns}</div>
    <form class="chat-form">
      <label class="skip" for="${esc(inputId)}">Your question</label>
      <input class="chat-input" id="${esc(inputId)}" name="q" type="text" required placeholder="${esc(ph)}" autocomplete="off">
      <button class="btn" type="submit">Send</button>
    </form>
  </div>`;
}

function specialistsHtml() {
  const cards = (legalTeam.specialists || [])
    .map(
      (s) => `<article class="specialist">
      <strong>${esc(s.name)}</strong>
      <p>${esc(s.when)} — ${esc(s.job)}</p>
    </article>`
    )
    .join("");
  return `<div class="specialists">${cards}</div>`;
}

function warRoomHtml(root) {
  const week = Number(warState.week || 1);
  const tiers = (warState.tiers || [])
    .map((t) => {
      const on = week === Number(t.week) || (week >= 4 && Number(t.week) === 4);
      return `<article class="war-tier${on ? " is-on" : ""}"><strong>${esc(t.label)}</strong><p>${esc(t.detail || "")}</p></article>`;
    })
    .join("");
  const queue =
    (warState.queue || []).map((q) => `<li>${esc(q.org || "")}</li>`).join("") || "<li>Queue empty</li>";
  const events = (warLog.events || []).slice().reverse().slice(0, 30);
  const log = events.length
    ? events
        .map(
          (e) =>
            `<li><time>${esc(String(e.at || "").replace("T", " ").slice(0, 16))} UTC</time>${esc(e.public || e.org || "")}</li>`
        )
        .join("")
    : (colonyPublic.recruiter || {}).send_armed
      ? "<li>War Room ACTIVE. TEXT live. Outreach sent " +
        esc(String((colonyPublic.recruiter || {}).sms_sent || 0)) +
        ". " +
        esc(String((colonyPublic.recruiter || {}).household_sent || 0)) +
        " of " +
        esc(String((colonyPublic.recruiter || {}).household_queued || 35)) +
        " homeowners contacted.</li>"
      : "<li>No notices have gone out yet. The clock is running. Send waits on EMAIL.</li>";
  const warStatus = (colonyPublic.war_room && colonyPublic.war_room.status) || warState.status || ((colonyPublic.recruiter || {}).send_armed ? "ACTIVE" : "STANDBY");
  return `<section data-war-room>
    <div class="war-clock">
      <div class="war-clock-face">
        <span class="kicker">Countdown to next send</span>
        <strong data-countdown>00:00:00</strong>
        <p class="war-status" data-war-status>${esc(warStatus)}</p>
        <p class="war-pace" data-pace>${esc(armedPaceLabel())}</p>
        <p data-next-send></p>
      </div>
      <div class="war-clock-face">
        <span class="kicker">Pace</span>
        <strong>${esc(String(warState.cadence_hours || 7))}h</strong>
        <p>Starts every 6–8 hours. Speeds up if nothing is resolved. Each send CCs a random operation participant.</p>
      </div>
    </div>
    <h2>Escalation</h2>
    <div class="war-tiers">${tiers}</div>
    <h2>Next five</h2>
    <ol class="war-queue">${queue}</ol>
    <h2>Activity log</h2>
    <ul class="war-log">${log}</ul>
    <p class="empty">${esc(site.disclaimer_war || "")}</p>
  </section>
  ${outreachHtml(root)}`;
}

function warRoomTeaser(root) {
  return `<section class="panel" data-war-room>
    <h2>War Room</h2>
    <div class="war-clock">
      <div class="war-clock-face">
        <span class="kicker">Next notice</span>
        <strong data-countdown>00:00:00</strong>
        <p class="war-pace" data-pace>${esc(armedPaceLabel())}</p>
      </div>
    </div>
    <p><a class="btn" href="${esc(root)}war-room/">Open the War Room</a></p>
  </section>`;
}

function pmgSiteHtml() {
  const p = intelFeed.pmg_site;
  if (!p) return "";
  const apex = p.apex_tls || {};
  return `<aside class="intel-pmg" data-pmg-status>
    <p class="kicker">${esc(p.host || "privatemortgagegroup.com")}</p>
    <p class="intel-pmg-line">${esc(p.status || "ONLINE")} — ${esc(p.verb || "MONITORING")}</p>
    <h2>${esc(p.headline || "privatemortgagegroup.com — ONLINE — MONITORING")}</h2>
    <ul>
      <li>Last snapshot: <a href="${esc(p.last_snapshot_url || p.www || "#")}">${esc(p.last_snapshot_label || p.last_snapshot || "")}</a></li>
      <li>Baseline: <a href="${esc(p.baseline_url || "#")}">${esc(p.baseline_label || "")}</a></li>
      <li>Next check: ${esc(p.next_check || "2 hrs")}</li>
      <li>Package delivered: ${esc(p.package_delivered || "2026-11-28 13:20 CST")}</li>
      <li>Content vs Nov 27: ${esc(p.content_change_since_baseline ? "CHANGE" : "no change")}. ${esc(p.diff || "")}</li>
      <li>Apex TLS: ${esc(apex.status || "TLS_ALERT")} — ${esc(apex.note || "www is up. Not a takedown.")}</li>
      <li>${esc(p.post_notice_policy || "")}</li>
    </ul>
  </aside>`;
}

function intelHtml() {
  const items = intelFeed.items || [];
  const list = items.length
    ? items
        .slice(0, 40)
        .map((it) => {
          const extra = it.counter ? ` — ${it.counter}` : "";
          const href = it.url || "#";
          return `<li><a href="${esc(href)}">${esc(it.title || "Finding")}</a><p>${esc(it.source || "")} · ${esc(it.query || "")}${esc(extra)}</p></li>`;
        })
        .join("")
    : "<li><p>No public hits yet. The scanner runs every six hours across Google News, the Wayback Machine, and CourtListener. New clerk PDFs are staged for the wall — they are not auto-published.</p></li>";
  return `<section data-intel>
    ${pmgSiteHtml()}
    <div class="intel-stat">
      <p>Last scan: <strong data-last-scan>${esc(intelFeed.last_scan || "waiting on first scan")}</strong></p>
      <p>New findings: <strong data-new-count>${esc(String(intelFeed.new_findings || 0))}</strong></p>
    </div>
    <ul class="intel-feed">${list}</ul>
  </section>`;
}

function challengeLogHtml() {
  const rows = challengeLog.exchanges || [];
  const inner = rows.length
    ? `<ol class="war-log">${rows
        .map(
          (r) =>
            `<li><time>${esc(String(r.at || "").replace("T", " ").slice(0, 16))} UTC</time><strong>${esc(r.question || "")}</strong><p>${esc(r.specialist || "")}</p></li>`
        )
        .join("")}</ol>`
    : `<p class="empty">No public challenges on the permanent record yet. Submit one above. This browser keeps a local copy until the Legal API worker is keyed.</p>`;
  return `<div data-challenge-log>${inner}</div>`;
}

function colonyMetric(label, value, attr) {
  return `<div class="colony-metric"><span>${esc(label)}</span><strong${attr ? ` ${attr}` : ""}>${esc(String(value ?? "0"))}</strong></div>`;
}

function colonyHtml(root) {
  const agents = (colonyAgents.agents || [])
    .map(
      (a) => `<article class="colony-agent" id="${esc(a.id)}">
      <strong>${esc(a.name)}</strong>
      <p>${esc(a.job)}</p>
      <p class="colony-survive">${esc(a.survival)}</p>
    </article>`
    )
    .join("");
  const loop = (colonyAgents.loop || [])
    .map((step) => `<li>${esc(step)}</li>`)
    .join("");
  const rails = (colonyAgents.rails || []).map((r) => `<li>${esc(r)}</li>`).join("");
  const hunter = colonyPublic.hunter || {};
  const rec = colonyPublic.recruiter || {};
  const builder = colonyPublic.builder || {};
  const guard = colonyPublic.guard || {};
  const size = colonyPublic.colony || {};
  const last = hunter.last_scan || "waiting on first scan";
  const scans = (colonyPublic.scans || []).slice(0, 12);
  const scanRows = scans.length
    ? scans
        .map((s) => {
          const src = s.sources || {};
          const bits = Object.keys(src)
            .map((k) => `${k} ${src[k]}`)
            .join(" · ");
          return `<tr><td>${esc(String(s.at || "").replace("T", " ").slice(0, 16))} UTC</td><td>${esc(s.hits ?? 0)}</td><td>${esc(bits || "zero")}</td></tr>`;
        })
        .join("")
    : `<tr><td colspan="3">No scans logged yet. The Hunter runs every six hours, including zero-hit runs.</td></tr>`;
  return `<section data-colony>
    <ol class="colony-loop">${loop}</ol>
    <div class="colony-agents">${agents}</div>
    <h2>Public growth counts</h2>
    <p class="lede-inline">Hunter CFPB/Reddit lead names stay off this site. The 35 Find Your Name households have a public status board. Last scan: <strong data-last-scan>${esc(last)}</strong></p>
    <div class="colony-metrics">
      ${colonyMetric("Scans logged", hunter.scans_logged || 0, "data-scans-logged")}
      ${colonyMetric("Leads this week", hunter.leads_found_week || 0, "data-leads-week")}
      ${colonyMetric("Outreach sent", rec.sent || 0, "data-sent")}
      ${colonyMetric("Documents on wall", size.documents || 0, "data-docs")}
      ${colonyMetric("Find Your Name", size.homeowners || 0, "data-homeowners")}
      ${colonyMetric("Builder rejected", builder.rejected || 0, "data-rejected")}
      ${colonyMetric("Holding queue", builder.holding || 0, "data-holding")}
      ${colonyMetric("Challenges rebutted", guard.rebutted || 0, "data-rebutted")}
      ${colonyMetric("HH not reached", ((colonyPublic.households || {}).status || {}).NOT_REACHED || 0, "data-hh-not-reached")}
      ${colonyMetric("HH direct email", (colonyPublic.households || {}).direct_email || 0, "data-hh-direct")}
    </div>
    <p><a class="btn" href="${esc(root)}colony/households/">35 households</a> <a class="btn ghost" href="${esc(root)}colony/intake/">Submit a stamped record</a> <a class="btn ghost" href="${esc(root)}colony/desk/">Public desk</a> <a class="btn ghost" href="${esc(root)}legal/">Guard Dog</a></p>
    <h2>Notice template — on the deed</h2>
    <pre class="colony-template">${esc(colonyAgents.template || "")}</pre>
    <h2>Notice template — household bridge</h2>
    <pre class="colony-template">${esc(colonyAgents.template_secondary || "")}</pre>
    <h2>Safety rails</h2>
    <ul class="colony-rails">${rails}</ul>
    <h2>Scan log</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>When</th><th>Hits</th><th>Sources</th></tr></thead>
      <tbody>${scanRows}</tbody>
    </table></div>
    <p class="empty">${esc(site.disclaimer_colony || "")}</p>
  </section>`;
}

function colonyTeaser(root) {
  const hunter = colonyPublic.hunter || {};
  const last = hunter.last_scan || "waiting on first scan";
  return `<section class="panel" data-colony>
    <h2>The Colony</h2>
    <p>Hunter, Recruiter, Builder, Guard Dog. Last scan: <strong data-last-scan>${esc(last)}</strong>. <span data-leads-week>${esc(String(hunter.leads_found_week || 0))}</span> leads this week (counts only). Contact Finder tracks the 35 Find Your Name households.</p>
    <p><a class="btn" href="${esc(root)}colony/">Open the Colony</a> <a class="btn ghost" href="${esc(root)}colony/households/">Household status</a></p>
  </section>`;
}

function opsStat(label, value, attr) {
  return `<p class="ops-stat"><span>${esc(label)}</span><strong${attr ? ` ${attr}` : ""}>${esc(String(value))}</strong></p>`;
}

function shellpointOpsHtml(root) {
  const spec = shellpointOps || {};
  const lib = spec.library || {};
  const rows = spec.rows || [];
  const missing = spec.missing || [];
  const rowHtml = rows
    .map((r) => {
      const st = String(r.status || "QUEUED").toUpperCase();
      return `<tr>
      <td>${esc(r.desk || "")}</td>
      <td>${esc(r.channel || "")}</td>
      <td data-status="${esc(st)}">${esc(st)}</td>
      <td>${esc(r.note || "")}</td>
    </tr>`;
    })
    .join("");
  const missHtml = missing.map((m) => `<li>${esc(m)}</li>`).join("");
  return `<section class="ops-t1" id="shellpoint-target" aria-label="Target 1 Shellpoint NewRez">
    <header class="ops-t1-head">
      <p class="ops-t1-kicker">${esc(spec.kicker || "TARGET #1")}</p>
      <h2>${esc(spec.title || "Shellpoint / NewRez")}</h2>
      <p>${esc(spec.lede || "")}</p>
    </header>
    <div class="ops-t1-stats">
      ${opsStat("Classified mill", Number(lib.classified || 0).toLocaleString())}
      ${opsStat("Dirty / clean", `${Number(lib.dirty || 0).toLocaleString()} / ${Number(lib.clean || 0).toLocaleString()}`)}
      ${opsStat("Mill PDFs packed", Number(lib.mill_pdfs_packed || 0).toLocaleString())}
      ${opsStat("Door files", Number(lib.door_files || 0).toLocaleString())}
      ${opsStat("Sent this wave", Number(spec.sent_this_wave || 0).toLocaleString())}
      ${opsStat("Responses packed", Number(spec.responses || 0).toLocaleString())}
    </div>
    <div class="ops-t1-table-wrap">
      <table class="ops-t1-table">
        <thead><tr><th>Desk</th><th>Channel</th><th>Status</th><th>Note</th></tr></thead>
        <tbody>${rowHtml}</tbody>
      </table>
    </div>
    ${missHtml ? `<div class="ops-t1-missing"><p class="ops-t1-kicker">Missing from packed library</p><ul>${missHtml}</ul></div>` : ""}
    <p class="ops-t1-note">${esc(spec.note || "")} Door: <a href="${esc(root)}uwm/shellpoint/">/uwm/shellpoint/</a></p>
  </section>`;
}

function opsTeaserHtml(root) {
  const size = colonyPublic.colony || {};
  const rec = colonyPublic.recruiter || {};
  const docs = size.documents ?? 2127;
  const homes = size.homeowners ?? 35;
  const sent = rec.sms_sent || rec.sent || 0;
  return `<section class="ops-teaser" data-ops-floor="teaser" data-ops aria-label="Live operations">
    <div class="ops-teaser-head">
      <h2><span class="ops-live-dot" aria-hidden="true"></span>Operations — live</h2>
      <p class="ops-teaser-cast" aria-hidden="true"><span>⌖ Hunter</span><span>✉ Recruiter</span><span>▣ Builder</span><span>⛨ Guard</span><span>◉ Intel</span><span>§ Legal</span><span>⏱ War</span></p>
      <p class="ops-mode" data-ops-mode>TELEMETRY + SCAN SIM</p>
    </div>
    <div class="ops-teaser-stats">
      ${opsStat("Documents", Number(docs).toLocaleString(), "data-ops-docs")}
      ${opsStat("Homeowners", homes, "data-ops-homes")}
      ${opsStat("Outreach sent", sent, "data-ops-sent")}
      ${opsStat("Complaints via site", "0", "data-ops-filed")}
      ${opsStat("Downloads", "not counted", "data-ops-downloads")}
      ${opsStat("Uptime", "—", "data-ops-uptime")}
    </div>
    <p class="ops-teaser-feed" data-ops-teaser-feed>SYNCING TELEMETRY…</p>
    <div class="ops-teaser-row">
      <p class="ops-teaser-clock" data-ops-countdown>00:00:00</p>
      <p class="ops-live-pace" data-ops-armed>${rec.send_armed ? "MAILBOX ARMED" : "MAILBOX NOT ARMED"}</p>
      <p><a class="btn" href="${esc(root)}ops/">Open the command center</a></p>
    </div>
  </section>`;
}

function tickerAddress(item) {
  const city = item.city || "";
  const county = item.county ? `${item.county} County` : "";
  return [city, county].filter(Boolean).join(", ");
}

function tickerTargets() {
  const channels = ["EMAIL", "TEXT", "VOICE"];
  const homes = (householdsPublic.households || []).slice(0, 10).map((h, i) => ({
    name: h.name,
    city: h.city || "",
    county: h.county || "",
    address: tickerAddress(h),
    kind: "letter",
    channel: channels[i % 3]
  }));
  const desks = [
    { name: "CFPB Press", city: "Washington", county: "", kind: "complaint", channel: "EMAIL" },
    { name: "California Attorney General — Press Office", city: "Sacramento", county: "", kind: "agency referral", channel: "EMAIL" },
    { name: "Dallas County District Attorney", city: "Dallas", county: "Dallas", kind: "agency referral", channel: "EMAIL" },
    { name: "HUD Office of Inspector General", city: "Washington", county: "", kind: "agency referral", channel: "EMAIL" },
    { name: "Office of the Comptroller of the Currency", city: "Washington", county: "", kind: "complaint", channel: "EMAIL" },
    { name: "Texas Attorney General — Communications", city: "Austin", county: "", kind: "complaint", channel: "EMAIL" },
    { name: "State Bar of Texas — Chief Disciplinary Counsel", city: "Austin", county: "", kind: "agency referral", channel: "EMAIL" },
    { name: "U.S. Securities and Exchange Commission — Fort Worth", city: "Fort Worth", county: "", kind: "agency referral", channel: "EMAIL" }
  ].map((d) => ({ ...d, address: tickerAddress(d) }));
  const queue = [];
  const n = Math.max(homes.length, desks.length);
  for (let i = 0; i < n; i++) {
    if (homes[i]) queue.push(homes[i]);
    if (desks[i]) queue.push(desks[i]);
  }
  return queue;
}

function armedPaceLabel() {
  const rec = colonyPublic.recruiter || {};
  const sms = Number(rec.sms_sent || 0);
  if (rec.send_armed && sms > 0) return "War Room ACTIVE — TEXT sending";
  return warState.pace_label || warState.status || "One notice every 6–8 hours";
}

function tickerPayload() {
  const rec = colonyPublic.recruiter || {};
  const hh = colonyPublic.households || {};
  const skip = colonyPublic.skip_trace || {};
  const queued = Number(rec.household_queued || hh.total || 35);
  const contacted = Number(rec.household_sent || 0);
  const sms = Number(rec.sms_sent || skip.sms_sent || 0);
  const notReached = Number((hh.status || {}).NOT_REACHED || Math.max(0, queued - contacted));
  const war = colonyPublic.war_room || {};
  return {
    armed: !!rec.send_armed,
    status: rec.send_armed ? (sms > 0 ? "ARMED and SENDING" : "ARMED") : "NOT ARMED",
    cadence_hours: warState.cadence_hours || 7,
    next_send: warState.next_send || "",
    pace_label: armedPaceLabel(),
    smtp_ready: !!(warState.smtp_ready || rec.smtp_ready),
    sms_sent: sms,
    household_sent: contacted,
    household_queued: queued,
    not_reached: notReached,
    channels_active: publicChannelLists(rec).active,
    channels_pending: publicChannelLists(rec).pending,
    war_status: war.status || warState.status || (rec.send_armed ? "ACTIVE" : "STANDBY"),
    incoming_traffic: !!(colonyPublic.traffic && colonyPublic.traffic.incoming),
    queue: tickerTargets()
  };
}

function tickerChannel(item) {
  return String((item && item.channel) || "EMAIL").toUpperCase();
}

function tickerHtml() {
  const payload = tickerPayload();
  const armed = payload.armed;
  const current = payload.queue[0] || { name: "STANDBY", city: "", kind: "letter", channel: "EMAIL" };
  const nxt = payload.queue[1] || current;
  const nextFive = payload.queue.slice(1, 6);
  const rows = nextFive
    .map(
      (item) => `<li class="detonator-row">
        <span class="det-col-name">${esc(item.name)}</span>
        <span class="det-col-city">${esc(item.address || tickerAddress(item))}</span>
        <span class="det-col-kind">${esc(tickerChannel(item))}</span>
        <span class="det-col-st">NEXT</span>
      </li>`
    )
    .join("");
  const currentAddr = current.address || tickerAddress(current);
  const meta = [currentAddr, tickerChannel(current)].filter(Boolean).join(" · ");
  const nextLine = `UP NEXT: ${nxt.name}${nxt.address || tickerAddress(nxt) ? " — " + (nxt.address || tickerAddress(nxt)) : ""} — ${tickerChannel(nxt)}`;
  const json = JSON.stringify(payload).replace(/</g, "\\u003c");
  const active = (payload.channels_active || []).join(" · ") || "TEXT";
  const pending = (payload.channels_pending || []).join(" · ") || "EMAIL · VOICE";
  const armedLabel = armed ? (Number(payload.sms_sent || 0) > 0 ? "ARMED and SENDING" : "ARMED — LIVE SEND") : "STANDBY — MAILBOX NOT ARMED";
  return `<section class="detonator" data-outreach-ticker data-armed="${armed ? "true" : "false"}" data-cadence-hours="${esc(String(payload.cadence_hours))}" data-next-send="${esc(payload.next_send || "")}" aria-label="Live outreach ticker">
    <div class="detonator-scan" aria-hidden="true"></div>
    <div class="detonator-head">
      <p class="detonator-kicker">Live outreach ticker</p>
      <p class="detonator-armed" data-ticker-armed>${esc(armedLabel)}</p>
      <button type="button" class="detonator-mute" data-ticker-mute aria-pressed="true">SOUND OFF</button>
    </div>
    <div class="detonator-outreach" data-ticker-outreach>
      <p><span>OUTREACH SENT</span><strong data-ticker-sent>${esc(String(payload.sms_sent || 0))}</strong></p>
      <p><span>HOMEOWNERS CONTACTED</span><strong data-ticker-contacted>${esc(String(payload.household_sent || 0))} / ${esc(String(payload.household_queued || 35))}</strong></p>
      <p><span>NOT REACHED</span><strong data-ticker-not-reached>${esc(String(payload.not_reached || 0))}</strong></p>
      <p><span>CHANNELS ACTIVE</span><strong data-ticker-ch-active>${esc(active)}</strong></p>
      <p><span>CHANNELS PENDING</span><strong data-ticker-ch-pending>${esc(pending)}</strong></p>
    </div>
    <p class="detonator-clock" data-ticker-clock aria-live="polite">00:00:00</p>
    <div class="detonator-fuse-track" aria-hidden="true"><span class="detonator-fuse" data-ticker-fuse></span></div>
    <div class="detonator-status-row" aria-hidden="true">
      <span class="detonator-light is-on" data-ticker-light="COMPOSING">COMPOSING</span>
      <span class="detonator-light" data-ticker-light="SENDING">SENDING</span>
      <span class="detonator-light" data-ticker-light="HOLD">HOLD</span>
      <span class="detonator-light" data-ticker-light="DELIVERED">DELIVERED</span>
      <span class="detonator-light" data-ticker-light="NEXT">NEXT</span>
    </div>
    <p class="detonator-current">
      <span data-ticker-label>UP NEXT</span>
      <strong data-ticker-name>${esc(current.name)}</strong>
      <span data-ticker-meta>${esc(meta)}</span>
    </p>
    <p class="detonator-next" data-ticker-next>${esc(nextLine)}</p>
    <div class="detonator-board-wrap">
      <div class="detonator-board-head"><span>Name</span><span>Address</span><span>Channel</span><span>Status</span></div>
      <ol class="detonator-board" data-ticker-queue>${rows}</ol>
    </div>
    <p class="detonator-note">${esc(site.disclaimer_ticker || "")}</p>
    <script type="application/json" id="ticker-queue-json">${json}</script>
  </section>`;
}

function investigatorsHtml(root) {
  const panels = (investigators.agencies || [])
    .map((a, i) => {
      const evidence = (a.evidence || [])
        .filter((e) => !isOfflineHref(e.href))
        .map((e) => {
          const href =
            e.href.startsWith("http") || e.href.startsWith("mailto:") ? e.href : `${root}${e.href}`;
          return `<a href="${esc(href)}">${esc(e.label)}</a>`;
        })
        .join(" · ");
      return `<article class="inv-panel" id="${esc(a.id)}">
      <p class="inv-num">${String(i + 1).padStart(2, "0")}</p>
      <h2>${esc(a.name)}</h2>
      <p class="inv-role">${esc(a.role || "")}</p>
      <p>${esc(a.summary || "")}</p>
      ${a.note ? `<p class="note">${esc(a.note)}</p>` : ""}
      <p class="inv-links">
        <a class="btn" href="${esc(a.portal)}" rel="noopener">Open portal</a>
        ${evidence}
      </p>
    </article>`;
    })
    .join("");
  return `${pageHeader("08", investigators.title || "INVESTIGATORS", investigators.lede || "If you're an investigator, start here.")}
  <p class="lede-inline">Every packet on this page is a recorded instrument, a court filing, or a government record already published on Facts Matter. This is not a settlement communication. It is not legal advice.</p>
  <section class="inv-grid" aria-label="Agency panels">${panels}</section>`;
}

function writeTickerData() {
  const payload = tickerPayload();
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "ticker.json"), JSON.stringify(sanitizePublicValue(payload), null, 2));
}

function recruiterStatusLabel(rec) {
  const sms = Number(rec.sms_sent || rec.household_sent || 0);
  if (rec.send_armed && sms > 0) return "ARMED and SENDING";
  if (rec.send_armed) return "ARMED";
  const ch = rec.channels || {};
  if (ch.email && ch.text && ch.voice) return "CHANNELS ARMED — SEND HOLD";
  return "NOT ARMED";
}

function recruiterChannelSpan(key, rec) {
  const ch = rec.channels || {};
  if (key === "text") return ch.text ? "ACTIVE" : "PENDING";
  if (key === "email") return ch.email ? "ACTIVE" : "PENDING";
  if (key === "voice") return ch.voice ? "ACTIVE" : "PENDING";
  return ch[key] ? "ARMED" : "STANDBY";
}

function recruiterChannelsHtml(rec) {
  const ch = rec.channels || {};
  const row = (key, label) => {
    const ready = !!ch[key];
    return `<li data-ch="${esc(key)}" data-ready="${ready ? "1" : "0"}">${esc(label)} <span>${esc(recruiterChannelSpan(key, rec))}</span></li>`;
  };
  const sms = Number(rec.sms_sent || 0);
  const contacted = Number(rec.household_sent || 0);
  const queued = Number(rec.household_queued || 35);
  const notReached = Math.max(0, queued - contacted);
  const holdLine = rec.send_armed
    ? `Mailbox ARMED and SENDING. Outreach sent ${esc(String(sms))}. Homeowners contacted ${esc(String(contacted))} / ${esc(String(queued))}. Not reached ${esc(String(notReached))}. EMAIL PENDING. VOICE PENDING.`
    : `Mailbox STANDBY. Operator arms send. Sent ${esc(String(sms || contacted))}. No voice drop without TCPA consent.`;
  return `<ul class="ops-channels" data-ops-channels aria-label="Recruiter channels">${row("email", "EMAIL")}${row("text", "TEXT")}${row("voice", "VOICE")}</ul>
  <p class="ops-send-hold" data-ops-send-hold>${holdLine}</p>`;
}

function opsCard(id, name, status, stage, metrics, extra) {
  const hold = id === "recruiter" && !(colonyPublic.recruiter || {}).send_armed ? " is-hold" : "";
  const statusAttr = id === "recruiter" ? " data-ops-rec-status" : "";
  return `<article class="ops-card" data-panel="${id}">
    <div class="ops-live-top">
      <span class="ops-live-name"><span class="ops-live-dot${hold}" aria-hidden="true"></span>${name}</span>
      <span class="ops-live-status"${statusAttr}>${status}</span>
    </div>
    ${stage}
    <p class="ops-caption" data-ops-caption="${id}">SYNCING…</p>
    <p class="ops-live-metrics">${metrics}</p>
    ${extra || ""}
    <ul class="ops-live-feed ops-live-feed-slim" data-ops-feed="${id}"></ul>
  </article>`;
}

function opsFloorHtml(root) {
  const size = colonyPublic.colony || {};
  const hunter = colonyPublic.hunter || {};
  const rec = colonyPublic.recruiter || {};
  const guard = colonyPublic.guard || {};
  const docs = size.documents ?? 2127;
  const homes = size.homeowners ?? 35;
  const wow = (size.wow && size.wow.documents) || 0;
  const monitors = (opsConfig.monitors || []).length;
  const statutes = (legalTeam.statutes || []).length || 4;
  const hunterStage = `<div class="ops-stage ops-stage-hunter" data-stage="hunter">
      <svg viewBox="0 0 320 150" aria-hidden="true">
        <g transform="translate(58,78)">
          <circle class="ops-radar-glow" r="46"/>
          <circle class="ops-radar-ring" r="42"/>
          <circle class="ops-radar-ring" r="28"/>
          <circle class="ops-radar-ring" r="14"/>
          <g class="ops-radar-spin"><line class="ops-radar-sweep" x1="0" y1="0" x2="42" y2="0"/></g>
          <circle class="ops-radar-hub" r="3.6"/>
        </g>
        <g class="ops-hunt-folder" transform="translate(248,98)">
          <path d="M0 6 h20 l5 -6 h20 v30 H0 z" class="ops-folder-back"/>
          <path d="M0 10 h45 v22 H0 z" class="ops-folder-front"/>
        </g>
      </svg>
      <span class="ops-hunt-card" data-ops-card>CFPB</span>
      <p class="ops-engine" data-ops-engine>ENGINE: LIVE</p>
    </div>`;
  const recruiterStage = `<div class="ops-stage ops-stage-recruiter" data-stage="recruiter">
      <svg viewBox="0 0 320 150" aria-hidden="true">
        <g class="ops-env">
          <rect class="ops-env-body" x="106" y="44" width="108" height="62" rx="3"/>
          <path class="ops-env-flap" d="M106 44 L160 82 L214 44"/>
        </g>
        <g class="ops-phone">
          <circle cx="52" cy="78" r="20"/>
          <rect x="44" y="68" width="16" height="22" rx="3"/>
          <circle class="ops-phone-ring r1" cx="52" cy="78" r="26"/>
          <circle class="ops-phone-ring r2" cx="52" cy="78" r="34"/>
        </g>
        <g class="ops-sms">
          <rect x="28" y="54" width="78" height="40" rx="8"/>
          <polygon points="48,94 56,94 50,106"/>
        </g>
        <g class="ops-hold-tray">
          <rect x="232" y="108" width="72" height="24" rx="2"/>
          <text x="268" y="124" text-anchor="middle">HOLD</text>
        </g>
      </svg>
      <p class="ops-env-addr" data-ops-env-addr></p>
      <p class="ops-rec-confirm" data-ops-rec-confirm></p>
    </div>`;
  const builderStage = `<div class="ops-stage ops-stage-builder" data-stage="builder">
      <svg viewBox="0 0 320 150" aria-hidden="true">
        <g class="ops-crane">
          <rect x="18" y="118" width="36" height="8"/>
          <rect x="32" y="38" width="6" height="80"/>
          <rect class="ops-crane-arm" x="32" y="38" width="78" height="5"/>
          <line class="ops-crane-cable" x1="104" y1="43" x2="104" y2="78"/>
          <rect class="ops-hook" x="98" y="78" width="12" height="8"/>
        </g>
        <g class="ops-loupe">
          <circle cx="132" cy="72" r="16"/>
          <line x1="144" y1="84" x2="158" y2="98"/>
        </g>
        <rect class="ops-fly-doc" x="70" y="62" width="28" height="36" rx="1"/>
        <g data-ops-wall-bricks></g>
        <rect class="ops-bin" x="286" y="112" width="22" height="22" rx="1"/>
        <text x="297" y="126" text-anchor="middle" class="ops-bin-x">✕</text>
      </svg>
      <p class="ops-stamp" data-ops-stamp>VERIFIED ✓</p>
      <p class="ops-builder-doc" data-ops-builder-doc></p>
    </div>`;
  const guardStage = `<div class="ops-stage ops-stage-guard" data-stage="guard">
      <svg viewBox="0 0 320 150" aria-hidden="true">
        <g data-ops-mini-wall>
          <rect x="40" y="118" width="240" height="10"/>
          <rect x="48" y="110" width="18" height="8"/><rect x="68" y="110" width="18" height="8"/><rect x="88" y="110" width="18" height="8"/><rect x="108" y="110" width="18" height="8"/><rect x="128" y="110" width="18" height="8"/><rect x="148" y="110" width="18" height="8"/><rect x="168" y="110" width="18" height="8"/><rect x="188" y="110" width="18" height="8"/><rect x="208" y="110" width="18" height="8"/><rect x="228" y="110" width="18" height="8"/>
        </g>
        <g class="ops-dog">
          <path class="ops-dog-tail" d="M214 96 Q236 82 228 66"/>
          <ellipse class="ops-dog-body" cx="176" cy="100" rx="38" ry="20"/>
          <circle class="ops-dog-head" cx="142" cy="74" r="22"/>
          <ellipse class="ops-dog-snout" cx="126" cy="82" rx="12" ry="8"/>
          <polygon class="ops-dog-ear left" points="132,58 136,36 150,62"/>
          <polygon class="ops-dog-ear right" points="152,56 168,34 172,64"/>
          <g class="ops-dog-eyes">
            <circle cx="136" cy="72" r="4.2"/>
            <circle cx="150" cy="70" r="4.2"/>
            <circle class="ops-dog-pupil" cx="137" cy="72" r="1.6"/>
            <circle class="ops-dog-pupil p2" cx="151" cy="70" r="1.6"/>
          </g>
        </g>
        <path class="ops-shield-mini" d="M268 48 l16 6 v14 c0 12 -7 20 -16 24 c-9 -4 -16 -12 -16 -24 V54 z"/>
      </svg>
      <p class="ops-bubble" data-ops-bubble>Shield holding</p>
    </div>`;
  const intelStage = `<div class="ops-stage ops-stage-intel" data-stage="intel">
      <svg viewBox="0 0 320 150" aria-hidden="true">
        <g class="ops-dish" transform="translate(160,70)">
          <ellipse rx="36" ry="14"/>
          <line x1="0" y1="0" x2="0" y2="-28"/>
          <circle cy="-28" r="4"/>
        </g>
        <g class="ops-eye" transform="translate(160,70)">
          <ellipse rx="26" ry="14"/>
          <circle class="ops-iris" r="8"/>
          <circle class="ops-pupil" r="3.2"/>
        </g>
      </svg>
      <div class="ops-screens">
        <div class="ops-screen" data-screen="0">privatemortgagegroup.com</div>
        <div class="ops-screen" data-screen="1">NMLS 244917</div>
        <div class="ops-screen" data-screen="2">PACER NDTX</div>
        <div class="ops-screen" data-screen="3">Dallas clerk</div>
      </div>
    </div>`;
  const legalStage = `<div class="ops-stage ops-stage-legal" data-stage="legal">
      <svg viewBox="0 0 320 150" aria-hidden="true">
        <rect class="ops-desk" x="70" y="96" width="180" height="14" rx="1"/>
        <g class="ops-gavel">
          <rect x="88" y="70" width="28" height="10" rx="1"/>
          <rect x="98" y="80" width="6" height="16"/>
        </g>
        <rect class="ops-page" x="130" y="48" width="72" height="48"/>
        <g class="ops-outbox">
          <rect x="232" y="78" width="58" height="28" rx="2"/>
          <text x="261" y="96" text-anchor="middle">READY</text>
        </g>
        <g data-ops-shelf></g>
        <line x1="16" y1="120" x2="92" y2="120"/>
      </svg>
      <pre class="ops-type" data-ops-type></pre>
    </div>`;
  const warStage = `<div class="ops-stage ops-stage-war" data-stage="war">
      <p class="ops-live-clock" data-ops-countdown>00:00:00</p>
      <p class="ops-next">NEXT <strong data-ops-next>—</strong></p>
      <svg viewBox="0 0 320 72" class="ops-launch-svg" aria-hidden="true">
        <g class="ops-missile">
          <polygon points="160,8 150,40 170,40"/>
          <rect x="154" y="40" width="12" height="14"/>
          <polygon class="ops-flame" points="154,54 160,70 166,54"/>
        </g>
        <g class="ops-burst">
          <circle cx="160" cy="36" r="6"/>
          <circle cx="160" cy="36" r="16"/>
        </g>
      </svg>
      <p class="ops-launch-banner" data-ops-launch-banner></p>
    </div>`;
  const mapStage = `<div class="ops-stage ops-stage-map">
      <svg viewBox="0 0 400 340" class="ops-map-svg" data-ops-map aria-label="DFW metro map of 35 public properties"></svg>
    </div>`;

  return `<section class="ops-floor" data-ops-floor="full" data-ops aria-label="Live operations">
    <header class="ops-hero">
      <div>
        <p class="ops-kicker">Command center</p>
        <h1>Operations</h1>
        <p>${esc(opsConfig.lede || site.disclaimer_ops || "")}</p>
        <p class="ops-traffic-flag" data-ops-traffic ${colonyPublic.traffic && colonyPublic.traffic.incoming ? "" : "hidden"}>INCOMING TRAFFIC</p>
      </div>
      <p class="ops-mode" data-ops-mode>TELEMETRY + SCAN SIM</p>
    </header>
    <div class="ops-stats">
      ${opsStat("Documents on wall", Number(docs).toLocaleString(), "data-ops-docs")}
      ${opsStat("Homeowners tracked", homes, "data-ops-homes")}
      ${opsStat("Outreach sent", rec.sms_sent || rec.sent || 0, "data-ops-sent")}
      ${opsStat("Complaints via site", "0", "data-ops-filed")}
      ${opsStat("Downloads", "not counted", "data-ops-downloads")}
      ${opsStat("Uptime", "—", "data-ops-uptime")}
    </div>
    ${shellpointOpsHtml(root)}
    ${escalationHtml(root)}
    ${survivalHtml(root)}
    ${incentiveHtml(root)}
    <div class="ops-mission">
      ${opsCard(
        "hunter",
        "The Hunter",
        "SCANNING",
        hunterStage,
        `Leads this week: <strong data-ops-leads>${esc(String(hunter.leads_found_week || 0))}</strong> · Contactable: <strong data-ops-contactable>${esc(String(hunter.contactable_leads || 0))}</strong>`
      )}
      <article class="ops-card ops-card-war" data-panel="war">
        <div class="ops-live-top">
          <span class="ops-live-name"><span class="ops-live-dot" aria-hidden="true"></span>The War Room</span>
          <span class="ops-live-status" data-ops-war-status>${esc((colonyPublic.war_room && colonyPublic.war_room.status) || warState.status || (rec.send_armed ? "ACTIVE" : "STANDBY"))}</span>
        </div>
        ${warStage}
        <p class="ops-live-tier" data-ops-tier>Week 1: Homeowners</p>
        <p class="ops-live-pace" data-ops-pace>${esc(armedPaceLabel())}</p>
        <p class="ops-live-quiet">Next five in queue</p>
        <ol class="ops-live-queue" data-ops-queue><li>Loading queue…</li></ol>
        <div class="ops-ticker" aria-hidden="true"><div class="ops-ticker-track" data-ops-ticker></div></div>
        <ul class="ops-live-log" data-ops-war-log hidden></ul>
        <ul class="ops-live-feed ops-live-feed-slim" data-ops-feed="war"></ul>
      </article>
      ${opsCard(
        "intel",
        "The Intelligence Agent",
        "MONITORING",
        intelStage,
        `Sources: <strong data-ops-sources>${esc(String(monitors))}</strong> · Last scan: <strong data-ops-last-scan>—</strong> · Changes this week: <strong data-ops-intel-findings>${esc(String(intelFeed.new_findings || 0))}</strong>`,
        `<div data-ops-alerts></div>`
      )}
      ${opsCard(
        "recruiter",
        "The Recruiter",
        recruiterStatusLabel(rec),
        recruiterStage,
        `Contacted: <strong data-ops-contacted>${esc(String(rec.household_sent || 0))} of ${esc(String(rec.household_queued || homes))}</strong> · Not reached: <strong data-ops-not-reached>${esc(String(((colonyPublic.households || {}).status || {}).NOT_REACHED || Math.max(0, (rec.household_queued || homes) - (rec.household_sent || 0))))}</strong> · Engaged: <strong data-ops-engaged>${esc(String(((colonyPublic.households || {}).status || {}).ENGAGED || 0))}</strong> · Response: <strong data-ops-response>—</strong>`,
        recruiterChannelsHtml(rec)
      )}
      <article class="ops-card" data-panel="map">
        <div class="ops-live-top">
          <span class="ops-live-name"><span class="ops-live-dot" aria-hidden="true"></span>The Map</span>
          <span class="ops-live-status">35 PROPERTIES</span>
        </div>
        ${mapStage}
        <p class="ops-caption" data-ops-caption="map">DFW metro — 35 public properties on the wall</p>
        <p class="ops-map-legend"><span class="lg lg-idle">not contacted</span><span class="lg lg-wait">contacted</span><span class="lg lg-go">engaged</span><span class="lg lg-hot">active</span></p>
      </article>
      ${opsCard(
        "builder",
        "The Builder",
        "VERIFYING",
        builderStage,
        `Wall size: <strong data-ops-wall>${esc(Number(docs).toLocaleString())}</strong> · Added today: <strong data-ops-added>${esc(String(wow))}</strong> · Rejected: <strong data-ops-rejected>0</strong>`
      )}
      ${opsCard(
        "guard",
        "The Guard Dog",
        "DEFENDING",
        guardStage,
        `Defending <strong data-ops-defending>${esc(Number(docs).toLocaleString())}</strong> · Active challenges: <strong data-ops-challenges>${esc(String(guard.challenges || 0))}</strong> · Defeated: <strong data-ops-rebutted>${esc(String(guard.rebutted || 0))}</strong> · Avg response: <strong data-ops-avg-response>—</strong>`,
        `<div data-ops-exchange></div>`
      )}
      ${opsCard(
        "legal",
        "The Legal Team",
        "ON DESK",
        legalStage,
        `Drafted today: <strong data-ops-drafts>0</strong> · Letters ready: <strong data-ops-letters>${esc(String(homes))}</strong> · Quiet-title maps: <strong data-ops-quiet>${esc(String(homes))}</strong> · Statutes: <strong data-ops-statutes>${esc(String(statutes))}</strong>`
      )}
    </div>
    <p class="ops-floor-note">${esc(opsConfig.disclaimer || site.disclaimer_ops || "")} <a href="${esc(root)}colony/">Colony</a> · <a href="${esc(root)}war-room/">War Room</a> · <a href="${esc(root)}intelligence/">Intel</a> · <a href="${esc(root)}legal/">Legal Team</a> · <a href="${esc(root)}challenge/">Challenge</a></p>
  </section>`;
}

function intakeHtml() {
  return `<div class="intake-warn">
    <p>The Builder treats every file as a threat until it is verified. Screenshots are rejected. Unrecorded paper is rejected. Rule 408 documents (master letter, demand letter, settlement terms, what happens next, what this costs you) never go on the wall.</p>
  </div>
  <ol class="intake-steps">
    <li>Source verification — clerk stamp and instrument number, or a verified court filing with a case number and docket.</li>
    <li>Cross-reference — the instrument number must exist in the county clerk public index.</li>
    <li>Pattern match — known entities or known properties. Unrelated files go to a holding queue, not the wall.</li>
    <li>Quarantine — admin-only staging. Analysis first. Promotion is a human drop into files/.</li>
    <li>Audit trail — source office, date pulled, submitter, date verified, verification method.</li>
  </ol>
  <form action="https://formsubmit.co/${esc(site.tips)}" method="POST" enctype="multipart/form-data">
    <input type="hidden" name="_subject" value="FACTS MATTER Builder intake">
    <input type="hidden" name="_next" value="${esc(site.canonical)}colony/intake/?sent=1">
    <input type="hidden" name="_captcha" value="false">
    <label for="name">Your name</label>
    <input id="name" name="name" type="text" required>
    <label for="email">Email</label>
    <input id="email" name="email" type="email" required>
    <label for="county">County or court</label>
    <input id="county" name="county" type="text" required>
    <label for="instrument">Instrument number (recorded paper)</label>
    <input id="instrument" name="instrument" type="text">
    <label for="case_number">Case number (court filing)</label>
    <input id="case_number" name="case_number" type="text">
    <label for="address">Property address on the instrument</label>
    <input id="address" name="address" type="text">
    <label for="entity">Named entity on the paper</label>
    <input id="entity" name="entity" type="text">
    <label for="claimed_type">What this is</label>
    <input id="claimed_type" name="claimed_type" type="text" placeholder="recorded assignment, court petition, …">
    <label for="clerk_url">Clerk index or docket URL</label>
    <input id="clerk_url" name="clerk_url" type="text">
    <label for="message">What the face of the document shows</label>
    <textarea id="message" name="message" required></textarea>
    <label for="attachment">PDF of the clerk-stamped original or the court filing</label>
    <input id="attachment" name="attachment" type="file" accept="application/pdf">
    <label><input type="checkbox" name="certify_source" value="yes" required> I certify this is a clerk-stamped original or a verified court filing. Not a screenshot.</label>
    <label><input type="checkbox" name="not_rule_408" value="yes" required> This is not a demand letter, settlement term, or other Rule 408 document.</label>
    <button class="btn" type="submit">Submit to the Builder</button>
  </form>
  <p class="empty">Files land in the operator inbox, then private staging. Nothing reaches the public wall until all five steps pass.</p>`;
}

function deskHtml() {
  const hunter = colonyPublic.hunter || {};
  const rec = colonyPublic.recruiter || {};
  const builder = colonyPublic.builder || {};
  const guard = colonyPublic.guard || {};
  const size = colonyPublic.colony || {};
  const wow = size.wow || {};
  const last = hunter.last_scan || "waiting on first scan";
  const scans = (colonyPublic.scans || []).slice(0, 20);
  const scanRows = scans.length
    ? scans
        .map((s) => {
          const src = s.sources || {};
          const bits = Object.keys(src)
            .map((k) => `${k} ${src[k]}`)
            .join(" · ");
          const note = s.notes ? Object.values(s.notes).join("; ") : "";
          return `<tr><td>${esc(String(s.at || "").replace("T", " ").slice(0, 16))} UTC</td><td>${esc(s.hits ?? 0)}</td><td>${esc(s.research ?? 0)}</td><td>${esc(bits)}</td><td>${esc(note)}</td></tr>`;
        })
        .join("")
    : `<tr><td colspan="5">Waiting on first scan.</td></tr>`;
  return `<section data-colony>
    <div class="intake-warn">
      <p>This public desk is counts only for Hunter CFPB/Reddit leads. Emails, phones, and social URLs stay in the operator’s private Colony folder. The 35 Find Your Name names already on the wall have their own public status board.</p>
    </div>
    <p>Last scan: <strong data-last-scan>${esc(last)}</strong></p>
    <h2>Hunter</h2>
    <div class="colony-metrics">
      ${colonyMetric("Scans / log", hunter.scans_logged || 0, "data-scans-logged")}
      ${colonyMetric("Leads this week", hunter.leads_found_week || 0, "data-leads-week")}
      ${colonyMetric("Research", hunter.research_leads || 0, "data-research")}
      ${colonyMetric("Contactable", hunter.contactable_leads || 0, "data-contactable")}
    </div>
    <h2>Recruiter</h2>
    <div class="colony-metrics">
      ${colonyMetric("Sent", rec.sent || 0, "data-sent")}
      ${colonyMetric("Follow-ups", rec.followups || 0, "data-followups")}
      ${colonyMetric("Suppressed", rec.suppressed || 0, "")}
      ${colonyMetric("Cold list", rec.cold || 0, "")}
    </div>
    <h2>Builder</h2>
    <div class="colony-metrics">
      ${colonyMetric("Submitted", builder.submitted || 0, "data-submitted")}
      ${colonyMetric("Rejected", builder.rejected || 0, "data-rejected")}
      ${colonyMetric("Holding", builder.holding || 0, "data-holding")}
      ${colonyMetric("Quarantine", builder.quarantine || 0, "data-quarantine")}
    </div>
    <h2>Guard Dog</h2>
    <div class="colony-metrics">
      ${colonyMetric("Challenges", guard.challenges || 0, "data-challenges")}
      ${colonyMetric("Rebutted", guard.rebutted || 0, "data-rebutted")}
      ${colonyMetric("Wall documents", size.documents || 0, "data-docs")}
      ${colonyMetric("WoW documents", wow.documents || 0, "data-wow-docs")}
    </div>
    <h2>Contact Finder (35 households)</h2>
    <div class="colony-metrics">
      ${colonyMetric("Households", (colonyPublic.households || {}).total || 35, "data-hh-total")}
      ${colonyMetric("Not reached", ((colonyPublic.households || {}).status || {}).NOT_REACHED || 0, "data-hh-not-reached")}
      ${colonyMetric("Direct email", (colonyPublic.households || {}).direct_email || 0, "data-hh-direct")}
      ${colonyMetric("Co-owner on deed", (colonyPublic.households || {}).secondary_named || 0, "data-hh-secondary")}
    </div>
    <h2>Scan log</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>When</th><th>Hits</th><th>Research</th><th>Sources</th><th>Notes</th></tr></thead>
      <tbody>${scanRows}</tbody>
    </table></div>
    <p><a class="btn" href="../households/">Open the 35-household board</a></p>
  </section>`;
}

function householdRows() {
  const pub = householdsPublic.households || [];
  const byId = Object.fromEntries(pub.map((h) => [h.id, h]));
  return (homeownerList.people || []).map((p) => {
    const hit = byId[p.id] || {};
    const names = p.names || [];
    return {
      id: p.id,
      name: hit.name || names[0] || p.id,
      co_owners: hit.co_owners || names.slice(1),
      city: hit.city || (p.city || "").split("(")[0].trim(),
      county: hit.county || p.county || "",
      status: hit.status || "NOT_REACHED",
      direct_email: !!hit.direct_email,
      secondary_named: hit.secondary_named != null ? !!hit.secondary_named : names.length > 1,
      secondary_email: !!hit.secondary_email,
      social_profile: !!hit.social_profile,
      needs_mail: hit.needs_mail != null ? !!hit.needs_mail : true,
      next_channel: hit.next_channel || "physical_mail",
      folder: hit.folder || `${site.canonical}carolcorp/?h=${encodeURIComponent(p.id)}#find-your-name`
    };
  });
}

function yesNo(v) {
  return v ? "yes" : "—";
}

function householdsHtml() {
  const rows = householdRows();
  const summary = householdsPublic.summary || {};
  const status = summary.status || {};
  const counts = {
    NOT_REACHED: status.NOT_REACHED ?? rows.filter((r) => r.status === "NOT_REACHED").length,
    CONTACTED: status.CONTACTED ?? rows.filter((r) => r.status === "CONTACTED").length,
    DELIVERED: status.DELIVERED ?? rows.filter((r) => r.status === "DELIVERED").length,
    ENGAGED: status.ENGAGED ?? rows.filter((r) => r.status === "ENGAGED").length,
    ACTIVE: status.ACTIVE ?? rows.filter((r) => r.status === "ACTIVE").length
  };
  const table = rows
    .map(
      (r) => `<tr data-hh-row data-status="${esc(r.status)}" data-id="${esc(r.id)}">
      <td><a href="${esc(r.folder)}">${esc(r.name)}</a></td>
      <td>${esc((r.co_owners || []).join(", ") || "—")}</td>
      <td>${esc(r.city)}</td>
      <td>${esc(r.county)}</td>
      <td><span class="hh-status" data-status="${esc(r.status)}">${esc(r.status.replace(/_/g, " "))}</span></td>
      <td>${yesNo(r.direct_email)}</td>
      <td>${yesNo(r.secondary_named)}</td>
      <td>${yesNo(r.needs_mail)}</td>
      <td>${esc((r.next_channel || "").replace(/_/g, " "))}</td>
    </tr>`
    )
    .join("");
  return `<section data-colony data-households>
    <div class="intake-warn">
      <p>Public names and cities from Find Your Name. Emails, phones, and social URLs stay off this page. Recruiter is not sending until FACTS_MATTER_COLONY_SEND=1.</p>
    </div>
    <div class="colony-metrics">
      ${colonyMetric("Households", rows.length, "data-hh-total")}
      ${colonyMetric("Not reached", counts.NOT_REACHED, "data-hh-not-reached")}
      ${colonyMetric("Contacted", counts.CONTACTED, "data-hh-contacted")}
      ${colonyMetric("Delivered", counts.DELIVERED, "data-hh-delivered")}
      ${colonyMetric("Engaged", counts.ENGAGED, "data-hh-engaged")}
      ${colonyMetric("Active", counts.ACTIVE, "data-hh-active")}
      ${colonyMetric("Direct email", summary.direct_email ?? rows.filter((r) => r.direct_email).length, "data-hh-direct")}
      ${colonyMetric("Co-owner on deed", summary.secondary_named ?? rows.filter((r) => r.secondary_named).length, "data-hh-secondary")}
      ${colonyMetric("May need mail", summary.needs_mail ?? rows.filter((r) => r.needs_mail).length, "data-hh-mail")}
    </div>
    <div class="hh-filters" data-hh-filters>
      <button type="button" data-hh-filter="ALL" class="is-on">All</button>
      <button type="button" data-hh-filter="NOT_REACHED">Not reached</button>
      <button type="button" data-hh-filter="CONTACTED">Contacted</button>
      <button type="button" data-hh-filter="DELIVERED">Delivered</button>
      <button type="button" data-hh-filter="ENGAGED">Engaged</button>
      <button type="button" data-hh-filter="ACTIVE">Active</button>
    </div>
    <div class="table-wrap"><table class="hh-table">
      <thead><tr><th>Homeowner</th><th>Co-owner on deed</th><th>City</th><th>County</th><th>Status</th><th>Direct email</th><th>Secondary named</th><th>May need mail</th><th>Next channel</th></tr></thead>
      <tbody>${table}</tbody>
    </table></div>
    <p class="empty">NOT REACHED = no message sent yet. CONTACTED = notice sent, waiting. DELIVERED = they opened Find Your Name. ENGAGED = they opened a PDF or used the Legal Team. ACTIVE = complaint, lawyer, or Builder intake.</p>
  </section>`;
}

function rightsListHtml(root) {
  return `<ul class="rights-list">${(education.articles || [])
    .map(
      (a) =>
        `<li><a href="${esc(root)}rights/${esc(a.slug)}/">${esc(a.title)}</a><p>${esc(a.blurb || "")}</p></li>`
    )
    .join("")}</ul>`;
}

function articleBodyHtml(a) {
  return `<article class="article"><div class="prose">${(a.body || []).map((p) => `<p>${esc(p)}</p>`).join("")}</div></article>`;
}

function writeOpsSeed() {
  const streetOf = (address) => String(address || "").split(",")[0].trim();
  const CITY_LL = {
    Dallas: [32.7767, -96.797],
    Garland: [32.9126, -96.6389],
    Mesquite: [32.7668, -96.5992],
    Lancaster: [32.5921, -96.7561],
    "Farmers Branch": [32.9266, -96.8961],
    Irving: [32.814, -96.9489],
    "Grand Prairie": [32.746, -96.9978],
    "Balch Springs": [32.7287, -96.6228],
    Seagoville: [32.6396, -96.5383],
    "Cedar Hill": [32.5885, -96.9561],
    Carrollton: [32.9756, -96.8897],
    Sanger: [33.3632, -97.1739],
    Justin: [33.0848, -97.2961]
  };
  const LAT_N = 33.42;
  const LAT_S = 32.48;
  const LON_W = -97.38;
  const LON_E = -96.48;
  const hash32 = (s) => {
    let h = 2166136261;
    for (const c of String(s)) {
      h ^= c.charCodeAt(0);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };
  const mapPoint = (id, city) => {
    const key = String(city || "Dallas").split("/")[0].trim();
    const ll = CITY_LL[key] || CITY_LL.Dallas;
    const h = hash32(id);
    const jx = ((h % 21) - 10) * 0.55;
    const jy = (((h >>> 8) % 21) - 10) * 0.45;
    let x = ((ll[1] - LON_W) / (LON_E - LON_W)) * 100 + jx;
    let y = ((LAT_N - ll[0]) / (LAT_N - LAT_S)) * 100 + jy;
    x = Math.max(4, Math.min(96, x));
    y = Math.max(6, Math.min(94, y));
    return { lat: ll[0], lng: ll[1], x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  };
  const people = homeownerList.people || [];
  const pubHH = Object.fromEntries((householdsPublic.households || []).map((h) => [h.id, h]));
  const households = people.map((p) => {
    const city = String(p.city || "").split("(")[0].trim();
    const pt = mapPoint(p.id, city);
    return {
      id: p.id,
      name: (p.names || [])[0] || p.id,
      street: streetOf(p.address),
      city,
      county: p.county || "",
      instrument: (p.instruments || [])[0] || "",
      legal: p.legal || "",
      status: (pubHH[p.id] && pubHH[p.id].status) || "NOT_REACHED",
      lat: pt.lat,
      lng: pt.lng,
      x: pt.x,
      y: pt.y
    };
  });
  const entities = (players.people || []).map((p) => ({ name: p.name, role: p.role }));
  let contacts = { contacts: [] };
  try {
    contacts = readJson("content/outreach/contacts.json");
  } catch {
    contacts = { contacts: [] };
  }
  const agencies = (contacts.contacts || []).map((c) => c.org).filter(Boolean);
  const wall_groups = (wall.groups || []).map((g) => ({
    id: g.id,
    title: g.title,
    count: (g.items || []).length
  }));
  const instruments = [];
  const seen = new Set();
  for (const p of people) {
    for (const n of p.instruments || []) {
      if (!n || seen.has(n)) continue;
      seen.add(n);
      instruments.push({
        number: n,
        county: p.county || "",
        label: `${(p.names || [])[0] || ""} — ${n}`
      });
    }
  }
  for (const g of wall.groups || []) {
    for (const it of g.items || []) {
      if (!it.number || seen.has(it.number)) continue;
      seen.add(it.number);
      instruments.push({
        number: it.number,
        county: it.county || "",
        label: it.label || it.number
      });
      if (instruments.length >= 90) break;
    }
    if (instruments.length >= 90) break;
  }
  const statutes = (legalTeam.statutes || []).map((s) => ({ cite: s.cite, plain: s.plain }));
  const seed = {
    generated_at: new Date().toISOString(),
    launch_at: opsConfig.launch_at || warState.started_at || "2026-11-28T06:00:00Z",
    households,
    entities,
    agencies,
    wall_groups,
    instruments,
    statutes,
    queries: intelFeed.queries || [],
    monitors: opsConfig.monitors || [],
    patterns: [
      { id: "name-swap", label: "Name-swap", ids: ["faustino-canales-aguilera", "kelvin-oneal-carcamo-canales"] },
      { id: "double-sell", label: "Double-sell", ids: ["miguel-flores-zamora", "antonio-pena-angon", "yovana-y-carrillo-fuentes"] },
      { id: "triple-stack", label: "Triple-stack", ids: ["jose-luis-vallejo-canar"] }
    ]
  };
  const dir = path.join(ROOT, "data", "ops");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "seed.json"), JSON.stringify(sanitizePublicValue(seed)));
  fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify(sanitizePublicValue(opsConfig)));
  fs.writeFileSync(
    path.join(dir, "live.json"),
    JSON.stringify(
      {
        mode: "auto",
        note: "Non-empty events replace the scan simulation. Counters still come from colony/war-room/intel JSON.",
        updated: "",
        events: []
      },
      null,
      2
    )
  );
}

function writeLegalContext() {
  const people = (homeownerList.people || []).map((p) => ({
    id: p.id,
    names: p.names,
    address: p.address,
    county: p.county,
    legal: p.legal,
    city: p.city,
    instruments: p.instruments,
    docs: (p.docs || []).map((d) => ({
      number: d.number,
      kind: d.kind,
      label: d.label,
      href: d.href
    }))
  }));
  const ctx = {
    canonical: site.canonical,
    identity: legalTeam.identity || "Facts Matter AI",
    system: legalTeam.system || "",
    scripts: legalTeam.scripts || {},
    never_say: legalTeam.never_say || [],
    lawyer_questions: legalTeam.lawyer_questions || [],
    disclaimers: legalTeam.disclaimers || [],
    knowledge: legalTeam.knowledge || {},
    api: legalTeam.api || {},
    specialists: legalTeam.specialists || [],
    statutes: mergeStatutes(legalTeam.statutes || [], assistantSpec.statutes || []),
    portals: mergePortals(legalTeam.portals || [], assistantSpec.portals || [], assistantSpec.clerks || []),
    letter: legalTeam.letter || {},
    entities: (players.people || []).map((p) => ({ name: p.name, role: p.role })),
    assignments: assignments.items || [],
    patterns,
    wall: (wall.groups || []).map((g) => ({
      id: g.id,
      title: g.title,
      count: (g.items || []).length,
      numbers: (g.items || [])
        .map((i) => i.number)
        .filter(Boolean)
        .slice(0, 12)
    })),
    people
  };
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "legal-context.json"), JSON.stringify(sanitizePublicValue(ctx)));
}

function countyBucket(raw) {
  const s = String(raw || "").toLowerCase();
  if (s.startsWith("dallas")) return "Dallas";
  if (s.startsWith("denton")) return "Denton";
  if (s.startsWith("collin")) return "Collin";
  if (s.startsWith("tarrant")) return "Tarrant";
  if (s.startsWith("rockwall")) return "Rockwall";
  return String(raw || "Unknown").split(".")[0].trim() || "Unknown";
}

function mergeStatutes(a, b) {
  const out = [];
  const seen = new Set();
  for (const row of [...a, ...b]) {
    const key = String(row.cite || "").toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ cite: row.cite, plain: row.plain, kind: row.kind || "" });
  }
  return out;
}

function mergePortals(a, b, c) {
  const out = [];
  const seen = new Set();
  for (const row of [...a, ...b, ...c]) {
    const key = String(row.id || row.url || row.name || "").toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: row.id || "",
      name: row.name,
      url: row.url,
      note: row.note || ""
    });
  }
  return out;
}

function writeAssistantKb() {
  const people = (homeownerList.people || []).map((p) => ({
    id: p.id,
    names: p.names,
    address: p.address,
    county: p.county,
    legal: p.legal,
    city: p.city,
    zip: p.zip,
    instruments: p.instruments,
    docs: (p.docs || []).map((d) => ({
      number: d.number,
      kind: d.kind,
      label: publicLabel(d.label, { evidence: true, filename: d.filename, href: d.href, number: d.number }),
      href: d.href
    }))
  }));
  const byCounty = {};
  for (const p of people) {
    const k = countyBucket(p.county);
    byCounty[k] = (byCounty[k] || 0) + 1;
  }
  const shelfIds = [
    "self-dealing",
    "double-selling",
    "triple-stacking",
    "name-swapping",
    "corrections",
    "sn-self-dealing",
    "notary"
  ];
  const shelves = (wall.groups || [])
    .filter((g) => shelfIds.includes(g.id))
    .map((g) => ({
      id: g.id,
      title: g.title,
      count: (g.items || []).length,
      href: `carolcorp/${g.id === "self-dealing" ? "assignments" : g.id}/`,
      items: (g.items || []).map((i) => ({
        number: i.number || "",
        label: publicLabel(i.label, { evidence: true, filename: i.filename, href: i.href, group: g.id, number: i.number }),
        href: i.href,
        county: i.county || ""
      }))
    }));
  function normKey(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }
  function answerFromCast(e) {
    const nid = String(e.id || "").toLowerCase();
    const nname = normKey(e.name);
    const nchip = normKey(e.chip);
    let best = null;
    let bestScore = 0;
    for (const c of castSpec.cast || []) {
      let s = 0;
      const cid = String(c.id || "").toLowerCase();
      if (nid && (nid === cid || nid.replace(/-(llc|inc|corp)$/, "") === cid)) s += 50;
      if (nname && normKey(c.name) === nname) s += 40;
      if (nchip && (normKey(c.name) === nchip || (c.aliases || []).map(normKey).includes(nchip))) s += 25;
      if (s > bestScore) {
        bestScore = s;
        best = c;
      }
    }
    return bestScore >= 25 && best ? best.answer : "";
  }
  const registryEntities = liveEntities().map((e) => {
    const row = {
      name: e.name,
      role: e.role,
      on_wall: !!(e.counts && e.counts.total),
      href: e.href || "entities/",
      status: e.status || "",
      id: e.id,
      aliases: e.aliases || [],
      chip: e.chip || "",
      address: e.address || "",
      people: e.people || []
    };
    const ans = answerFromCast(row);
    if (ans) row.answer = ans;
    return row;
  });
  const playerEntities = (players.people || []).map((p) => {
    const row = {
      name: p.name,
      role: p.role,
      on_wall: true,
      href: "carolcorp/players/"
    };
    const ans = answerFromCast(row);
    if (ans) row.answer = ans;
    return row;
  });
  const seenEnt = new Set();
  const entities = [];
  for (const e of [...registryEntities, ...(assistantSpec.entities || []), ...playerEntities]) {
    const key = String(e.name || "").toLowerCase();
    if (!key || seenEnt.has(key)) continue;
    if (isOfflineEntity(e) || isOfflinePerson(e) || isOfflineHref(e.href)) continue;
    seenEnt.add(key);
    const row = { ...e };
    if (!row.answer) {
      const ans = answerFromCast(row);
      if (ans) row.answer = ans;
    }
    entities.push(row);
    seenEnt.add(key);
  }
  const peopleNamed = (assistantSpec.people || []).filter((p) => !isOfflinePerson(p)).map((p) => {
    const row = { ...p };
    const ans = answerFromCast({ name: p.name, aliases: p.aliases || [] });
    if (ans) row.answer = ans;
    return row;
  });
  const kb = {
    canonical: site.canonical,
    identity: assistantSpec.identity || legalTeam.identity || "Facts Matter AI",
    dock_title: assistantSpec.dock_title || "FACTS MATTER AI",
    dock_sub: assistantSpec.dock_sub || "Ask about these documents.",
    welcome: assistantSpec.welcome,
    live_label: assistantSpec.live_label || "LIVE",
    placeholder: assistantSpec.placeholder,
    disclaimer_short: assistantSpec.disclaimer_short,
    prompts: (assistantSpec.prompts || []).filter((row) => !isOfflinePrompt(row)),
    counts: {
      ...(assistantSpec.counts || {}),
      households: people.length,
      wall: Number((legalTeam.knowledge || {}).wall_count || 2127)
    },
    by_county: byCounty,
    filters: Object.fromEntries(
      Object.entries(assistantSpec.filters || {}).filter(
        ([k, v]) => !OFFLINE_IDS.has(k) && !isOfflineHref(v)
      )
    ),
    kind_plain: assistantSpec.kind_plain || {},
    enterprise: assistantSpec.enterprise || legalTeam.knowledge || {},
    entities,
    people_named: peopleNamed,
    cast: castSpec.cast || [],
    statutes: mergeStatutes(legalTeam.statutes || [], assistantSpec.statutes || []),
    fight_back: assistantSpec.fight_back || [],
    qwr: assistantSpec.qwr || {},
    clerks: assistantSpec.clerks || [],
    portals: mergePortals(legalTeam.portals || [], assistantSpec.portals || [], assistantSpec.clerks || []),
    never: assistantSpec.never || {},
    disclaimers: legalTeam.disclaimers || [],
    scripts: legalTeam.scripts || {},
    lawyer_questions: legalTeam.lawyer_questions || [],
    letter: legalTeam.letter || {},
    api: legalTeam.api || {},
    knowledge: legalTeam.knowledge || {},
    shelves,
    people
  };
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "assistant-kb.json"), JSON.stringify(sanitizePublicValue(kb)));
}

function pageHeader(kicker, title, lede) {
  return `<section class="hero">
    <p class="kicker">${esc(kicker)}</p>
    <h1>${esc(title)}</h1>
    <p class="lede">${esc(lede)}</p>
  </section>`;
}

function muteButtonHtml() {
  return `<button class="reel-mute" type="button" aria-label="Mute narration" aria-pressed="false">
        <svg class="reel-ic-on" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 9v6h4l5 5V4L8 9H4zm13.5 3c0-1.77-1-3.29-2.5-4.03v8.05c1.5-.74 2.5-2.26 2.5-4.02zM16 4.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>
        <svg class="reel-ic-off" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.5 12c0-1.77-1-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H4v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z"/></svg>
        <span class="reel-mute-label">Mute</span>
      </button>`;
}

function introHtml(id, root) {
  const spec = intros[id];
  if (!spec || !spec.audio) return "";
  const first = (spec.cues && spec.cues[0] && spec.cues[0].line) || "";
  return `<section class="intro" data-intro="${esc(id)}" aria-label="${esc(spec.kicker || "Narrator")}">
    <p class="reel-kicker">${esc(spec.kicker || "Narrator")}</p>
    <div class="intro-stage">
      <div class="reel-sprockets" aria-hidden="true"></div>
      <div class="intro-viewport">
        <p class="intro-line">${esc(first)}</p>
      </div>
      <div class="reel-sprockets" aria-hidden="true"></div>
    </div>
    <audio src="${esc(root)}${esc(spec.audio)}" preload="auto" playsinline></audio>
    <script type="application/json" class="intro-cues">${JSON.stringify(spec.cues || []).replace(/</g, "\\u003c")}</script>
  </section>`;
}

function reelHtml(id, root, opts = {}) {
  const spec = reels[id];
  if (!spec || !(spec.slides || []).length) return "";
  const narrated = Boolean(spec.audio);
  const slides = spec.slides
    .map((s, i) => {
      const dims = s.w && s.h ? ` width="${s.w}" height="${s.h}"` : "";
      const load = i === 0 ? ' fetchpriority="high"' : ' loading="lazy"';
      const hidden = i === 0 ? "" : ' aria-hidden="true"';
      return `<figure class="reel-slide${i === 0 ? " is-on" : ""}"${hidden}>
        <img src="${esc(root)}${esc(s.src)}" alt="${esc(s.alt || s.caption || "")}"${dims}${load} decoding="async">
        <figcaption>${esc(s.caption || "")}</figcaption>
      </figure>`;
    })
    .join("");
  const extra = narrated && !opts.sharedMute ? muteButtonHtml() : "";
  const audio = narrated
    ? `<audio src="${esc(root)}${esc(spec.audio)}" preload="auto" playsinline></audio>
    <script type="application/json" class="reel-cues">${JSON.stringify(spec.cues || []).replace(/</g, "\\u003c")}</script>`
    : "";
  const hold = opts.hold ? " is-held" : "";
  const wait = opts.hold ? " data-wait-intro" : "";
  return `<section class="reel${narrated ? " is-narrated" : ""}${hold}" data-reel="${narrated ? "narrated" : "loop"}"${wait} aria-label="${esc(spec.kicker || "Exhibit reel")}">
    <p class="reel-kicker">${esc(spec.kicker || "Exhibit reel")}</p>
    <div class="reel-projector">
      <div class="reel-sprockets" aria-hidden="true"></div>
      <div class="reel-viewport">${slides}</div>
      <div class="reel-sprockets" aria-hidden="true"></div>${extra ? `\n      ${extra}` : ""}
    </div>${audio ? `\n    ${audio}` : ""}
  </section>`;
}

function theaterHtml(introId, reelId, root) {
  const intro = introHtml(introId, root);
  const reel = reelHtml(reelId, root, { hold: Boolean(intro), sharedMute: Boolean(intro) });
  if (!intro && !reel) return "";
  if (!intro) return reel;
  return `<div class="theater">
    ${muteButtonHtml()}
    ${intro}
    ${reel}
  </div>`;
}

function redirectPage(file, root, title, dest, mapHashToH) {
  const js = mapHashToH
    ? `(function () {
  var id = (location.hash || "").replace(/^#/, "");
  var dest = ${JSON.stringify(dest)};
  if (id && id !== "find-your-name") {
    dest = dest.split("#")[0];
    dest += (dest.indexOf("?") >= 0 ? "&" : "?") + "h=" + encodeURIComponent(id) + "#find-your-name";
  }
  location.replace(dest);
})();`
    : `location.replace(${JSON.stringify(dest)});`;
  pages.push({
    file,
    html: layout({
      root,
      title,
      description: "Find Your Name now lives inside the CarolCorp section.",
      current: "carolcorp",
      extraHead: `<script>${js}</script>
  <noscript><meta http-equiv="refresh" content="0;url=${esc(dest)}"></noscript>
  <link rel="canonical" href="${esc(site.canonical)}carolcorp/#find-your-name">`,
      crumb: crumb(root, [{ href: "carolcorp/", label: "CarolCorp / Carol Ussery" }, { label: title }]),
      body: `${pageHeader("Moved", title, "Find Your Name now lives inside CarolCorp. The homeowner walks into the enterprise and finds their own name in the recorded paper.")}
      <p><a class="btn" href="${esc(dest)}">Open Find Your Name</a></p>`
    })
  });
}

const pages = [];

function add(file, root, title, current, crumbs, body, description, lead) {
  pages.push({
    file,
    html: layout({
      root,
      title,
      description,
      current,
      crumb: crumb(root, crumbs),
      body,
      lead: lead || ""
    })
  });
}

function watchTreeHtml(target) {
  const sources = (target && target.sources) || [];
  return sources
    .map((s, i) => {
      const last = i === sources.length - 1;
      const branch = last ? "└──" : "├──";
      const dot = s.dot || (s.kind === "alert" ? "red" : s.kind === "pending" ? "yellow" : "green");
      const pulse = s.pulse ? " is-pulse" : "";
      const kind = s.kind || "watch";
      const note = s.note ? ` — ${s.note}` : "";
      return `<li class="fm-watch-row is-${esc(kind)}" data-watch-src="${esc(s.id)}" data-watch-label="${esc(s.label)}">
        <span class="fm-watch-branch">${branch}</span>
        <span class="fm-watch-dot is-${esc(dot)}${pulse}" aria-hidden="true"></span>
        <span class="fm-watch-label">${esc(s.label)}</span>
        <span class="fm-watch-verb" data-watch-verb>${esc(s.verb)}${esc(note)}</span>
      </li>`;
    })
    .join("");
}

function watchFeedHtml(lines) {
  const items = (lines || []).slice(0, 6);
  if (!items.length) return "";
  return items
    .map((f) => {
      const kind = f.kind || "scan";
      return `<li class="fm-watch-line is-${esc(kind)}"><span class="fm-watch-ts">LIVE</span><span class="fm-watch-msg">${esc(f.text)}</span></li>`;
    })
    .join("");
}

function watchStockHtml(stock) {
  if (!stock || !stock.symbol) return "";
  const pct = Number(stock.pct_from_peak);
  const down = isFinite(pct) && pct < 0;
  const pctAbs = isFinite(pct) ? `${Math.abs(pct).toFixed(1)}%` : "";
  const peak = stock.peak != null ? ` · peak $${Number(stock.peak).toFixed(2)} ${stock.peak_label || ""}` : "";
  return `<p class="fm-watch-stock" data-watch-stock>
    <span class="fm-watch-sym">${esc(stock.symbol)}</span>
    <span class="fm-watch-px">$${Number(stock.last).toFixed(2)}</span>
    <span class="fm-watch-chg">${down ? "▼" : "▲"} ${esc(pctAbs)} FROM PEAK</span>
    <small>Last close ${esc(stock.as_of || "")}${esc(peak)}${stock.source ? ` · ${esc(stock.source)}` : ""}. Live quote when the exchange feed answers; otherwise last close.</small>
  </p>`;
}

function watchPanelHtml(id, root) {
  const combined = id === "all";
  const t = combined ? watchSpec.home || {} : (watchSpec.targets || {})[id];
  if (!t) return "";
  const title = combined ? "All five companies" : t.title || "What we're watching";
  const kicker = combined ? "Live updates" : watchSpec.kicker || "What we're watching";
  const sub = combined
    ? "CarolCorp / Carol Ussery · United Wholesale Mortgage / Cenlar · Rocket Mortgage · Black Mann & Graham · McCarthy Holthus"
    : t.subtitle || "";
  const name = combined ? "FIVE NAMED TARGETS" : t.monitor_name || title;
  let tree = "";
  let stock = "";
  let status = "";
  let chips = "";
  let feedLines = t.feed || [];
  if (combined) {
    const targets = ["carolcorp", "uwm", "rocket", "bmg", "mccarthy"]
      .map((k) => (watchSpec.targets || {})[k])
      .filter((x) => x && !isOfflineHref(x.href));
    chips = `<p class="fm-watch-chips">${targets
      .map(
        (x) =>
          `<a class="fm-watch-chip" href="${esc(root + (x.href || ""))}">${esc(x.monitor_name)}</a>`
      )
      .join("")}</p>`;
    const squad = {
      carolcorp: "CarolCorp / Carol Ussery HUNTER",
      uwm: "United Wholesale Mortgage / Cenlar INTELLIGENCE",
      rocket: "Rocket Mortgage RECRUITER",
      bmg: "Black Mann & Graham HUNTER",
      mccarthy: "McCarthy Holthus INTELLIGENCE"
    };
    feedLines = targets.flatMap((x) =>
      (x.feed || []).slice(0, 2).map((f) => ({
        ...f,
        text: `${squad[x.id] || x.monitor_name} ${f.text}`
      }))
    );
    tree = "";
  } else {
    tree = `<ul class="fm-watch-tree" data-watch-tree>${watchTreeHtml(t)}</ul>`;
    stock = watchStockHtml(t.stock);
    status = t.status_line ? `<p class="fm-watch-status" data-watch-status>${esc(t.status_line)}</p>` : "";
  }
  const fiveIds = ["carolcorp", "uwm", "rocket", "bmg", "mccarthy"].filter((k) => {
    const wt = (watchSpec.targets || {})[k];
    return wt && !isOfflineHref(wt.href);
  });
  const total = combined
    ? fiveIds.reduce((n, k) => n + ((((watchSpec.targets || {})[k] || {}).sources || []).length), 0)
    : t.total_sources || (t.sources || []).length;
  const changes = combined
    ? fiveIds.reduce((n, k) => n + Number(((watchSpec.targets || {})[k] || {}).changes_week || 0), 0)
    : Number(t.changes_week || 0);
  return `<section class="fm-watch${combined ? " is-home" : ""}" data-watch="${esc(id)}" aria-label="Live monitoring">
    <div class="fm-watch-scan" aria-hidden="true"></div>
    <div class="fm-watch-inner">
      <p class="fm-watch-kicker">${esc(kicker)}</p>
      <h2 class="fm-watch-title">${esc(title)}</h2>
      <p class="fm-watch-sub">${esc(sub)}</p>
      <p class="fm-watch-target">Watching: <strong>${esc(name)}</strong></p>
      ${chips}
      ${tree}
      ${stock}
      ${status}
      <p class="fm-watch-totals">Total sources: <span data-watch-total>${esc(String(total))}</span> | Last full scan: <span data-watch-last>Hunt pass</span> | Changes this week: <span data-watch-changes>${esc(String(changes))}</span></p>
      <p class="fm-watch-feed-label">Latest updates</p>
      <ol class="fm-watch-feed" data-watch-feed aria-live="polite">${watchFeedHtml(feedLines)}</ol>
      <p class="fm-watch-note">${esc(watchSpec.disclaimer || "Hunter watch of public-record sources. Not legal advice.")}</p>
    </div>
  </section>`;
}

function connectedEntitiesHtml(targetId, root) {
  const list = liveEntities().filter((e) => (e.targets || []).includes(targetId));
  if (!list.length) return "";
  const rows = list
    .map((e) => {
      const n = (e.counts && e.counts.total) || 0;
      const st = String(e.status || "")
        .toLowerCase()
        .replace(/\s+/g, "-");
      return `<li>
      <a href="${esc(entityHref(e, root))}">${esc(e.name)}</a>
      <span class="fm-cast-role">${esc(e.role)}</span>
      <span class="fm-cast-n">${n ? n + " on the wall" : "map / hunt"}</span>
      <span class="fm-cast-st is-${esc(st)}">${esc(e.status || "")}</span>
    </li>`;
    })
    .join("");
  return `<section class="fm-cast-panel" data-cast-panel="${esc(targetId)}" aria-label="Connected entities">
    <p class="fm-cast-kicker">Who's connected</p>
    <h2>People and companies in this chain</h2>
    <ul class="fm-cast-list">${rows}</ul>
    <p class="fm-cast-more"><a href="${esc(root)}entities/">Full cast — ${liveEntities().length} entities</a></p>
  </section>`;
}

function entityTickerHtml(root) {
  const ents = liveEntities();
  const n = ents.length;
  const inst = Number(entitiesSpec.county_instruments || 1727).toLocaleString("en-US");
  const clerks = (entitiesSpec.clerks_watching || []).length || 5;
  const stats = `${n} ENTITIES CONNECTED — ${inst} INSTRUMENTS — ${clerks} COUNTY CLERKS — EXPOSED`;
  const names = ents
    .map((e) => `<a href="${esc(entityHref(e, root))}">${esc(e.chip || e.name)}</a>`)
    .join("<span class=\"fm-cast-dot\"> · </span>");
  return `<section class="fm-cast-ticker" data-cast-ticker aria-label="Entity ticker">
    <p class="fm-cast-stats">${esc(stats)}</p>
    <div class="fm-cast-marquee"><div class="fm-cast-track">${names}<span class="fm-cast-dot"> · </span>${names}</div></div>
  </section>`;
}

function entitiesPageHtml(root) {
  const groups = entitiesSpec.groups || [];
  const blocks = groups
    .map((g) => {
      const cards = liveEntities()
        .filter((e) => e.group === g.id)
        .map((e) => {
          const n = (e.counts && e.counts.total) || 0;
          const people = (e.people || [])
            .map((p) => `<a class="chip fm-person-chip" href="${esc(root)}carolcorp/players/">${esc(p)}</a>`)
            .join("");
          return `<article class="fm-ent-card" id="${esc(e.id)}" data-status="${esc(e.status || "")}">
      <p class="fm-ent-st">${esc(e.status || "")}</p>
      <h2><a href="${esc(entityHref(e, root))}">${esc(e.name)}</a></h2>
      <p class="fm-ent-role">${esc(e.role)}</p>
      ${e.address ? `<p class="fm-ent-addr">${esc(e.address)}</p>` : ""}
      ${people ? `<p class="fm-ent-people">${people}</p>` : ""}
      <p class="fm-ent-n">${n ? n + " packed documents on the wall" : "0 packed faces — named on the map / Hunt list"}</p>
      <p class="fm-ent-links"><a href="${esc(entityHref(e, root))}">Open filtered evidence</a>${e.href ? ` · <a href="${esc(root + e.href)}">Door</a>` : ""}</p>
      ${e.note ? `<p class="fm-ent-note">${esc(e.note)}</p>` : ""}
    </article>`;
        })
        .join("");
      if (!cards) return "";
      return `<h2 class="fm-ent-group-title">${esc(g.title)}</h2>
    <div class="fm-ent-grid">${cards}</div>`;
    })
    .filter(Boolean)
    .join("");
  const n = liveEntities().length;
  const inst = Number(entitiesSpec.county_instruments || 1727).toLocaleString("en-US");
  const clerks = (entitiesSpec.clerks_watching || []).length || 5;
  return `${pageHeader("WHO'S INVOLVED", "The cast", entitiesSpec.lede || "")}
  <p class="fm-cast-stats" style="text-align:left;padding:0 0 1rem">${esc(`${n} ENTITIES CONNECTED — ${inst} INSTRUMENTS — ${clerks} COUNTY CLERKS — EXPOSED`)}</p>
  ${blocks}
  <p class="empty">${esc(entitiesSpec.note || "")}</p>`;
}

function writeEntitiesData() {
  const spec = JSON.parse(JSON.stringify(entitiesSpec));
  spec.entities = (spec.entities || []).filter((e) => !isOfflineEntity(e));
  spec.groups = (spec.groups || []).filter((g) => spec.entities.some((e) => e.group === g.id));
  spec.entity_count = spec.entities.length;
  spec.packed_at = new Date().toISOString();
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "entities.json"), JSON.stringify(sanitizePublicValue(spec)));
}

function writeWatchData() {
  const spec = JSON.parse(JSON.stringify(watchSpec));
  if (spec.targets) {
    for (const id of Object.keys(spec.targets)) {
      const t = spec.targets[id];
      if (t && (t.offline || OFFLINE_IDS.has(id) || isOfflineHref(t.href))) delete spec.targets[id];
    }
  }
  let hunt = {};
  try {
    hunt = sanitizePublicValue(readJson("content/colony/hunt-state.json"));
  } catch {
    hunt = {};
  }
  let feed = { items: [] };
  try {
    feed = sanitizePublicValue(readJson("content/intelligence/feed.json"));
  } catch {
    feed = { items: [] };
  }
  const streetOf = (address) => String(address || "").split(",")[0].trim();
  spec.hunt = {
    updated: hunt.updated || spec.updated,
    last: hunt.last || {},
    hashes: hunt.hashes || {}
  };
  spec.intel = (feed.items || []).slice(0, 40).map((it) => ({
    at: it.at || "",
    title: it.title || "",
    query: it.query || "",
    kind: it.kind || "",
    source: it.source || ""
  }));
  spec.households = (homeownerList.people || []).map((p) => ({
    name: (p.names || [])[0] || p.id,
    street: streetOf(p.address),
    city: p.city || "",
    county: p.county || ""
  }));
  spec.players = (players.people || []).map((p) => p.name).filter(Boolean);
  spec.packed_at = new Date().toISOString();
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "watch.json"), JSON.stringify(sanitizePublicValue(spec)));
}

function barBlocks(pct) {
  const n = Math.max(0, Math.min(10, Math.round(Number(pct) / 10)));
  return `${"█".repeat(n)}${"░".repeat(10 - n)}`;
}

function householdCounties() {
  const counts = {};
  for (const p of homeownerList.people || []) {
    const raw = String(p.county || "unknown");
    const c = /^Dallas/i.test(raw) ? "Dallas" : /Denton/i.test(raw) ? "Denton" : raw;
    counts[c] = (counts[c] || 0) + 1;
  }
  return counts;
}

function week1Progress() {
  const rec = colonyPublic.recruiter || {};
  const hh = colonyPublic.households || {};
  const queued = Number(rec.household_queued || hh.total || (homeownerList.people || []).length || 35);
  const sent = Number(rec.household_sent || 0);
  const identified = Number(hh.total || queued || 35);
  const letters = (hh.mail_ids || []).length || Number(hh.needs_mail || 0);
  const pct = Math.round(
    (identified >= queued ? 40 : (identified / Math.max(1, queued)) * 40) +
      20 +
      (letters >= queued ? 20 : (letters / Math.max(1, queued)) * 20) +
      (queued ? (sent / queued) * 20 : 0)
  );
  return { pct, sent, queued, identified, letters, armed: !!rec.send_armed };
}

function calendarWeek(startIso, weekMs) {
  const start = Date.parse(startIso || "") || 0;
  const ms = weekMs || 7 * 24 * 3600 * 1000;
  if (!start) return 1;
  return Math.min(7, Math.floor(Math.max(0, Date.now() - start) / ms) + 1);
}

function siteHref(href, root) {
  if (!href) return "";
  if (/^https?:/i.test(href)) return href;
  return `${root}${String(href).replace(/^\//, "")}`;
}

let _survBeats = null;
function survivalHeartbeats() {
  if (_survBeats) return _survBeats;
  let hunt = {};
  try {
    hunt = readJson("content/colony/hunt-state.json");
  } catch {
    hunt = {};
  }
  const intelAt = ((intelFeed.items || [])[0] || {}).at || hunt.updated || "";
  const snap =
    (colonyPublic.colony && colonyPublic.colony.snapshot_week && colonyPublic.colony.snapshot_week.at) || "";
  const packed = new Date().toISOString();
  const rec = colonyPublic.recruiter || {};
  const hunter = colonyPublic.hunter || {};
  const guard = colonyPublic.guard || {};
  const size = colonyPublic.colony || {};
  const homes = (homeownerList.people || []).length || 35;
  _survBeats = {
    hunter: {
      heartbeat: hunt.updated || hunter.last_scan || colonyPublic.updated || packed,
      verb: "scanning",
      note: `scanning · contactable ${hunter.contactable_leads || 0}`
    },
    recruiter: {
      heartbeat: colonyPublic.updated || packed,
      verb: rec.send_armed ? "SENDING" : "HOLD",
      note: rec.send_armed
        ? `ARMED and SENDING · ${rec.sms_sent || 0} texts · ${rec.household_sent || 0} of ${rec.household_queued || homes} contacted`
        : `mailbox STANDBY · sent ${rec.household_sent || 0} of ${rec.household_queued || homes}`
    },
    builder: {
      heartbeat: snap || colonyPublic.updated || packed,
      verb: "verifying",
      note: `${Number(size.documents || 2127).toLocaleString("en-US")} on the wall`
    },
    guard: {
      heartbeat: colonyPublic.updated || packed,
      verb: "defending",
      note: `defending ${Number(size.documents || 2127).toLocaleString("en-US")} · challenges ${guard.challenges || 0}`
    },
    legal: {
      heartbeat: packed,
      verb: "drafting",
      note: `on-site engine · ${homes} Fight Back maps`
    },
    intel: {
      heartbeat: intelAt || hunt.updated || packed,
      verb: "monitoring",
      note: `${(opsConfig.monitors || []).length} sources on the watch list`
    }
  };
  return _survBeats;
}

function escalationHtml(root) {
  const spec = escalationSpec;
  const weeks = spec.weeks || [];
  if (!weeks.length) return "";
  const prog = week1Progress();
  const current = calendarWeek(spec.week_start, spec.week_ms);
  const cards = weeks
    .map((w) => {
      const n = Number(w.week) || 0;
      let mode = "queued";
      if (n === current) mode = "current";
      else if (n < current) mode = n === 1 && prog.sent === 0 ? "open" : "queued";
      else if (n >= 7) mode = "pending";
      const pct = n === 1 ? prog.pct : 0;
      const state =
        mode === "current"
          ? "IN PROGRESS"
          : mode === "done"
            ? "COMPLETE"
            : mode === "open"
              ? "STILL OPEN"
              : n >= 7
                ? "PENDING"
                : "QUEUED";
      const fill = `${barBlocks(pct)} ${state}`;
      const expanded = mode === "current" ? "true" : "false";
      const mark = mode === "done" ? "✓" : mode === "current" ? "▶" : "·";
      const targets = (w.targets || [])
        .map((t) => {
          const href = siteHref(t.href, root);
          const ext = t.external || /^https?:/i.test(t.href || "");
          if (!href) return `<li>${esc(t.name)}</li>`;
          const extra = ext ? ` target="_blank" rel="noopener"` : "";
          return `<li><a href="${esc(href)}"${extra}>${esc(t.name)}</a></li>`;
        })
        .join("");
      const channels = (w.channels || [])
        .map((c) => `<li>${esc(c.name)} <span class="fm-esc-ch">— ${esc(c.state || "")}</span></li>`)
        .join("");
      const caption =
        n === 1
          ? `${prog.queued} identified · ${prog.sent} of ${prog.queued} reached · ${prog.armed ? "MAILBOX ARMED and SENDING" : "mailbox STANDBY"}`
          : n >= 7
            ? "PENDING"
            : "QUEUED";
      return `<article class="fm-esc-week is-${esc(mode)}" data-week="${esc(String(n))}" aria-expanded="${expanded}">
      <button type="button" class="fm-esc-head" data-esc-toggle aria-expanded="${expanded}">
        <span class="fm-esc-mark" data-esc-mark>${mark}</span>
        <span class="fm-esc-label">${esc(w.label)}</span>
        <span class="fm-esc-state" data-esc-state>${esc(state)}</span>
      </button>
      <p class="fm-esc-blurb">${esc(w.blurb || "")}</p>
      <div class="fm-esc-progress">
        <div class="fm-esc-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${esc(String(pct))}"><i data-esc-bar-i style="width:${esc(String(pct))}%"></i></div>
        <p class="fm-esc-fill" data-esc-fill>${esc(fill)}</p>
        <p class="fm-esc-caption" data-esc-caption>${esc(caption)}</p>
      </div>
      <div class="fm-esc-detail">
        ${w.current ? `<p class="fm-esc-current">${esc(w.current)}</p>` : ""}
        <p class="fm-esc-k">TARGETS</p>
        <ul>${targets}</ul>
        <p class="fm-esc-k">CHANNELS</p>
        <ul>${channels}</ul>
      </div>
    </article>`;
    })
    .join("");
  return `<section class="fm-esc" data-escalation aria-label="Operation timeline">
    <div class="fm-esc-inner">
      <p class="fm-esc-kicker">${esc(spec.kicker || "Timeline")}</p>
      <h2 class="fm-esc-title">${esc(spec.title || "What Happened")}</h2>
      <p class="fm-esc-sub">${esc(spec.subtitle || "")}</p>
      <div class="fm-esc-countbox">
        <p class="fm-esc-next" data-esc-next>Next week begins in</p>
        <p class="fm-esc-clock" data-esc-clock>— — —</p>
        <p class="fm-esc-now" data-esc-now></p>
      </div>
      <div class="fm-esc-track">${cards}</div>
      <p class="fm-esc-foot">${esc(spec.footer || "")}</p>
      <p class="fm-esc-note">${esc(spec.disclaimer || "")}</p>
    </div>
  </section>`;
}

function survivalHtml(_root) {
  const spec = survivalSpec;
  if (!(spec.agents || []).length) return "";
  const beats = survivalHeartbeats();
  const rows = (spec.agents || [])
    .map((a) => {
      const b = beats[a.id] || {};
      const verb = b.verb || a.verb || "working";
      const hold = a.id === "recruiter" && verb === "HOLD" ? " is-hold" : "";
      return `<li data-surv-agent="${esc(a.id)}"${hold ? ` class="${hold.trim()}"` : ""}>
      <span class="fm-surv-dot is-pulse" aria-hidden="true"></span>
      <span class="fm-surv-name">${esc(a.name)}</span>
      <span class="fm-surv-live" data-surv-live>${esc(a.status || "ALIVE")}</span>
      <span class="fm-surv-verb" data-surv-verb>${esc(verb)}</span>
      <span class="fm-surv-beat">last heartbeat: <time data-surv-beat datetime="${esc(b.heartbeat || "")}">…</time></span>
      <p class="fm-surv-note" data-surv-note>${esc(b.note || "")}</p>
      <p class="fm-surv-log" data-surv-log></p>
    </li>`;
    })
    .join("");
  return `<section class="fm-surv" data-survival aria-label="Colony survival protocol">
    <div class="fm-surv-inner">
      <p class="fm-surv-kicker">${esc(spec.kicker || "AI team")}</p>
      <h2 class="fm-surv-title">${esc(spec.title || "How the AI works")}</h2>
      <p class="fm-surv-lede">${esc(spec.lede || "")}</p>
      <ul class="fm-surv-agents">${rows}</ul>
      <p class="fm-surv-foot">${esc(spec.footer || "")}</p>
      <p class="fm-surv-disc">${esc(spec.disclaimer || "")}</p>
    </div>
  </section>`;
}

function moneyUsd(n) {
  const x = Number(n);
  return (isFinite(x) ? x : 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function incentiveOverlay() {
  const spec = incentiveSpec;
  const unlocks = spec.unlocks || { carolcorp_settled: false, uwm_settled: false, all_settled: false };
  const balance = Number(budgetPublic.balance) || 0;
  const gifts = Number(budgetPublic.donations_total) || 0;
  const spent = Number(budgetPublic.spent_today) || 0;
  const planned = Number(spec.planned_burn_usd) || 0.12;
  const target = Number(spec.runway_target_usd) || 50;
  const runway = planned > 0 ? Math.floor(balance / planned) : null;
  let current = "survival";
  if (unlocks.all_settled) current = "sustain";
  else if (unlocks.uwm_settled) current = "expansion";
  else if (unlocks.carolcorp_settled) current = "growth";
  const pct = unlocks.carolcorp_settled
    ? 100
    : Math.min(100, Math.round((gifts / Math.max(1, target)) * 100));
  return {
    balance,
    donations_total: gifts,
    spent_today: spent,
    planned_burn_usd: planned,
    runway_target_usd: target,
    runway_days: runway,
    paypal_business: !!budgetPublic.paypal_business,
    as_of: budgetPublic.as_of || "",
    source: budgetPublic.source || "operator desk",
    unlocks,
    current,
    pct,
    packed_at: new Date().toISOString()
  };
}

function incentiveHtml(root) {
  const spec = incentiveSpec;
  const levels = spec.levels || [];
  if (!levels.length) return "";
  const ov = incentiveOverlay();
  const cards = levels
    .map((lv) => {
      const current = lv.id === ov.current;
      const unlocked =
        lv.id === "survival" ||
        (lv.id === "growth" && ov.unlocks.carolcorp_settled) ||
        (lv.id === "expansion" && ov.unlocks.uwm_settled) ||
        (lv.id === "sustain" && ov.unlocks.all_settled);
      const mode = current ? "current" : unlocked ? "open" : "locked";
      const lock = current ? "CURRENT" : unlocked ? "UNLOCKED" : "LOCKED";
      const expanded = current ? "true" : "false";
      const items = (lv.items || []).map((it) => `<li>${esc(it)}</li>`).join("");
      return `<article class="fm-inc-level is-${esc(mode)}" data-inc-level="${esc(lv.id)}" aria-expanded="${expanded}">
      <button type="button" class="fm-inc-head" data-inc-toggle aria-expanded="${expanded}">
        <span>
          ${lv.if_label ? `<span class="fm-inc-if">${esc(lv.if_label)}</span>` : ""}
          <span class="fm-inc-mode-name">${esc(lv.mode)}</span>
        </span>
        <span class="fm-inc-lock">${esc(lock)}</span>
      </button>
      <p class="fm-inc-blurb">${esc(lv.blurb || "")}</p>
      <div class="fm-inc-detail"><ul>${items}</ul></div>
    </article>`;
    })
    .join("");
  const nextName =
    ov.current === "survival"
      ? "GROWTH MODE"
      : ov.current === "growth"
        ? "EXPANSION MODE"
        : ov.current === "expansion"
          ? "SELF-SUSTAINING"
          : "SELF-SUSTAINING";
  const cap = ov.unlocks.carolcorp_settled
    ? `${ov.pct}% — next unlock on the published ladder`
    : `${ov.pct}% of $${Number(ov.runway_target_usd).toFixed(0)} donation reserve. GROWTH MODE stays locked until a CarolCorp settlement is on the record.`;
  return `<section class="fm-inc" data-incentive aria-label="Colony incentive protocol">
    <div class="fm-inc-inner">
      <p class="fm-inc-kicker">${esc(spec.kicker || "Funding")}</p>
      <h2 class="fm-inc-title">${esc(spec.title || "What keeps this running")}</h2>
      <p class="fm-inc-lede">${esc(spec.lede || "")}</p>
      <div class="fm-inc-now">
        <p>CURRENT STATE: <strong class="fm-inc-mode" data-inc-mode>SURVIVAL MODE</strong></p>
        <p>Colony Budget: <strong data-inc-balance>${esc(moneyUsd(ov.balance))}</strong></p>
        <p>Daily Burn Rate: <strong data-inc-burn>${esc(moneyUsd(ov.planned_burn_usd))} planned · ${esc(moneyUsd(ov.spent_today))} spent</strong></p>
        <p>Runway: <strong data-inc-runway>${esc(String(ov.runway_days))} days at planned burn</strong></p>
      </div>
      <p class="fm-inc-note">${esc(spec.burn_note || "")}</p>
      <div class="fm-inc-progress">
        <p class="fm-inc-next">NEXT LEVEL: <span data-inc-next>${esc(nextName)}</span></p>
        <div class="fm-inc-bar" data-inc-bar role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${esc(String(ov.pct))}"><i data-inc-bar-i style="width:${esc(String(ov.pct))}%"></i></div>
        <p class="fm-inc-caption" data-inc-caption>${esc(cap)}</p>
      </div>
      <div class="fm-inc-ladder">${cards}</div>
      <p class="fm-inc-understand">${esc(spec.understand || "")}</p>
      <p class="fm-inc-feed-label">AGENT LOG — INCENTIVE</p>
      <ol class="fm-inc-feed" data-inc-feed aria-live="polite"></ol>
      <p class="fm-inc-foot">${esc(spec.footer || "")}</p>
      <p class="fm-inc-donate"><a href="${esc(root)}donate/">Keep the colony alive — donate</a></p>
      <p class="fm-inc-note">${esc(spec.disclaimer || "")}</p>
    </div>
  </section>`;
}

function writeIncentiveData() {
  const spec = JSON.parse(JSON.stringify(incentiveSpec));
  spec.overlay = incentiveOverlay();
  spec.packed_at = spec.overlay.packed_at;
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "incentive.json"), JSON.stringify(sanitizePublicValue(spec)));
}

function targetLeadHtml(id, root) {
  return `${watchPanelHtml(id, root)}
  ${escalationHtml(root)}
  ${survivalHtml(root)}
  ${incentiveHtml(root)}`;
}

function writeEscalationData() {
  const spec = JSON.parse(JSON.stringify(escalationSpec));
  const prog = week1Progress();
  spec.overlay = {
    sent: prog.sent,
    queued: prog.queued,
    identified: prog.identified,
    letters: prog.letters,
    armed: prog.armed,
    pct: prog.pct,
    counties: householdCounties(),
    packed_at: new Date().toISOString()
  };
  spec.packed_at = spec.overlay.packed_at;
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "escalation.json"), JSON.stringify(sanitizePublicValue(spec)));
}

function writeSurvivalData() {
  const spec = JSON.parse(JSON.stringify(survivalSpec));
  const beats = survivalHeartbeats();
  spec.agents = (spec.agents || []).map((a) => {
    const b = beats[a.id] || {};
    return {
      ...a,
      heartbeat: b.heartbeat || "",
      verb: b.verb || a.verb,
      note: b.note || "",
      status: a.status || "ALIVE"
    };
  });
  spec.packed_at = new Date().toISOString();
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "survival.json"), JSON.stringify(sanitizePublicValue(spec)));
}

function writeHeadlinesData() {
  const spec = JSON.parse(JSON.stringify(headlinesSpec));
  spec.packed_at = new Date().toISOString();
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "headlines.json"), JSON.stringify(sanitizePublicValue(spec)));
}

function writeHomeChainsData() {
  const spec = JSON.parse(JSON.stringify(homeChains));
  spec.packed_at = new Date().toISOString();
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "home-chains.json"), JSON.stringify(sanitizePublicValue(spec)));
}

function writeShellpointIndex() {
  const src = path.join(ROOT, "content/shellpoint-index.json");
  if (!fs.existsSync(src)) return;
  const dir = path.join(ROOT, "data");
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(src, path.join(dir, "shellpoint-index.json"));
}

function wallItemCount(w) {
  return (w.groups || []).reduce((n, g) => n + ((g.items || []).length), 0);
}

function homepageStats() {
  const documents = wallItemCount(wall) || 2127;
  const homeowners = (homeownerList.people || []).length || 35;
  const entities = liveEntities().length || 47;
  const clerks = (entitiesSpec.clerks_watching || []).length || 5;
  const instruments = Number(entitiesSpec.county_instruments || 1727);
  const corr = ((wall.groups || []).find((g) => g.id === "corrections") || {}).items || [];
  const corrections = corr.length || 40;
  const agencies = (investigators.agencies || []).length || 9;
  const agents = (survivalSpec.agents || []).length || 6;
  return { documents, homeowners, entities, clerks, instruments, corrections, agencies, agents };
}

function headlinesHtml() {
  const lines = headlinesSpec.lines || [];
  const first = lines[0] || "FACTS MATTER";
  const json = JSON.stringify(lines).replace(/</g, "\\u003c");
  const interval = Number(headlinesSpec.interval_ms) || 6500;
  return `<section class="fm-headlines" data-headlines data-interval="${esc(String(interval))}" aria-live="polite" aria-label="${esc(first)}">
    <p class="fm-headline" data-headline>${esc(first)}<span class="fm-headline-cursor" aria-hidden="true">█</span></p>
    <script type="application/json" id="headlines-json">${json}</script>
  </section>`;
}

function statsBarHtml() {
  const s = homepageStats();
  const fmt = (n) => Number(n).toLocaleString("en-US");
  const cells = [
    ["DOCUMENTS", fmt(s.documents)],
    ["HOMEOWNERS", fmt(s.homeowners)],
    ["ENTITIES", `${fmt(s.entities)}+`],
    ["COUNTIES", fmt(s.clerks)],
    ["INSTRUMENTS", fmt(s.instruments)],
    ["CORRECTIONS", fmt(s.corrections)],
    ["AGENCY PACKAGES", fmt(s.agencies)],
    ["AGENTS", fmt(s.agents)]
  ];
  return `<section class="fm-stats" aria-label="Packed counts">
    ${cells
      .map(
        ([label, value]) => `<p class="fm-stat"><span>${esc(label)}</span><strong>${esc(value)}</strong></p>`
      )
      .join("")}
  </section>`;
}

function capabilitiesHtml() {
  const beats = survivalHeartbeats();
  const rec = colonyPublic.recruiter || {};
  const intelN =
    Number((watchSpec.home || {}).total_sources) || (opsConfig.monitors || []).length || 47;
  const caps = [
    { id: "hunter", name: "HUNTER", cap: "SCANNING" },
    {
      id: "recruiter",
      name: "RECRUITER",
      cap: rec.send_armed ? "ARMED and SENDING (TEXT)" : "COMPOSING (EMAIL / TEXT / VOICE)"
    },
    { id: "builder", name: "BUILDER", cap: "VERIFYING" },
    { id: "guard", name: "GUARD DOG", cap: "DEFENDING" },
    { id: "legal", name: "LEGAL TEAM", cap: "DRAFTING" },
    { id: "intel", name: "INTELLIGENCE", cap: `MONITORING ${intelN} SOURCES` }
  ];
  const rows = caps
    .map((a) => {
      const b = beats[a.id] || {};
      const verb = b.verb || "working";
      const hold = a.id === "recruiter" && !rec.send_armed ? " is-hold" : "";
      return `<li data-surv-agent="${esc(a.id)}"${hold ? ` class="${hold.trim()}"` : ""}>
      <span class="fm-surv-dot is-pulse" aria-hidden="true"></span>
      <span class="fm-surv-name">${esc(a.name)}</span>
      <span class="fm-surv-cap">${esc(a.cap)}</span>
      <span class="fm-surv-live" data-surv-live>ALIVE</span>
      <span class="fm-surv-verb" data-surv-verb>${esc(verb)}</span>
      <span class="fm-surv-beat">last heartbeat: <time data-surv-beat datetime="${esc(b.heartbeat || "")}">…</time></span>
    </li>`;
    })
    .join("");
  return `<section class="fm-caps fm-surv" data-survival aria-label="AI colony capabilities">
    <div class="fm-surv-inner">
      <p class="fm-surv-kicker">AI team</p>
      <h2 class="fm-surv-title">What the AI is doing</h2>
      <ul class="fm-surv-agents fm-caps-list">${rows}</ul>
      <p class="fm-surv-disc">Heartbeats are packed timestamps from Hunt, wall snapshot, intel, and rebuild. Recruiter is ARMED and SENDING on TEXT. EMAIL and VOICE stay pending.</p>
    </div>
  </section>`;
}

function stockLine(stock, symbol) {
  if (!stock || stock.last == null) return "";
  const pct = Number(stock.pct_from_peak);
  if (!isFinite(pct)) return `${symbol} $${Number(stock.last).toFixed(2)}`;
  const dir = pct < 0 ? "▼" : "▲";
  const peak = stock.peak_label || "peak";
  return `${symbol} $${Number(stock.last).toFixed(2)} ${dir} ${Math.abs(pct).toFixed(1)}% from ${peak}`;
}

function targetDoorsHtml(root) {
  const s = homepageStats();
  const uwmListings = wallItemCount(uwmWall);
  const uwmShelves = (uwmWall.groups || []).length;
  const bmgFiles = (uwmWall.groups || [])
    .filter((g) => /bmg/i.test(g.id || ""))
    .reduce((n, g) => n + ((g.items || []).length), 0);
  const mhFiles = (uwmWall.groups || [])
    .filter((g) => /mccarthy/i.test(g.id || ""))
    .reduce((n, g) => n + ((g.items || []).length), 0);
  const uwmStock = stockLine(((watchSpec.targets || {}).uwm || {}).stock, "UWMC");
  const rktStock = stockLine(((watchSpec.targets || {}).rocket || {}).stock, "RKT");
  return `<section class="fm-doors" aria-label="Target doors">
    <p class="fm-doors-kicker">The companies and the named judge</p>
    <h2>Named companies and the named judge. Click a door.</h2>
    ${doorGrid(
      [
        {
          href: "carolcorp/",
          target: true,
          featured: true,
          title: "CarolCorp / Carol Ussery",
          summary: "Shell companies. Self-dealing assignments. 36 times she signed both sides.",
          badge: "AGENTS ACTIVE",
          status: "AGENTS ACTIVE",
          stats: [
            `${s.homeowners} families`,
            `${s.instruments.toLocaleString("en-US")} instruments`,
            `${s.clerks} county clerks`
          ],
          chain: doorChainRows("carolcorp", root)
        },
        {
          href: "uwm/",
          target: true,
          featured: true,
          title: "United Wholesale Mortgage / Cenlar",
          summary: "United Wholesale Mortgage, LLC / United Shore Financial Services, LLC / UWM Holdings Corporation (NYSE: UWMC) / formerly Shore Mortgage. Dead trusts. Ghost stamps.",
          badge: "AGENTS ACTIVE",
          status: "AGENTS ACTIVE",
          stats: [
            `${uwmShelves} shelves`,
            `${uwmListings.toLocaleString("en-US")} listings`,
            uwmStock
          ].filter(Boolean),
          chain: doorChainRows("uwm", root)
        },
        {
          href: "uwm/shellpoint/",
          target: true,
          featured: true,
          title: "Shellpoint / NewRez",
          summary: "NewRez LLC d/b/a Shellpoint Mortgage Servicing (NMLS 3013). Parent Rithm Capital Corp (NYSE: RITM). Dallas County Original Petition December 3, 2026 — 8 defendants. 39,918 dirty instruments. 93 Debt Doctor episodes.",
          badge: "AGENTS ACTIVE",
          status: "AGENTS ACTIVE",
          stats: [
            "8 defendants — Dec 3, 2026 petition",
            "39,918 dirty / 7,908 clean",
            "93 Debt Doctor episodes · $23.15M settled"
          ],
          chain: doorChainRows("shellpoint", root)
        },
        {
          href: "rocket/",
          target: true,
          title: "Rocket Mortgage",
          summary: "Securitization fraud. Escrow wash. Payment theft.",
          badge: "LOADING EVIDENCE",
          status: "LOADING EVIDENCE",
          stats: ["1 closing PDF on disk", "CFPB 10,100 (Rocket Mortgage, LLC)", rktStock].filter(Boolean)
        },
        {
          href: "uwm/bmg/",
          target: true,
          featured: true,
          title: "Black Mann & Graham",
          summary: "Closing counsel. Named trustee. Fee recipient. All on the same deal.",
          badge: "AGENTS DEPLOYING",
          status: "AGENTS DEPLOYING",
          stats: [
            "2,500+ families nationwide",
            `${bmgFiles.toLocaleString("en-US")} packed files on the BMG shelves`,
            "0 State Bar disciplinary actions — until now"
          ]
        },
        {
          href: "uwm/mccarthy-holthus/",
          target: true,
          featured: true,
          title: "McCARTHY HOLTHUS LLP",
          summary: "The foreclosure mill behind the machine.",
          badge: "AGENTS DEPLOYING",
          status: "AGENTS DEPLOYING",
          stats: [
            `${mhFiles.toLocaleString("en-US")} packed filings on the UWM shelf`,
            "$75,000 bankruptcy sanctions — In re Allen (2007)",
            "Obduskey v. McCarthy Holthus — SCOTUS",
            "10 states: TX CA CO NV NM OR WA AZ AR ID"
          ]
        }
      ].filter((d) => !isOfflineHref(d.href)),
      root
    )}
  </section>`;
}

function evidenceCarouselHtml(root) {
  const openBtn = (href) => {
    const full = publicFileHref(root, href);
    const kind = viewerKind(full);
    const viewer = kind ? ` data-viewer="${kind}"` : "";
    return `<a class="btn fm-ecarousel-open" href="${esc(full)}"${viewer}>OPEN</a>`;
  };
  const slides = [
    {
      entity: "CarolCorp",
      headline: "Carol Ussery Signed Both Sides of This Assignment",
      href: "files/carolcorp/assignments/Dallas-202400223442-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf",
      layout: "two",
      docs: [
        {
          src: "img/proof/carolcorp/01-assignment-face.jpg",
          alt: "Dallas 202400223442 Assignment of Deed of Trust — PMG LLC to PMG Fund 1"
        },
        {
          src: "img/proof/carolcorp/02-both-sides-sign.jpg",
          alt: "Carol Ussery signs as Managing Member of Private Mortgage Group, LLC on the same assignment"
        }
      ]
    },
    {
      entity: "United Wholesale Mortgage / Cenlar",
      headline: "Payment Routed to Dead Trust WW7",
      href: "files/uwm/ghost-stamps/Ghost-stamp-decode.pdf",
      layout: "one",
      docs: [
        {
          src: "img/carousel/02-uwm-ww7-ghost.jpg",
          alt: "Chase check with ghost endorsement stamp. Cenlar applied investor code WW7, a dead trust."
        }
      ]
    },
    {
      entity: "Black Mann & Graham",
      headline: "Same Firm Acting as Trustee AND Foreclosure Counsel",
      href: "files/uwm/bmg/5P_Dual_Role_Root_18pg.pdf",
      layout: "one",
      docs: [
        {
          src: "img/carousel/03-bmg-dual-role.jpg",
          alt: "BMG letterhead and Deed of Trust trustee line print the same address: 2905 Corporate Circle, Flower Mound."
        }
      ]
    },
    {
      entity: "McCarthy Holthus",
      headline: "$75,000 Bankruptcy Sanction",
      href: "files/uwm/mccarthy-holthus/InRe_Allen_06-60121_Doc116_2007-06-18_Sanctions_75000.pdf",
      layout: "one",
      docs: [
        {
          src: "img/carousel/04-mccarthy-allen.jpg",
          alt: "United States Bankruptcy Court memorandum opinion in In re Allen imposing $75,000 in sanctions."
        }
      ]
    },
    {
      entity: "United Wholesale Mortgage",
      headline: "Four Versions of the Same Note",
      href: "files/uwm/money/17_Four_Forged_Notes.pdf",
      layout: "four",
      docs: [
        {
          src: "img/carousel/05a-note-closing.jpg",
          alt: "Closing Documents Note signed August 26, 2021",
          cap: "Closing Note"
        },
        {
          src: "img/carousel/05b-note-copy1.jpg",
          alt: "Altered Copy #1 of the same note — 836-IUD81 batch code not on the original",
          cap: "Copy #1"
        },
        {
          src: "img/carousel/05c-note-copy2.jpg",
          alt: "Altered Copy #2 of the same note",
          cap: "Copy #2"
        },
        {
          src: "img/carousel/05d-note-copy3.jpg",
          alt: "Altered Copy #3 of the same note — 836-IMQ65 batch code not on the original",
          cap: "Copy #3"
        }
      ]
    }
  ];
  const cards = slides
    .map((s, i) => {
      const eager = i === 0;
      const docs = s.docs
        .map((d) => {
          const load = eager ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"';
          const img = `<img src="${esc(root)}${esc(d.src)}" alt="${esc(d.alt)}"${load} decoding="async">`;
          if (s.layout === "four") {
            return `<figure>${img}<figcaption>${esc(d.cap || "")}</figcaption></figure>`;
          }
          return img;
        })
        .join("");
      const layout = s.layout === "two" ? " is-two" : s.layout === "four" ? " is-four" : "";
      return `<article class="fm-ecarousel-slide${i === 0 ? " is-on" : ""}" data-slide="${i}"${i === 0 ? "" : ' aria-hidden="true"'}>
        <div class="fm-ecarousel-docs${layout}">${docs}</div>
        <div class="fm-ecarousel-overlay">
          <p class="fm-ecarousel-entity">${esc(s.entity)}</p>
          <h2>${esc(s.headline)}</h2>
          ${openBtn(s.href)}
        </div>
      </article>`;
    })
    .join("");
  const dots = slides
    .map(
      (s, i) =>
        `<button type="button" class="fm-ecarousel-dot${i === 0 ? " is-on" : ""}" data-ecarousel-dot aria-label="Show ${esc(s.headline)}"${i === 0 ? ' aria-current="true"' : ""}></button>`
    )
    .join("");
  return `<section class="fm-ecarousel" id="evidence" data-evidence-carousel tabindex="0" aria-roledescription="carousel" aria-label="The documents">
    <div class="fm-ecarousel-stage">${cards}</div>
    <div class="fm-ecarousel-nav">
      <div class="fm-ecarousel-dots">${dots}</div>
      <button type="button" class="fm-ecarousel-pause" data-ecarousel-pause aria-pressed="false">PAUSE</button>
    </div>
    <div class="fm-ecarousel-progress" aria-hidden="true"><span class="fm-ecarousel-bar" data-ecarousel-bar></span></div>
  </section>`;
}

function findNameHomeHtml(root) {
  return `<section class="fm-fyn-home is-lead" id="find-your-name" aria-label="Search your address or name">
    <p class="fm-fyn-kicker">Search</p>
    <h2>Search your address or name</h2>
    <form class="fm-fyn-form" action="${esc(root)}carolcorp/" method="get" data-fyn-home role="search">
      <label class="sr-only" for="home-find-q">Search your address or name</label>
      <input id="home-find-q" type="search" name="q" placeholder="Search your address or name" autocomplete="off">
      <button class="btn" type="submit">Search</button>
    </form>
    <p class="fm-fyn-links"><a href="${esc(root)}carolcorp/#find-your-name">Open Find Your Name</a> · <a href="${esc(root)}search/">Full archive search</a></p>
  </section>`;
}

function frontBadgeHtml() {
  return `<section class="badge fm-front-badge" aria-label="Public-record notice">
    <p>${esc(site.badge)}</p>
  </section>`;
}

function happenedHtml() {
  return `<section class="fm-happened" id="heres-what-happened" aria-label="Here's what happened">
    <p class="fm-happened-kicker">What Happened</p>
    <h2>What Happened</h2>
    <p>Companies involved in your mortgage transaction filed defective title documents. We found the public records that prove it. Search your address above to see if your property is affected.</p>
  </section>`;
}

function canDoHtml(root, fightHref) {
  const fight = fightHref || `${root}carolcorp/#fight-back`;
  return `<section class="fm-can-do" id="what-you-can-do" aria-label="What you can do">
    <p class="fm-can-do-kicker">What you can do</p>
    <h2>What You Can Do</h2>
    <p class="fm-can-do-links">
      <a class="btn" href="${esc(fight)}">Fight Back</a>
      <a class="btn ghost" href="${esc(root)}investigators/">Investigators</a>
      <a class="btn ghost" href="mailto:${esc(site.tips)}">${esc(site.tips)}</a>
    </p>
  </section>`;
}

// Home
pages.push({
  file: "index.html",
  html: layout({
    root: "./",
    title: "War room",
    current: "home",
    body: `${evidenceCarouselHtml("./")}
    ${findNameHomeHtml("./")}
    ${frontBadgeHtml()}
    ${headlinesHtml()}
    ${happenedHtml()}
    ${statsBarHtml()}
    ${targetDoorsHtml("./")}
    ${canDoHtml("./")}
    ${tickerHtml()}
    ${capabilitiesHtml()}
    ${escalationHtml("./")}
    ${watchPanelHtml("all", "./")}`
  })
});

add(
  "entities/index.html",
  "../",
  "Who's involved",
  "entities",
  [{ label: "Who's involved" }],
  entitiesPageHtml("../"),
  "Every entity and person connected to the recorded chain."
);

add(
  "carolcorp/index.html",
  "../",
  "CarolCorp / Carol Ussery",
  "carolcorp",
  [{ label: "CarolCorp / Carol Ussery" }],
  `${pressureBannerHtml()}
  ${agencyFilingsHtml("../")}
  ${carolcorpAttorneyHtml("../")}
  ${forensicHtml()}
  ${scrapeFeedHtml("carolcorp")}
  ${targetIdentityHtml("carolcorp", "The recorded paper is on this page. Carol L. Ussery signs both sides. Open any document.")}
  ${killShotsHtml("carolcorp", "../")}
  <div class="fm-target-tabs fm-target-stack">
    <div class="fm-tab-panel is-evidence" id="panel-evidence">
      ${proofHtml("../")}
      <p class="section-jump"><a href="#agency-filings">Agency filings</a> · <a href="#carol-attorney">Carol's attorney</a> · <a href="#forensic-notary">Notary scan</a> · <a href="#proof">The documents</a> · <a href="#evidence-wall">99 court exhibits</a> · <a href="#find-your-name">Find your property</a> · <a href="#what-you-can-do">What you can do</a> · ${(scamWalk.steps || []).length && fs.existsSync(path.join(ROOT, "js/walk.js")) ? `<a href="#scam-walk">How the scam works</a> · ` : ""}<a href="../entities/">Who's involved</a> · <a href="scheme/">Enterprise map</a> · <a href="#fight-back">How to fight back</a> · <a href="#watch">We're watching</a></p>
      <section id="evidence-wall">
        <h2 class="wall-heading">Evidence wall</h2>
        <p class="lede-inline">99 court exhibits first. Then the self-deals, the county index, and every other shelf. Open a file to read it on this page.</p>
        <p class="empty">${esc(site.disclaimer_wall)}</p>
        ${wallHtml("../")}
      </section>
      ${findPropertySectionHtml("../")}
      ${canDoHtml("../", "#fight-back")}
      ${scamWalkHtml("../")}
      ${theaterHtml("carolcorp", "carolcorp", "../")}
      ${fightBackHtml("../")}
    </div>
    <div class="fm-tab-panel is-watch" id="watch">
      ${watchPanelHtml("carolcorp", "../")}
      ${connectedEntitiesHtml("carolcorp", "../")}
      ${targetAgentsHtml("../")}
      ${tickerHtml()}
    </div>
  </div>`,
  "CarolCorp evidence wall, Find Your Name, and How to Fight Back."
);

add(
  "carolcorp/scheme/index.html",
  "../../",
  "Scheme map",
  "carolcorp",
  [{ href: "carolcorp/", label: "CarolCorp / Carol Ussery" }, { label: "Scheme map" }],
  `${pageHeader("CarolCorp / Carol Ussery", "Scheme map", "Visual pipeline of the recorded assignment mill.")}
  ${schemeSvg("../../")}
  ${placeholderFolder("../../", "carolcorp/scheme/", "Scheme documents")}`,
  "CarolCorp scheme map."
);

add(
  "carolcorp/players/index.html",
  "../../",
  "Players",
  "carolcorp",
  [{ href: "carolcorp/", label: "CarolCorp / Carol Ussery" }, { label: "Players" }],
  `${pageHeader("CarolCorp / Carol Ussery", "Players", players.note)}
  <div class="table-wrap"><table>
    <thead><tr><th>Name</th><th>Role</th></tr></thead>
    <tbody>${players.people
      .map((p) => {
        const needle = String(p.name || "").toLowerCase();
        const ent = liveEntities().find(
          (e) =>
            String(e.name || "").toLowerCase() === needle ||
            (e.aliases || []).some((a) => needle.includes(String(a).toLowerCase()))
        );
        const name = ent
          ? `<a class="fm-ent-link" href="${esc(entityHref(ent, "../../"))}">${esc(p.name)}</a>`
          : esc(p.name);
        return `<tr><td>${name}</td><td>${esc(p.role)}</td></tr>`;
      })
      .join("")}</tbody>
  </table></div>
  ${placeholderFolder("../../", "carolcorp/players/", "Player documents")}`,
  "Named players in the CarolCorp enterprise."
);

const assignRows = assignments.items.map((a, i) => {
  const live = docsFor("carolcorp/assignments/").find(
    (d) => d.filename.includes(a.number) || d.filename.includes(a.number.replace(/-/g, ""))
  );
  return {
    n: String(i + 1).padStart(2, "0"),
    county: a.county,
    number: a.number,
    label: `${a.county} instrument ${a.number}`,
    href: live ? live.href : null,
    status: live ? null : "PDF forthcoming",
    filename: live ? live.filename : `SELFDEALING_${a.county}_${a.number}_PMG.pdf`
  };
});

add(
  "carolcorp/assignments/index.html",
  "../../",
  "Defective assignments",
  "carolcorp",
  [{ href: "carolcorp/", label: "CarolCorp / Carol Ussery" }, { label: "Assignments" }],
  `${pageHeader("CarolCorp / Carol Ussery", "Defective assignments", assignments.note)}
  <div class="table-wrap"><table>
    <thead><tr><th>#</th><th>County</th><th>Instrument</th><th>File</th></tr></thead>
    <tbody>${assignRows
      .map(
        (r) => `<tr>
        <td>${esc(r.n)}</td>
        <td>${esc(r.county)}</td>
        <td>${esc(r.number)}</td>
        <td>${
          r.href
            ? fileTextLink(publicFileHref("../../", r.href), r.label)
            : `<span class="status">PDF forthcoming</span>`
        }</td>
      </tr>`
      )
      .join("")}</tbody>
  </table></div>
  <p class="note">Thirty-six PMG LLC → PMG Fund 1 self-deals (Dallas 33, Denton 3). Name-swap, double-sale, and triple-stack examples have their own doors. Folder: files/carolcorp/assignments/.</p>`,
  "36 defective assignments, Dallas and Denton."
);

add(
  "carolcorp/icm/index.html",
  "../../",
  "CarolCorp / ICM / FBLIC",
  "carolcorp",
  [{ href: "carolcorp/", label: "CarolCorp / Carol Ussery" }, { label: "ICM chain" }],
  `${pageHeader("CarolCorp / Carol Ussery", "CarolCorp to ICM to FBLIC", "Seven recorded assignments on three properties: Church Road, Griffin Parc, Creeks Willow Bend.")}
  ${placeholderFolder("../../", "carolcorp/icm/", "ICM chain PDFs")}`,
  "CarolCorp to ICM and ICM to FBLIC assignments."
);
add(
  "carolcorp/fblic-releases/index.html",
  "../../",
  "FBLIC releases",
  "carolcorp",
  [{ href: "carolcorp/", label: "CarolCorp / Carol Ussery" }, { label: "FBLIC releases" }],
  `${pageHeader("CarolCorp / Carol Ussery", "FBLIC releases", "Family Benefit Life Insurance Company releases on the Dallas, Collin, and Denton unique index.")}
  ${placeholderFolder("../../", "carolcorp/fblic-releases/", "FBLIC release PDFs")}`,
  "FBLIC releases."
);
add(
  "carolcorp/hoinvest400/index.html",
  "../../",
  "HOInvest400",
  "carolcorp",
  [{ href: "carolcorp/", label: "CarolCorp / Carol Ussery" }, { label: "HOInvest400" }],
  `${pageHeader("CarolCorp / Carol Ussery", "HOInvest400 transfers", "FBLIC to HOInvest400 LLC on the Dallas index.")}
  ${placeholderFolder("../../", "carolcorp/hoinvest400/", "HOInvest400 PDFs")}`,
  "HOInvest400 transfers."
);
add(
  "carolcorp/sos/index.html",
  "../../",
  "SOS filings",
  "carolcorp",
  [{ href: "carolcorp/", label: "CarolCorp / Carol Ussery" }, { label: "SOS filings" }],
  `${pageHeader("CarolCorp / Carol Ussery", "Texas Secretary of State filings", "Entity records for CarolCorp, Inc., Private Mortgage Group, LLC, PMG Fund I, LLC, PMG Fund Manager LLC, August REI, and HOInvest400. Those SOS PDFs are not in SYKES_ARSENAL_BACKUP.")}
  <p class="prose"><a href="https://www.sos.state.tx.us/corp/sosda/index.shtml">Texas SOSDirect</a></p>
  ${placeholderFolder("../../", "carolcorp/sos/", "SOS PDFs")}`,
  "Texas SOS filings for CarolCorp entities."
);

add(
  "carolcorp/sec-form-d/index.html",
  "../../",
  "SEC Form D",
  "carolcorp",
  [{ href: "carolcorp/", label: "CarolCorp / Carol Ussery" }, { label: "SEC Form D" }],
  `${pageHeader("CarolCorp / Carol Ussery", "SEC Form D discrepancy", "PMG FUND I, LLC, CIK 0001974172, EIN 92-2649997, SEC file 021-481155. Form D filed May 8, 2023 and Form D/A filed April 8, 2024 both claim Rule 506(b), a $30,000,000 offering, $0 sold, first sale yet to occur, and 0 investors. Recorded assignments into that fund document millions of dollars of paper.")}
  <p class="prose"><a href="https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&amp;CIK=0001974172">EDGAR — PMG Fund I, LLC</a></p>
  ${placeholderFolder("../../", "carolcorp/sec/", "SEC PDFs")}`,
  "PMG Fund I SEC Form D discrepancy."
);

function hrefForNumber(number) {
  const live = (documents.docs || []).find((d) => d.filename.includes(number) || d.path.includes(number));
  return live ? live.href : null;
}

function patternPage(slug, spec, folder) {
  const groups = (spec.groups || [])
    .map((g) => {
      const rows = g.items
        .map((it) => {
          const href = hrefForNumber(it.number);
          const file = href
            ? fileTextLink(publicFileHref("../../", href), publicLabel(it.label, { evidence: true, number: it.number }))
            : `<span class="status">PDF forthcoming</span>`;
          return `<tr><td>${esc(it.number)}</td><td>${file}</td></tr>`;
        })
        .join("");
      return `<section class="panel"><h2>${esc(g.name)}</h2><p class="prose">${esc(g.note)}</p>
      <div class="table-wrap"><table><thead><tr><th>Instrument</th><th>File</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
    })
    .join("");
  add(
    `carolcorp/${slug}/index.html`,
    "../../",
    spec.title,
    "carolcorp",
    [{ href: "carolcorp/", label: "CarolCorp / Carol Ussery" }, { label: spec.title }],
    `${pageHeader("CarolCorp / Carol Ussery", spec.title, spec.lede)}
    ${groups}
    ${placeholderFolder("../../", folder, "Evidence files")}`,
    spec.title
  );
}

patternPage("double-selling", patterns["double-selling"], "carolcorp/double-selling/");
patternPage("triple-stacking", patterns["triple-stacking"], "carolcorp/triple-stacking/");
patternPage("name-swapping", patterns["name-swapping"], "carolcorp/name-swapping/");

add(
  "carolcorp/sn-self-dealing/index.html",
  "../../",
  "SN self-dealing",
  "carolcorp",
  [{ href: "carolcorp/", label: "CarolCorp / Carol Ussery" }, { label: "SN self-dealing" }],
  `${pageHeader("CarolCorp / Carol Ussery", "SN Servicing self-dealing", "Recorded assignments where SN Servicing appears on both sides of the transfer.")}
  ${placeholderFolder("../../", "carolcorp/sn-self-dealing/", "SN self-dealing PDFs")}`,
  "SN Servicing self-dealing assignments."
);
add(
  "carolcorp/notary/index.html",
  "../../",
  "Notary defects",
  "carolcorp",
  [{ href: "carolcorp/", label: "CarolCorp / Carol Ussery" }, { label: "Notary defects" }],
  `${pageHeader("CarolCorp / Carol Ussery", "Notary defects", "Wrong-county acknowledgments and blank notary blocks that the clerk still recorded.")}
  ${placeholderFolder("../../", "carolcorp/notary/", "Notary PDFs")}`,
  "Notary defects on CarolCorp paper."
);
add(
  "carolcorp/corrections/index.html",
  "../../",
  "Correction agreements",
  "carolcorp",
  [{ href: "carolcorp/", label: "CarolCorp / Carol Ussery" }, { label: "Correction agreements" }],
  `${pageHeader("CarolCorp / Carol Ussery", "Correction agreements", "HSTX, CarolCorp, and PMG correction affidavits on the recorded chain.")}
  ${placeholderFolder("../../", "carolcorp/corrections/", "Correction PDFs")}`,
  "Correction agreements on the CarolCorp chain."
);

add(
  "uwm/index.html",
  "../",
  "United Wholesale Mortgage / Cenlar",
  "uwm",
  [{ label: "United Wholesale Mortgage / Cenlar" }],
  `${scrapeFeedHtml("uwm")}
  ${targetIdentityHtml("uwm", "Public-record exhibits on the first-lien file at Dallas County property, the Dallas County case, and the nationwide pattern. Court cover sheets are off these public files.")}
  <p class="lede-inline"><a href="cenlar-fsb/">Cenlar FSB (Federal Savings Bank)</a> is the sub-servicer on this file. They process the payments from 425 Phillips Blvd, Ewing NJ 08618. OCC consent AA-ENF-2021-45 / EA-2021-043. Terminated April 8, 2026 (AA-ENF-2026-20). Open the Cenlar FSB complaints and fraud section.</p>
  <p class="lede-inline"><a href="shellpoint/">NewRez LLC d/b/a Shellpoint Mortgage Servicing (NMLS 3013)</a> is the transferee on the Oct 30, 2026 transfer notice. Parent Rithm Capital Corp (NYSE: RITM). Dallas County Original Petition dated December 3, 2026 names eight defendants. 48-state $15.5M consent order. 39,918 dirty clerk instruments. 93 Debt Doctor episodes. Open the Shellpoint / NewRez section.</p>
  ${killShotsHtml("uwm", "../")}
  ${targetTabsHtml({
    evidence: `${uwmJump(uwmWall.groups || [])}
  ${doorGrid(UWM_EVIDENCE_DOORS.filter((d) => !isOfflineHref("uwm/" + d.href)), "")}
  <section id="evidence-wall">
    <h2 class="wall-heading">Evidence wall</h2>
    <p class="lede-inline">Each shelf is a folder from the Dallas evidence tree. Open a door or filter the wall. Open a file to read it on this page.</p>
    ${uwmWallHtml("../")}
  </section>
  ${findPropertySectionHtml("../", {
      people: [],
      wallSearch: true,
      lede: "Search this page by name or address. Matching files show in the evidence wall."
    })}
  ${canDoHtml("../")}
  ${theaterHtml("uwm", "uwm", "../")}`,
    watch: `${watchPanelHtml("uwm", "../")}
  ${connectedEntitiesHtml("uwm", "../")}
  ${targetAgentsHtml("../")}`
  })}`,
  "United Wholesale Mortgage, LLC / United Shore Financial Services, LLC / UWM Holdings Corporation (NYSE: UWMC) / formerly Shore Mortgage. Cenlar FSB (Federal Savings Bank) is the sub-servicer."
);

for (const g of uwmWall.groups || []) {
  const n = (g.items || []).length;
  const introId =
    g.id === "mccarthy-holthus" ? "mccarthy" : g.id === "bmg" ? "bmg" : g.id === "cenlar-fsb" ? "cenlar" : "";
  const top = introId ? theaterHtml(introId, introId, "../../") : "";
  const shelfName =
    g.id === "cenlar-fsb"
      ? "Cenlar FSB (Federal Savings Bank) Complaints and Fraud Evidence"
      : evidenceTitles.shelfTitle(g.id, g.title);
  const pageDesc =
    g.id === "cenlar-fsb"
      ? "Cenlar FSB (Federal Savings Bank), 425 Phillips Blvd, Ewing NJ 08618, is United Wholesale Mortgage's sub-servicer. Public-record evidence of Cenlar FSB complaints, Cenlar FSB fraud exhibits, OCC consent order AA-ENF-2021-45, termination AA-ENF-2026-20, and payments routed to dead trust WW7."
      : shelfName;
  const libraryNote =
    g.id === "bmg"
      ? "State Bar complaint, SEC complaint, Hegar, public-record sources, then the rest of the packed library. Open any file."
      : g.id === "cenlar-fsb"
        ? "The packed Cenlar FSB library — OCC orders, court cases, and the victim pattern. Open any file."
        : `${n} file${n === 1 ? "" : "s"}`;
  const shelfGroup =
    g.id === "bmg" ? bmgShelfOrdered(g, (scrapeFeeds.bmg || {}).more_filings) : g;
  const shelf = `<div class="wall-bar">
      <form class="wall-search" role="search" onsubmit="return false">
        <input type="search" id="wall-q" placeholder="Filter this shelf" aria-label="Filter this shelf">
      </form>
    </div>
    <section class="wall-group" data-group="${esc(g.id)}" id="evidence-wall">
      <p class="lede-inline">${esc(libraryNote)}</p>
      ${uwmShelfBody(shelfGroup, "../../")}
    </section>`;
  const body = introId
    ? `${scrapeFeedHtml(introId)}
    ${introId === "bmg" ? bmgHunterHtml("../../") : ""}
    ${targetIdentityHtml(introId, g.lede || "")}
    ${receiptsHtml(introId, "../../")}
    ${killShotsHtml(introId, "../../")}
    ${targetTabsHtml({
      evidence: `${shelf}
    ${findPropertySectionHtml("../../", {
        people: [],
        wallSearch: true,
        lede: "Search this page by name or address. Matching files show in the evidence below."
      })}
    ${canDoHtml("../../")}${top ? `\n    ${top}` : ""}`,
      watch: `${watchPanelHtml(introId, "../../")}
    ${connectedEntitiesHtml(introId, "../../")}
    ${targetAgentsHtml("../../")}`
    })}`
    : `${pageHeader("United Wholesale Mortgage / Cenlar", shelfName, g.lede || "")}${top ? `\n    ${top}` : ""}
    ${shelf}`;
  add(
    `uwm/${g.id}/index.html`,
    "../../",
    shelfName,
    introId || "uwm",
    [{ href: "uwm/", label: "United Wholesale Mortgage / Cenlar" }, { label: shelfName }],
    body,
    pageDesc
  );
}

for (const d of UWM_LEGACY_DOORS) {
  const folder = "uwm/" + d.href.replace(/\/$/, "") + "/";
  add(
    `uwm/${d.href}index.html`,
    "../../",
    d.title,
    "uwm",
    [{ href: "uwm/", label: "United Wholesale Mortgage / Cenlar" }, { label: d.title }],
    `${pageHeader("United Wholesale Mortgage / Cenlar", d.title, d.summary)}
    ${placeholderFolder("../../", folder, "Documents")}`,
    d.title
  );
}

add(
  "uwm/shellpoint/index.html",
  "../../",
  "Shellpoint / NewRez",
  "shellpoint",
  [{ href: "uwm/", label: "United Wholesale Mortgage / Cenlar" }, { label: "Shellpoint / NewRez" }],
  shellpointEvidenceHtml(
    "../../",
    {
      esc,
      scrapeFeedHtml,
      targetIdentityHtml,
      killShotsHtml,
      targetTabsHtml,
      watchPanelHtml,
      connectedEntitiesHtml,
      targetAgentsHtml,
      findPropertySectionHtml,
      canDoHtml,
      docList
    },
    shellpointLib
  ),
  "NewRez LLC d/b/a Shellpoint Mortgage Servicing (NMLS 3013). Parent Rithm Capital Corp (NYSE: RITM). Dallas County Original Petition December 3, 2026 — 8 defendants. 48-state $15.5M consent order. 39,918 dirty instruments. 93 Debt Doctor episodes."
);

add(
  "rocket/index.html",
  "../",
  "Rocket Mortgage",
  "rocket",
  [{ label: "Rocket Mortgage" }],
  `${scrapeFeedHtml("rocket")}
  ${targetIdentityHtml("rocket", "Second-lien file. Structure is up. Do not mix this instrument with the CarolCorp chain or the UWM first-lien file.")}
  ${killShotsHtml("rocket", "../")}
  ${targetTabsHtml({
    evidence: `<section id="evidence-wall">
  ${doorGrid(ROCKET_DOORS, "")}
  ${placeholderFolder("../", "rocket/", "Files in this door")}
  </section>
  ${findPropertySectionHtml("../", {
      people: [],
      wallSearch: true,
      lede: "Search this page by name or address. Matching files show in the evidence below."
    })}
  ${canDoHtml("../")}`,
    watch: `${watchPanelHtml("rocket", "../")}
  ${connectedEntitiesHtml("rocket", "../")}
  ${targetAgentsHtml("../")}`
  })}`,
  "Rocket Mortgage evidence hub."
);

add(
  "everett/index.html",
  "../",
  "Judge Scott W. Everett",
  "everett",
  [{ label: "Judge Scott W. Everett" }],
  `${scrapeFeedHtml("everett")}
  ${targetIdentityHtml("everett", "Same judge. Same courthouse. Haynes and Boone received $682,911.37. This family received one sentence. Every beat has a receipt.")}
  ${killShotsHtml("everett", "../")}
  <div class="fm-target-tabs fm-target-stack">
    <div class="fm-tab-panel is-evidence" id="panel-evidence">
      ${everettEvidenceHtml("../")}
      ${canDoHtml("../")}
    </div>
    <div class="fm-tab-panel is-watch" id="watch">
      ${watchPanelHtml("everett", "../")}
      ${connectedEntitiesHtml("everett", "../")}
      ${targetAgentsHtml("../")}
      ${tickerHtml()}
    </div>
  </div>`,
  "Judge Scott W. Everett. Public-record receipts from Case 26-34868-swe13, Merit Street Media 25-80156-swe, and Tubular Synergy 24-80056-swe7."
);

for (const d of ROCKET_DOORS) {
  const folder = "rocket/" + d.href.replace(/\/$/, "") + "/";
  add(
    `rocket/${d.href}index.html`,
    "../../",
    d.title,
    "rocket",
    [{ href: "rocket/", label: "Rocket Mortgage" }, { label: d.title }],
    `${pageHeader("Rocket Mortgage", d.title, d.summary + " Folder is ready. PDFs load next.")}
    ${placeholderFolder("../../", folder, "Documents")}`,
    d.title
  );
}

redirectPage("homeowners/index.html", "../", "Homeowners", "../carolcorp/#find-your-name", false);
redirectPage(
  "homeowners/find-your-name/index.html",
  "../../",
  "Find your name",
  "../../carolcorp/#find-your-name",
  true
);

add(
  "homeowners/check-title/index.html",
  "../../",
  "Check your title",
  "homeowners",
  [{ href: "homeowners/", label: "Homeowners" }, { label: "Check your title" }],
  `${pageHeader("Homeowners", "How to check your title", "County clerks keep the official images. Search grantor, grantee, and address. Pull the deed of trust and every later assignment and release.")}
  <div class="prose">
    <p class="links">
      <a href="https://dallas.tx.publicsearch.us/">Dallas County clerk search</a>
      <a href="https://www.collincountytx.gov/County-Clerk">Collin County Clerk</a>
      <a href="https://denton.tx.publicsearch.us/">Denton County clerk search</a>
      <a href="https://tarrant.tx.publicsearch.us/">Tarrant County clerk search</a>
      <a href="https://www.tsl.texas.gov/arc/local/countyclerks">Texas county clerk directory</a>
    </p>
    <ol class="steps">
      <li>Write the street address and the legal description (lot, block, addition) from a tax card or a prior deed.</li>
      <li>Open the clerk search for the county where the house sits. A Dallas house can still have a Denton assignment — search both if names cross counties.</li>
      <li>Search the homeowner name as grantor and as grantee. Then search Private Mortgage Group, CarolCorp, PMG Fund, SN Servicing, and the substitute trustee.</li>
      <li>Download the deed of trust, each assignment, each appointment of substitute trustee, and any release. Keep the instrument number on the filename.</li>
      <li>Read who signed as assignor and who signed as assignee. If it is the same person, that is a self-dealing face.</li>
    </ol>
  </div>`,
  "How to check a Texas property title."
);

add(
  "homeowners/defective-assignment/index.html",
  "../../",
  "Defective assignment",
  "homeowners",
  [{ href: "homeowners/", label: "Homeowners" }, { label: "Defective assignment" }],
  `${pageHeader("Homeowners", "What a defective assignment looks like", "Plain language. Look at the face of the recorded page, not a summary.")}
  <div class="prose">
    <ul>
      <li><strong>Same person both sides.</strong> The assignor block and the assignee block are signed by one human for two entities (example: Carol L. Ussery for PMG LLC and for PMG Fund 1).</li>
      <li><strong>Blank notary.</strong> The acknowledgment block is empty, or the notary county does not match the notary’s commission, and the clerk still recorded it.</li>
      <li><strong>Name swap.</strong> The homeowner name, the spouse name, or the entity name changes between the deed of trust and a later assignment without a recorded correction that actually fixes it.</li>
      <li><strong>Double assignment.</strong> Two recorded assignments of the same deed of trust, to different vehicles, both still live.</li>
      <li><strong>Wrong account on a release.</strong> A release prints an account number that belongs to a different house.</li>
    </ul>
    <p>Examples from this archive live under CarolCorp → Assignments, Double-selling, Triple-stacking, and Name-swapping.</p>
  </div>`,
  "How to recognize a defective assignment."
);

add(
  "homeowners/what-to-do/index.html",
  "../../",
  "What to do",
  "homeowners",
  [{ href: "homeowners/", label: "Homeowners" }, { label: "What to do" }],
  `${pageHeader("Homeowners", "What to do", "Information, not legal advice. A lawyer licensed in your state should review your chain before you file anything.")}
  <ol class="steps">
    <li>Save PDFs of every instrument you pulled. Do not rely on the clerk viewer staying up.</li>
    <li>Write a one-page timeline: origination date, each assignment, each notice, each payment you can prove.</li>
    <li>Send a Qualified Written Request to the servicer. Keep the send receipt. Template loads in Templates.</li>
    <li>If a notary block is false, the state notary complaint office can take the face of the page. Template loads in Templates.</li>
    <li>Texas homeowners can complain to the Office of the Attorney General and, for originators, NMLS. Templates load in Templates.</li>
    <li>Quiet title is a lawsuit. Do not file a petition off a blank form without a lawyer or a full reading of your chain.</li>
    <li>If you want this archive to hold your public-record faces, email <a href="mailto:${esc(site.tips)}">${esc(site.tips)}</a>. Do not send Social Security numbers or bank logins.</li>
  </ol>`,
  "Step-by-step path after a defective assignment."
);

add(
  "homeowners/templates/index.html",
  "../../",
  "Templates",
  "homeowners",
  [{ href: "homeowners/", label: "Homeowners" }, { label: "Templates" }],
  `${pageHeader("Homeowners", "Downloadable templates", "Fill-in letters for a homeowner who found a recorded instrument on the house.")}
  <ul class="docs">
    <li>
      <div><strong>Lien release request — CarolCorp</strong><span class="meta">Texas Finance Code §343.108 · mail certified to 8404 Fisher Dr, Frisco TX 75033</span></div>
      <a class="btn ghost" href="../../files/homeowners/templates/Lien-Release-Request-CarolCorp.pdf" data-viewer="pdf">Open</a>
    </li>
    <li><div><strong>Qualified Written Request</strong><span class="meta">Servicer — RESPA</span></div><span class="status">Template forthcoming</span></li>
    <li><div><strong>Attorney General complaint</strong><span class="meta">Texas OAG</span></div><span class="status">Template forthcoming</span></li>
    <li><div><strong>NMLS complaint</strong><span class="meta">Originator / servicer</span></div><span class="status">Template forthcoming</span></li>
    <li><div><strong>Notary complaint</strong><span class="meta">State notary section</span></div><span class="status">Template forthcoming</span></li>
    <li><div><strong>Quiet title petition</strong><span class="meta">Court — use with counsel</span></div><span class="status">Template forthcoming</span></li>
  </ul>`,
  "Homeowner templates."
);

add(
  "homeowners/ask-ai/index.html",
  "../../",
  "What to ask AI",
  "homeowners",
  [{ href: "homeowners/", label: "Homeowners" }, { label: "Ask AI" }],
  `${pageHeader("Homeowners", "What to ask AI", "Paste these prompts with your own PDFs. Tell the model to quote the page, not to invent a statute or a dollar figure.")}
  <div class="prompt"><h3>Read this assignment</h3><p>Here is a recorded assignment PDF. Quote the assignor name, assignee name, instrument number, date, notary name, and notary county exactly as printed. Say if the same person signed for both entities. Do not guess missing blanks. List every blank line on the notary block.</p></div>
  <div class="prompt"><h3>Build my chain</h3><p>Here are PDFs of a deed of trust and later assignments. Build a table: date, instrument number, from, to, signers. Flag any second assignment of the same deed of trust. Flag any release that prints a different account number than the deed of trust.</p></div>
  <div class="prompt"><h3>Compare two faces</h3><p>Here are two assignments. Quote every place the homeowner name, property legal description, or instrument number differs. Do not paraphrase.</p></div>
  <div class="prompt"><h3>Stay inside the page</h3><p>Only use words that appear on these PDFs. If a fact is not printed, write NOT ON PAGE. Do not add case law unless I paste the opinion.</p></div>`,
  "AI prompts for reading mortgage documents."
);

add(
  "lawsuits/index.html",
  "../",
  "Filed lawsuits",
  "lawsuits",
  [{ label: "Filed lawsuits" }],
  `${pageHeader("05", "Filed lawsuits", "Each case is its own door. Complaint PDFs load into the matching folder. Cause numbers are taken from the clerk, not invented.")}
  ${doorGrid(
    cases.cases.filter((c) => !isOfflineCase(c)).map((c) => ({
      href: c.id + "/",
      title: c.number,
      summary: c.title
    })),
    ""
  )}`,
  "Filed lawsuits and docket status."
);

for (const c of cases.cases) {
  add(
    `lawsuits/${c.id}/index.html`,
    "../../",
    c.title,
    "lawsuits",
    [{ href: "lawsuits/", label: "Lawsuits" }, { label: c.number }],
    `${pageHeader(c.number, c.title, c.summary)}
    <div class="table-wrap"><table>
      <tbody>
        <tr><th>Case number</th><td>${esc(c.number)}</td></tr>
        <tr><th>Court</th><td>${esc(c.court)}</td></tr>
        ${c.judge ? `<tr><th>Judge</th><td>${esc(c.judge)}</td></tr>` : ""}
        <tr><th>Filed</th><td>${esc(c.filed)}</td></tr>
        <tr><th>Status</th><td>${esc(c.status)}</td></tr>
        <tr><th>Next</th><td>${esc(c.next)}</td></tr>
      </tbody>
    </table></div>
    ${placeholderFolder("../../", "lawsuits/" + c.folder + "/", "Complaint and docket PDFs")}`,
    c.title
  );
}

add(
  "press/index.html",
  "../",
  "Press / Law Enforcement",
  "press",
  [{ label: "Press / Law Enforcement" }],
  `${pageHeader("06", "Press / Law Enforcement", "One-page summaries. Full evidence is available on request. Do not treat this page as a settlement communication.")}
  <section class="panel">
    <h2>Contact</h2>
    <div class="prose">
      <p>Facts Matter is operated by B&amp;N Digital Holdings Trust. Built by JobGenie AI.</p>
      <p>Press / law enforcement: <a href="mailto:${esc(site.tips)}">${esc(site.tips)}</a></p>
      <p>Evidence packets are produced on request. Name the door (CarolCorp, UWM, Rocket, or a case number).</p>
    </div>
  </section>
  <section class="panel">
    <h2>CarolCorp in one page</h2>
    <div class="prose">
      <p>Private Mortgage Group, LLC assigned recorded Texas paper into PMG Fund I, LLC. Carol L. Ussery appears on both sides of those assignments. Fund I’s SEC Form D still prints $0 sold and 0 investors. Downstream names include SN Servicing, substitute trustees, and HOInvest400. The CarolCorp door is one wall: 36 self-dealing assignments (Dallas 33, Denton 3), CarolCorp-to-ICM, ICM-to-FBLIC, FBLIC releases, HOInvest400 transfers, double-sale, triple-stack, name-swap, and recorded corrections. The full county-instrument pull (1,727 recordings) and 268 foreclosure appointments are produced on request.</p>
    </div>
  </section>
  <section class="panel">
    <h2>United Wholesale Mortgage in one page</h2>
    <div class="prose">
      <p>Federal case 3:26-cv-03913-S (N.D. Tex.), Dallas County DC-26-22025, and adversary 26-03117-swe. The UWM door holds money, title, letters, SEC and federal-agency exhibits, Schneider, BMG, Cenlar, McCarthy Holthus, and nationwide filings. Court cover sheets are off the public PDFs.</p>
    </div>
  </section>
  <section class="panel">
    <h2>Rocket Mortgage in one page</h2>
    <div class="prose">
      <p>Second-lien file, kept separate from CarolCorp and from the UWM first-lien case. Folders are ready for closing-document defects, constitutional claims, and securitization without notice. Docket number posts when the clerk assigns it.</p>
    </div>
  </section>
  ${placeholderFolder("../", "press/", "One-page PDFs")}`,
  "Press and law-enforcement summaries."
);

add(
  "investigators/index.html",
  "../",
  "Investigators",
  "investigators",
  [{ label: "Investigators" }],
  investigatorsHtml("../"),
  "If you're an investigator, start here. Nine agency panels with public-record packets."
);

add(
  "outreach/index.html",
  "../",
  "Sent log",
  "",
  [{ label: "Sent log" }],
  `${pageHeader("Desk", "Sent log", "Every public-records notice the six-agent desk sends. Offices and subjects only — this page does not list personal mailboxes.")}
  ${outreachLogHtml()}
  <p class="note">Notices go to published press offices, complaint units, and newsroom tips lines. The archive does not use a personal mailbox. Content is public records on this site. Nothing from personal-harm files.</p>
  <p><a class="btn ghost" href="../">Back to the doors</a></p>`,
  "Public log of Facts Matter desk notices."
);

pages.push({
  file: "ops/index.html",
  html: layout({
    root: "../",
    title: "Operations",
    description: "Animated Facts Matter command center — Hunter, Recruiter, Builder, Guard Dog, Intelligence, Legal Team, War Room clock, DFW map.",
    current: "ops",
    extraHead: '<meta name="theme-color" content="#07090b">',
    crumb: crumb("../", [{ label: "Operations" }]),
    body: opsFloorHtml("../")
  })
});

add(
  "legal/index.html",
  "../",
  "Legal Team",
  "legal",
  [{ label: "Legal Team" }],
  `${pageHeader(legalTeam.kicker || "Department 2", legalTeam.header || "Legal Team — Five Specialists. One Mission. Your Title.", legalTeam.lede || "")}
  ${specialistsHtml()}
  ${chatHtml("team")}`,
  "Facts Matter Legal Team — five specialists reading the public record."
);

add(
  "war-room/index.html",
  "../",
  "War Room",
  "war-room",
  [{ label: "War Room" }],
  `${pageHeader("Department 3", "The War Room", "Automated public-record notices. Countdown, queue, escalation weeks, activity log. Each send CCs a random operation participant.")}
  ${warRoomHtml("../")}`,
  "Facts Matter War Room — automated public-record notices."
);

add(
  "intelligence/index.html",
  "../",
  "Intelligence",
  "intelligence",
  [{ label: "Intelligence" }],
  `${pageHeader("Department 4", "Intelligence", "Scheduled scans of news, Wayback snapshots, and public dockets. New clerk PDFs are staged for the wall — they are not auto-published.")}
  ${intelHtml()}`,
  "Facts Matter Intelligence feed."
);

add(
  "colony/index.html",
  "../",
  "The Colony",
  "colony",
  [{ label: "Colony" }],
  `${pageHeader(colonyAgents.kicker || "Growth engine", colonyAgents.title || "The Colony", colonyAgents.lede || "")}
  ${colonyHtml("../")}`,
  "Facts Matter Colony — Hunter, Recruiter, Builder, Guard Dog."
);

add(
  "colony/intake/index.html",
  "../../",
  "Builder intake",
  "colony",
  [{ href: "colony/", label: "Colony" }, { label: "Intake" }],
  `${pageHeader("The Builder", "Submit a stamped record", "Clerk-stamped originals and verified court filings only. The Builder would rather reject ten good files than let one bad file onto the wall.")}
  <p class="flash" id="flash" hidden>Received. The Builder will verify before anything reaches the wall.</p>
  ${intakeHtml()}`,
  "Submit a clerk-stamped record to the Facts Matter Builder."
);

add(
  "colony/desk/index.html",
  "../../",
  "Colony desk",
  "colony",
  [{ href: "colony/", label: "Colony" }, { label: "Desk" }],
  `${pageHeader("Growth engine", "Public desk", "Hunter CFPB/Reddit lead names stay off this page. The 35 Find Your Name households have a public status board.")}
  ${deskHtml()}`,
  "Facts Matter Colony public metrics."
);

add(
  "colony/households/index.html",
  "../../",
  "Household outreach",
  "colony",
  [{ href: "colony/", label: "Colony" }, { label: "Households" }],
  `${pageHeader("Contact Finder", "35 households", "Status of every Find Your Name household. Direct email, co-owner on the deed, next channel. Emails and phones stay off this page.")}
  ${householdsHtml()}`,
  "Facts Matter Contact Finder — 35 household outreach status."
);

add(
  "challenge/index.html",
  "../",
  "The Challenge",
  "challenge",
  [{ label: "Challenge" }],
  `${pageHeader("Department 5", site.challenge_header, site.challenge_sub)}
  ${chatHtml("challenge")}
  <h2>On the record</h2>
  ${challengeLogHtml()}`,
  "Challenge a public record on Facts Matter."
);

add(
  "rights/index.html",
  "../",
  education.title || "Know Your Rights",
  "rights",
  [{ label: "Know Your Rights" }],
  `${pageHeader(education.kicker || "Know Your Rights", education.title || "Know Your Rights", education.lede || "")}
  ${rightsListHtml("../")}`,
  "Plain-English map of notes, deeds of trust, assignments, and Texas title tools."
);

for (const a of education.articles || []) {
  add(
    `rights/${a.slug}/index.html`,
    "../../",
    a.title,
    "rights",
    [{ href: "rights/", label: "Know Your Rights" }, { label: a.title }],
    `${pageHeader("Know Your Rights", a.title, a.blurb || "")}
    ${articleBodyHtml(a)}
    <p><a href="../../rights/">All articles</a></p>`,
    a.blurb || a.title
  );
}

add(
  "donate/index.html",
  "../",
  donate.title || "Keep the Machine Running",
  "donate",
  [{ label: "Donate" }],
  `${pageHeader("Donate", donate.title || "Keep the Machine Running", donate.lede || "")}
  <div data-donate>
  ${donateGridHtml()}
  <p class="empty donate-legal">${esc(donate.legal || site.disclaimer_donate || "")}</p>
  </div>`,
  donate.lede || "Keep the Machine Running"
);

add(
  "donate/thanks/index.html",
  "../../",
  "Thank you",
  "donate",
  [{ href: "donate/", label: "Donate" }, { label: "Thank you" }],
  thanksHtml("../../"),
  donate.thanks || "Thank you"
);

add(
  "search/index.html",
  "../",
  "Search",
  "search",
  [{ label: "Search" }],
  `${pageHeader("Archive", "Search", "Find a property by address, a person by name, an instrument by number, or a case by caption.")}
  <form id="archive-search" class="search-form" method="get" action="./" role="search" style="margin-bottom:1.5rem">
    <input type="search" name="q" placeholder="Name, address, instrument, case" aria-label="Search query" style="width:min(100%,24rem)">
    <button type="submit">Search</button>
  </form>
  <ul class="search-results" id="search-results"></ul>`,
  "Search the FACTS MATTER archive."
);

add(
  "submit/index.html",
  "../",
  "Submit a record",
  "",
  [{ label: "Submit" }],
  `${pageHeader("Archive", "Submit a record", "Send a public record or a first-person account. Do not send Social Security numbers, medical files, or bank passwords.")}
  <p class="flash" id="flash" hidden>Received. Thank you.</p>
  <form action="https://formsubmit.co/${esc(site.tips)}" method="POST">
    <input type="hidden" name="_subject" value="FACTS MATTER submission">
    <input type="hidden" name="_next" value="${esc(site.canonical)}submit/?sent=1">
    <input type="hidden" name="_captcha" value="false">
    <label for="name">Name</label>
    <input id="name" name="name" type="text" required>
    <label for="email">Email</label>
    <input id="email" name="email" type="email" required>
    <label for="location">County / city</label>
    <input id="location" name="location" type="text">
    <label for="message">What happened. Stick to facts you can document.</label>
    <textarea id="message" name="message" required></textarea>
    <button class="btn" type="submit">Send</button>
  </form>
  <p class="empty">Press and law enforcement: ${esc(site.tips)}</p>`,
  "Submit a public record."
);

add(
  "unsubscribe/index.html",
  "../",
  "Unsubscribe",
  "",
  [{ label: "Unsubscribe" }],
  `${pageHeader("Archive", "Unsubscribe", "Stop Facts Matter public-records email. This is the CAN-SPAM opt-out.")}
  <p class="flash" id="flash" hidden>Received. We will not email this address again.</p>
  <form action="https://formsubmit.co/${esc(site.tips)}" method="POST">
    <input type="hidden" name="_subject" value="FACTS MATTER unsubscribe">
    <input type="hidden" name="_next" value="${esc(site.canonical)}unsubscribe/?sent=1">
    <input type="hidden" name="_captcha" value="false">
    <label for="email">Email to remove</label>
    <input id="email" name="email" type="email" required>
    <label for="message">Optional note</label>
    <textarea id="message" name="message" placeholder="UNSUBSCRIBE"></textarea>
    <button class="btn" type="submit">Unsubscribe</button>
  </form>
  <p class="empty">You can also email <a href="mailto:${esc(site.tips)}?subject=UNSUBSCRIBE">${esc(site.tips)}</a> with the subject UNSUBSCRIBE. Postal: B&amp;N Digital Holdings Trust, Dallas, TX 75238.</p>
  <script>if (location.search.indexOf("sent=1") !== -1) { var el = document.getElementById("flash"); if (el) el.hidden = false; }</script>`,
  "Unsubscribe from Facts Matter email."
);

const redirects = [
  ["pride-over-people", "Pride Over People", "../everett/"],
  ["the-machine", "The Machine", "../uwm/"],
  ["the-chain", "The Chain", "../carolcorp/scheme/"],
  ["the-receipts", "The Receipts", "../carolcorp/assignments/"],
  ["how-to-check-your-judge", "How to Check Your Judge", "../everett/"]
];
for (const [slug, title, to] of redirects) {
  add(
    `${slug}/index.html`,
    "../",
    title,
    "",
    [{ label: title }],
    `${pageHeader("Moved", title, "This door was rebuilt into the evidence archive.")}
    <p><a class="btn" href="${esc(to)}">Open the current door</a></p>`,
    title
  );
}

pages.push({
  file: "bmg/index.html",
  html: layout({
    root: "../",
    title: "Black Mann & Graham",
    description: "Public-record cases naming Black Mann & Graham LLP. Former plaintiffs — active search.",
    current: "bmg",
    extraHead: `<script>location.replace("../uwm/bmg/#former-plaintiffs");</script>
  <noscript><meta http-equiv="refresh" content="0;url=../uwm/bmg/#former-plaintiffs"></noscript>
  <link rel="canonical" href="${esc(site.canonical)}uwm/bmg/">`,
    crumb: crumb("../", [{ href: "uwm/bmg/", label: "Black Mann & Graham" }]),
    body: `${pageHeader("Black Mann & Graham", "Former plaintiffs — active search", "The live BMG door is /uwm/bmg/.")}
      <p><a class="btn" href="../uwm/bmg/#former-plaintiffs">Open the BMG door</a></p>`
  })
});

const searchIndex = [];
function pushIdx(title, href, blurb, extra) {
  if (isOfflineHref(href)) return;
  const t = publicLabel(title);
  const b = publicLabel(blurb || "");
  const x = publicLabel(extra || "");
  searchIndex.push({
    title: t,
    href,
    blurb: b,
    hay: [t, b, x].filter(Boolean).join(" ").toLowerCase()
  });
}

pushIdx("CarolCorp Enterprise", "./carolcorp/", "Evidence wall: self-deals, ICM, FBLIC, HOInvest400, Form D.", "ussery pmg fund duffy icm fblic hoinvest400");
for (const g of wall.groups || []) {
  pushIdx(g.title, "./carolcorp/#" + g.id, g.lede, (g.items || []).map((i) => i.number).filter(Boolean).join(" "));
  for (const it of g.items || []) {
    if (!it.href && !it.label) continue;
    pushIdx(
      evidenceLabel(it, g.id),
      publicFileHref("./", it.href),
      g.title,
      [it.label, it.number, it.filename].filter(Boolean).join(" ")
    );
  }
}
for (const g of uwmWall.groups || []) {
  const shelfName = evidenceTitles.shelfTitle(g.id, g.title);
  pushIdx(shelfName, "./uwm/#" + g.id, g.lede || "", g.id);
  for (const it of g.items || []) {
    if (!it.href && !it.label) continue;
    pushIdx(
      evidenceLabel(it, g.id),
      publicFileHref("./", it.href),
      shelfName,
      [it.label, it.filename, it.number].filter(Boolean).join(" ")
    );
  }
}
for (const d of CAROL_DOORS) {
  const extra =
    d.href === "players/"
      ? players.people.map((p) => p.name).join(" ")
      : d.href === "assignments/"
        ? assignments.items.map((a) => a.number).join(" ")
        : d.href === "sec-form-d/"
          ? "0001974172 021-481155"
          : d.href === "double-selling/"
            ? "zamora angon fuentes"
            : d.href === "triple-stacking/"
              ? "vallejo"
              : d.href === "name-swapping/"
                ? "carcamo"
                : "";
  pushIdx(d.title, "./carolcorp/" + d.href, d.summary, extra);
}
pushIdx("United Wholesale Mortgage / Cenlar", "./uwm/", "United Wholesale Mortgage, LLC / United Shore Financial Services, LLC / UWM Holdings Corporation (NYSE: UWMC) / formerly Shore Mortgage.", "ghost stamp escrow rckt 2025 ces1 0168805869 dallas county property dc-26-22025 bmg cenlar fsb united shore financial services shore mortgage uwmc");
pushIdx(
  "Cenlar FSB (Federal Savings Bank)",
  "./uwm/cenlar-fsb/",
  "Cenlar FSB complaints and Cenlar FSB fraud exhibits. UWM sub-servicer at 425 Phillips Blvd, Ewing NJ 08618. OCC AA-ENF-2021-45 terminated April 8, 2026. Payments routed to dead trust WW7.",
  "cenlar fsb federal savings bank complaints fraud occ aa-enf-2021-45 aa-enf-2026-20 ewing phillips ww7 ghost stamp sub-servicer uwm"
);
pushIdx(
  "Shellpoint / NewRez",
  "./uwm/shellpoint/",
  "NewRez LLC d/b/a Shellpoint Mortgage Servicing (NMLS 3013). Parent Rithm Capital Corp (NYSE: RITM). Dallas County Original Petition December 3, 2026 — 8 defendants. 48-state $15.5M consent order. 39,918 dirty clerk instruments. 93 Debt Doctor episodes.",
  "shellpoint newrez rithm ritm nmls 3013 mosness jessica julia 15.5m washington dfi 811 836 dirty instruments bymel debt doctor flic first lien capital wilmington"
);
for (const d of UWM_EVIDENCE_DOORS) pushIdx(d.title, "./uwm/" + d.href, d.summary, "uwm");
for (const d of UWM_LEGACY_DOORS) pushIdx(d.title, "./uwm/" + d.href, d.summary, "uwm");
pushIdx("Rocket Mortgage", "./rocket/", "Second-lien evidence hub.", "rocket 3553072950");
for (const d of ROCKET_DOORS) pushIdx(d.title, "./rocket/" + d.href, d.summary, "rocket");
pushIdx("Homeowners", "./carolcorp/#find-your-name", "Find your name inside the CarolCorp evidence.", "clerk dallas denton collin find your name");
pushIdx("Find your name", "./carolcorp/#find-your-name", "Search by homeowner name or street.", "homeowner address assignment");
pushIdx("How to Fight Back", "./carolcorp/#fight-back", "You found your name. Here's what to do next.", "title report complaint nmls notary district attorney sec ic3 lien release drop it in lawyer");
pushIdx("Drop It In", "./carolcorp/#drop-it-in", "Fight back with artificial intelligence.", "ai scanner mortgage documents coming soon");
pushIdx("Lien release request", "./files/homeowners/templates/Lien-Release-Request-CarolCorp.pdf", "Fill-in letter. Mail certified to CarolCorp Inc, 8404 Fisher Dr, Frisco TX 75033.", "343.108 release lien template");
for (const p of homeownerList.people || []) {
  pushIdx(
    (p.names || []).join(" & "),
    "./carolcorp/?h=" + encodeURIComponent(p.id) + "#find-your-name",
    p.address || "",
    p.hay || ""
  );
}
for (const d of HOME_DOORS) {
  if (d.href === "find-your-name/") continue;
  pushIdx(d.title, "./homeowners/" + d.href, d.summary, "homeowner title assignment");
}
pushIdx("Press / Law Enforcement", "./press/", "One-page summaries.", site.tips);
pushIdx("Investigators", "./investigators/", "If you're an investigator, start here. Nine agency panels.", "fbi ic3 sec tcr hud oig cfpb occ texas ag collin da dallas da state bar bmg mccarthy eggleston");
pushIdx("James D. Eggleston Jr.", "./carolcorp/#carol-attorney", "Carol L. Ussery's defense counsel. Texas Bar 06482700. Registered agent of PMG Fund Manager, LLC.", "eggleston jim eggleston ekdlaw weatherford bar 06482700 pmg fund manager defamation");
pushIdx("Eggleston King Davis LLP", "./carolcorp/#carol-attorney", "Weatherford firm. Carol's defense-counsel shop. 102 Houston Ave Ste 300.", "eggleston king davis ekdlaw weatherford");
pushIdx("PMG Fund Manager, LLC", "./carolcorp/#carol-attorney", "Texas SOS 0804942120. Registered agent James D. Eggleston Jr.", "pmg fund manager sos 0804942120 eggleston");
pushIdx("Black Mann & Graham", "./uwm/bmg/", "Closing counsel, named trustee, fee recipient. 2,500+ families.", "bmg black mann graham triple-role state bar");
pushIdx("McCarthy Holthus LLP", "./uwm/mccarthy-holthus/", "The foreclosure mill behind the machine.", "mccarthy holthus foreclosure mill obduskey cfpb sanctions");
for (const a of investigators.agencies || []) {
  pushIdx(a.name, "./investigators/#" + a.id, a.summary || a.role || "", a.short || a.id);
}
pushIdx("Unsubscribe", "./unsubscribe/", "Stop Facts Matter public-records email.", "unsubscribe opt-out can-spam");
pushIdx("Keep the Machine Running", "./donate/", "Donate so the AI keeps scanning, the evidence stays public, and the outreach keeps going.", "donate paypal gift machine running");
pushIdx("Thank you", "./donate/thanks/", "Your donation keeps Facts Matter running. The AI is working right now.", "donate thanks upload watch");
pushIdx("Operations", "./ops/", "Animated command center. Hunter, Recruiter, Builder, Guard Dog, Intelligence, Legal Team, War Room, DFW map.", "ops live activity colony hunter recruiter builder guard dog war room map");
pushIdx("Legal Team", "./legal/", "Five specialists. One mission. Your title.", "analyst complaint drafter letter writer advisor investigator 343.108");
pushIdx("War Room", "./war-room/", "Countdown, queue, escalation, activity log.", "drip homeowners fbi sec irs collin da nmls");
pushIdx("Intelligence", "./intelligence/", "Scheduled scans of news, Wayback, and dockets.", "carolcorp pmg ussery fblic hoinvest400 wayback");
pushIdx("The Colony", "./colony/", "Hunter, Recruiter, Builder, Guard Dog.", "colony hunt recruit intake builder guard dog");
pushIdx("Builder intake", "./colony/intake/", "Submit a clerk-stamped original or verified court filing.", "builder intake instrument");
pushIdx("Colony desk", "./colony/desk/", "Public growth counts. Hunter lead names stay off this page.", "colony metrics hunter recruiter");
pushIdx("Household outreach", "./colony/households/", "Status of the 35 Find Your Name households.", "contact finder homeowner email recruiter");
pushIdx("The Challenge", "./challenge/", "Think something here is wrong? Step up.", "challenge public record instrument");
pushIdx("Know Your Rights", "./rights/", "Plain English for a homeowner reading a recorded file.", "promissory note deed of trust mers quiet title dtpa");
for (const a of education.articles || []) {
  pushIdx(a.title, "./rights/" + a.slug + "/", a.blurb || "", a.slug);
}
pushIdx("Public-records desk", "./war-room/", "Six-agent desk notifying published press and complaint offices.", "outreach agents carolcorp uwm bmg cenlar rocket mccarthy");
pushIdx("Sent log", "./outreach/", "Public log of Facts Matter desk notices.", "outreach sent email desk");
pushIdx("SOS filings", "./carolcorp/sos/", "Texas Secretary of State records.", "sosdirect carolcorp pmg");
for (const c of cases.cases) {
  if (isOfflineCase(c)) continue;
  pushIdx(c.title, "./lawsuits/" + c.id + "/", c.number + " — " + c.court, c.number + " " + (c.judge || ""));
}
for (const d of documents.docs || []) {
  const href = publicFileHref("./", d.href);
  pushIdx(
    publicLabel(d.label, { evidence: true, filename: d.filename, href: d.href }),
    href,
    d.section + " / " + d.type,
    d.filename
  );
}

fs.writeFileSync(path.join(ROOT, "search-index.json"), JSON.stringify(searchIndex, null, 2));

pages.push({
  file: "404.html",
  html: layout({
    root: "./",
    title: "Not found",
    current: "",
    extraHead: `<base href="${esc(site.canonical)}">`,
    extraScript: `<script>
(function () {
  var p = location.pathname || "";
  if (!/\\.pdf$/i.test(p)) return;
  document.addEventListener("DOMContentLoaded", function () {
    var a = document.createElement("a");
    a.href = p;
    a.setAttribute("data-viewer", "pdf");
    a.className = "btn";
    a.textContent = "Open this document";
    var wrap = document.querySelector("#main .wrap");
    if (wrap) wrap.appendChild(a);
    a.click();
  });
})();
</script>`,
    body: `${pageHeader("404", "Page not found", "That door is not in this archive.")}
    <p><a class="btn" href="./">Back to the doors</a></p>`
  })
});

for (const p of pages) {
  const dest = path.join(ROOT, p.file);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, p.html);
}

function copyData(relDir, names) {
  const destDir = path.join(ROOT, "data", relDir);
  fs.mkdirSync(destDir, { recursive: true });
  for (const name of names) {
    const src = path.join(ROOT, "content", relDir, name);
    if (!fs.existsSync(src)) continue;
    const dest = path.join(destDir, name);
    if (name.endsWith(".json")) {
      try {
        const obj = JSON.parse(fs.readFileSync(src, "utf8"));
        fs.writeFileSync(dest, JSON.stringify(sanitizePublicValue(obj), null, 2));
        continue;
      } catch {
        /* fall through to byte copy */
      }
    }
    fs.copyFileSync(src, dest);
  }
}
copyData("outreach", ["state.json", "log.json"]);
copyData("war-room", ["state.json", "log.json"]);
copyData("intelligence", ["feed.json"]);
{
  const src = path.join(ROOT, "content/intelligence/pmg-site/compare.json");
  if (fs.existsSync(src)) {
    const destDir = path.join(ROOT, "data/intelligence/pmg-site");
    fs.mkdirSync(destDir, { recursive: true });
    try {
      const obj = JSON.parse(fs.readFileSync(src, "utf8"));
      fs.writeFileSync(path.join(destDir, "compare.json"), JSON.stringify(sanitizePublicValue(obj), null, 2));
    } catch {
      fs.copyFileSync(src, path.join(destDir, "compare.json"));
    }
  }
}
copyData("challenges", ["log.json"]);
copyData("colony", ["public.json", "agents.json", "households-public.json", "budget-rules.json", "budget-public.json", "hunt-targets.json", "hunt-state.json", "traffic-log.json", "colony_dashboard.json", "new_targets.json", "outreach_log.json", "defects_master.json", "guard_log.json", "guard-state.json", "guard-targets.json", "crew-state.json"]);
writeLegalContext();
writeAssistantKb();
writeOpsSeed();
writeTickerData();
writeWatchData();
writeEntitiesData();
writeEscalationData();
writeSurvivalData();
writeIncentiveData();
writeHeadlinesData();
writePressureData();
writeAgencyFilingsData();
writeCarolcorpAttorneyData();
writeBmgHunterData();
writeHomeChainsData();
writeShellpointIndex();
filterSchemeGraphFile();

fs.writeFileSync(path.join(ROOT, ".nojekyll"), "");
const robotsDisallow = [
  "/everett/",
  "/files/everett/",
  "/how-to-check-your-judge/",
  "/pride-over-people/",
  "/lawsuits/chapter-13/",
  "/lawsuits/chapter-13-34868/"
];
if (isBmgDoorOffline()) {
  robotsDisallow.push("/uwm/bmg/", "/bmg/");
}
fs.writeFileSync(
  path.join(ROOT, "robots.txt"),
  `User-agent: *\nAllow: /\n${robotsDisallow.map((d) => `Disallow: ${d}`).join("\n")}\nSitemap: ${site.canonical}\n`
);

console.log(`Wrote ${pages.length} pages and ${searchIndex.length} search records.`);

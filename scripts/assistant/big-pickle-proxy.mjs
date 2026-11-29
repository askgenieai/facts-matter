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
  process.env.KB_URL || "https://askgenieai.github.io/facts-matter/data/assistant-kb.json";
const SYSTEM_PROMPT =
  "You are the Facts Matter AI assistant. You answer questions about defective title documents, correction instruments, and mortgage fraud in Dallas-Fort Worth using only the evidence in your knowledge base. You are not a lawyer. This is not legal advice. All content is from public records.";
const PICKLE_MS = Number(process.env.FM_PICKLE_TIMEOUT_MS || 90_000);
const ALLOW_ORIGIN = [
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

async function pickleAnswer(message, history) {
  const kb = await loadKb();
  const system =
    SYSTEM_PROMPT +
    "\n\nAnswer from this knowledge base JSON only. Cite instrument numbers and page paths that appear in it. If a fact is not in the JSON, say it is not on this wall. Do not invent emails, phone numbers, or instrument numbers. Do not give legal advice.\n\nKnowledge base JSON:\n" +
    kb;
  const hist = Array.isArray(history) ? history.slice(-8) : [];
  const prior = hist
    .map((h) => {
      const role = h && h.role === "assistant" ? "Assistant" : "User";
      return role + ": " + String((h && h.content) || "").slice(0, 4000);
    })
    .join("\n");
  const userText = (prior ? "Earlier in this chat:\n" + prior + "\n\n" : "") + String(message || "").slice(0, 4000);
  return runPickle(system + "\n\nUser question:\n" + userText);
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

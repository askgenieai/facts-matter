/**
 * Optional Facts Matter Legal API (Cloudflare Worker).
 * Routes:
 *   POST /chat        { message, specialist, history, mode }
 *   POST /challenge   { question, answer_html, specialist }
 *
 * Secrets: OPENCODE_API_KEY (paid/Go — free model is OpenCode-client only)
 *          GROQ_API_KEY or XAI_API_KEY or OPENAI_API_KEY
 * Vars: KB_URL (assistant-kb.json), CONTEXT_URL (legal-context.json),
 *       OPENCODE_BASE, OPENCODE_MODEL
 *
 * Live $0 path is the Mac Facts Matter AI proxy (scripts/assistant/big-pickle-proxy.mjs).
 * This worker is the hosted fallback after wrangler login. Without a key the
 * site already answers from the on-page keyword engine.
 */
const SYSTEM_PROMPT =
  "You are the Facts Matter AI assistant. You answer questions about defective title documents, correction instruments, named companies on this archive, and mortgage fraud in Dallas-Fort Worth using only the evidence in your knowledge base. You are not a lawyer. This is not legal advice. All content is from public records. BMG is Black Mann & Graham LLP (closing counsel, substitute trustee, 2905 Corporate Cir, Flower Mound TX). CarolCorp is Carol L. Ussery / PMG LLC / PMG Fund 1 / Private Mortgage Group. UWM is United Wholesale Mortgage, UWM Holdings Corp, NYSE: UWMC. McCarthy Holthus LLP is foreclosure counsel. SN Servicing is SN Servicing Corporation. Never say you do not know a named entity on this site. The site is operated by B&N Digital Holdings Trust. Built by JobGenie AI. Never print a homeowner personal name from the operator side.";

function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...cors() },
  });
}

function toHtml(text) {
  return (
    "<p>" +
    String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/\n\n/g, "</p><p>")
      .replace(/\n/g, "<br>") +
    "</p>"
  );
}

async function llm(env, messages) {
  const ocKey = env.OPENCODE_API_KEY;
  const ocBase = (env.OPENCODE_BASE || "https://opencode.ai/inference/openai/v1").replace(/\/$/, "");
  const model = env.OPENCODE_MODEL || "big-pickle";
  if (ocKey) {
    const res = await fetch(ocBase + "/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${ocKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.2,
        max_tokens: 4096,
      }),
    });
    const data = await res.json().catch(() => ({}));
    const text = data.choices?.[0]?.message?.content || "";
    if (text) return text;
  }
  const groq = env.GROQ_API_KEY;
  const xai = env.XAI_API_KEY;
  const openai = env.OPENAI_API_KEY;
  if (groq) {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${groq}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env.GROQ_MODEL || "llama-3.1-8b-instant",
        messages,
        temperature: 0.2,
      }),
    });
    const data = await res.json();
    return data.choices?.[0]?.message?.content || "";
  }
  if (xai) {
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${xai}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env.XAI_MODEL || "grok-4.7",
        messages,
        temperature: 0.2,
      }),
    });
    const data = await res.json();
    return data.choices?.[0]?.message?.content || "";
  }
  if (openai) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${openai}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env.OPENAI_MODEL || "gpt-4o-mini",
        messages,
        temperature: 0.2,
      }),
    });
    const data = await res.json();
    return data.choices?.[0]?.message?.content || "";
  }
  return "";
}

async function loadAssistantKb(env) {
  const kbUrl =
    env.KB_URL || "https://factsmatterproject.org/data/assistant-kb.json";
  const kb = await fetch(kbUrl).then((r) => r.json());
  const copy = { ...kb };
  delete copy.api;
  return JSON.stringify(copy);
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response("", { headers: cors() });
    const url = new URL(request.url);
    if (request.method !== "POST") return json({ error: "POST only" }, 405);

    if (url.pathname.endsWith("/challenge")) {
      const body = await request.json().catch(() => ({}));
      if (env.CHALLENGES) {
        const list = (await env.CHALLENGES.get("log", { type: "json" })) || { exchanges: [] };
        list.exchanges = [
          {
            at: new Date().toISOString(),
            question: String(body.question || "").slice(0, 4000),
            specialist: body.specialist || "analyst",
            answer_html: String(body.answer_html || "").slice(0, 20000),
          },
          ...(list.exchanges || []),
        ].slice(0, 200);
        await env.CHALLENGES.put("log", JSON.stringify(list));
      }
      return json({ ok: true, stored: Boolean(env.CHALLENGES) });
    }

    if (!url.pathname.endsWith("/chat")) return json({ error: "not found" }, 404);

    const body = await request.json().catch(() => ({}));
    let kb = "";
    try {
      kb = await loadAssistantKb(env);
    } catch {
      kb = "";
    }
    if (!kb) {
      try {
        const ctxUrl =
          env.CONTEXT_URL || "https://factsmatterproject.org/data/legal-context.json";
        const ctx = await fetch(ctxUrl).then((r) => r.json());
        kb = JSON.stringify({
          people: (ctx.people || []).slice(0, 35),
          patterns: ctx.patterns,
          assignments: ctx.assignments,
          entities: ctx.entities,
          statutes: ctx.statutes,
          portals: ctx.portals,
          knowledge: ctx.knowledge,
        });
      } catch {
        kb = "";
      }
    }
    const specialist = body.specialist || (body.mode === "challenge" ? "defender" : "assistant");
    const system =
      SYSTEM_PROMPT +
      "\n\nRespond as specialist: " +
      specialist +
      ". Mode: " +
      (body.mode || "assistant") +
      ".\n\nAnswer from this knowledge base JSON only. Cite instrument numbers and page paths that appear in it. If a fact is not in the JSON, say it is not on this wall. Do not invent emails, phone numbers, or instrument numbers. Do not give legal advice.\n\nKnowledge base JSON:\n" +
      kb;
    const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
    const messages = [
      { role: "system", content: system },
      ...history.map((h) => ({
        role: h.role === "assistant" ? "assistant" : "user",
        content: String(h.content || "").slice(0, 4000),
      })),
      { role: "user", content: String(body.message || "").slice(0, 4000) },
    ];
    const text = await llm(env, messages);
    if (!text) return json({ html: "", specialist, fallback: true, model: "facts-matter-ai" });
    return json({ html: toHtml(text), specialist, model: "facts-matter-ai" });
  },
};

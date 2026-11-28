/**
 * Optional Facts Matter Legal API (Cloudflare Worker).
 * Routes:
 *   POST /chat        { message, specialist, history, mode }
 *   POST /challenge   { question, answer_html, specialist }
 *
 * Secrets: GROQ_API_KEY (free) or XAI_API_KEY or OPENAI_API_KEY
 * Vars: CONTEXT_URL (https://askgenieai.github.io/facts-matter/data/legal-context.json)
 *
 * Without a key the site already answers from the on-page specialist engine.
 */
const SYSTEM_FALLBACK = `You are the Facts Matter Legal Team, operated by B&N Digital Holdings Trust, built by JobGenie AI. You have five specialist roles. Based on what the user asks, respond as the appropriate specialist. You know every instrument number, every entity, every crime pattern on this site. You know Texas Property Code, Texas Finance Code, DTPA, quiet title procedure, NMLS complaint process, AG complaint process, SEC tip process, and FBI IC3 referral process. You speak plain English. You are not a lawyer. You do not give legal advice. You explain public records and help people understand their options. Every claim you make can be verified by downloading the instrument from the evidence wall. When you cite a document, link to its download on the site.`;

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

async function llm(env, messages) {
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

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response("", { headers: cors() });
    const url = new URL(request.url);
    if (request.method !== "POST") return json({ error: "POST only" }, 405);

    if (url.pathname.endsWith("/challenge")) {
      const body = await request.json().catch(() => ({}));
      // Persistence needs KV binding CHALLENGES. Without it, the client still keeps a local log.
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
    let context = "";
    try {
      const ctxUrl = env.CONTEXT_URL || "https://askgenieai.github.io/facts-matter/data/legal-context.json";
      const ctx = await fetch(ctxUrl).then((r) => r.json());
      context = JSON.stringify({
        people: (ctx.people || []).slice(0, 35),
        patterns: ctx.patterns,
        assignments: ctx.assignments,
        entities: ctx.entities,
        statutes: ctx.statutes,
        portals: ctx.portals,
      }).slice(0, 24000);
    } catch (err) {
      context = "";
    }
    const system = `${SYSTEM_FALLBACK}\n\nPublic-record context (JSON):\n${context}`;
    const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
    const messages = [
      { role: "system", content: system },
      ...history.map((h) => ({ role: h.role === "assistant" ? "assistant" : "user", content: String(h.content || "").slice(0, 4000) })),
      { role: "user", content: String(body.message || "").slice(0, 4000) },
    ];
    const text = await llm(env, messages);
    if (!text) return json({ html: "", specialist: body.specialist || "analyst", fallback: true });
    const html = "<p>" + text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n\n/g, "</p><p>").replace(/\n/g, "<br>") + "</p>";
    return json({ html, specialist: body.specialist || "analyst" });
  },
};

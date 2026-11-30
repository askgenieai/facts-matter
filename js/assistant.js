(function () {
  if (typeof document === "undefined") return;

  var root = document.documentElement.getAttribute("data-root") || "./";
  var Engine = window.FactsMatterAssistantEngine;
  var kb = null;
  var engine = null;
  var api = "";
  var history = [];
  var queued = [];
  var open = false;
  try {
    if (sessionStorage.getItem("fm-assist-open") === "1") open = true;
  } catch (e) {}

  var wrap = document.querySelector("[data-fm-assist]");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.setAttribute("data-fm-assist", "");
    wrap.innerHTML =
      '<section class="fm-assist-panel" id="fm-assist-panel" role="dialog" aria-label="Big Pickle chat">' +
      '<header class="fm-assist-head">' +
      '<span class="fm-assist-live"><span class="fm-assist-dot" aria-hidden="true"></span> LIVE</span>' +
      '<button type="button" class="fm-assist-title" aria-expanded="false" aria-controls="fm-assist-log">' +
      "<strong>Big Pickle</strong>" +
      '<span class="fm-assist-sub">Facts Matter AI — ask about these documents</span>' +
      "</button>" +
      '<button class="fm-assist-toggle" type="button" aria-label="Open chat">+</button>' +
      "</header>" +
      '<div class="fm-assist-log" id="fm-assist-log" role="log" aria-live="polite"></div>' +
      '<div class="fm-assist-prompts"></div>' +
      '<form class="fm-assist-form">' +
      '<label class="skip" for="fm-assist-q">Your question</label>' +
      '<input class="fm-assist-input" id="fm-assist-q" name="q" type="text" required autocomplete="off" enterkeyhint="send" placeholder="Ask an address or a question">' +
      '<button class="btn fm-assist-send" type="submit">Ask</button>' +
      "</form>" +
      '<p class="fm-assist-foot">Not legal advice. Public records only.</p>' +
      "</section>";
    document.body.appendChild(wrap);
  }
  wrap.className = "fm-assist" + (open ? " is-open" : "");

  var titleBtn = wrap.querySelector(".fm-assist-title");
  var toggleBtn = wrap.querySelector(".fm-assist-toggle");
  var logEl = wrap.querySelector(".fm-assist-log");
  var form = wrap.querySelector(".fm-assist-form");
  var input = wrap.querySelector(".fm-assist-input");
  var promptsEl = wrap.querySelector(".fm-assist-prompts");
  if (titleBtn) titleBtn.setAttribute("aria-expanded", open ? "true" : "false");
  if (toggleBtn) {
    toggleBtn.setAttribute("aria-label", open ? "Minimize chat" : "Open chat");
    toggleBtn.textContent = open ? "–" : "+";
  }

  function persist() {
    try {
      sessionStorage.setItem("fm-assist-open", open ? "1" : "0");
    } catch (e) {}
  }

  function setOpen(on) {
    open = !!on;
    wrap.classList.toggle("is-open", open);
    titleBtn.setAttribute("aria-expanded", open ? "true" : "false");
    toggleBtn.setAttribute("aria-label", open ? "Minimize chat" : "Open chat");
    toggleBtn.textContent = open ? "–" : "+";
    persist();
    if (open) {
      setTimeout(function () {
        try {
          input.focus();
        } catch (e) {}
      }, 40);
    }
  }
  window.FactsMatterAssistantOpen = function () {
    setOpen(true);
  };

  function addMsg(role, html, typing) {
    var art = document.createElement("article");
    art.className = "fm-assist-msg fm-assist-" + role + (typing ? " is-typing" : "");
    var label = role === "user" ? "You" : (kb && (kb.dock_title || kb.identity)) || "Big Pickle";
    art.innerHTML = "<p class='fm-assist-role'>" + (Engine ? Engine.esc(label) : label) + "</p><div class='fm-assist-body'>" + html + "</div>";
    logEl.appendChild(art);
    logEl.scrollTop = logEl.scrollHeight;
    return art;
  }

  function localAnswer(text) {
    if (engine) return engine.answer(text);
    return {
      id: "loading",
      html: "<p>The evidence file is still loading. Ask again in a moment.</p>",
      people: []
    };
  }

  function paintBot(art, html, local) {
    if (!art || !art.parentNode) art = addMsg("bot", html);
    else art.querySelector(".fm-assist-body").innerHTML = html;
    art.classList.remove("is-typing");
    logEl.scrollTop = logEl.scrollHeight;
    history.push({ role: "assistant", content: String(html).replace(/<[^>]+>/g, " ") });
    if (local && local.people && local.people[0] && local.people[0].id && window.FactsMatterVisit) {
      window.FactsMatterVisit(local.people[0].id, local.id === "drafter" ? "complaint" : "assistant");
    }
    return art;
  }

  function needsAddress(text, local) {
    if (!local || local.id !== "property") return false;
    if (local.people && local.people.length) return false;
    return !/\d{2,}/.test(String(text || ""));
  }

  function localKnows(local) {
    return !!(
      local &&
      /^(entity|triple-stacking|double-selling|name-swapping|self-dealing|corrections|count)$/.test(local.id)
    );
  }

  function pickleLooksLost(html) {
    var t = String(html || "")
      .replace(/<[^>]+>/g, " ")
      .toLowerCase();
    return /i don['’]t (have|know)|do not know|don't have that|not sure who|i'm not familiar|no information on|i don't have/.test(
      t
    );
  }

  function askPickle(text, local, art) {
    function fallback() {
      paintBot(art, local && local.html ? local.html : "<p>Ask me again in a moment.</p>", local);
    }
    if (!api) {
      fallback();
      return;
    }
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () {
      if (ctrl) ctrl.abort();
    }, 35000);
    var prior = history.filter(function (h) {
      return h && h.role && h.content;
    }).slice(-8);
    var req = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "assistant",
        specialist: (local && local.id) || "assistant",
        message: text,
        history: prior
      })
    };
    if (ctrl) req.signal = ctrl.signal;
    fetch(api, req)
      .then(function (r) {
        return r.json();
      })
      .then(function (data) {
        if (data && data.html && !data.fallback && !pickleLooksLost(data.html)) {
          paintBot(art, data.html, local);
          return;
        }
        fallback();
      })
      .catch(function () {
        fallback();
      })
      .then(function () {
        clearTimeout(timer);
      });
  }

  function reply(text) {
    text = String(text || "").trim();
    if (!text) return;
    setOpen(true);
    addMsg("user", "<p>" + (Engine ? Engine.esc(text) : text) + "</p>");
    history.push({ role: "user", content: text });
    if (!engine) {
      queued.push(text);
      addMsg("bot", "<p>Loading the evidence file…</p>", true);
      return;
    }
    var local = localAnswer(text);
    if (needsAddress(text, local) || localKnows(local)) {
      paintBot(null, local.html, local);
      return;
    }
    var art = addMsg("bot", "<p>Looking that up…</p>", true);
    askPickle(text, local, art);
  }

  function toggle() {
    setOpen(!open);
  }
  titleBtn.addEventListener("click", function () {
    if (!open) setOpen(true);
  });
  toggleBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    toggle();
  });
  wrap.addEventListener("click", function () {
    if (!open) setOpen(true);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && open) setOpen(false);
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var text = (input.value || "").trim();
    if (!text) {
      setOpen(true);
      input.focus();
      return;
    }
    input.value = "";
    reply(text);
  });
  input.addEventListener("focus", function () {
    if (!open) setOpen(true);
  });

  function ready() {
    if (!engine) return;
    if (!logEl.querySelector(".fm-assist-msg")) {
      addMsg("bot", engine.welcome());
    }
    (kb.prompts || []).forEach(function (row) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = row[0];
      btn.setAttribute("data-ask", row[1] || row[0]);
      btn.addEventListener("click", function () {
        reply(btn.getAttribute("data-ask"));
      });
      promptsEl.appendChild(btn);
    });
    var leftover = queued.slice();
    queued = [];
    leftover.forEach(function (q) {
      var local = localAnswer(q);
      if (needsAddress(q, local) || localKnows(local)) {
        paintBot(null, local.html, local);
        return;
      }
      var art = addMsg("bot", "<p>Looking that up…</p>", true);
      askPickle(q, local, art);
    });
  }

  fetch(root + "data/assistant-kb.json?v=20261130e")
    .then(function (r) {
      return r.json();
    })
    .then(function (data) {
      kb = data || {};
      if (Engine) engine = Engine.createEngine(kb, { root: root });
      api = (kb.api && kb.api.chat) || "";
      input.placeholder = kb.placeholder || input.placeholder;
      var strong = wrap.querySelector(".fm-assist-title strong");
      var sub = wrap.querySelector(".fm-assist-sub");
      if (strong) strong.textContent = kb.dock_title || "Big Pickle";
      if (sub) sub.textContent = kb.dock_sub || "Facts Matter AI — ask about these documents";
      ready();
    })
    .catch(function () {
      kb = { identity: "Facts Matter AI" };
      if (Engine) engine = Engine.createEngine(kb, { root: root });
      addMsg(
        "bot",
        "<p>I'm the Facts Matter AI. The knowledge file did not load. Ask anyway — I will still refuse legal advice — or reload the page.</p>"
      );
    });
})();

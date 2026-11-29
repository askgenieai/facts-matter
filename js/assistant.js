(function () {
  if (typeof document === "undefined") return;
  if (document.querySelector("[data-fm-assist]")) return;

  var root = document.documentElement.getAttribute("data-root") || "./";
  var Engine = window.FactsMatterAssistantEngine;
  if (!Engine) return;

  var kb = null;
  var engine = null;
  var api = "";
  var history = [];
  var open = false;

  var wrap = document.createElement("div");
  wrap.className = "fm-assist";
  wrap.setAttribute("data-fm-assist", "");
  wrap.innerHTML =
    '<button class="fm-assist-launch" type="button" aria-expanded="false" aria-controls="fm-assist-panel">' +
    '<span class="fm-assist-pulse" aria-hidden="true"></span>' +
    '<span class="fm-assist-avatar" aria-hidden="true">█</span>' +
    '<span class="fm-assist-launch-copy">' +
    '<span class="fm-assist-launch-label">Facts Matter AI</span>' +
    '<span class="fm-assist-launch-sub">Ask about your title</span>' +
    "</span>" +
    "</button>" +
    '<section class="fm-assist-panel" id="fm-assist-panel" hidden>' +
    '<header class="fm-assist-head">' +
    '<span class="fm-assist-live"><span class="fm-assist-dot" aria-hidden="true"></span> LIVE</span>' +
    "<strong>Facts Matter AI</strong>" +
    '<button class="fm-assist-close" type="button" aria-label="Close chat">×</button>' +
    "</header>" +
    '<div class="fm-assist-log" role="log" aria-live="polite"></div>' +
    '<div class="fm-assist-prompts"></div>' +
    '<form class="fm-assist-form">' +
    '<label class="skip" for="fm-assist-q">Your question</label>' +
    '<input class="fm-assist-input" id="fm-assist-q" name="q" type="text" required autocomplete="off" placeholder="Street, name, instrument, or question">' +
    '<button class="btn fm-assist-send" type="submit">Ask</button>' +
    "</form>" +
    '<p class="fm-assist-foot">Not legal advice. Public records only.</p>' +
    "</section>";
  document.body.appendChild(wrap);

  var launch = wrap.querySelector(".fm-assist-launch");
  var panel = wrap.querySelector(".fm-assist-panel");
  var closeBtn = wrap.querySelector(".fm-assist-close");
  var logEl = wrap.querySelector(".fm-assist-log");
  var form = wrap.querySelector(".fm-assist-form");
  var input = wrap.querySelector(".fm-assist-input");
  var promptsEl = wrap.querySelector(".fm-assist-prompts");

  function addMsg(role, html, typing) {
    var art = document.createElement("article");
    art.className = "fm-assist-msg fm-assist-" + role + (typing ? " is-typing" : "");
    var label = role === "user" ? "You" : (kb && kb.identity) || "Facts Matter AI";
    art.innerHTML = "<p class='fm-assist-role'>" + Engine.esc(label) + "</p><div class='fm-assist-body'>" + html + "</div>";
    logEl.appendChild(art);
    logEl.scrollTop = logEl.scrollHeight;
    return art;
  }

  function setOpen(on) {
    open = !!on;
    wrap.classList.toggle("is-open", open);
    panel.hidden = !open;
    launch.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      setTimeout(function () {
        input.focus();
      }, 40);
    }
  }
  window.FactsMatterAssistantOpen = function () {
    setOpen(true);
  };

  function typingHtml() {
    return '<p class="fm-assist-cursor">composing<span class="fm-assist-blink">_</span></p>';
  }

  function finish(text, local, typing) {
    function paint(html) {
      if (typing && typing.parentNode) typing.parentNode.removeChild(typing);
      addMsg("bot", html);
      history.push({ role: "assistant", content: String(html).replace(/<[^>]+>/g, " ") });
      if (local.people && local.people[0] && local.people[0].id && window.FactsMatterVisit) {
        window.FactsMatterVisit(local.people[0].id, local.id === "drafter" ? "complaint" : "assistant");
      }
    }
    if (!api) {
      paint(local.html);
      return;
    }
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () {
      if (ctrl) ctrl.abort();
    }, 75000);
    var req = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "assistant",
        specialist: local.id,
        message: text,
        history: history.slice(-8)
      })
    };
    if (ctrl) req.signal = ctrl.signal;
    fetch(api, req)
      .then(function (r) {
        return r.json();
      })
      .then(function (data) {
        if (data && data.html) paint(data.html);
        else paint(local.html);
      })
      .catch(function () {
        paint(local.html);
      })
      .then(function () {
        clearTimeout(timer);
      });
  }

  function reply(text) {
    text = String(text || "").trim();
    if (!text || !engine) return;
    addMsg("user", "<p>" + Engine.esc(text) + "</p>");
    history.push({ role: "user", content: text });
    var typing = addMsg("bot", typingHtml(), true);
    var local = engine.answer(text);
    var wait = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 480;
    setTimeout(function () {
      finish(text, local, typing);
    }, wait);
  }

  launch.addEventListener("click", function () {
    setOpen(!open);
  });
  closeBtn.addEventListener("click", function () {
    setOpen(false);
    launch.focus();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && open) {
      setOpen(false);
      launch.focus();
    }
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var text = (input.value || "").trim();
    if (!text) return;
    input.value = "";
    reply(text);
  });

  fetch(root + "data/assistant-kb.json")
    .then(function (r) {
      return r.json();
    })
    .then(function (data) {
      kb = data || {};
      engine = Engine.createEngine(kb, { root: root });
      api = (kb.api && kb.api.chat) || "";
      input.placeholder = kb.placeholder || input.placeholder;
      addMsg("bot", engine.welcome());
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
    })
    .catch(function () {
      kb = { identity: "Facts Matter AI" };
      engine = Engine.createEngine(kb, { root: root });
      addMsg(
        "bot",
        "<p>I'm the Facts Matter AI. The knowledge file did not load. Ask anyway — I will still refuse legal advice — or reload the page.</p>"
      );
    });
})();

(function () {
  var floor = document.querySelector("[data-outreach]");
  if (!floor) return;
  var root = document.documentElement.getAttribute("data-root") || "./";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var state = null;
  var timer = 0;
  var cycle = 0;
  var typing = 0;

  function $(sel, el) {
    return (el || floor).querySelector(sel);
  }
  function $$(sel, el) {
    return Array.prototype.slice.call((el || floor).querySelectorAll(sel));
  }

  function stamp(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
  }

  function setActive(id) {
    $$(".ops-panel").forEach(function (panel) {
      var on = panel.getAttribute("data-agent") === id;
      panel.classList.toggle("is-on", on);
      panel.setAttribute("aria-expanded", on ? "true" : "false");
    });
  }

  function typeDraft(panel, text) {
    var pre = panel.querySelector(".ops-draft-body");
    if (!pre) return;
    window.clearInterval(typing);
    if (reduce || !text) {
      pre.textContent = text || "";
      return;
    }
    var i = 0;
    pre.textContent = "";
    typing = window.setInterval(function () {
      i += 3;
      pre.textContent = text.slice(0, i);
      if (i >= text.length) window.clearInterval(typing);
    }, 16);
  }

  function paint(data, expandId) {
    state = data;
    var agents = data.agents || [];
    if (!expandId) expandId = data.active_id || (agents[0] && agents[0].id);
    agents.forEach(function (agent) {
      var panel = floor.querySelector('.ops-panel[data-agent="' + agent.id + '"]');
      if (!panel) return;
      var status = agent.status || "idle";
      panel.setAttribute("data-status", status);
      var badge = panel.querySelector(".ops-status");
      if (badge) {
        badge.textContent = status;
        badge.setAttribute("data-status", status);
      }
      var target = panel.querySelector(".ops-target");
      if (target) target.textContent = (agent.target && agent.target.org) || "—";
      var count = panel.querySelector(".ops-count");
      if (count) count.textContent = String(agent.sent_count || 0);
      var last = panel.querySelector(".ops-last");
      if (last) last.textContent = stamp(agent.last_sent);
      var list = panel.querySelector(".ops-queue");
      if (list) {
        var q = agent.queue || [];
        list.innerHTML = q.length
          ? q
              .map(function (item) {
                return "<li>" + escapeHtml(item.org || "") + "</li>";
              })
              .join("")
          : "<li>Queue empty</li>";
      }
      var sub = panel.querySelector(".ops-draft-subject");
      var body = (agent.draft && agent.draft.body) || "";
      var subject = (agent.draft && agent.draft.subject) || "";
      if (sub) sub.textContent = subject;
      if (agent.id === expandId) typeDraft(panel, body);
      else {
        var pre = panel.querySelector(".ops-draft-body");
        if (pre) pre.textContent = body;
      }
    });
    var smtp = floor.querySelector(".ops-smtp");
    if (smtp) smtp.textContent = data.smtp_ready ? "Mailbox ready" : "Composing — send waits on a Facts Matter mailbox";
    var updated = floor.querySelector(".ops-updated");
    if (updated) updated.textContent = data.updated ? "Updated " + stamp(data.updated) : "";
    setActive(expandId);
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function step() {
    if (!state || !(state.agents || []).length) return;
    var ids = state.agents.map(function (a) {
      return a.id;
    });
    cycle = (cycle + 1) % ids.length;
    $$(".ops-panel").forEach(function (panel) {
      var on = panel.getAttribute("data-agent") === ids[cycle];
      panel.classList.toggle("is-on", on);
      panel.setAttribute("aria-expanded", on ? "true" : "false");
      var status = on ? "composing" : "idle";
      panel.setAttribute("data-status", status);
      var badge = panel.querySelector(".ops-status");
      if (badge) {
        badge.textContent = status;
        badge.setAttribute("data-status", status);
      }
    });
    var agent = state.agents[cycle];
    var panel = floor.querySelector('.ops-panel[data-agent="' + agent.id + '"]');
    if (panel && agent.draft) typeDraft(panel, agent.draft.body || "");
  }

  function boot(data) {
    var ids = (data.agents || []).map(function (a) {
      return a.id;
    });
    cycle = Math.max(0, ids.indexOf(data.active_id));
    paint(data, ids[cycle]);
    $$(".ops-panel").forEach(function (panel) {
      if (panel.getAttribute("data-agent") === ids[cycle]) return;
      panel.setAttribute("data-status", "scanning");
      var badge = panel.querySelector(".ops-status");
      if (badge) {
        badge.textContent = "scanning";
        badge.setAttribute("data-status", "scanning");
      }
    });
    window.setTimeout(function () {
      $$(".ops-panel").forEach(function (panel) {
        if (panel.classList.contains("is-on")) return;
        panel.setAttribute("data-status", "idle");
        var badge = panel.querySelector(".ops-status");
        if (badge) {
          badge.textContent = "idle";
          badge.setAttribute("data-status", "idle");
        }
      });
    }, 4200);
    window.clearInterval(timer);
    if (!reduce) timer = window.setInterval(step, 28000);
  }

  var embedded = $(".querySelector("script.ops-state");
  if (embedded && embedded.textContent) {
    try {
      boot(JSON.parse(embedded.textContent));
    } catch (err) {}
  }

  function pull() {
    return fetch(root + "data/outreach/state.json", { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("state");
        return res.json();
      });
  }

  pull()
    .then(boot)
    .catch(function () {});

  window.setInterval(function () {
    pull()
      .then(function (data) {
        var keep = (data.agents || [])[(cycle || 0) % (data.agents || []).length];
        paint(data, keep && keep.id);
      })
      .catch(function () {});
  }, 120000);
})();

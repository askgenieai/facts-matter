(function () {
  if (typeof document === "undefined") return;
  var roots = document.querySelectorAll("[data-survival]");
  if (!roots.length) return;

  var pageRoot = document.documentElement.getAttribute("data-root") || "./";
  var data = null;
  var tickTimer = 0;

  function fetchJson(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
  }

  function ago(iso) {
    if (!iso) return "packed at rebuild";
    var t = Date.parse(iso);
    if (!isFinite(t)) return "packed at rebuild";
    var sec = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (sec < 45) return "just now";
    if (sec < 90) return "1 min ago";
    if (sec < 3600) return Math.round(sec / 60) + " min ago";
    if (sec < 5400) return "1 hr ago";
    if (sec < 86400) return Math.round(sec / 3600) + " hr ago";
    var days = Math.round(sec / 86400);
    return days === 1 ? "1 day ago" : days + " days ago";
  }

  function tick() {
    if (!data || !data.agents) return;
    roots.forEach(function (rootEl) {
      (data.agents || []).forEach(function (ag) {
        var row = rootEl.querySelector('[data-surv-agent="' + ag.id + '"]');
        if (!row) return;
        var timeEl = row.querySelector("[data-surv-beat]");
        var verbEl = row.querySelector("[data-surv-verb]");
        var noteEl = row.querySelector("[data-surv-note]");
        var liveEl = row.querySelector("[data-surv-live]");
        if (timeEl) {
          timeEl.setAttribute("datetime", ag.heartbeat || "");
          timeEl.textContent = ago(ag.heartbeat);
        }
        if (verbEl && ag.verb) verbEl.textContent = ag.verb;
        if (noteEl) noteEl.textContent = ag.note || "";
        if (liveEl) liveEl.textContent = ag.status || "ALIVE";
        if (ag.id === "recruiter" && ag.verb === "HOLD") row.classList.add("is-hold");
        else row.classList.remove("is-hold");
      });
    });
  }

  function boot() {
    fetchJson(pageRoot + "data/survival.json")
      .then(function (json) {
        data = json;
        tick();
        if (tickTimer) window.clearInterval(tickTimer);
        tickTimer = window.setInterval(tick, 15000);
      })
      .catch(function () {});
  }

  boot();
})();

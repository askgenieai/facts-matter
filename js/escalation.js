(function () {
  if (typeof document === "undefined") return;
  var roots = document.querySelectorAll("[data-escalation]");
  if (!roots.length) return;

  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var pageRoot = document.documentElement.getAttribute("data-root") || "./";
  var data = null;
  var tickTimer = 0;

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function fetchJson(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
  }

  function blocks(pct) {
    var n = Math.max(0, Math.min(10, Math.round(Number(pct) / 10)));
    var out = "";
    var i;
    for (i = 0; i < n; i++) out += "█";
    for (i = n; i < 10; i++) out += "░";
    return out;
  }

  function weekIndex(now) {
    var start = Date.parse((data && data.week_start) || "") || 0;
    var ms = (data && data.week_ms) || 7 * 24 * 3600 * 1000;
    if (!start) return 1;
    var elapsed = Math.max(0, now - start);
    return Math.min(7, Math.floor(elapsed / ms) + 1);
  }

  function nextWeekAt(now) {
    var start = Date.parse((data && data.week_start) || "") || 0;
    var ms = (data && data.week_ms) || 7 * 24 * 3600 * 1000;
    if (!start) return 0;
    var idx = weekIndex(now);
    if (idx >= 7) return 0;
    return start + idx * ms;
  }

  function formatRemain(ms) {
    if (ms <= 0) return "00d 00h 00m 00s";
    var sec = Math.floor(ms / 1000);
    var d = Math.floor(sec / 86400);
    sec -= d * 86400;
    var h = Math.floor(sec / 3600);
    sec -= h * 3600;
    var m = Math.floor(sec / 60);
    sec -= m * 60;
    return d + "d " + pad(h) + "h " + pad(m) + "m " + pad(sec) + "s";
  }

  function weekMode(week, current, overlay) {
    var n = Number(week.week) || 0;
    if (n === current) return "current";
    if (n < current) {
      if (n === 1 && overlay && Number(overlay.sent) === 0) return "open";
      if (week.complete) return "done";
      return "open";
    }
    if (n >= 7) return "pending";
    return "queued";
  }

  function stateLabel(mode, week) {
    if (mode === "current") return "IN PROGRESS";
    if (mode === "done") return "COMPLETE";
    if (mode === "open") return "STILL OPEN";
    if (mode === "pending" || Number(week.week) >= 7) return "PENDING";
    return "QUEUED";
  }

  function applyMode(el, mode) {
    el.classList.remove("is-current", "is-done", "is-open", "is-queued", "is-pending");
    el.classList.add("is-" + mode);
    if (mode === "current") el.setAttribute("aria-expanded", el.getAttribute("aria-expanded") || "true");
  }

  function overlayWeek1(card, overlay) {
    if (!overlay) return;
    var sent = Number(overlay.sent) || 0;
    var queued = Number(overlay.queued) || 35;
    var pct = Number(overlay.pct);
    if (!isFinite(pct)) pct = 80;
    var fill = card.querySelector("[data-esc-fill]");
    var bar = card.querySelector("[data-esc-bar-i]");
    var cap = card.querySelector("[data-esc-caption]");
    var armed = overlay.armed ? "MAILBOX ARMED and SENDING" : "mailbox STANDBY";
    if (fill) fill.textContent = blocks(pct) + " IN PROGRESS";
    if (bar) {
      bar.style.width = pct + "%";
      var wrap = bar.parentElement;
      if (wrap && wrap.setAttribute) wrap.setAttribute("aria-valuenow", String(pct));
    }
    if (cap) {
      cap.textContent =
        queued + " identified · " + sent + " of " + queued + " reached · " + armed;
    }
  }

  function tickCountdown() {
    var now = Date.now();
    var current = weekIndex(now);
    var nextAt = nextWeekAt(now);
    var remain = nextAt ? Math.max(0, nextAt - now) : 0;
    var weeks = (data && data.weeks) || [];
    var nextWeek = weeks.filter(function (w) {
      return Number(w.week) === current + 1;
    })[0];
    var currentWeek = weeks.filter(function (w) {
      return Number(w.week) === current;
    })[0];

    roots.forEach(function (rootEl) {
      var clock = rootEl.querySelector("[data-esc-clock]");
      var nextEl = rootEl.querySelector("[data-esc-next]");
      var nowEl = rootEl.querySelector("[data-esc-now]");
      if (nowEl && currentWeek) nowEl.textContent = currentWeek.label;
      if (current >= 7) {
        if (clock) clock.textContent = "NO STOP DATE";
        if (nextEl) nextEl.textContent = "ACCELERATION — the operation does not stop.";
      } else {
        if (clock) clock.textContent = formatRemain(remain);
        if (nextEl) {
          nextEl.textContent = nextWeek
            ? nextWeek.label + " begins in"
            : "Next week begins in";
        }
      }
      rootEl.querySelectorAll("[data-week]").forEach(function (card) {
        var n = Number(card.getAttribute("data-week")) || 0;
        var week = weeks.filter(function (w) {
          return Number(w.week) === n;
        })[0] || { week: n };
        var mode = weekMode(week, current, data && data.overlay);
        applyMode(card, mode);
        var st = card.querySelector("[data-esc-state]");
        if (st) st.textContent = stateLabel(mode, week);
        var mark = card.querySelector("[data-esc-mark]");
        if (mark) {
          if (mode === "done") mark.textContent = "✓";
          else if (mode === "current") mark.textContent = "▶";
          else mark.textContent = "·";
        }
        if (n === 1) overlayWeek1(card, data && data.overlay);
      });
    });
  }

  function bindToggles(rootEl) {
    rootEl.querySelectorAll("[data-esc-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var card = btn.closest("[data-week]");
        if (!card) return;
        var open = card.getAttribute("aria-expanded") === "true";
        var next = open ? "false" : "true";
        card.setAttribute("aria-expanded", next);
        btn.setAttribute("aria-expanded", next);
      });
    });
  }

  function boot() {
    fetchJson(pageRoot + "data/escalation.json")
      .then(function (json) {
        data = json;
        roots.forEach(bindToggles);
        tickCountdown();
        if (tickTimer) window.clearInterval(tickTimer);
        tickTimer = window.setInterval(tickCountdown, reduced ? 1000 : 250);
      })
      .catch(function () {
        tickCountdown();
      });
  }

  boot();
})();

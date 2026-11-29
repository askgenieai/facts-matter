(function () {
  if (typeof document === "undefined") return;
  var roots = document.querySelectorAll("[data-incentive]");
  if (!roots.length) return;

  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var pageRoot = document.documentElement.getAttribute("data-root") || "./";
  var data = null;
  var logTimer = 0;
  var logSeq = 0;

  function fetchJson(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
  }

  function usd(n) {
    var x = Number(n);
    if (!isFinite(x)) x = 0;
    return x.toLocaleString("en-US", { style: "currency", currency: "USD" });
  }

  function currentId(unlocks) {
    var u = unlocks || {};
    if (u.all_settled) return "sustain";
    if (u.uwm_settled) return "expansion";
    if (u.carolcorp_settled) return "growth";
    return "survival";
  }

  function nextId(cur) {
    if (cur === "survival") return "growth";
    if (cur === "growth") return "expansion";
    if (cur === "expansion") return "sustain";
    return "";
  }

  function barPct(overlay, cur) {
    var o = overlay || {};
    if (cur === "sustain") return 100;
    if (cur === "expansion") return o.unlocks && o.unlocks.all_settled ? 100 : 0;
    if (cur === "growth") return o.unlocks && o.unlocks.uwm_settled ? 100 : 0;
    var gifts = Number(o.donations_total) || 0;
    var target = Number(o.runway_target_usd) || 50;
    var fill = target ? Math.min(100, Math.round((gifts / target) * 100)) : 0;
    if (o.unlocks && o.unlocks.carolcorp_settled) return 100;
    return fill;
  }

  function drivePct(overlay) {
    var gifts = Number((overlay || {}).donations_total) || 0;
    var target = Number((overlay || {}).runway_target_usd) || 50;
    if (!target) return 0;
    return Math.max(0, Math.min(100, Math.round((gifts / target) * 100)));
  }

  function applyDrive(overlay) {
    var d = drivePct(overlay);
    var sec = 1.4 - (d / 100) * 0.85;
    if (sec < 0.55) sec = 0.55;
    document.documentElement.style.setProperty("--fm-beat", sec.toFixed(2) + "s");
    document.documentElement.classList.toggle("is-drive-hot", d >= 40);
    document.querySelectorAll("[data-survival]").forEach(function (el) {
      el.setAttribute("data-drive", String(d));
    });
  }

  function maybeUnlockFlash(unlocks) {
    var key = "fm-inc-unlocks";
    var prev = {};
    try {
      prev = JSON.parse(sessionStorage.getItem(key) || "{}") || {};
    } catch (e) {
      prev = {};
    }
    var flipped = [];
    ["carolcorp_settled", "uwm_settled", "all_settled"].forEach(function (k) {
      if (unlocks && unlocks[k] && !prev[k]) flipped.push(k);
    });
    try {
      sessionStorage.setItem(key, JSON.stringify(unlocks || {}));
    } catch (e) {}
    return flipped;
  }

  function pickLog(id, n) {
    var logs = (data && data.logs && data.logs[id]) || [];
    if (!logs.length) return "";
    return logs[Math.abs(n) % logs.length];
  }

  function tickLogs() {
    if (!data) return;
    var ids = ["hunter", "recruiter", "builder", "guard", "legal", "intel"];
    ids.forEach(function (id, i) {
      var line = pickLog(id, logSeq + i);
      document.querySelectorAll('[data-surv-agent="' + id + '"] [data-surv-log]').forEach(function (el) {
        el.textContent = line;
      });
    });
    roots.forEach(function (rootEl) {
      var feed = rootEl.querySelector("[data-inc-feed]");
      if (!feed) return;
      var id = ids[logSeq % ids.length];
      var line = pickLog(id, logSeq);
      var li = document.createElement("li");
      li.innerHTML =
        '<span class="fm-inc-who">' +
        id.toUpperCase() +
        "</span><span class=\"fm-inc-msg\">" +
        line +
        "</span>";
      feed.insertBefore(li, feed.firstChild);
      while (feed.children.length > 6) feed.removeChild(feed.lastChild);
    });
    logSeq += 1;
  }

  function paint() {
    if (!data) return;
    var overlay = data.overlay || {};
    var unlocks = overlay.unlocks || data.unlocks || {};
    var cur = currentId(unlocks);
    var nxt = nextId(cur);
    var pct = barPct(overlay, cur);
    var flipped = maybeUnlockFlash(unlocks);
    applyDrive(overlay);

    roots.forEach(function (rootEl) {
      var modeEl = rootEl.querySelector("[data-inc-mode]");
      var balEl = rootEl.querySelector("[data-inc-balance]");
      var burnEl = rootEl.querySelector("[data-inc-burn]");
      var runEl = rootEl.querySelector("[data-inc-runway]");
      var barI = rootEl.querySelector("[data-inc-bar-i]");
      var barWrap = rootEl.querySelector("[data-inc-bar]");
      var cap = rootEl.querySelector("[data-inc-caption]");
      var nextEl = rootEl.querySelector("[data-inc-next]");
      if (modeEl) modeEl.textContent = (data.levels || []).filter(function (l) { return l.id === cur; })[0]
        ? (data.levels.filter(function (l) { return l.id === cur; })[0].mode)
        : "SURVIVAL MODE";
      if (balEl) balEl.textContent = usd(overlay.balance);
      if (burnEl) {
        burnEl.textContent =
          usd(overlay.planned_burn_usd) + " planned · " + usd(overlay.spent_today) + " spent";
      }
      if (runEl) {
        var days = overlay.runway_days;
        runEl.textContent =
          days == null ? "—" : days + " day" + (days === 1 ? "" : "s") + " at planned burn";
      }
      if (barI) barI.style.width = pct + "%";
      if (barWrap) barWrap.setAttribute("aria-valuenow", String(pct));
      if (nextEl) {
        var nextLevel = (data.levels || []).filter(function (l) { return l.id === nxt; })[0];
        nextEl.textContent = nextLevel ? nextLevel.mode : "SELF-SUSTAINING";
      }
      if (cap) {
        if (cur === "survival" && !(unlocks && unlocks.carolcorp_settled)) {
          cap.textContent =
            pct +
            "% of $" +
            Number(overlay.runway_target_usd || 50).toFixed(0) +
            " donation reserve. GROWTH MODE stays locked until a CarolCorp settlement is on the record.";
        } else {
          cap.textContent = pct + "% — next unlock on the published ladder";
        }
      }
      rootEl.querySelectorAll("[data-inc-level]").forEach(function (card) {
        var id = card.getAttribute("data-inc-level");
        card.classList.remove("is-current", "is-locked", "is-open", "is-unlocking");
        if (id === cur) {
          card.classList.add("is-current");
          card.setAttribute("aria-expanded", "true");
        } else {
          var unlocked =
            (id === "survival") ||
            (id === "growth" && unlocks.carolcorp_settled) ||
            (id === "expansion" && unlocks.uwm_settled) ||
            (id === "sustain" && unlocks.all_settled);
          card.classList.add(unlocked ? "is-open" : "is-locked");
        }
        if (
          (id === "growth" && flipped.indexOf("carolcorp_settled") >= 0) ||
          (id === "expansion" && flipped.indexOf("uwm_settled") >= 0) ||
          (id === "sustain" && flipped.indexOf("all_settled") >= 0)
        ) {
          card.classList.add("is-unlocking");
        }
      });
    });
  }

  function bind(rootEl) {
    rootEl.querySelectorAll("[data-inc-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var card = btn.closest("[data-inc-level]");
        if (!card) return;
        var open = card.getAttribute("aria-expanded") === "true";
        var next = open ? "false" : "true";
        card.setAttribute("aria-expanded", next);
        btn.setAttribute("aria-expanded", next);
      });
    });
  }

  function boot() {
    fetchJson(pageRoot + "data/incentive.json")
      .then(function (json) {
        data = json;
        roots.forEach(bind);
        paint();
        tickLogs();
        if (logTimer) window.clearInterval(logTimer);
        logTimer = window.setInterval(tickLogs, reduced ? 8000 : 4200);
      })
      .catch(function () {});
  }

  boot();
})();

/**
 * Never-stop dispatch terminal on the five target doors.
 * Named desks type on. Badges snap. Counties check off. The feed does not end.
 */
(function () {
  var rootEl = document.querySelector("[data-scrape]");
  if (!rootEl) return;

  var spec = {};
  try {
    var jsonEl = rootEl.querySelector("[data-scrape-json]");
    if (jsonEl) spec = JSON.parse(jsonEl.textContent || "{}");
  } catch (e) {
    spec = {};
  }

  var logEl = rootEl.querySelector("[data-scrape-log]");
  if (!logEl) return;

  var reduced =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var pass = 0;
  var lineIdx = 0;
  var MAX_LOG = 12;
  var running = true;

  var counties = {};
  (spec.counties || []).forEach(function (c) {
    counties[c.id] = {
      id: c.id,
      shown: 0,
      base: Number(c.target) || 0,
      target: Number(c.target) || 0,
      el: rootEl.querySelector('[data-county="' + c.id + '"]')
    };
  });

  var totals = {};
  (spec.totals || []).forEach(function (t) {
    totals[t.id] = {
      id: t.id,
      shown: 0,
      base: Number(t.target) || 0,
      target: Number(t.target) || 0,
      suffix: t.suffix || "",
      prefix: t.prefix || "",
      el: rootEl.querySelector('[data-total="' + t.id + '"]')
    };
  });

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function stamp() {
    var d = new Date();
    return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
  }

  function badgeClass(status) {
    return String(status || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function fmt(n) {
    return Math.round(Math.max(0, n)).toLocaleString("en-US");
  }

  function displayTotal(t, n) {
    return (t.prefix || "") + fmt(n) + (t.suffix || "");
  }

  function setCounty(id, n, state) {
    var c = counties[id];
    if (!c) return;
    c.shown = n;
    if (!c.el) return;
    var num = c.el.querySelector("[data-county-n]");
    if (num) {
      if (c.target <= 1 && n >= 1) num.textContent = "OK";
      else num.textContent = fmt(n);
    }
    var bar = c.el.querySelector("[data-county-bar]");
    if (bar) {
      var cap = Math.max(c.target, 1);
      var pct = Math.max(4, Math.min(100, (n / cap) * 100));
      if (n <= 0) pct = 0;
      bar.style.width = pct + "%";
    }
    c.el.setAttribute("data-state", state || (n >= c.target && c.target > 0 ? "done" : "scan"));
  }

  function setTotal(id, n) {
    var t = totals[id];
    if (!t) return;
    t.shown = n;
    if (t.el) t.el.textContent = displayTotal(t, n);
  }

  function setDesk(id, status) {
    if (!id || !status) return;
    var el = rootEl.querySelector('[data-desk="' + id + '"]');
    if (!el) return;
    el.setAttribute("data-status", status);
    var s = el.querySelector("[data-desk-status]");
    if (s) s.textContent = status;
  }

  function sumCounties() {
    var sum = 0;
    Object.keys(counties).forEach(function (id) {
      sum += counties[id].shown || 0;
    });
    return sum;
  }

  function tickTo(obj, target, ms, onstep, done) {
    target = Math.max(0, Math.round(target));
    if (reduced || target === Math.round(obj.shown || 0)) {
      obj.shown = target;
      if (onstep) onstep(target);
      if (done) done();
      return;
    }
    var start = obj.shown || 0;
    var t0 = performance.now();
    var dur = Math.max(380, Math.min(ms || 900, 1600));
    function frame(now) {
      var p = Math.min(1, (now - t0) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      var n = start + (target - start) * eased;
      obj.shown = n;
      if (onstep) onstep(n);
      if (p < 1) window.requestAnimationFrame(frame);
      else {
        obj.shown = target;
        if (onstep) onstep(target);
        if (done) done();
      }
    }
    window.requestAnimationFrame(frame);
  }

  function addLine(kind, status) {
    var p = document.createElement("p");
    p.className = "fm-scrape-line is-live";
    if (kind === "found" || kind === "total") p.classList.add("is-found");
    if (kind === "next" || kind === "alert") p.classList.add("is-alert");
    if (kind === "work") p.classList.add("is-work");
    if (kind === "send") p.classList.add("is-send");
    if (status) p.setAttribute("data-status", status);

    var ts = document.createElement("span");
    ts.className = "fm-scrape-ts";
    ts.textContent = stamp();

    var msg = document.createElement("span");
    msg.className = "fm-scrape-msg";

    p.appendChild(ts);
    p.appendChild(msg);

    var badge = null;
    if (status) {
      badge = document.createElement("span");
      badge.className = "fm-scrape-badge is-" + badgeClass(status);
      badge.setAttribute("data-badge", "");
      badge.setAttribute("aria-hidden", "true");
      badge.style.visibility = "hidden";
      p.appendChild(badge);
    }

    logEl.appendChild(p);
    while (logEl.children.length > MAX_LOG) logEl.removeChild(logEl.firstChild);
    Array.prototype.forEach.call(logEl.children, function (el, i, arr) {
      el.classList.toggle("is-live", i === arr.length - 1);
      el.classList.toggle("is-old", i < arr.length - 1);
    });
    return { p: p, msg: msg, badge: badge };
  }

  function revealBadge(badge, status, done) {
    if (badge && status) {
      badge.textContent = status;
      badge.style.visibility = "visible";
      badge.removeAttribute("aria-hidden");
    }
    if (done) done();
  }

  function typeInto(el, text, done) {
    text = String(text || "");
    if (reduced) {
      el.textContent = text;
      if (done) done();
      return;
    }
    var n = 0;
    function paint(showCursor) {
      el.textContent = text.slice(0, n);
      if (showCursor) {
        var cur = document.createElement("span");
        cur.className = "fm-scrape-cursor";
        cur.setAttribute("aria-hidden", "true");
        cur.textContent = "█";
        el.appendChild(cur);
      }
    }
    function step() {
      n += 1;
      paint(n < text.length);
      if (n < text.length) {
        var delay = /[.,!—:]/.test(text.charAt(n - 1)) ? 64 : 18;
        window.setTimeout(step, delay);
      } else if (done) done();
    }
    paint(true);
    window.setTimeout(step, 18);
  }

  function typeNode(node, text, done) {
    text = String(text || "");
    if (reduced) {
      node.textContent = text;
      if (done) done();
      return;
    }
    var n = 0;
    function step() {
      n += 1;
      node.textContent = text.slice(0, n);
      if (n < text.length) {
        var delay = /[.,!—:]/.test(text.charAt(n - 1)) ? 64 : 16;
        window.setTimeout(step, delay);
      } else if (done) done();
    }
    step();
  }

  function countedLine(el, text, target, onTick, done) {
    var parts = String(text || "").split("{n}");
    var prefix = parts[0] || "";
    var suffix = parts.slice(1).join("{n}");
    function afterPrefix() {
      var num = document.createElement("span");
      num.className = "fm-scrape-n";
      el.textContent = prefix;
      el.appendChild(num);
      var obj = { shown: 0 };
      tickTo(
        obj,
        target,
        420 + Math.min(1100, Math.abs(target) / 6),
        function (n) {
          num.textContent = fmt(n);
          if (onTick) onTick(n);
        },
        function () {
          if (!suffix) {
            if (done) done();
            return;
          }
          var rest = document.createTextNode("");
          el.appendChild(rest);
          typeNode(rest, suffix, done);
        }
      );
    }
    if (!prefix) afterPrefix();
    else typeInto(el, prefix, afterPrefix);
  }

  function finishLine(row, line, done) {
    revealBadge(row.badge, line.status, function () {
      if (line.desk && line.status) setDesk(line.desk, line.status);
      done();
    });
  }

  function runLine(line, done) {
    if (!line) {
      done();
      return;
    }
    if (line.county && counties[line.county]) setCounty(line.county, counties[line.county].shown, "scan");
    if (line.desk) {
      var live = line.status === "QUEUED" ? "QUEUED" : line.status === "SCANNING" ? "SCANNING" : line.status === "IN PROGRESS" ? "IN PROGRESS" : "SENDING";
      setDesk(line.desk, live);
    }

    if (line.kind === "found" && line.count && counties[line.count]) {
      var c = counties[line.count];
      var target = c.target;
      var rowF = addLine("found", line.status);
      var hasN = String(line.text || "").indexOf("{n}") !== -1;
      function finishFound() {
        setCounty(line.count, target, "done");
        if (totals.instruments) setTotal("instruments", sumCounties());
        if (totals.selfdeals && (line.count === "dallas" || line.count === "denton")) {
          setTotal("selfdeals", (counties.dallas ? counties.dallas.shown : 0) + (counties.denton ? counties.denton.shown : 0));
        }
        if (totals.complaints && line.count === "cfpb") setTotal("complaints", target);
        finishLine(rowF, line, done);
      }
      if (hasN) {
        countedLine(rowF.msg, line.text, target, function (n) {
          setCounty(line.count, n, "scan");
        }, finishFound);
      } else {
        typeInto(rowF.msg, line.text, function () {
          tickTo(c, Math.max(target, 1), 420, function (n) {
            setCounty(line.count, n, "scan");
          }, finishFound);
        });
      }
      return;
    }

    if (line.kind === "total" && line.total && totals[line.total]) {
      var t = totals[line.total];
      var rowT = addLine("total", line.status);
      var targetT = t.target;
      var hasNT = String(line.text || "").indexOf("{n}") !== -1;
      function finishTotal() {
        finishLine(rowT, line, done);
      }
      if (hasNT) {
        countedLine(rowT.msg, line.text, targetT, function (n) {
          setTotal(line.total, n);
        }, finishTotal);
      } else {
        typeInto(rowT.msg, line.text, function () {
          tickTo(t, targetT, 700, function (n) {
            setTotal(line.total, n);
          }, finishTotal);
        });
      }
      return;
    }

    var rowS = addLine(line.kind || "scan", line.status);
    typeInto(rowS.msg, line.text || "", function () {
      finishLine(rowS, line, done);
    });
  }

  function bumpTargets() {
    Object.keys(counties).forEach(function (id) {
      var c = counties[id];
      if (c.base < 90) return;
      var add = c.base >= 500 ? 3 + (pass % 7) : 2 + (pass % 3);
      c.target = c.base + add * pass;
    });
    Object.keys(totals).forEach(function (id) {
      var t = totals[id];
      if (id === "sanctions" || id === "states" || id === "shelves" || id === "households" || id === "selfdeals" || id === "drop") return;
      if (t.base < 90) return;
      var add;
      if (id === "families") add = 4 + (pass % 6);
      else if (id === "complaints") add = 6 + (pass % 9);
      else if (id === "instruments" || id === "files" || id === "wall") add = 8 + (pass % 11);
      else add = 5 + (pass % 8);
      t.target = t.base + add * pass;
    });
  }

  function next() {
    if (!running) return;
    var lines = spec.script || [];
    if (!lines.length) return;
    if (lineIdx >= lines.length) {
      pass += 1;
      lineIdx = 0;
      bumpTargets();
      Object.keys(counties).forEach(function (id) {
        if (counties[id].el) counties[id].el.setAttribute("data-state", "scan");
      });
    }
    var line = lines[lineIdx];
    lineIdx += 1;
    runLine(line, function () {
      var pause = line && line.pause;
      if (pause == null) {
        if (reduced) pause = 850;
        else if (line && line.status === "DELIVERED") pause = 640;
        else if (line && (line.kind === "found" || line.kind === "total")) pause = 480;
        else if (line && line.kind === "next") pause = 640;
        else if (line && line.kind === "send") pause = 520;
        else pause = 320;
      }
      window.setTimeout(next, pause);
    });
  }

  function clock() {
    var el = rootEl.querySelector("[data-scrape-clock]");
    if (!el) return;
    function tick() {
      var d = new Date();
      el.textContent = pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
    }
    tick();
    window.setInterval(tick, 1000);
  }

  clock();
  next();
})();

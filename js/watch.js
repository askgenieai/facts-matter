(function () {
  if (typeof document === "undefined") return;
  var rootEl = document.querySelector("[data-watch]");
  if (!rootEl) return;

  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var pageRoot = document.documentElement.getAttribute("data-root") || "./";
  var targetId = rootEl.getAttribute("data-watch") || "";
  var data = null;
  var target = null;
  var tickTimer = 0;
  var feedSeq = 0;
  var lastHuntMs = 0;

  function $(sel, el) {
    return (el || rootEl).querySelector(sel);
  }

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function clockNow() {
    var d = new Date();
    return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
  }

  function ago(iso) {
    if (!iso) return "";
    var t = Date.parse(iso);
    if (!isFinite(t)) return "";
    var sec = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (sec < 45) return "just now";
    if (sec < 90) return "1 min ago";
    if (sec < 3600) return Math.round(sec / 60) + " min ago";
    if (sec < 5400) return "1 hr ago";
    if (sec < 86400) return Math.round(sec / 3600) + " hr ago";
    var days = Math.round(sec / 86400);
    return days === 1 ? "1 day ago" : days + " days ago";
  }

  function fetchJson(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
  }

  function huntIso(key) {
    var last = data && data.hunt && data.hunt.last;
    if (key && last && last[key]) return last[key];
    return (data && data.hunt && data.hunt.updated) || (data && data.updated) || "";
  }

  function allTargets() {
    var t = (data && data.targets) || {};
    return ["carolcorp", "uwm", "rocket", "bmg", "mccarthy"]
      .map(function (id) {
        var row = t[id];
        if (!row) return null;
        if (!row.id) row.id = id;
        return row;
      })
      .filter(Boolean);
  }

  function squadTag(target) {
    var id = (target && target.id) || "";
    var map = {
      carolcorp: { squad: "CarolCorp / Carol Ussery", agent: "HUNTER" },
      uwm: { squad: "United Wholesale Mortgage / Cenlar", agent: "INTELLIGENCE" },
      rocket: { squad: "Rocket Mortgage", agent: "RECRUITER" },
      bmg: { squad: "Black Mann & Graham", agent: "HUNTER" },
      mccarthy: { squad: "McCARTHY HOLTHUS", agent: "INTELLIGENCE" }
    };
    return map[id] || { squad: (target && target.monitor_name) || "SQUAD", agent: "HUNTER" };
  }

  function prefixSquad(target, text) {
    if (targetId !== "all" || !target) return text;
    var s = squadTag(target);
    var line = String(text || "");
    if (line.indexOf(s.squad + " ") === 0) return line;
    return s.squad + " " + s.agent + " " + line;
  }

  function pick(arr, n) {
    if (!arr || !arr.length) return null;
    return arr[Math.abs(n) % arr.length];
  }

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function overlayHuntNotes() {
    if (!target || !target.sources) return;
    var hashes = (data.hunt && data.hunt.hashes) || {};
    target.sources.forEach(function (src) {
      var iso = huntIso(src.hunt);
      var rel = ago(iso);
      if (src.id === "nmls" && rel) src.note = "last check " + rel;
      if (src.id === "pmg") {
        var snap = hashes.pmg_wayback || hashes.pmg_baseline_wayback || "20261127230230";
        var post = ((data.intel) || []).some(function (it) {
          return /POST-NOTICE/i.test((it && it.title) || "");
        });
        src.verb = "MONITORING";
        if (post) {
          src.kind = "alert";
          src.dot = "red";
          src.note = "POST-NOTICE MODIFICATION — snapshot " + snap;
        } else {
          src.kind = "watch";
          src.dot = "green";
          src.note = "ONLINE — last snapshot Nov 27 — next check 2 hrs";
        }
      }
      if (src.id === "wayback" && hashes.pmg_wayback) {
        src.note = "baseline Nov 27 · tonight " + hashes.pmg_wayback;
      }
      var row = rootEl.querySelector('[data-watch-src="' + src.id + '"]');
      if (!row) return;
      if (src.id === "pmg") {
        var postRow = src.kind === "alert";
        row.classList.toggle("is-alert", postRow);
        row.classList.toggle("is-watch", !postRow);
        var dot = row.querySelector(".fm-watch-dot");
        if (dot) {
          dot.classList.toggle("is-red", postRow);
          dot.classList.toggle("is-green", !postRow);
          dot.classList.add("is-pulse");
        }
      }
      var verb = row.querySelector("[data-watch-verb]");
      if (!verb) return;
      var note = src.note ? " — " + src.note : "";
      if (src.id === "nmls" && rel) note = " — last check " + rel;
      verb.textContent = src.verb + note;
    });
  }

  function setTotals() {
    var totalEl = $("[data-watch-total]");
    var lastEl = $("[data-watch-last]");
    var chEl = $("[data-watch-changes]");
    var iso = (data.hunt && data.hunt.updated) || (data && data.updated) || "";
    lastHuntMs = Date.parse(iso) || 0;
    if (totalEl) {
      var n = targetId === "all" ? (data.home && data.home.total_sources) || 47 : (target && target.total_sources) || 0;
      if (targetId === "all") {
        n = allTargets().reduce(function (s, t) {
          return s + (t.sources || []).length;
        }, 0);
      }
      totalEl.textContent = String(n);
    }
    if (lastEl) lastEl.textContent = ago(iso) || "packed at rebuild";
    if (chEl) {
      var ch = 0;
      if (targetId === "all") {
        ch = allTargets().reduce(function (s, t) {
          return s + Number(t.changes_week || 0);
        }, 0);
      } else {
        ch = Number((target && target.changes_week) || 0);
      }
      chEl.textContent = String(ch);
    }
  }

  function fmtMoney(n) {
    var x = Number(n);
    if (!isFinite(x)) return "—";
    return "$" + x.toFixed(2);
  }

  function renderStock(stock) {
    var el = $("[data-watch-stock]");
    if (!el || !stock) return;
    var pct = Number(stock.pct_from_peak);
    var down = isFinite(pct) && pct < 0;
    var pctAbs = isFinite(pct) ? Math.abs(pct).toFixed(1) + "%" : "";
    el.hidden = false;
    el.innerHTML =
      '<span class="fm-watch-sym">' +
      (stock.symbol || "") +
      "</span> " +
      '<span class="fm-watch-px">' +
      fmtMoney(stock.last) +
      "</span> " +
      '<span class="fm-watch-chg">' +
      (down ? "▼ " : "▲ ") +
      pctAbs +
      " FROM PEAK</span>" +
      '<small>Last close ' +
      (stock.as_of || "") +
      (stock.peak ? " · peak " + fmtMoney(stock.peak) + " " + (stock.peak_label || "") : "") +
      (stock.source ? " · " + stock.source : "") +
      ". Live quote when the exchange feed answers; otherwise last close.</small>";
  }

  function tryLiveStock(stock) {
    if (!stock || !stock.symbol) return;
    var url =
      "https://query1.finance.yahoo.com/v8/finance/chart/" +
      encodeURIComponent(stock.symbol) +
      "?interval=1d&range=5d";
    fetch(url, { mode: "cors" })
      .then(function (r) {
        if (!r.ok) throw new Error("quote");
        return r.json();
      })
      .then(function (j) {
        var res = j && j.chart && j.chart.result && j.chart.result[0];
        var meta = res && res.meta;
        var price = meta && (meta.regularMarketPrice || meta.chartPreviousClose || meta.previousClose);
        if (!isFinite(Number(price))) return;
        var peak = Number(stock.peak);
        var next = Object.assign({}, stock, {
          last: Number(price),
          source: "live quote",
          as_of: "now"
        });
        if (isFinite(peak) && peak > 0) {
          next.pct_from_peak = Math.round(((Number(price) - peak) / peak) * 1000) / 10;
        }
        renderStock(next);
      })
      .catch(function () {});
  }

  function pushFeed(kind, text) {
    var list = $("[data-watch-feed]");
    if (!list || !text) return;
    var li = document.createElement("li");
    li.className = "fm-watch-line is-" + (kind || "scan");
    li.innerHTML =
      '<span class="fm-watch-ts">' +
      clockNow() +
      '</span><span class="fm-watch-msg">' +
      text.replace(/</g, "&lt;") +
      "</span>";
    list.insertBefore(li, list.firstChild);
    while (list.children.length > 14) list.removeChild(list.lastChild);
    if (kind === "alert") {
      li.classList.add("is-flash");
      window.setTimeout(function () {
        li.classList.remove("is-flash");
      }, 2400);
      var hit = text.match(/privatemortgagegroup|SN Servicing|UWMC|sanctions|HTTPS/i);
      if (hit) {
        var rows = rootEl.querySelectorAll("[data-watch-src]");
        for (var i = 0; i < rows.length; i++) {
          var label = (rows[i].getAttribute("data-watch-label") || "") + " " + (rows[i].textContent || "");
          if (/privatemortgagegroup/i.test(text) && /privatemortgagegroup/i.test(label)) {
            rows[i].classList.add("is-flash");
            flashOff(rows[i]);
          } else if (/SN Servicing/i.test(text) && /SN Servicing/i.test(label)) {
            rows[i].classList.add("is-flash");
            flashOff(rows[i]);
          } else if (/UWMC/i.test(text) && /UWMC/i.test(label)) {
            rows[i].classList.add("is-flash");
            flashOff(rows[i]);
          }
        }
      }
    }
  }

  function flashOff(el) {
    window.setTimeout(function () {
      el.classList.remove("is-flash");
    }, 2400);
  }

  function nextLine() {
    feedSeq += 1;
    var rng = mulberry32((Date.now() / 83 + feedSeq) | 0);
    var intel = (data && data.intel) || [];
    var homes = (data && data.households) || [];
    var people = (data && data.players) || [];
    var sources = [];
    var names = [];
    if (targetId === "all") {
      allTargets().forEach(function (t) {
        names.push(t.monitor_name);
        (t.sources || []).forEach(function (s) {
          sources.push({ target: t.monitor_name, id: t.id, row: t, src: s });
        });
        (t.feed || []).forEach(function (f) {
          intel = intel.concat([
            { title: f.text, kind: f.kind, query: t.monitor_name, row: t }
          ]);
        });
      });
    } else {
      sources = (target.sources || []).map(function (s) {
        return { target: target.monitor_name, src: s };
      });
      names = [target.monitor_name];
    }

    if (rng() > 0.62 && intel.length) {
      var it = pick(intel, (rng() * 99) | 0);
      var title = it.title || it.query || "finding";
      var q = it.query ? it.query + " — " : "";
      if (/POST-NOTICE/i.test(title)) {
        return { kind: "alert", text: prefixSquad(it.row, title) };
      }
      if (it.kind === "alert" || /CHANGE DETECTED|breach|plunges|sanctions/i.test(title)) {
        return { kind: "alert", text: prefixSquad(it.row, "CHANGE DETECTED — " + q + title) };
      }
      if (it.kind === "watch" || it.kind === "note" || /ONLINE|MONITORING|INFRASTRUCTURE|ARCHIVING|Wayback snapshot/i.test(title)) {
        var watchText = /^(MONITORING|ARCHIVING|INFRASTRUCTURE|ONLINE)\b/i.test(title) ? title : "MONITORING — " + title;
        return { kind: "watch", text: prefixSquad(it.row, watchText) };
      }
      return { kind: "scan", text: prefixSquad(it.row, "SCANNING — " + q + title) };
    }

    if (rng() > 0.4 && homes.length) {
      var h = pick(homes, (rng() * 77) | 0);
      var county = h.county || "Dallas";
      var homeLine = "scanning " + county + " County clerk, " + (h.street || h.name || "published household");
      return {
        kind: "scan",
        text: targetId === "all" ? "CAROLCORP HUNTER " + homeLine : "SCANNING — " + county + " County clerk, " + (h.street || h.name || "published household")
      };
    }

    if (rng() > 0.72 && people.length) {
      var p = pick(people, (rng() * 51) | 0);
      return {
        kind: "scan",
        text: targetId === "all" ? "BMG HUNTER scanning CFPB database, matching " + p : "SCANNING — CFPB database, matching " + p
      };
    }

    var row = pick(sources, (rng() * 61) | 0);
    if (row && row.src) {
      var s = row.src;
      var tag = targetId === "all" && row.target ? row.target + " · " : "";
      var note = s.note ? " — " + s.note : "";
      if (s.kind === "alert") {
        return { kind: "alert", text: prefixSquad(row.row, "CHANGE DETECTED — " + tag + s.label + note) };
      }
      var verb = (s.verb || "SCANNING").toLowerCase();
      return {
        kind: s.kind === "pending" ? "hold" : "scan",
        text: prefixSquad(row.row, verb + " " + s.label + note)
      };
    }

    return {
      kind: "watch",
      text: prefixSquad(allTargets()[feedSeq % 5], "WATCHING — " + (pick(names, feedSeq) || "named target"))
    };
  }

  function tick() {
    var line = nextLine();
    pushFeed(line.kind, line.text);
    overlayHuntNotes();
    var lastEl = $("[data-watch-last]");
    if (lastEl && lastHuntMs) lastEl.textContent = ago(new Date(lastHuntMs).toISOString());
  }

  function seedFeed() {
    var seeds = [];
    if (targetId === "all") {
      allTargets().forEach(function (t) {
        (t.feed || []).slice(0, 2).forEach(function (f) {
          seeds.push({ kind: f.kind, text: prefixSquad(t, f.text) });
        });
      });
    } else {
      seeds = (target.feed || []).slice();
    }
    if (!seeds.length) {
      seeds = [{ kind: "watch", text: "WATCHING — named target" }];
    }
    seeds
      .slice()
      .reverse()
      .forEach(function (f) {
        pushFeed(f.kind || "scan", f.text);
      });
  }

  function boot(json) {
    data = json || {};
    if (targetId === "all") {
      target = data.home || {};
    } else {
      target = (data.targets || {})[targetId] || {};
    }
    overlayHuntNotes();
    setTotals();
    if (target && target.stock) {
      renderStock(target.stock);
      tryLiveStock(target.stock);
    }
    var existing = $("[data-watch-feed]");
    if (existing && existing.children.length) {
      var stamps = existing.querySelectorAll(".fm-watch-ts");
      for (var i = 0; i < stamps.length; i++) stamps[i].textContent = clockNow();
    } else seedFeed();
    var ms = reduced ? 8000 : 1800;
    tickTimer = window.setInterval(tick, ms);
  }

  fetchJson(pageRoot + "data/watch.json")
    .then(boot)
    .catch(function () {
      boot({ targets: {}, home: {}, hunt: {}, intel: [], households: [] });
    });
})();

(function () {
  var floor = document.querySelector("[data-ops-floor]");
  if (!floor) return;

  var root = document.documentElement.getAttribute("data-root") || "./";
  var isFull = floor.getAttribute("data-ops-floor") === "full";
  var seed = null;
  var cfg = null;
  var live = { events: [] };
  var tel = {
    colony: {},
    war: {},
    warLog: { events: [] },
    outreach: { sends: [] },
    intel: { items: [] },
    challenges: { exchanges: [] },
    households: { households: [] },
    trafficLog: { samples: [], incoming_traffic: false },
    crew: {}
  };
  var feeds = {
    hunter: [],
    recruiter: [],
    builder: [],
    war: [],
    intel: [],
    guard: [],
    legal: []
  };
  var lastLine = {};
  var clockTimer = 0;
  var nextSend = null;
  var cadenceMs = 7 * 3600 * 1000;
  var pollMs = 15000;
  var tickMs = 3200;
  var liveMode = false;
  var launchLock = false;
  var freezeClock = 0;
  var mapBuilt = false;
  var T = {};
  var tickerBits = [];
  var typeTimer = 0;

  var HUNT_SOURCES = [
    { id: "reddit", label: "Reddit" },
    { id: "cfpb", label: "CFPB" },
    { id: "dallas", label: "Dallas Clerk" },
    { id: "collin", label: "Collin Clerk" },
    { id: "denton", label: "Denton Clerk" },
    { id: "google", label: "Google News" },
    { id: "court", label: "CourtListener" },
    { id: "nmls", label: "NMLS" },
    { id: "bbb", label: "BBB" },
    { id: "pmg", label: "PMG site" },
    { id: "edgar", label: "SEC EDGAR" },
    { id: "sos", label: "Texas SOS" }
  ];

  var INTEL_SCREENS = [
    "privatemortgagegroup.com",
    "NMLS 244917",
    "PACER NDTX",
    "Dallas County clerk",
    "Collin County clerk",
    "Texas SOS",
    "SEC EDGAR CIK 0001974172",
    "Wayback PMG"
  ];

  var MAP_OUTLINE =
    "M 48 188 C 58 96 128 42 208 48 C 286 54 348 96 368 158 C 386 214 358 276 308 312 C 248 348 150 340 88 296 C 40 258 36 222 48 188 Z";
  var MAP_ROADS = [
    "M 176 36 L 198 318",
    "M 36 214 L 372 232",
    "M 62 168 L 364 154",
    "M 118 86 C 220 68 304 112 334 186"
  ];

  function $(sel) {
    return floor.querySelector(sel);
  }

  function setText(sel, text) {
    var el = $(sel);
    if (el && text != null) el.textContent = String(text);
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function clockNow() {
    var d = new Date();
    return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
  }

  function reducedMotion() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function after(key, ms, fn) {
    if (T[key]) window.clearTimeout(T[key]);
    T[key] = window.setTimeout(fn, ms);
  }

  function bump(el, cls, ms) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    after("cls-" + cls + (el.getAttribute("data-panel") || el.getAttribute("data-stage") || ""), ms || 1600, function () {
      el.classList.remove(cls);
    });
  }

  function mulberry32(a) {
    return function () {
      var t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pick(arr, rng) {
    if (!arr || !arr.length) return null;
    return arr[Math.floor(rng() * arr.length)];
  }

  function fetchJson(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
  }

  function hh() {
    return (seed && seed.households) || [];
  }
  function ents() {
    return (seed && seed.entities) || [];
  }
  function ags() {
    return (seed && seed.agencies) || [];
  }
  function insts() {
    return (seed && seed.instruments) || [];
  }
  function groups() {
    return (seed && seed.wall_groups) || [];
  }
  function mons() {
    return (seed && seed.monitors) || (cfg && cfg.monitors) || [];
  }
  function stats() {
    return (seed && seed.statutes) || [];
  }
  function patterns() {
    return (seed && seed.patterns) || [];
  }

  function hunterTel() {
    return (tel.colony && tel.colony.hunter) || {};
  }
  function recTel() {
    return (tel.colony && tel.colony.recruiter) || {};
  }
  function guardTel() {
    return (tel.colony && tel.colony.guard) || {};
  }
  function sizeTel() {
    return (tel.colony && tel.colony.colony) || {};
  }
  function hhTel() {
    return (tel.colony && tel.colony.households) || {};
  }
  function builderTel() {
    return (tel.colony && tel.colony.builder) || {};
  }

  function sendArmed() {
    return !!recTel().send_armed;
  }

  function recChannels() {
    return recTel().channels || {};
  }

  function channelsArmed() {
    var ch = recChannels();
    return !!(ch.email && ch.text && ch.voice);
  }

  function smsSent() {
    var rec = recTel();
    var skip = (tel.colony && tel.colony.skip_trace) || {};
    return Number(rec.sms_sent || skip.sms_sent || 0);
  }

  function recruiterStatusLabel() {
    if (sendArmed() && smsSent() > 0) return "ARMED and SENDING";
    if (sendArmed()) return "ARMED";
    if (channelsArmed()) return "CHANNELS ARMED — SEND HOLD";
    return "NOT ARMED";
  }

  function liveFor(agent) {
    var ev = (live && live.events) || [];
    if (!ev.length) return null;
    var out = [];
    for (var i = 0; i < ev.length; i++) {
      if (ev[i] && ev[i].agent === agent) out.push(ev[i]);
    }
    return out.length ? out : null;
  }

  function feedLimit() {
    return isFull ? 3 : 8;
  }

  function pushLine(agent, text, kind, silent) {
    if (!text) return;
    if (lastLine[agent] === text) return;
    lastLine[agent] = text;
    var row = { at: clockNow(), text: text, kind: kind || "scan" };
    var list = feeds[agent] || (feeds[agent] = []);
    list.unshift(row);
    if (list.length > 14) list.length = 14;
    renderFeed(agent);
    setText('[data-ops-caption="' + agent + '"]', text);
    if (!silent && isFull) cueStage(agent, text, kind);
  }

  function renderFeed(agent) {
    var ul = $('[data-ops-feed="' + agent + '"]');
    if (!ul) return;
    var liveEv = liveFor(agent);
    var rows = liveEv
      ? liveEv
          .slice()
          .reverse()
          .slice(0, feedLimit())
          .map(function (e) {
            return {
              at: e.at ? String(e.at).replace("T", " ").slice(11, 19) : clockNow(),
              text: e.text || e.public || "",
              kind: e.kind || "scan"
            };
          })
      : (feeds[agent] || []).slice(0, feedLimit());
    ul.innerHTML = rows
      .map(function (r, i) {
        var cls =
          "ops-live-line" +
          (r.kind === "alert" ? " is-alert" : r.kind === "hold" ? " is-hold" : r.kind === "ok" ? " is-ok" : "") +
          (i === 0 ? " is-now" : "");
        return '<li class="' + cls + '"><time>' + r.at + "</time><span>" + escapeHtml(r.text) + "</span></li>";
      })
      .join("");
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function daysActive() {
    var launch = (cfg && cfg.launch_at) || (tel.war && tel.war.started_at) || "2026-11-28T06:00:00Z";
    var ms = Date.now() - new Date(launch).getTime();
    if (!isFinite(ms) || ms < 0) ms = 0;
    var days = Math.floor(ms / 86400000);
    var hours = Math.floor((ms % 86400000) / 3600000);
    if (days < 1) return hours + "h";
    return days + "d " + hours + "h";
  }

  function agoLabel(iso) {
    if (!iso) return "—";
    var ms = Date.now() - new Date(iso).getTime();
    if (!isFinite(ms) || ms < 0) return "just now";
    var min = Math.floor(ms / 60000);
    if (min < 1) return "just now";
    if (min < 60) return min + " min ago";
    var hrs = Math.floor(min / 60);
    if (hrs < 48) return hrs + "h ago";
    return Math.floor(hrs / 24) + "d ago";
  }

  function hopTarget(iso, hours) {
    var target = iso ? new Date(iso) : null;
    if (!target || isNaN(target.getTime())) return null;
    var step = (Number(hours) || 7) * 3600 * 1000;
    cadenceMs = step;
    if (target.getTime() < Date.now() && step) {
      var hops = Math.floor((Date.now() - target.getTime()) / step) + 1;
      target = new Date(target.getTime() + hops * step);
    }
    return target;
  }

  function drawClock() {
    var el = $("[data-ops-countdown]");
    if (!el || !nextSend) return;
    if (freezeClock && Date.now() < freezeClock) {
      el.textContent = "00:00:00";
      return;
    }
    var ms = nextSend.getTime() - Date.now();
    if (ms <= 0) {
      el.textContent = "00:00:00";
      if (!launchLock) {
        launchLock = true;
        freezeClock = Date.now() + 1400;
        fireWarLaunch();
        nextSend = new Date(Date.now() + (cadenceMs || 7 * 3600 * 1000));
        after("launch-unlock", 2200, function () {
          launchLock = false;
        });
      }
      return;
    }
    var s = Math.floor(ms / 1000);
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    el.textContent = pad(h) + ":" + pad(m) + ":" + pad(sec);
  }

  function hhStatus(id) {
    var rows = (tel.households && tel.households.households) || [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].id === id) return rows[i].status || "NOT_REACHED";
    }
    var list = hh();
    for (var j = 0; j < list.length; j++) {
      if (list[j].id === id) return list[j].status || "NOT_REACHED";
    }
    return "NOT_REACHED";
  }

  function hhFromText(text) {
    var list = hh();
    var t = String(text || "");
    for (var i = 0; i < list.length; i++) {
      if ((list[i].street && t.indexOf(list[i].street) !== -1) || (list[i].name && t.indexOf(list[i].name) !== -1)) {
        return list[i];
      }
    }
    return pick(list, mulberry32(Date.now() & 0xffff));
  }

  function sourceFromText(text) {
    var t = String(text || "").toLowerCase();
    if (t.indexOf("cfpb") !== -1) return HUNT_SOURCES[1];
    if (t.indexOf("reddit") !== -1) return HUNT_SOURCES[0];
    if (t.indexOf("collin") !== -1) return HUNT_SOURCES[3];
    if (t.indexOf("denton") !== -1) return HUNT_SOURCES[4];
    if (t.indexOf("dallas") !== -1 || t.indexOf("clerk") !== -1) return HUNT_SOURCES[2];
    if (t.indexOf("google") !== -1 || t.indexOf("news") !== -1) return HUNT_SOURCES[5];
    if (t.indexOf("court") !== -1) return HUNT_SOURCES[6];
    if (t.indexOf("nmls") !== -1) return HUNT_SOURCES[7];
    if (t.indexOf("bbb") !== -1) return HUNT_SOURCES[8];
    if (t.indexOf("pmg") !== -1 || t.indexOf("privatemortgage") !== -1) return HUNT_SOURCES[9];
    if (t.indexOf("edgar") !== -1 || t.indexOf("sec") !== -1) return HUNT_SOURCES[10];
    if (t.indexOf("sos") !== -1) return HUNT_SOURCES[11];
    return pick(HUNT_SOURCES, mulberry32(Date.now() & 0xfff));
  }

  function cueStage(agent, text, kind) {
    if (!isFull || reducedMotion()) return;
    if (agent === "hunter") hunterFlip(text);
    else if (agent === "recruiter") recruiterAct(text);
    else if (agent === "builder") builderAct(text);
    else if (agent === "guard") guardWatch(text, kind);
    else if (agent === "intel") intelScan(text, kind);
    else if (agent === "legal") legalType(text);
    else if (agent === "war") warPrep(text);
  }

  function hunterFlip(text) {
    var stage = $('[data-stage="hunter"]');
    var card = $("[data-ops-card]");
    if (!stage || !card) return;
    var src = sourceFromText(text);
    card.textContent = src ? src.label : "SCAN";
    stage.classList.remove("is-hit", "is-file");
    void stage.offsetWidth;
    var hit = /cfpb|clerk|instrument|match/i.test(text);
    stage.classList.add("is-flip");
    if (hit) {
      after("hunt-hit", 480, function () {
        stage.classList.add("is-hit");
        after("hunt-file", 700, function () {
          stage.classList.add("is-file");
          after("hunt-reset", 900, function () {
            stage.classList.remove("is-flip", "is-hit", "is-file");
          });
        });
      });
    } else {
      after("hunt-reset", 1400, function () {
        stage.classList.remove("is-flip", "is-hit", "is-file");
      });
    }
  }

  function recruiterMode(text) {
    var t = String(text || "").toLowerCase();
    if (t.indexOf("voice") !== -1 || t.indexOf("phone") !== -1) return "phone";
    if (t.indexOf("text") !== -1 || t.indexOf("sms") !== -1) return "sms";
    var n = Date.now() % 7;
    if (n === 0) return "phone";
    if (n === 1) return "sms";
    return "env";
  }

  function recruiterAct(text) {
    var stage = $('[data-stage="recruiter"]');
    if (!stage) return;
    var h = hhFromText(text);
    var addr = h ? h.street + ", " + h.city : "queued household";
    setText("[data-ops-env-addr]", addr);
    setText("[data-ops-rec-confirm]", "");
    pulseDot(h && h.id);
    var mode = recruiterMode(text);
    stage.className = "ops-stage ops-stage-recruiter is-compose is-" + mode;
    after("rec-seal", 650, function () {
      stage.classList.add("is-seal");
    });
    after("rec-fly", 1250, function () {
      if (sendArmed()) {
        stage.classList.add("is-sent");
        setText("[data-ops-rec-confirm]", "SENT ✓");
      } else {
        stage.classList.add("is-hold");
        if (mode === "phone") setText("[data-ops-rec-confirm]", "HELD ✓ no voice drop");
        else if (mode === "sms") setText("[data-ops-rec-confirm]", "HELD ✓ text not sent");
        else setText("[data-ops-rec-confirm]", "HELD ✓ mailbox not armed");
      }
    });
    after("rec-reset", 2900, function () {
      stage.className = "ops-stage ops-stage-recruiter";
      setText("[data-ops-rec-confirm]", "");
    });
  }

  function builderAct(text) {
    var stage = $('[data-stage="builder"]');
    if (!stage) return;
    var reject = /reject|screenshot|bin/i.test(text);
    var ins = "";
    var m = String(text || "").match(/(\d{4,}[-]?\d+)/);
    if (m) ins = m[1];
    setText("[data-ops-builder-doc]", ins || "instrument");
    stage.classList.remove("is-verify", "is-stamp", "is-place", "is-reject");
    void stage.offsetWidth;
    if (reject) {
      stage.classList.add("is-reject");
      setText("[data-ops-stamp]", "REJECT ✕");
    } else {
      stage.classList.add("is-verify");
      setText("[data-ops-stamp]", "VERIFIED ✓");
      after("bld-stamp", 700, function () {
        stage.classList.add("is-stamp");
      });
      after("bld-place", 1300, function () {
        stage.classList.add("is-place");
        glowBrick();
      });
    }
    after("bld-reset", 2400, function () {
      stage.classList.remove("is-verify", "is-stamp", "is-place", "is-reject");
    });
  }

  function glowBrick() {
    var bricks = floor.querySelectorAll(".ops-brick");
    if (!bricks.length) return;
    var i = Math.floor(Math.random() * bricks.length);
    bricks[i].classList.remove("is-glow");
    void bricks[i].getBoundingClientRect();
    bricks[i].classList.add("is-glow");
    after("brick", 1600, function () {
      if (bricks[i]) bricks[i].classList.remove("is-glow");
    });
  }

  function guardWatch(text, kind) {
    var stage = $('[data-stage="guard"]');
    var bubble = $("[data-ops-bubble]");
    if (!stage) return;
    var active = Number(guardTel().challenges || 0) > 0 || kind === "alert";
    if (bubble) bubble.textContent = text || "Shield holding";
    stage.classList.remove("is-growl", "is-perk");
    void stage.offsetWidth;
    if (active) {
      stage.classList.add("is-growl");
      after("guard-down", 2200, function () {
        stage.classList.remove("is-growl");
      });
    } else {
      stage.classList.add("is-perk");
      after("guard-perk", 1200, function () {
        stage.classList.remove("is-perk");
      });
    }
  }

  function intelScan(text, kind) {
    var stage = $('[data-stage="intel"]');
    var screens = floor.querySelectorAll("[data-screen]");
    if (!stage) return;
    var i = Date.now() % INTEL_SCREENS.length;
    var n;
    for (n = 0; n < screens.length; n++) {
      screens[n].textContent = INTEL_SCREENS[(i + n) % INTEL_SCREENS.length];
      screens[n].classList.remove("is-flash");
    }
    stage.classList.add("is-scan");
    if (kind === "alert" || /CHANGE DETECTED/i.test(text)) {
      var hit = screens[0];
      if (hit) {
        if (/privatemortgagegroup|wayback/i.test(text)) hit = screens[0];
        else if (/nmls/i.test(text)) hit = screens[1] || hit;
        else if (/pacer|docket/i.test(text)) hit = screens[2] || hit;
        else if (/clerk/i.test(text)) hit = screens[3] || hit;
        hit.classList.add("is-flash");
      }
      stage.classList.add("is-alert");
      after("intel-alert", 1800, function () {
        stage.classList.remove("is-alert");
      });
    }
    after("intel-scan", 1400, function () {
      stage.classList.remove("is-scan");
    });
  }

  function legalType(text) {
    var el = $("[data-ops-type]");
    var stage = $('[data-stage="legal"]');
    if (!el) return;
    if (typeTimer) window.clearInterval(typeTimer);
    el.textContent = "";
    if (stage) {
      stage.classList.remove("is-ready");
      stage.classList.add("is-typing");
    }
    var i = 0;
    var step = reducedMotion() ? text.length : 2;
    typeTimer = window.setInterval(function () {
      i += step;
      el.textContent = String(text).slice(0, i);
      if (i >= String(text).length) {
        window.clearInterval(typeTimer);
        typeTimer = 0;
        if (stage) {
          stage.classList.remove("is-typing");
          stage.classList.add("is-ready");
          after("legal-ready", 1600, function () {
            stage.classList.remove("is-ready");
          });
        }
        growShelf();
      }
    }, 16);
  }

  function growShelf() {
    var books = floor.querySelectorAll(".ops-book");
    if (!books.length) return;
    var i = Math.floor(Math.random() * books.length);
    books[i].classList.remove("is-in");
    void books[i].getBoundingClientRect();
    books[i].classList.add("is-in");
  }

  function warPrep(text) {
    var stage = $('[data-stage="war"]');
    if (!stage) return;
    stage.classList.add("is-prep");
    after("war-prep", 900, function () {
      stage.classList.remove("is-prep");
    });
  }

  function fireWarLaunch() {
    var stage = $('[data-stage="war"]');
    var msg = sendArmed() ? "SENT ✓" : "QUEUE ADVANCE — mailbox not armed";
    setText("[data-ops-launch-banner]", msg);
    if (stage) bump(stage, "is-launch", 1800);
    var q = $("[data-ops-queue]");
    if (q) bump(q, "is-advance", 900);
    var next = ($("[data-ops-next]") || {}).textContent || "";
    pushTicker(clockNow() + "  " + msg + (next ? "  " + next : ""));
    pushLine("war", sendArmed() ? "Package launched — " + next : "Queue advanced — mailbox not armed — " + next, sendArmed() ? "ok" : "hold", true);
  }

  function pushTicker(text) {
    if (!text) return;
    tickerBits.unshift(text);
    if (tickerBits.length > 8) tickerBits.length = 8;
    renderTicker();
  }

  function renderTicker() {
    var el = $("[data-ops-ticker]");
    if (!el) return;
    var bits = tickerBits.slice();
    if (!bits.length) {
      bits = sendArmed()
        ? [
            "ACTIVE — ARMED and SENDING — " +
              smsSent() +
              " texts — " +
              (recTel().household_sent || 0) +
              " of " +
              (recTel().household_queued || 35) +
              " contacted — TEXT live"
          ]
        : ["STANDBY — mailbox not armed — 2,127 documents on the wall — 35 homeowners queued — 0 sent — clock live"];
    }
    var line = bits.join("     ·     ") + "     ·     ";
    el.innerHTML = "<span>" + escapeHtml(line) + "</span><span>" + escapeHtml(line) + "</span>";
  }

  function pulseDot(id) {
    if (!id) return;
    var dot = floor.querySelector('[data-dot="' + id + '"]');
    if (!dot) return;
    dot.classList.remove("is-pulse");
    void dot.getBoundingClientRect();
    dot.classList.add("is-pulse");
    after("dot-" + id, 2200, function () {
      if (hhStatus(id) === "NOT_REACHED") dot.classList.remove("is-pulse");
    });
    var cap = $('[data-ops-caption="map"]');
    var h = null;
    var list = hh();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) h = list[i];
    if (cap && h) cap.textContent = "Composing — " + h.street + ", " + h.city;
  }

  function svgEl(name, attrs) {
    var n = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }

  function buildWall() {
    var g = $("[data-ops-wall-bricks]");
    if (!g || g.childNodes.length) return;
    var r, c;
    for (r = 0; r < 6; r++) {
      for (c = 0; c < 11; c++) {
        var rect = svgEl("rect", {
          x: String(164 + c * 11.2 + (r % 2 ? 5 : 0)),
          y: String(94 - r * 8.2),
          width: "10.4",
          height: "7.4",
          rx: "0.6",
          class: "ops-brick is-set"
        });
        g.appendChild(rect);
      }
    }
  }

  function buildShelf() {
    var g = $("[data-ops-shelf]");
    if (!g || g.childNodes.length) return;
    var i;
    for (i = 0; i < 8; i++) {
      var h = 10 + ((i * 7) % 12);
      g.appendChild(
        svgEl("rect", {
          x: String(18 + i * 9),
          y: String(118 - h),
          width: "7",
          height: String(h),
          class: "ops-book" + (i < (stats().length || 4) ? " is-in" : "")
        })
      );
    }
  }

  function renderMap() {
    var svg = $("[data-ops-map]");
    if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.appendChild(svgEl("rect", { x: "0", y: "0", width: "400", height: "340", class: "ops-map-bg" }));
    svg.appendChild(svgEl("path", { d: MAP_OUTLINE, class: "ops-map-land" }));
    MAP_ROADS.forEach(function (d) {
      svg.appendChild(svgEl("path", { d: d, class: "ops-map-road" }));
    });
    svg.appendChild(
      svgEl("text", {
        x: "200",
        y: "22",
        class: "ops-map-title",
        "text-anchor": "middle"
      })
    );
    svg.lastChild.textContent = "DFW METRO — 35 PROPERTIES";
    var labels = [
      { t: "Dallas", x: 210, y: 188 },
      { t: "Garland", x: 278, y: 132 },
      { t: "Mesquite", x: 292, y: 198 },
      { t: "Irving", x: 142, y: 168 },
      { t: "Lancaster", x: 198, y: 268 },
      { t: "Sanger", x: 118, y: 58 },
      { t: "Justin", x: 62, y: 108 }
    ];
    labels.forEach(function (lb) {
      var tx = svgEl("text", { x: String(lb.x), y: String(lb.y), class: "ops-map-label" });
      tx.textContent = lb.t;
      svg.appendChild(tx);
    });
    var byId = {};
    hh().forEach(function (h) {
      var x = (Number(h.x) / 100) * 400;
      var y = (Number(h.y) / 100) * 340;
      if (!isFinite(x) || !isFinite(y)) return;
      byId[h.id] = { x: x, y: y, h: h };
    });
    patterns().forEach(function (p) {
      var ids = p.ids || [];
      if (ids.length < 2) return;
      var d = "";
      ids.forEach(function (id, i) {
        var pt = byId[id];
        if (!pt) return;
        d += (i ? " L " : "M ") + pt.x.toFixed(1) + " " + pt.y.toFixed(1);
      });
      if (d) svg.appendChild(svgEl("path", { d: d, class: "ops-map-link ops-map-link-" + (p.id || "p") }));
    });
    hh().forEach(function (h) {
      var pt = byId[h.id];
      if (!pt) return;
      var st = hhStatus(h.id);
      var cls = "ops-dot";
      if (st === "ACTIVE") cls += " is-active";
      else if (st === "ENGAGED") cls += " is-engaged";
      else if (st === "DELIVERED" || st === "CONTACTED") cls += " is-contacted";
      var c = svgEl("circle", {
        cx: String(pt.x),
        cy: String(pt.y),
        r: "5.6",
        class: cls,
        "data-dot": h.id
      });
      c.setAttribute("data-dot", h.id);
      var title = svgEl("title", {});
      title.textContent = h.name + " — " + h.street + ", " + h.city;
      c.appendChild(title);
      svg.appendChild(c);
    });
    mapBuilt = true;
  }

  function renderStats() {
    var docs = sizeTel().documents != null ? sizeTel().documents : 2127;
    var homes = sizeTel().homeowners != null ? sizeTel().homeowners : 35;
    var sent = smsSent();
    if (!sent) sent = Number(recTel().sent || 0);
    var filed = cfg && cfg.complaints_counted ? Number(cfg.complaints_filed || 0) : 0;
    var dl = cfg && cfg.downloads_counted ? Number(cfg.downloads || 0) : null;
    var wow = ((sizeTel().wow || {}).documents) || 0;
    setText("[data-ops-docs]", docs.toLocaleString());
    setText("[data-ops-homes]", homes);
    setText("[data-ops-sent]", sent);
    setText("[data-ops-filed]", filed);
    setText("[data-ops-downloads]", dl == null ? "not counted" : String(dl));
    setText("[data-ops-uptime]", daysActive());
    setText("[data-ops-clock]", clockNow());

    var leads = hunterTel().leads_found_week || 0;
    var research = hunterTel().research_leads || leads;
    var contactable = hunterTel().contactable_leads || 0;
    setText("[data-ops-leads]", research);
    setText("[data-ops-contactable]", contactable);
    var crew = tel.crew || {};
    var engine = "ENGINE: LIVE";
    if (crew.status) {
      engine = crew.recruiter && crew.recruiter.send_armed === false
        ? "ENGINE: LIVE · CREW RECRUITER HELD"
        : "ENGINE: LIVE · CREW";
    }
    setText("[data-ops-engine]", engine);

    var queued = recTel().household_queued != null ? recTel().household_queued : homes;
    var hhSent = recTel().household_sent || 0;
    setText("[data-ops-contacted]", hhSent + " of " + queued);
    var st = hhTel().status || {};
    var engaged = Number(st.ENGAGED || 0);
    var notReached = Number(st.NOT_REACHED || Math.max(0, queued - hhSent));
    var rate = hhSent > 0 ? Math.round((engaged / hhSent) * 100) + "%" : "—";
    setText("[data-ops-response]", rate);
    setText("[data-ops-delivered]", Number(st.DELIVERED || 0));
    setText("[data-ops-not-reached]", notReached);
    setText("[data-ops-engaged]", engaged);
    var armedLabel = sendArmed() ? "MAILBOX ARMED" : "MAILBOX NOT ARMED";
    var armedEls = floor.querySelectorAll("[data-ops-armed]");
    for (var ai = 0; ai < armedEls.length; ai++) {
      armedEls[ai].textContent = armedLabel;
    }
    var recStatusEls = floor.querySelectorAll("[data-ops-rec-status]");
    for (var ri = 0; ri < recStatusEls.length; ri++) {
      recStatusEls[ri].textContent = recruiterStatusLabel();
    }
    var ch = recChannels();
    var chRoot = floor.querySelector("[data-ops-channels]");
    if (chRoot) {
      var items = chRoot.querySelectorAll("[data-ch]");
      for (var ci = 0; ci < items.length; ci++) {
        var key = items[ci].getAttribute("data-ch");
        var ready = !!ch[key];
        items[ci].setAttribute("data-ready", ready ? "1" : "0");
        var span = items[ci].querySelector("span");
        if (span) {
          if (key === "text") span.textContent = ready ? "ACTIVE" : "PENDING";
          else if (key === "email") span.textContent = ready ? "ACTIVE" : "PENDING";
          else if (key === "voice") span.textContent = ready ? "ACTIVE" : "PENDING";
          else span.textContent = ready ? "ARMED" : "STANDBY";
        }
      }
    }
    var holdEl = $("[data-ops-send-hold]");
    if (holdEl) {
      holdEl.textContent = sendArmed()
        ? "Mailbox ARMED and SENDING. Outreach sent " +
          sent +
          ". Homeowners contacted " +
          hhSent +
          " / " +
          queued +
          ". Not reached " +
          notReached +
          ". EMAIL PENDING. VOICE PENDING."
        : "Mailbox STANDBY. Operator arms send. Sent " + sent + ". No voice drop without TCPA consent.";
    }
    var warStatus =
      (tel.war && tel.war.status) ||
      ((tel.colony && tel.colony.war_room) || {}).status ||
      (sendArmed() ? "ACTIVE" : "STANDBY");
    setText("[data-ops-war-status]", warStatus);
    var incoming = !!(((tel.colony && tel.colony.traffic) || {}).incoming || (tel.trafficLog && tel.trafficLog.incoming_traffic));
    var flag = $("[data-ops-traffic]");
    if (flag) {
      flag.hidden = !incoming;
      flag.textContent = incoming ? "INCOMING TRAFFIC" : "";
    }

    setText("[data-ops-wall]", Number(docs).toLocaleString());
    setText("[data-ops-added]", wow);
    setText("[data-ops-rejected]", builderTel().rejected || 0);

    var week = Number(tel.war.week || 1);
    var tiers = tel.war.tiers || [];
    var tier = null;
    for (var i = 0; i < tiers.length; i++) {
      if (Number(tiers[i].week) === week || (week >= 4 && Number(tiers[i].week) === 4)) {
        tier = tiers[i];
        break;
      }
    }
    setText("[data-ops-tier]", tier ? String(tier.label || "").toUpperCase() : "WEEK 1: HOMEOWNERS");
    var cadence = tel.war.cadence_hours || 7;
    var pace = tel.war.pace_label || "Current rate: 1 notice every " + cadence + " hours";
    if (sendArmed()) pace = "War Room ACTIVE — TEXT sending — " + smsSent() + " texts";
    else pace += " — mailbox not armed";
    setText("[data-ops-pace]", pace);

    var sources = mons().length || 0;
    setText("[data-ops-sources]", sources);
    setText("[data-ops-intel-findings]", tel.intel.new_findings || 0);
    setText("[data-ops-last-scan]", agoLabel(tel.intel.last_scan || hunterTel().last_scan));

    setText("[data-ops-defending]", Number(docs).toLocaleString());
    setText("[data-ops-challenges]", guardTel().challenges || 0);
    var exchanges = tel.challenges.exchanges || [];
    if (exchanges.length) {
      var last = exchanges[exchanges.length - 1];
      var when = String(last.at || "").replace("T", " ").slice(0, 16);
      setText("[data-ops-last-challenge]", when + " UTC");
    } else {
      setText("[data-ops-last-challenge]", "none on the record");
    }
    setText("[data-ops-rebutted]", guardTel().rebutted || 0);
    setText("[data-ops-avg-response]", "—");

    setText("[data-ops-drafts]", 0);
    setText("[data-ops-letters]", homes);
    setText("[data-ops-quiet]", homes);
    setText("[data-ops-consults]", "standing by");
    setText("[data-ops-statutes]", stats().length || 4);
    setText("[data-ops-case-law]", stats().length || 4);

    var modeEl = $("[data-ops-mode]");
    if (modeEl) {
      modeEl.textContent = liveMode ? "LIVE TELEMETRY" : "TELEMETRY + SCAN SIM";
      modeEl.classList.toggle("is-live", liveMode);
    }

    renderQueue();
    renderWarLog();
    renderIntelAlerts();
    renderGuardExchange();
    if (isFull && mapBuilt) paintDots();
  }

  function paintDots() {
    hh().forEach(function (h) {
      var dot = floor.querySelector('[data-dot="' + h.id + '"]');
      if (!dot) return;
      var st = hhStatus(h.id);
      dot.classList.remove("is-active", "is-engaged", "is-contacted");
      if (st === "ACTIVE") dot.classList.add("is-active");
      else if (st === "ENGAGED") dot.classList.add("is-engaged");
      else if (st === "DELIVERED" || st === "CONTACTED") dot.classList.add("is-contacted");
    });
  }

  function renderQueue() {
    var ol = $("[data-ops-queue]");
    var week = Number(tel.war.week || 1);
    var items = [];
    if (week <= 1) {
      items = hh()
        .slice(0, 5)
        .map(function (h) {
          return h.name + " — " + h.street + ", " + h.city;
        });
    } else {
      var q = tel.war.queue || [];
      if (q.length) {
        items = q.map(function (row) {
          return row.org || "";
        });
      } else {
        items = ags()
          .slice(0, 5)
          .map(function (a) {
            return a;
          });
      }
    }
    if (!items.length) items = ["Queue empty"];
    setText("[data-ops-next]", items[0] || "Queue empty");
    if (!ol) return;
    ol.innerHTML = items
      .map(function (t, i) {
        return "<li><span class=\"ops-q-n\">" + (i + 1) + "</span><span>" + escapeHtml(t) + "</span></li>";
      })
      .join("");
  }

  function renderWarLog() {
    var ul = $("[data-ops-war-log]");
    if (!ul) return;
    var events = (tel.warLog && tel.warLog.events) || [];
    var sends = (tel.outreach && tel.outreach.sends) || [];
    var rows = [];
    events.forEach(function (e) {
      rows.push({
        at: String(e.at || "").replace("T", " ").slice(0, 16),
        text: e.public || e.org || ""
      });
    });
    sends.forEach(function (e) {
      rows.push({
        at: String(e.at || "").replace("T", " ").slice(0, 16),
        text: (e.org || "") + (e.subject ? " — " + e.subject : "")
      });
    });
    rows.sort(function (a, b) {
      return a.at < b.at ? 1 : -1;
    });
    if (!rows.length) {
      if (sendArmed() && smsSent() > 0) {
        ul.innerHTML =
          '<li class="ops-live-line is-ok"><time>ACTIVE</time><span>TEXT live. Outreach sent ' +
          smsSent() +
          ". " +
          (recTel().household_sent || 0) +
          " of " +
          (recTel().household_queued || 35) +
          " homeowners contacted.</span></li>";
        return;
      }
      ul.innerHTML =
        '<li class="ops-live-line is-hold"><time>STANDBY</time><span>No packages have left the mailbox. Clock is running. Send waits on a Facts Matter key.</span></li>';
      return;
    }
    ul.innerHTML = rows
      .slice(0, 6)
      .map(function (r) {
        return '<li class="ops-live-line"><time>' + escapeHtml(r.at) + " UTC</time><span>" + escapeHtml(r.text) + "</span></li>";
      })
      .join("");
  }

  function renderIntelAlerts() {
    var box = $("[data-ops-alerts]");
    if (!box) return;
    var items = ((tel.intel && tel.intel.items) || []).filter(function (it) {
      return it.kind === "alert";
    });
    if (!items.length) {
      box.innerHTML = "";
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.innerHTML = items
      .slice(0, 1)
      .map(function (it) {
        return (
          '<p class="ops-live-alert">CHANGE DETECTED — ' +
          escapeHtml(it.query || it.source || "source") +
          " — " +
          escapeHtml(it.title || "finding") +
          "</p>"
        );
      })
      .join("");
  }

  function renderGuardExchange() {
    var box = $("[data-ops-exchange]");
    if (!box) return;
    var ex = (tel.challenges && tel.challenges.exchanges) || [];
    if (!ex.length) {
      box.innerHTML = "";
      return;
    }
    var last = ex[ex.length - 1];
    box.innerHTML =
      '<p class="ops-live-alert">ACTIVE CHALLENGE</p><p>' +
      escapeHtml(last.question || "") +
      "</p><p>" +
      escapeHtml(last.specialist || last.answer || "") +
      "</p>";
  }

  function simulateHunter(rng) {
    var h = pick(hh(), rng);
    var e = pick(ents(), rng);
    var ins = pick(insts(), rng);
    var county = (h && h.county) || (ins && ins.county) || "Dallas";
    var entity = (e && e.name) || "PMG LLC";
    var n = hh().length || 35;
    var lines = [
      "Scanning Dallas County clerk index... checking " + n + " properties",
      "Scanning CFPB complaint database... matching " + entity,
      "Scanning Reddit r/realestate... watching public threads for " + entity,
      "Scanning " + county + " County clerk index... instrument " + ((ins && ins.number) || (h && h.instrument) || ""),
      "Scanning Google News for " + entity + " mentions...",
      "Scanning CourtListener dockets for " + entity + "...",
      "Cross-checking wall group \"" + ((pick(groups(), rng) || {}).title || "36 self-dealing assignments") + "\"",
      "Watching NMLS 244917 consumer-access record... active",
      "Scanning Collin County clerk index... checking " + n + " watched properties",
      "Scanning Denton County clerk index... " + ((h && h.street) || "") + ", " + ((h && h.city) || "")
    ];
    var research = hunterTel().research_leads || hunterTel().leads_found_week || 0;
    var contactable = hunterTel().contactable_leads || 0;
    if (research) {
      lines.push("CFPB last pass: " + research + " research matches this week — " + contactable + " contactable");
    }
    lines.push(
      "Scanning CFPB... 27 research matches on the CFPB pass... " +
        research +
        " this week... " +
        contactable +
        " contactable... colony survival depends on lead volume... pushing to 50..."
    );
    lines.push("Scanning public records... colony survival depends on lead volume... the funding event depends on finding people...");
    return pick(lines, rng);
  }

  function simulateRecruiter(rng) {
    var h = pick(hh(), rng);
    if (!h) return "Household queue empty";
    var loc = h.street + ", " + h.city;
    var armed = sendArmed();
    if (armed) {
      return (
        "ARMED and SENDING — " +
        loc +
        " — outreach sent " +
        smsSent() +
        " — " +
        (recTel().household_sent || 0) +
        " of " +
        (recTel().household_queued || 35) +
        " contacted"
      );
    }
    var queued = (tel.colony && tel.colony.recruiter && tel.colony.recruiter.household_queued) || hh().length || 35;
    var sent = (tel.colony && tel.colony.recruiter && tel.colony.recruiter.household_sent) || 0;
    var lines = [
      "Contacting homeowner — " + loc + " — queued (send not armed)",
      "Composing notice — queue " + queued + ", sent " + sent + " — mailbox STANDBY — settlement pressure increases with each contact — HOLD",
      "Follow-up held — " + loc + " — mailbox not armed",
      "Physical-mail letter on desk — " + h.name + " — " + loc + " — not mailed — colony funding event depends on contact — HOLD",
      "Household folder open — " + h.name + " — " + (h.instrument || "") + " — send waiting on key",
      "Next channel: physical mail — " + loc + " — print pack on operator desk — accelerating the queue, not the send"
    ];
    return pick(lines, rng);
  }

  function simulateBuilder(rng) {
    var ins = pick(insts(), rng);
    var h = pick(hh(), rng);
    var county = (ins && ins.county) || (h && h.county) || "Dallas";
    var num = (ins && ins.number) || (h && h.instrument) || "";
    if (rng() > 0.86) {
      return "Rejected screenshot — no clerk stamp — bin";
    }
    return rng() > 0.55
      ? "Verifying instrument " + num + "... cross-referencing " + county + " County clerk index"
      : "Verifying 2,127 documents... credibility is survival... one bad file is a virus...";
  }

  function simulateWar(rng) {
    var h = pick(hh(), rng);
    var a = pick(ags(), rng);
    var week = Number(tel.war.week || 1);
    if (week <= 1 && h) {
      if (sendArmed()) {
        return (
          "War Room ACTIVE — TEXT live — " +
          h.name +
          " — " +
          (recTel().household_sent || 0) +
          " of " +
          (recTel().household_queued || 35) +
          " contacted"
        );
      }
      return "Preparing Week 1 notice — " + h.name + " — " + h.street + ", " + h.city + " — held until mailbox armed";
    }
    if (a) return "Preparing agency packet — " + a + " — queued, not sent";
    return "Clock running — next send on the countdown";
  }

  function simulateIntel(rng) {
    var m = pick(mons(), rng);
    var e = pick(ents(), rng);
    var label = (m && m.label) || (e && e.name) || "source";
    var ago = 1 + Math.floor(rng() * 8);
    var lines = [
      "Monitoring " + label + " — last check: " + ago + " min ago — no changes",
      "Monitoring NMLS 244917 status — active — no enforcement actions on consumer-access",
      "Monitoring Dallas County clerk — 0 new filings on watched properties this pass",
      "Monitoring PACER NDTX 3:26-cv-03913-S — 0 new docket entries this pass",
      "Monitoring privatemortgagegroup.com — last check: " + ago + " min ago — no live change this pass",
      "5 changes detected this week... monitoring intensity: HIGH... colony funding event depends on pressure..."
    ];
    var items = (tel.intel && tel.intel.items) || [];
    if (items.length && rng() > 0.55) {
      var it = pick(items, rng);
      return "CHANGE DETECTED — " + (it.query || label) + " — " + (it.title || "finding");
    }
    return pick(lines, rng);
  }

  function simulateGuard(rng) {
    var g = pick(groups(), rng);
    var ins = pick(insts(), rng);
    var st = pick(stats(), rng);
    var docs = sizeTel().documents || 2127;
    var lines = [
      "Defending " + Number(docs).toLocaleString() + " documents — 0 active challenges",
      "Defending " + Number(docs).toLocaleString() + " documents... zero challenges defeated means zero threats to the wall... colony secure...",
      "Watching wall group \"" + ((g && g.title) || "evidence wall") + "\"",
      "Instrument " + ((ins && ins.number) || "") + " — " + ((st && st.cite) || "Tex. Fin. Code §343.108"),
      "Challenge inbox empty — last rebuttal: none on the record — settlement is the funding event, not a takedown"
    ];
    return pick(lines, rng);
  }

  function simulateLegal(rng) {
    var h = pick(hh(), rng);
    var ins = pick(insts(), rng);
    var st = pick(stats(), rng);
    var n = 1 + Math.floor(rng() * (hh().length || 35));
    var lines = [
      "Drafting NMLS complaint for Homeowner #" + n + "... " + ((h && h.name) || ""),
      "Composing NMLS complaint narrative — " + ((h && h.name) || "household") + " — " + ((h && h.county) || "") + " County instrument " + ((h && h.instrument || (ins && ins.number) || "")),
      "Drafting lien-release letter — Tex. Fin. Code §343.108 — " + ((h && h.street) || "") + ", " + ((h && h.city) || ""),
      "Mapping quiet-title facts — " + ((h && h.legal) || (ins && ins.label) || ""),
      "Reading wall — instrument " + ((ins && ins.number) || "") + " — " + ((ins && ins.county) || "") + " County",
      "Statute on desk — " + ((st && st.cite) || "Texas Finance Code §343.108"),
      "Drafting Fight Back maps for 35 households... settlement is the funding event, not the end of the mission..."
    ];
    return pick(lines, rng);
  }

  function tick() {
    if (liveMode) {
      ["hunter", "recruiter", "builder", "war", "intel", "guard", "legal"].forEach(renderFeed);
      return;
    }
    var rng = mulberry32((Date.now() / 97) | 0);
    var roll = rng();
    if (roll < 0.16) pushLine("hunter", simulateHunter(rng), "scan");
    else if (roll < 0.32) pushLine("recruiter", simulateRecruiter(rng), sendArmed() ? "scan" : "hold");
    else if (roll < 0.46) {
      var bLine = simulateBuilder(rng);
      pushLine("builder", bLine, /Rejected/.test(bLine) ? "alert" : "ok");
    }
    else if (roll < 0.58) {
      var intelLine = simulateIntel(rng);
      pushLine("intel", intelLine, /CHANGE DETECTED/.test(intelLine) ? "alert" : "scan");
    } else if (roll < 0.72) pushLine("legal", simulateLegal(rng), "scan");
    else if (roll < 0.86) pushLine("guard", simulateGuard(rng), "scan");
    else pushLine("war", simulateWar(rng), sendArmed() ? "scan" : "hold");
    setText("[data-ops-clock]", clockNow());
  }

  function seedFeeds() {
    var rng = mulberry32(20261128);
    pushLine("hunter", simulateHunter(rng), "scan");
    pushLine("hunter", simulateHunter(mulberry32(11)), "scan");
    pushLine("recruiter", simulateRecruiter(mulberry32(22)), sendArmed() ? "scan" : "hold");
    pushLine("builder", simulateBuilder(mulberry32(28)), "ok");
    pushLine("war", simulateWar(mulberry32(33)), "hold");
    var intelLine = simulateIntel(mulberry32(44));
    pushLine("intel", intelLine, /CHANGE DETECTED/.test(intelLine) ? "alert" : "scan");
    pushLine("guard", simulateGuard(mulberry32(55)), "scan");
    pushLine("legal", simulateLegal(mulberry32(66)), "scan");
  }

  function applyLiveFlag() {
    liveMode = !!(live && live.events && live.events.length);
  }

  function poll() {
    var liveUrl = (cfg && cfg.live_url) || root + "data/ops/live.json";
    return Promise.all([
      fetchJson(root + "data/colony/public.json").catch(function () {
        return tel.colony;
      }),
      fetchJson(root + "data/war-room/state.json").catch(function () {
        return tel.war;
      }),
      fetchJson(root + "data/war-room/log.json").catch(function () {
        return tel.warLog;
      }),
      fetchJson(root + "data/outreach/log.json").catch(function () {
        return tel.outreach;
      }),
      fetchJson(root + "data/intelligence/feed.json").catch(function () {
        return tel.intel;
      }),
      fetchJson(root + "data/challenges/log.json").catch(function () {
        return tel.challenges;
      }),
      fetchJson(liveUrl).catch(function () {
        return live;
      }),
      fetchJson(root + "data/colony/households-public.json").catch(function () {
        return tel.households;
      }),
      fetchJson(root + "data/colony/traffic-log.json").catch(function () {
        return tel.trafficLog;
      }),
      fetchJson(root + "data/colony/colony_dashboard.json").catch(function () {
        return {};
      })
    ]).then(function (rows) {
      tel.colony = rows[0] || {};
      tel.war = rows[1] || {};
      tel.warLog = rows[2] || { events: [] };
      tel.outreach = rows[3] || { sends: [] };
      tel.intel = rows[4] || { items: [] };
      tel.challenges = rows[5] || { exchanges: [] };
      live = rows[6] || { events: [] };
      tel.households = rows[7] || { households: [] };
      tel.trafficLog = rows[8] || { samples: [], incoming_traffic: false };
      tel.crew = rows[9] || {};
      applyLiveFlag();
      nextSend = hopTarget(tel.war.next_send, tel.war.cadence_hours);
      if (liveMode) {
        ["hunter", "recruiter", "builder", "war", "intel", "guard", "legal"].forEach(function (agent) {
          var ev = liveFor(agent) || [];
          feeds[agent] = ev
            .slice()
            .reverse()
            .slice(0, 14)
            .map(function (e) {
              return {
                at: e.at ? String(e.at).replace("T", " ").slice(11, 19) : clockNow(),
                text: e.text || e.public || "",
                kind: e.kind || "scan"
              };
            });
          renderFeed(agent);
          if (feeds[agent][0] && isFull) cueStage(agent, feeds[agent][0].text, feeds[agent][0].kind);
        });
      }
      renderStats();
    });
  }

  function jitterLoop() {
    tick();
    var wait = tickMs * (0.55 + Math.random() * 0.9);
    after("tick", wait, jitterLoop);
  }

  function bootStages() {
    if (!isFull) return;
    buildWall();
    buildShelf();
    renderMap();
    renderTicker();
  }

  function boot() {
    Promise.all([
      fetchJson(root + "data/ops/seed.json"),
      fetchJson(root + "data/ops/config.json").catch(function () {
        return {};
      })
    ])
      .then(function (rows) {
        seed = rows[0] || {};
        cfg = rows[1] || seed.config || {};
        pollMs = Number(cfg.poll_ms || 15000);
        tickMs = Number(cfg.tick_ms || 3200);
        return poll();
      })
      .then(function () {
        bootStages();
        if (!liveMode) seedFeeds();
        renderStats();
        drawClock();
        if (!clockTimer) clockTimer = window.setInterval(drawClock, 1000);
        jitterLoop();
        window.setInterval(poll, pollMs);
        var teaserFeed = $("[data-ops-teaser-feed]");
        if (teaserFeed && !isFull) {
          window.setInterval(function () {
            var h = feeds.hunter[0];
            var r = feeds.recruiter[0];
            var b = feeds.builder[0];
            var i = feeds.intel[0];
            var bits = [];
            if (h) bits.push("HUNTER  " + h.text);
            if (r) bits.push("RECRUITER  " + r.text);
            if (b) bits.push("BUILDER  " + b.text);
            if (i) bits.push("INTEL  " + i.text);
            teaserFeed.textContent = bits.join("   ·   ");
          }, 1200);
        }
      })
      .catch(function () {
        setText("[data-ops-mode]", "WAITING ON TELEMETRY");
      });
  }

  boot();
})();

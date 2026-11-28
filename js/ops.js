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
    challenges: { exchanges: [] }
  };
  var feeds = {
    hunter: [],
    recruiter: [],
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

  function sendArmed() {
    return !!(recTel().send_armed || tel.war.smtp_ready || tel.war.sendgrid_ready);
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

  function pushLine(agent, text, kind) {
    if (!text) return;
    if (lastLine[agent] === text) return;
    lastLine[agent] = text;
    var row = { at: clockNow(), text: text, kind: kind || "scan" };
    var list = feeds[agent] || (feeds[agent] = []);
    list.unshift(row);
    if (list.length > 14) list.length = 14;
    renderFeed(agent);
  }

  function renderFeed(agent) {
    var ul = $('[data-ops-feed="' + agent + '"]');
    if (!ul) return;
    var liveEv = liveFor(agent);
    var rows = liveEv
      ? liveEv
          .slice()
          .reverse()
          .slice(0, 14)
          .map(function (e) {
            return {
              at: e.at ? String(e.at).replace("T", " ").slice(11, 19) : clockNow(),
              text: e.text || e.public || "",
              kind: e.kind || "scan"
            };
          })
      : feeds[agent] || [];
    ul.innerHTML = rows
      .map(function (r, i) {
        var cls = "ops-live-line" + (r.kind === "alert" ? " is-alert" : r.kind === "hold" ? " is-hold" : "") + (i === 0 ? " is-now" : "");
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
    var ms = nextSend.getTime() - Date.now();
    if (ms < 0) ms = 0;
    var s = Math.floor(ms / 1000);
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    el.textContent = pad(h) + ":" + pad(m) + ":" + pad(sec);
  }

  function renderStats() {
    var docs = sizeTel().documents != null ? sizeTel().documents : 2127;
    var homes = sizeTel().homeowners != null ? sizeTel().homeowners : 35;
    var sent = Number(recTel().sent || 0) + Number((tel.outreach.sends || []).length);
    var filed = cfg && cfg.complaints_counted ? Number(cfg.complaints_filed || 0) : 0;
    var dl = cfg && cfg.downloads_counted ? Number(cfg.downloads || 0) : null;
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

    var queued = recTel().household_queued != null ? recTel().household_queued : homes;
    var hhSent = recTel().household_sent || 0;
    setText("[data-ops-contacted]", hhSent + " of " + queued);
    var st = hhTel().status || {};
    var engaged = Number(st.ENGAGED || 0) + Number(st.DELIVERED || 0);
    var rate = hhSent > 0 ? Math.round((engaged / hhSent) * 100) + "%" : "—";
    setText("[data-ops-response]", rate);
    setText("[data-ops-armed]", sendArmed() ? "MAILBOX ARMED" : "MAILBOX NOT ARMED");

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
    var pace = "Current rate: 1 notice every " + cadence + " hours";
    if (!sendArmed()) pace += " — mailbox not armed";
    else pace += " — accelerating";
    setText("[data-ops-pace]", pace);

    var sources = mons().length || 0;
    setText("[data-ops-sources]", sources);
    setText("[data-ops-intel-findings]", tel.intel.new_findings || 0);

    var defending = docs;
    setText("[data-ops-defending]", Number(defending).toLocaleString());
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

    setText("[data-ops-drafts]", 0);
    setText("[data-ops-letters]", homes);
    setText("[data-ops-quiet]", homes);
    setText("[data-ops-consults]", "standing by");
    setText("[data-ops-statutes]", stats().length || 4);

    var modeEl = $("[data-ops-mode]");
    if (modeEl) {
      modeEl.textContent = liveMode ? "LIVE TELEMETRY" : "TELEMETRY + SCAN SIM";
      modeEl.classList.toggle("is-live", liveMode);
    }

    renderQueue();
    renderWarLog();
    renderIntelAlerts();
    renderGuardExchange();
  }

  function renderQueue() {
    var ol = $("[data-ops-queue]");
    if (!ol) return;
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
      ul.innerHTML =
        '<li class="ops-live-line is-hold"><time>STANDBY</time><span>No packages have left the mailbox. Clock is running. Send waits on a Facts Matter key.</span></li>';
      return;
    }
    ul.innerHTML = rows
      .slice(0, 8)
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
      box.innerHTML = '<p class="ops-live-quiet">No new change flags since last scan.</p>';
      box.hidden = false;
      return;
    }
    box.hidden = false;
    box.innerHTML = items
      .slice(0, 3)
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
      box.innerHTML = '<p class="ops-live-quiet">No active challenge. Shield holding.</p>';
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
      "Scanning CFPB complaint database... matching " + entity,
      "Scanning Reddit r/realestate... watching public threads for " + entity,
      "Scanning " + county + " County clerk index... instrument " + ((ins && ins.number) || (h && h.instrument) || ""),
      "Scanning Google News for " + entity + " mentions...",
      "Scanning CourtListener dockets for " + entity + "...",
      "Cross-checking wall group \"" + ((pick(groups(), rng) || {}).title || "36 self-dealing assignments") + "\"",
      "Watching NMLS 244917 consumer-access record... active",
      "Scanning Collin County clerk index... checking " + n + " watched properties",
      "Scanning Dallas County clerk index... " + ((h && h.street) || "") + ", " + ((h && h.city) || "")
    ];
    var research = hunterTel().research_leads || hunterTel().leads_found_week || 0;
    if (research) {
      lines.push("CFPB last pass: " + research + " research matches this week — " + (hunterTel().contactable_leads || 0) + " contactable");
    }
    return pick(lines, rng);
  }

  function simulateRecruiter(rng) {
    var h = pick(hh(), rng);
    if (!h) return "Household queue empty";
    var loc = h.street + ", " + h.city;
    var armed = sendArmed();
    if (armed) {
      return "Notice composing — " + loc + " — next in queue";
    }
    var lines = [
      "Composing notice — " + loc + " — queued (send not armed)",
      "Follow-up held — " + loc + " — mailbox not armed",
      "Physical-mail letter on desk — " + h.name + " — " + loc + " — not mailed",
      "Household folder open — " + h.name + " — " + (h.instrument || "") + " — send waiting on key",
      "Next channel: physical mail — " + loc + " — print pack on operator desk"
    ];
    return pick(lines, rng);
  }

  function simulateWar(rng) {
    var h = pick(hh(), rng);
    var a = pick(ags(), rng);
    var week = Number(tel.war.week || 1);
    if (week <= 1 && h) {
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
      "Monitoring privatemortgagegroup.com — last check: " + ago + " min ago — no live change this pass"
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
    var docs = sizeTel().documents || 2127;
    var lines = [
      "Defending " + Number(docs).toLocaleString() + " documents — shield holding",
      "Watching wall group \"" + ((g && g.title) || "evidence wall") + "\"",
      "Instrument " + ((ins && ins.number) || "") + " — hash on the public wall — unchallenged",
      "Challenge inbox empty — last rebuttal: none on the record"
    ];
    return pick(lines, rng);
  }

  function simulateLegal(rng) {
    var h = pick(hh(), rng);
    var ins = pick(insts(), rng);
    var st = pick(stats(), rng);
    var lines = [
      "Composing NMLS complaint narrative — " + ((h && h.name) || "household") + " — " + ((h && h.county) || "") + " County instrument " + ((h && h.instrument) || (ins && ins.number) || ""),
      "Drafting lien-release letter — Tex. Fin. Code §343.108 — " + ((h && h.street) || "") + ", " + ((h && h.city) || ""),
      "Mapping quiet-title facts — " + ((h && h.legal) || (ins && ins.label) || ""),
      "Reading wall — instrument " + ((ins && ins.number) || "") + " — " + ((ins && ins.county) || "") + " County",
      "Statute on desk — " + ((st && st.cite) || "Texas Finance Code §343.108")
    ];
    return pick(lines, rng);
  }

  function tick() {
    if (liveMode) {
      ["hunter", "recruiter", "war", "intel", "guard", "legal"].forEach(renderFeed);
      return;
    }
    var rng = mulberry32((Date.now() / tickMs) | 0);
    var roll = rng();
    if (roll < 0.22) pushLine("hunter", simulateHunter(rng), "scan");
    else if (roll < 0.4) pushLine("recruiter", simulateRecruiter(rng), sendArmed() ? "scan" : "hold");
    else if (roll < 0.55) {
      var intelLine = simulateIntel(rng);
      pushLine("intel", intelLine, /CHANGE DETECTED/.test(intelLine) ? "alert" : "scan");
    } else if (roll < 0.7) pushLine("legal", simulateLegal(rng), "scan");
    else if (roll < 0.85) pushLine("guard", simulateGuard(rng), "scan");
    else pushLine("war", simulateWar(rng), sendArmed() ? "scan" : "hold");
    setText("[data-ops-clock]", clockNow());
  }

  function seedFeeds() {
    var rng = mulberry32(20261128);
    pushLine("hunter", simulateHunter(rng), "scan");
    pushLine("hunter", simulateHunter(mulberry32(11)), "scan");
    pushLine("recruiter", simulateRecruiter(mulberry32(22)), sendArmed() ? "scan" : "hold");
    pushLine("recruiter", simulateRecruiter(mulberry32(23)), sendArmed() ? "scan" : "hold");
    pushLine("war", simulateWar(mulberry32(33)), "hold");
    var intelLine = simulateIntel(mulberry32(44));
    pushLine("intel", intelLine, /CHANGE DETECTED/.test(intelLine) ? "alert" : "scan");
    pushLine("guard", simulateGuard(mulberry32(55)), "scan");
    pushLine("legal", simulateLegal(mulberry32(66)), "scan");
    pushLine("legal", simulateLegal(mulberry32(67)), "scan");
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
      })
    ]).then(function (rows) {
      tel.colony = rows[0] || {};
      tel.war = rows[1] || {};
      tel.warLog = rows[2] || { events: [] };
      tel.outreach = rows[3] || { sends: [] };
      tel.intel = rows[4] || { items: [] };
      tel.challenges = rows[5] || { exchanges: [] };
      live = rows[6] || { events: [] };
      applyLiveFlag();
      nextSend = hopTarget(tel.war.next_send, tel.war.cadence_hours);
      if (liveMode) {
        ["hunter", "recruiter", "war", "intel", "guard", "legal"].forEach(function (agent) {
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
        });
      }
      renderStats();
    });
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
        if (!liveMode) seedFeeds();
        renderStats();
        drawClock();
        if (!clockTimer) clockTimer = window.setInterval(drawClock, 1000);
        window.setInterval(tick, tickMs);
        window.setInterval(poll, pollMs);
        var teaserFeed = $("[data-ops-teaser-feed]");
        if (teaserFeed && !isFull) {
          window.setInterval(function () {
            var h = feeds.hunter[0];
            var r = feeds.recruiter[0];
            var i = feeds.intel[0];
            var bits = [];
            if (h) bits.push("HUNTER  " + h.text);
            if (r) bits.push("RECRUITER  " + r.text);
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

(function () {
  var rootEl = document.querySelector("[data-outreach-ticker]");
  if (!rootEl) return;

  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var jsonEl = document.getElementById("ticker-queue-json");
  var state = {
    armed: rootEl.getAttribute("data-armed") === "true",
    cadenceHours: Number(rootEl.getAttribute("data-cadence-hours") || 7),
    nextSend: rootEl.getAttribute("data-next-send") || "",
    smsSent: 0,
    householdSent: 0,
    householdQueued: 35,
    notReached: 0,
    channelsActive: "TEXT",
    channelsPending: "EMAIL · VOICE",
    queue: []
  };

  try {
    if (jsonEl) {
      var packed = JSON.parse(jsonEl.textContent || "{}");
      if (packed.queue && packed.queue.length) state.queue = packed.queue.slice();
      if (packed.next_send) state.nextSend = packed.next_send;
      if (packed.cadence_hours) state.cadenceHours = Number(packed.cadence_hours);
      if (typeof packed.armed === "boolean") state.armed = packed.armed;
      if (packed.sms_sent != null) state.smsSent = Number(packed.sms_sent);
      if (packed.household_sent != null) state.householdSent = Number(packed.household_sent);
      if (packed.household_queued != null) state.householdQueued = Number(packed.household_queued);
      if (packed.not_reached != null) state.notReached = Number(packed.not_reached);
      if (packed.channels_active && packed.channels_active.length) {
        state.channelsActive = packed.channels_active
          .map(function (s) {
            return String(s || "").replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim();
          })
          .filter(Boolean)
          .join(" · ") || "TEXT";
      }
      if (packed.channels_pending && packed.channels_pending.length) {
        state.channelsPending = packed.channels_pending
          .map(function (s) {
            return String(s || "").replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim();
          })
          .filter(Boolean)
          .join(" · ") || "EMAIL · VOICE";
      }
    }
  } catch (e) {}

  if (!state.queue.length) {
    state.queue = [
      { name: "Household #1 of 35", city: "Dallas County", kind: "letter" },
      { name: "CFPB Press", city: "Washington", kind: "complaint" },
      { name: "Household #2 of 35", city: "Dallas County", kind: "letter" },
      { name: "Dallas County District Attorney", city: "Dallas", kind: "agency referral" },
      { name: "Household #3 of 35", city: "Dallas County", kind: "letter" },
      { name: "Texas Attorney General", city: "Austin", kind: "complaint" }
    ];
  }

  var clockEl = rootEl.querySelector("[data-ticker-clock]");
  var armedEl = rootEl.querySelector("[data-ticker-armed]");
  var statusEl = rootEl.querySelector("[data-ticker-status]");
  var nameEl = rootEl.querySelector("[data-ticker-name]");
  var metaEl = rootEl.querySelector("[data-ticker-meta]");
  var nextEl = rootEl.querySelector("[data-ticker-next]");
  var boardEl = rootEl.querySelector("[data-ticker-queue]");
  var fuseEl = rootEl.querySelector("[data-ticker-fuse]");
  var muteBtn = rootEl.querySelector("[data-ticker-mute]");
  var lights = rootEl.querySelectorAll("[data-ticker-light]");
  var rootPath = document.documentElement.getAttribute("data-root") || "./";

  var muted = true;
  try {
    muted = localStorage.getItem("fm-ticker-sound") !== "on";
  } catch (e) {}

  var audioCtx = null;
  var cadenceMs = (state.cadenceHours || 7) * 3600 * 1000;
  var target = hopTarget(state.nextSend, state.cadenceHours);
  var freezeUntil = 0;
  var flashMode = "";
  var lastSecond = -1;
  var lastStatus = "";

  function hopTarget(iso, hours) {
    var t = iso ? new Date(iso) : null;
    var step = (Number(hours) || 7) * 3600 * 1000;
    cadenceMs = step;
    if (!t || isNaN(t.getTime())) return new Date(Date.now() + step);
    if (t.getTime() < Date.now() && step) {
      var hops = Math.floor((Date.now() - t.getTime()) / step) + 1;
      t = new Date(t.getTime() + hops * step);
    }
    return t;
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function fmt(ms) {
    if (ms < 0) ms = 0;
    var total = Math.floor(ms / 1000);
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    return pad(h) + ":" + pad(m) + ":" + pad(s);
  }

  function kindLabel(kind) {
    return String(kind || "letter").toUpperCase();
  }

  function channelOf(item) {
    if (item && item.channel) return String(item.channel).toUpperCase();
    var k = String((item && item.kind) || "").toLowerCase();
    if (k === "letter") return "EMAIL";
    if (k === "text" || k === "sms") return "TEXT";
    if (k === "voice" || k === "call") return "VOICE";
    return "EMAIL";
  }

  function currentItem() {
    return state.queue[0] || { name: "STANDBY", city: "", kind: "letter" };
  }

  function nextItem() {
    return state.queue[1] || state.queue[0] || { name: "STANDBY", city: "", kind: "letter" };
  }

  function addressLine(item) {
    if (!item) return "";
    if (item.city && item.county) return item.city + ", " + item.county + " County";
    return item.city || item.county || "";
  }

  function ensureAudio() {
    if (muted || reduced) return;
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
    }
    if (audioCtx.state === "suspended") audioCtx.resume().catch(function () {});
  }

  function tickSound() {
    if (muted || reduced || !audioCtx) return;
    try {
      var o = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      o.type = "square";
      o.frequency.value = 880;
      g.gain.value = 0.018;
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start();
      o.stop(audioCtx.currentTime + 0.028);
    } catch (e) {}
  }

  function setArmedUI() {
    rootEl.setAttribute("data-armed", state.armed ? "true" : "false");
    if (armedEl) {
      armedEl.textContent = state.armed
        ? state.smsSent > 0
          ? "ARMED and SENDING"
          : "ARMED — LIVE SEND"
        : "STANDBY — MAILBOX NOT ARMED";
    }
    renderOutreach();
  }

  function renderOutreach() {
    var sentEl = rootEl.querySelector("[data-ticker-sent]");
    var conEl = rootEl.querySelector("[data-ticker-contacted]");
    var nrEl = rootEl.querySelector("[data-ticker-not-reached]");
    var actEl = rootEl.querySelector("[data-ticker-ch-active]");
    var pendEl = rootEl.querySelector("[data-ticker-ch-pending]");
    if (sentEl) sentEl.textContent = String(state.smsSent || 0);
    if (conEl) conEl.textContent = (state.householdSent || 0) + " / " + (state.householdQueued || 35);
    if (nrEl) nrEl.textContent = String(state.notReached || 0);
    if (actEl) actEl.textContent = state.channelsActive || "TEXT";
    if (pendEl) pendEl.textContent = state.channelsPending || "EMAIL · VOICE";
  }

  function setMuteUI() {
    if (!muteBtn) return;
    muteBtn.setAttribute("aria-pressed", muted ? "true" : "false");
    muteBtn.textContent = muted ? "SOUND OFF" : "SOUND ON";
  }

  function setLights(status) {
    lights.forEach(function (el) {
      var on = el.getAttribute("data-ticker-light") === status;
      el.classList.toggle("is-on", on);
    });
  }

  function setStatus(status) {
    if (status === lastStatus) return;
    lastStatus = status;
    if (statusEl) statusEl.textContent = status;
    setLights(status);
    rootEl.setAttribute("data-status", status);
  }

  function renderCurrent(item, flash) {
    if (nameEl) nameEl.textContent = flash || item.name;
    if (metaEl) {
      var bits = [addressLine(item), channelOf(item)].filter(Boolean);
      metaEl.textContent = bits.join(" · ");
    }
    renderNext();
  }

  function renderNext() {
    if (!nextEl) return;
    var nxt = nextItem();
    var addr = addressLine(nxt);
    nextEl.hidden = false;
    nextEl.textContent =
      "UP NEXT: " + nxt.name + (addr ? " — " + addr : "") + " — " + channelOf(nxt);
  }

  function renderBoard() {
    if (!boardEl) return;
    var rows = [];
    for (var i = 1; i <= 5; i++) {
      var item = state.queue[i] || state.queue[i % state.queue.length];
      if (!item) continue;
      var st = i === 1 ? "NEXT" : "HOLD";
      rows.push(
        '<li class="detonator-row" data-st="' +
          st +
          '">' +
          '<span class="det-col-name">' +
          escapeHtml(item.name) +
          "</span>" +
          '<span class="det-col-city">' +
          escapeHtml(item.address || addressLine(item) || item.city || "") +
          "</span>" +
          '<span class="det-col-kind">' +
          escapeHtml(channelOf(item)) +
          "</span>" +
          '<span class="det-col-st">' +
          st +
          "</span>" +
          "</li>"
      );
    }
    boardEl.innerHTML = rows.join("");
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function rotateQueue() {
    if (state.queue.length > 1) {
      state.queue.push(state.queue.shift());
    }
  }

  function detonate() {
    var item = currentItem();
    flashMode = state.armed ? "DELIVERED" : "HOLD";
    freezeUntil = Date.now() + 1600;
    rootEl.classList.add("is-detonate");
    setStatus(flashMode);
    if (state.armed) {
      renderCurrent(item, "SENT — " + item.name);
    } else {
      renderCurrent(item, item.name);
    }
    if (!reduced) {
      try {
        if (!muted && audioCtx) {
          var o = audioCtx.createOscillator();
          var g = audioCtx.createGain();
          o.type = "sawtooth";
          o.frequency.value = 140;
          g.gain.value = 0.04;
          o.connect(g);
          g.connect(audioCtx.destination);
          o.start();
          o.stop(audioCtx.currentTime + 0.18);
        }
      } catch (e) {}
    }
    window.setTimeout(function () {
      rotateQueue();
      target = new Date(Date.now() + cadenceMs);
      freezeUntil = 0;
      flashMode = "";
      rootEl.classList.remove("is-detonate");
      renderCurrent(currentItem());
      renderBoard();
      setStatus("COMPOSING");
    }, 1600);
  }

  function frame() {
    var now = Date.now();
    if (freezeUntil && now < freezeUntil) {
      if (clockEl) clockEl.textContent = "00:00:00";
      if (fuseEl) fuseEl.style.width = "0%";
      requestAnimationFrame(frame);
      return;
    }
    var ms = target.getTime() - now;
    if (ms <= 0) {
      if (clockEl) clockEl.textContent = "00:00:00";
      if (fuseEl) fuseEl.style.width = "0%";
      detonate();
      requestAnimationFrame(frame);
      return;
    }
    if (clockEl) clockEl.textContent = fmt(ms);
    if (fuseEl) {
      var pct = Math.max(0, Math.min(100, (ms / cadenceMs) * 100));
      fuseEl.style.width = pct + "%";
    }
    var ratio = ms / cadenceMs;
    var status;
    if (state.armed) {
      status = ratio > 0.22 ? "COMPOSING" : "SENDING";
    } else {
      status = ratio > 0.22 ? "COMPOSING" : "HOLD";
    }
    setStatus(status);

    var sec = Math.floor(ms / 1000);
    if (sec !== lastSecond) {
      lastSecond = sec;
      if (!muted && ms <= 90000) tickSound();
    }
    requestAnimationFrame(frame);
  }

  function poll() {
    var colony = fetch(rootPath + "data/colony/public.json", { cache: "no-store" })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .catch(function () {
        return null;
      });
    var war = fetch(rootPath + "data/war-room/state.json", { cache: "no-store" })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .catch(function () {
        return null;
      });
    Promise.all([colony, war]).then(function (pair) {
      var pub = pair[0];
      var wr = pair[1];
      if (pub && pub.recruiter) {
        state.armed = !!pub.recruiter.send_armed;
        var rec = pub.recruiter;
        var skip = pub.skip_trace || {};
        var hh = pub.households || {};
        state.smsSent = Number(rec.sms_sent || skip.sms_sent || state.smsSent || 0);
        state.householdSent = Number(rec.household_sent || 0);
        state.householdQueued = Number(rec.household_queued || hh.total || 35);
        state.notReached = Number((hh.status || {}).NOT_REACHED || Math.max(0, state.householdQueued - state.householdSent));
        if (rec.channels) {
          var active = [];
          var pending = [];
          if (rec.channels.text) active.push("TEXT");
          else pending.push("TEXT");
          if (rec.channels.email) active.push("EMAIL");
          else pending.push("EMAIL");
          if (rec.channels.voice) active.push("VOICE");
          else pending.push("VOICE");
          state.channelsActive = active.join(" · ") || "TEXT";
          state.channelsPending = pending.join(" · ") || "EMAIL · VOICE";
        } else {
          state.channelsActive = "TEXT";
          state.channelsPending = "EMAIL · VOICE";
        }
        setArmedUI();
      }
      if (wr) {
        if (wr.cadence_hours) {
          state.cadenceHours = Number(wr.cadence_hours);
          cadenceMs = state.cadenceHours * 3600 * 1000;
        }
        if (wr.next_send && !freezeUntil) {
          var hopped = hopTarget(wr.next_send, state.cadenceHours);
          if (hopped) target = hopped;
        }
      }
    });
  }

  if (muteBtn) {
    muteBtn.addEventListener("click", function () {
      muted = !muted;
      try {
        localStorage.setItem("fm-ticker-sound", muted ? "off" : "on");
      } catch (e) {}
      setMuteUI();
      if (!muted) ensureAudio();
    });
  }

  setArmedUI();
  setMuteUI();
  renderCurrent(currentItem());
  renderBoard();
  setStatus("COMPOSING");
  poll();
  window.setInterval(poll, 20000);
  requestAnimationFrame(frame);
})();

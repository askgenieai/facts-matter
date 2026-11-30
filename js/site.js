(function () {
  if (location.hostname === "askgenieai.github.io") {
    var path = location.pathname.replace(/^\/facts-matter\/?/, "/") || "/";
    if (path.charAt(0) !== "/") path = "/" + path;
    location.replace("https://factsmatterproject.org" + path + location.search + location.hash);
    return;
  }

  var mast = document.querySelector(".mast");
  var toggle = document.querySelector(".nav-toggle");
  if (toggle && mast) {
    toggle.addEventListener("click", function () {
      var open = mast.classList.toggle("nav-open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  var visitSent = {};
  window.FactsMatterVisit = function (id, eventName) {
    id = String(id || "").trim();
    if (!id) return;
    var payload = {
      id: id,
      event: eventName || "find_your_name",
      at: new Date().toISOString()
    };
    var stamp = payload.id + ":" + payload.event;
    if (visitSent[stamp]) return;
    visitSent[stamp] = true;
    try {
      var key = "fm-visits";
      var saved = JSON.parse(localStorage.getItem(key) || "[]");
      saved.unshift(payload);
      localStorage.setItem(key, JSON.stringify(saved.slice(0, 200)));
    } catch (e) {}
    var hook = document.documentElement.getAttribute("data-visit-webhook") || "";
    if (!hook) return;
    try {
      fetch(hook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: true,
        mode: "no-cors"
      }).catch(function () {});
    } catch (e) {}
  };

  var params = new URLSearchParams(window.location.search);
  if (params.get("sent") === "1") {
    var box = document.getElementById("flash");
    if (box) box.hidden = false;
  }
  if (params.get("notify") === "1") {
    var notify = document.getElementById("flash-notify");
    if (notify) notify.hidden = false;
  }
  if (params.get("contact") === "1") {
    var contact = document.getElementById("flash-contact");
    if (contact) contact.hidden = false;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  var form = document.getElementById("archive-search");
  var out = document.getElementById("search-results");
  if (form && out) {
    var root = document.documentElement.getAttribute("data-root") || "./";
    var input = form.querySelector("input[name='q']");

    function render(items, q) {
      if (!q) {
        out.innerHTML = "<p class='empty'>Type an address, a name, an instrument number, or a case number.</p>";
        return;
      }
      if (!items.length) {
        out.innerHTML = "<p class='empty'>No matches for “" + escapeHtml(q) + "”.</p>";
        return;
      }
      out.innerHTML = items
        .map(function (item) {
          var href = item.href || "";
          if (!/^https?:/i.test(href)) href = root + href.replace(/^\.\//, "");
          var kind = /\.pdf(?:$|[?#])/i.test(href)
            ? "pdf"
            : /\.(png|jpe?g|gif|webp)(?:$|[?#])/i.test(href)
              ? "image"
              : "";
          return (
            "<li><a href='" +
            escapeHtml(href) +
            "'" +
            (kind ? " data-viewer='" + kind + "'" : "") +
            ">" +
            escapeHtml(item.title) +
            "</a><p>" +
            escapeHtml(item.blurb) +
            "</p></li>"
          );
        })
        .join("");
    }

    function match(index, q) {
      var n = q.toLowerCase().trim();
      if (!n) return [];
      return index.filter(function (item) {
        return (item.hay || "").indexOf(n) !== -1;
      });
    }

    fetch(root + "search-index.json")
      .then(function (r) { return r.json(); })
      .then(function (index) {
        var q = (params.get("q") || "").trim();
        if (input && q) input.value = q;
        render(match(index, q), q);
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          var next = (input.value || "").trim();
          var url = new URL(window.location.href);
          if (next) url.searchParams.set("q", next);
          else url.searchParams.delete("q");
          history.replaceState(null, "", url);
          render(match(index, next), next);
        });
      })
      .catch(function () {
        out.innerHTML = "<p class='empty'>Search index is not available yet.</p>";
      });
  }

  var chips = document.querySelectorAll("[data-wall]");
  var entityChips = document.querySelectorAll("[data-entity]");
  var groups = document.querySelectorAll(".wall-group");
  var wallQ = document.getElementById("wall-q");
  function applyWall() {
    if (!groups.length) return;
    var on = document.querySelector(".chip.is-on[data-wall]");
    var gid = on ? on.getAttribute("data-wall") : "all";
    var q = ((wallQ && wallQ.value) || "").trim().toLowerCase();
    var entBtn = document.querySelector(".chip.is-on[data-entity]");
    var entId = entBtn ? entBtn.getAttribute("data-entity") : "all";
    var needles = [];
    var entGroups = [];
    if (entBtn && entId && entId !== "all") {
      needles = (entBtn.getAttribute("data-needles") || "").split("|").map(function (s) {
        return s.trim().toLowerCase();
      }).filter(Boolean);
      entGroups = (entBtn.getAttribute("data-groups") || "").split("|").filter(Boolean);
    }
    groups.forEach(function (g) {
      var matchGroup = gid === "all" || g.getAttribute("data-group") === gid;
      var rows = g.querySelectorAll("li[data-hay]");
      var any = false;
      var groupId = g.getAttribute("data-group") || "";
      rows.forEach(function (li) {
        var hay = li.getAttribute("data-hay") || "";
        var show = matchGroup && (!q || hay.indexOf(q) !== -1);
        if (needles.length || entGroups.length) {
          var hit = entGroups.indexOf(groupId) !== -1;
          if (!hit) {
            for (var i = 0; i < needles.length; i++) {
              if (needles[i] && hay.indexOf(needles[i]) !== -1) { hit = true; break; }
            }
          }
          show = show && hit;
        }
        li.hidden = !show;
        if (show) any = true;
      });
      g.hidden = !matchGroup || ((q || needles.length || entGroups.length) && !any);
    });
  }
  chips.forEach(function (btn) {
    btn.addEventListener("click", function () {
      chips.forEach(function (c) { c.classList.remove("is-on"); });
      btn.classList.add("is-on");
      applyWall();
    });
  });
  entityChips.forEach(function (btn) {
    btn.addEventListener("click", function (e) {
      if (btn.tagName === "A" && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return;
      if (btn.tagName === "A") e.preventDefault();
      entityChips.forEach(function (c) { c.classList.remove("is-on"); });
      btn.classList.add("is-on");
      var id = btn.getAttribute("data-entity");
      if (id && id !== "all") {
        var allCrime = document.querySelector('.chip[data-wall="all"]');
        if (allCrime) {
          chips.forEach(function (c) { c.classList.remove("is-on"); });
          allCrime.classList.add("is-on");
        }
        var listBtn = document.querySelector('[data-wall-view="list"]');
        if (listBtn && listBtn.getAttribute("aria-pressed") !== "true") listBtn.click();
      }
      try {
        var url = new URL(window.location.href);
        if (id && id !== "all") url.searchParams.set("entity", id);
        else url.searchParams.delete("entity");
        if (document.getElementById("evidence-wall")) url.hash = "evidence-wall";
        history.replaceState(null, "", url);
      } catch (e) {}
      applyWall();
    });
  });
  if (wallQ) wallQ.addEventListener("input", applyWall);
  try {
    var wantEnt = new URL(window.location.href).searchParams.get("entity");
    if (wantEnt) {
      var matchChip = document.querySelector('.chip[data-entity="' + wantEnt + '"]');
      if (matchChip) matchChip.click();
    }
  } catch (e) {}

  var find = document.getElementById("find-name");
  var cards = document.querySelectorAll(".homeowner-card");
  var status = document.getElementById("find-status");
  var canonical = document.documentElement.getAttribute("data-canonical") || "";
  var findBlock = document.getElementById("find-your-name");
  var wallSearch = findBlock && findBlock.getAttribute("data-page-find") === "wall";

  var showTargetTab = null;
  (function bindTargetTabs() {
    var root = document.querySelector("[data-target-tabs]");
    if (!root) return;
    var buttons = Array.prototype.slice.call(root.querySelectorAll(".fm-tab-btn[data-tab]"));
    var panels = Array.prototype.slice.call(root.querySelectorAll("[data-tab-panel]"));

    function isWatchHash(h) {
      h = String(h || "").replace(/^#/, "").toLowerCase();
      return h === "watch" || h === "were-watching" || h === "werewatching" || h === "panel-watch";
    }

    function show(which) {
      which = which === "watch" ? "watch" : "evidence";
      root.setAttribute("data-active", which);
      document.documentElement.classList.toggle("fm-tab-watch", which === "watch");
      document.documentElement.classList.toggle("fm-tab-evidence", which === "evidence");
      buttons.forEach(function (btn) {
        var on = btn.getAttribute("data-tab") === which;
        btn.classList.toggle("is-on", on);
        btn.setAttribute("aria-selected", on ? "true" : "false");
        btn.tabIndex = on ? 0 : -1;
      });
      panels.forEach(function (panel) {
        var match = panel.getAttribute("data-tab-panel") === which;
        if (match) panel.removeAttribute("hidden");
        else panel.setAttribute("hidden", "");
      });
    }
    showTargetTab = show;

    function land() {
      var qh = "";
      try {
        var u = new URL(window.location.href);
        qh = (u.searchParams.get("h") || u.searchParams.get("q") || "").trim();
      } catch (e) {}
      if (qh) {
        show("evidence");
        return;
      }
      show(isWatchHash(location.hash) ? "watch" : "evidence");
    }

    buttons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var which = btn.getAttribute("data-tab") === "watch" ? "watch" : "evidence";
        show(which);
        try {
          var url = new URL(window.location.href);
          if (which === "watch") {
            if (!isWatchHash(url.hash)) url.hash = "watch";
          } else if (isWatchHash(url.hash)) {
            url.hash = "";
          }
          history.replaceState(null, "", url);
        } catch (e) {}
      });
    });

    var tablist = root.querySelector('[role="tablist"]');
    if (tablist) {
      tablist.addEventListener("keydown", function (e) {
        var keys = { ArrowLeft: -1, ArrowRight: 1, Home: "start", End: "end" };
        if (!(e.key in keys)) return;
        e.preventDefault();
        var i = buttons.indexOf(document.activeElement);
        if (i < 0) i = buttons.findIndex(function (b) { return b.classList.contains("is-on"); });
        var next = 0;
        if (keys[e.key] === "start") next = 0;
        else if (keys[e.key] === "end") next = buttons.length - 1;
        else next = (i + keys[e.key] + buttons.length) % buttons.length;
        buttons[next].focus();
        buttons[next].click();
      });
    }

    land();
    window.addEventListener("hashchange", land);
  })();
  var wallHits = wallSearch
    ? document.querySelectorAll("#evidence-wall [data-hay], .wall-group [data-hay], main .docs li[data-hay]")
    : [];

  function personIdFromUrl() {
    var h = (params.get("h") || "").trim();
    if (h) return h;
    var hash = (location.hash || "").replace(/^#/, "");
    var el = hash && document.getElementById(hash);
    if (el && el.classList.contains("homeowner-card")) return hash;
    return "";
  }

  function setShareUrl(id) {
    var url = new URL(window.location.href);
    if (id) url.searchParams.set("h", id);
    else url.searchParams.delete("h");
    url.hash = "find-your-name";
    history.replaceState(null, "", url);
  }

  var fynHome = document.querySelector("[data-fyn-home]");
  if (fynHome) {
    fynHome.addEventListener("submit", function (e) {
      var box = fynHome.querySelector("[name=q]");
      var q = ((box && box.value) || "").trim();
      e.preventDefault();
      var root = document.documentElement.getAttribute("data-root") || "./";
      window.location.href = root + "carolcorp/?q=" + encodeURIComponent(q) + "#find-your-name";
    });
  }

  var pinId = "";
  function applyFind(opts) {
    opts = opts || {};
    if (!find) return;
    var q = (find.value || "").trim().toLowerCase();
    var tokens = q.split(/\s+/).filter(Boolean);
    var n = 0;
    var lastId = "";
    var pin = pinId && !opts.fromInput;
    if (cards.length) {
      cards.forEach(function (c) {
        var hay = c.getAttribute("data-hay") || "";
        var ok = pin ? c.id === pinId : !tokens.length || tokens.every(function (t) { return hay.indexOf(t) !== -1; });
        c.hidden = !ok;
        if (ok) {
          n++;
          lastId = c.id;
        }
      });
      if (status) {
        if (pin && n === 1) status.textContent = "This link opens one household. Copy it, or search again for another name.";
        else if (pin && !n) status.textContent = "That link does not match a household on this list.";
        else if (!tokens.length) status.textContent = "Type a name or street. " + cards.length + " recorded households on this list.";
        else if (!n) status.textContent = "No match for “" + find.value + "”.";
        else status.textContent = n + " match" + (n === 1 ? "" : "es") + ".";
      }
      var donatePrompt = document.getElementById("find-donate");
      if (donatePrompt) donatePrompt.hidden = !(n >= 1 && (pin || tokens.length));
      if (opts.updateUrl) {
        if (n === 1 && lastId) setShareUrl(lastId);
        else if (!tokens.length) setShareUrl("");
      }
      if (n === 1 && lastId && (pin || tokens.length)) {
        window.FactsMatterVisit(lastId, "find_your_name");
      }
      return;
    }
    if (wallHits.length) {
      wallHits.forEach(function (el) {
        var hay = el.getAttribute("data-hay") || "";
        var ok = !tokens.length || tokens.every(function (t) { return hay.indexOf(t) !== -1; });
        el.hidden = !ok;
        if (ok) n++;
      });
      if (status) {
        if (!tokens.length) status.textContent = "Type a name or street. This search looks through the evidence on this page.";
        else if (!n) status.textContent = "No match for “" + find.value + "” in the evidence on this page.";
        else status.textContent = n + " file" + (n === 1 ? "" : "s") + " match.";
      }
      var jump = document.getElementById("find-jump");
      if (jump) jump.hidden = !(tokens.length && n);
    }
  }

  if (find) {
    pinId = personIdFromUrl();
    if (pinId) {
      var pinned = document.getElementById(pinId);
      if (pinned) {
        var heading = pinned.querySelector("h2");
        if (heading) find.value = heading.textContent || "";
      }
    }
    try {
      var qParam = (params.get("q") || "").trim();
      if (qParam && !pinId) find.value = qParam;
    } catch (e) {}

    find.addEventListener("input", function () {
      pinId = "";
      applyFind({ updateUrl: true, fromInput: true });
    });
    applyFind({ updateUrl: false });

    if (pinId) {
      var block = document.getElementById("find-your-name");
      if (block) block.scrollIntoView();
    }

    document.querySelectorAll(".copy-link").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var share = btn.getAttribute("data-share") || "";
        if (!share && canonical) {
          var card = btn.closest(".homeowner-card");
          if (card && card.id) share = canonical.replace(/\/?$/, "/") + "carolcorp/?h=" + encodeURIComponent(card.id) + "#find-your-name";
        }
        var done = function () {
          var prev = btn.getAttribute("data-label") || "Copy link";
          btn.textContent = "Copied";
          btn.classList.add("is-copied");
          setTimeout(function () {
            btn.textContent = prev;
            btn.classList.remove("is-copied");
          }, 1600);
        };
        btn.setAttribute("data-label", btn.textContent);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(share).then(done).catch(function () {
            window.prompt("Copy this link", share);
          });
        } else {
          window.prompt("Copy this link", share);
        }
      });
    });

    document.querySelectorAll(".fm-name-chip").forEach(function (a) {
      a.addEventListener("click", function () {
        if (typeof showTargetTab === "function") showTargetTab("evidence");
        pinId = "";
        find.value = "";
        applyFind({ fromInput: true, updateUrl: true });
      });
    });
  }

  (function track() {
    var url = document.documentElement.getAttribute("data-track-url") || "https://ntfy.sh/fm-hit-jLk2Re7scuWOv8xdmlxXqSuK";
    if (!url) return;
    var ntfy = url.indexOf("ntfy.sh") !== -1;
    function uuid() {
      if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
      return "fm-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    }
    var vid;
    var sid;
    try {
      vid = localStorage.getItem("fm-vid") || uuid();
      localStorage.setItem("fm-vid", vid);
      sid = sessionStorage.getItem("fm-sid") || uuid();
      sessionStorage.setItem("fm-sid", sid);
    } catch (e) {
      vid = uuid();
      sid = uuid();
    }
    var started = Date.now();
    function payload(event) {
      var path = ntfy
        ? String(location.pathname || "").slice(0, 400)
        : (location.pathname + location.search).slice(0, 400);
      var referrer = String(document.referrer || "");
      if (ntfy) referrer = referrer.split("?")[0];
      return JSON.stringify({
        event: event,
        vid: vid,
        sid: sid,
        path: path,
        title: ntfy ? "" : (document.title || "").slice(0, 180),
        referrer: referrer.slice(0, 400),
        ms: Date.now() - started,
        tz: (Intl.DateTimeFormat && Intl.DateTimeFormat().resolvedOptions().timeZone) || ""
      });
    }
    function send(event, useBeacon) {
      try {
        var body = payload(event);
        if (useBeacon && navigator.sendBeacon && !ntfy) {
          navigator.sendBeacon(url, new Blob([body], { type: "text/plain" }));
          return;
        }
        var headers = { "Content-Type": "text/plain" };
        if (ntfy) {
          headers.Priority = "min";
          headers.Title = "fm";
        }
        fetch(url, {
          method: "POST",
          headers: headers,
          body: body,
          keepalive: true,
          mode: "cors",
          credentials: "omit"
        }).catch(function () {});
      } catch (e) {}
    }
    send("pageview", false);
    if (!ntfy) {
      setInterval(function () {
        if (document.visibilityState === "visible") send("heartbeat", false);
      }, 15000);
    }
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") send("hide", true);
    });
    window.addEventListener("pagehide", function () {
      send("leave", true);
    });
  })();
})();


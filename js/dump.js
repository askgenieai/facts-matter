(function () {
  var wallEl = document.getElementById("evidence-wall");
  var stage = document.querySelector("[data-dump-stage]");
  if (!wallEl || !stage) return;

  var root = document.documentElement.getAttribute("data-root") || "./";
  var board = stage.querySelector(".dump-board");
  var countEl = stage.querySelector(".dump-count");
  var strings = stage.querySelector(".dump-strings");
  var noteEl = stage.querySelector(".dump-note");
  var data = null;
  var view = "list";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function fileHref(href) {
    if (!href) return "";
    if (/^https?:/i.test(href)) return href;
    return root + href;
  }

  function publicLabel(s, extra) {
    extra = extra || {};
    extra.evidence = true;
    var mapped = window.FactsMatterEvidenceTitle
      ? window.FactsMatterEvidenceTitle.title(s, extra)
      : String(s || "");
    if (window.FactsMatterEvidenceTitle && window.FactsMatterEvidenceTitle.stripPii) {
      return window.FactsMatterEvidenceTitle.stripPii(mapped);
    }
    return String(mapped || "")
      .replace(/\bBradley Patrick Sykes\b/gi, "")
      .replace(/\bSykes,\s*Bradley(?:\s+Patrick)?\b/gi, "")
      .replace(/\bSykes Bradley(?:\s+Patrick)?\b/gi, "")
      .replace(/\bBradley Sykes\b/gi, "")
      .replace(/Sykes[_-]?v[_-]?/gi, "")
      .replace(/\bSykes v\.?\s*/gi, "")
      .replace(/614201210428/g, "")
      .replace(/1221797275/g, "")
      .replace(/[_\s]+Loan[_\s]*$/i, "")
      .replace(/\s{2,}/g, " ")
      .replace(/^[-–—:_\s]+|[-–—:_\s]+$/g, "")
      .trim();
  }

  function selectedGroup() {
    var on = wallEl.querySelector(".chip.is-on[data-wall]");
    return on ? on.getAttribute("data-wall") : "all";
  }

  function query() {
    var q = document.getElementById("wall-q");
    return ((q && q.value) || "").trim().toLowerCase();
  }

  function groupById(id) {
    if (!data || !data.groups) return null;
    for (var i = 0; i < data.groups.length; i++) {
      if (data.groups[i].id === id) return data.groups[i];
    }
    return null;
  }

  function activeGroup() {
    var gid = selectedGroup();
    if (gid === "all") return groupById("self-dealing");
    return groupById(gid);
  }

  function rotFor(i) {
    if (reduce) return 0;
    var n = ((i * 37) % 11) - 5;
    return n;
  }

  function matches(item, q) {
    if (!q) return true;
    var english = publicLabel(item.label || item.number || "", {
      filename: item.filename,
      href: item.href,
      group: selectedGroup(),
      number: item.number
    });
    var hay = [english, item.label, item.number, item.county, item.legal, item.grantor, item.grantee, (item.callout || []).join(" ")]
      .join(" ")
      .toLowerCase();
    return hay.indexOf(q) !== -1;
  }

  function render() {
    if (view !== "dump") {
      wallEl.classList.remove("dump-on");
      stage.hidden = true;
      return;
    }
    wallEl.classList.add("dump-on");
    stage.hidden = false;
    var gid = selectedGroup();
    var skipped = data && data.skip && data.skip.indexOf(gid) !== -1;
    var g = activeGroup();
    board.innerHTML = "";
    if (strings) strings.innerHTML = "";
    if (skipped) {
      countEl.textContent = "COUNTY INDEX — USE LIST VIEW";
      if (noteEl) noteEl.textContent = "Those clerk PDFs are the raw county pull. Open LIST VIEW and use OPEN. Dump view is the crime-pattern shelves.";
      return;
    }
    if (!g) {
      countEl.textContent = "NO DUMP FOR THIS SHELF";
      if (noteEl) noteEl.textContent = "Pick a crime-pattern chip — start with 36 self-deals.";
      return;
    }
    var q = query();
    var items = g.items.filter(function (it) { return matches(it, q); });
    countEl.textContent = g.counter;
    if (noteEl) {
      noteEl.textContent =
        gid === "all"
          ? "All shelves are too many for one board. This is the 36 self-deals. Pick a chip to dump that shelf."
          : g.lede || "";
    }
    var hub = g.hub ? '<div class="dump-hub" aria-hidden="true"><span>' + g.hub + "</span></div>" : "";
    board.insertAdjacentHTML("beforeend", hub);
    items.forEach(function (it, i) {
      var a = document.createElement("a");
      a.className = "dump-tile";
      a.href = fileHref(it.href);
      a.setAttribute("data-viewer", "pdf");
      a.setAttribute("data-dump-id", it.id);
      a.style.setProperty("--rot", rotFor(i) + "deg");
      a.style.setProperty("--delay", (i % 12) * 20 + "ms");
      var call = (it.callout || []).map(function (c) { return "<em>" + publicLabel(c).replace(/</g, "") + "</em>"; }).join("");
      a.innerHTML =
        '<img src="' +
        root +
        it.thumb +
        '" alt="" loading="' +
        (i < 48 ? "eager" : "lazy") +
        '" width="210" height="272">' +
        '<span class="dump-pin" aria-hidden="true"></span>' +
        '<span class="dump-callout"><strong>' +
        publicLabel(it.label || it.number || "", {
          filename: it.filename,
          href: it.href,
          group: g && g.id,
          number: it.number
        }).replace(/</g, "") +
        "</strong>" +
        call +
        "</span>";
      board.appendChild(a);
    });
    requestAnimationFrame(drawStrings);
  }

  function drawStrings() {
    if (!strings || reduce) return;
    var g = activeGroup();
    if (!g) return;
    var tiles = board.querySelectorAll(".dump-tile");
    if (!tiles.length) return;
    var br = board.getBoundingClientRect();
    strings.setAttribute("viewBox", "0 0 " + Math.max(1, br.width) + " " + Math.max(1, br.height));
    strings.setAttribute("width", br.width);
    strings.setAttribute("height", br.height);
    var parts = [];
    function center(el) {
      var r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2 - br.left, y: r.top + r.height / 2 - br.top };
    }
    var hub = board.querySelector(".dump-hub");
    if (hub && g.hub) {
      var h = center(hub);
      tiles.forEach(function (t, i) {
        if (i % 2) return;
        var c = center(t);
        parts.push(
          '<path d="M' +
            h.x +
            " " +
            h.y +
            " Q " +
            (h.x + c.x) / 2 +
            " " +
            (Math.min(h.y, c.y) - 24) +
            " " +
            c.x +
            " " +
            c.y +
            '" />'
        );
      });
    }
    var byId = {};
    tiles.forEach(function (t) {
      byId[t.getAttribute("data-dump-id")] = t;
    });
    (g.links || []).forEach(function (pair) {
      var a = byId[pair[0]];
      var b = byId[pair[1]];
      if (!a || !b) return;
      var ca = center(a);
      var cb = center(b);
      parts.push('<path d="M' + ca.x + " " + ca.y + " L " + cb.x + " " + cb.y + '" />');
    });
    strings.innerHTML = parts.join("");
  }

  function setView(next) {
    view = next === "dump" ? "dump" : "list";
    wallEl.querySelectorAll("[data-wall-view]").forEach(function (btn) {
      btn.classList.toggle("is-on", btn.getAttribute("data-wall-view") === view);
    });
    var url = new URL(window.location.href);
    if (view === "dump") {
      url.searchParams.set("view", "dump");
      url.searchParams.set("wall", selectedGroup());
    } else {
      url.searchParams.delete("view");
      url.searchParams.delete("wall");
    }
    history.replaceState(null, "", url);
    render();
    if (view === "dump" && stage && !stage.hidden) {
      requestAnimationFrame(function () {
        (countEl || stage).scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      });
    }
  }

  wallEl.querySelectorAll("[data-wall-view]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setView(btn.getAttribute("data-wall-view"));
    });
  });

  wallEl.querySelectorAll(".chip[data-wall]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (view === "dump") setTimeout(function () { setView("dump"); }, 0);
    });
  });

  var wallQ = document.getElementById("wall-q");
  if (wallQ) wallQ.addEventListener("input", function () {
    if (view === "dump") render();
  });

  window.addEventListener("resize", function () {
    if (view === "dump") drawStrings();
  });

  window.FactsMatterDump = function (gid) {
    var btn = gid && wallEl.querySelector('.chip[data-wall="' + gid + '"]');
    if (btn) btn.click();
    setView("dump");
  };

  fetch(root + "data/dump-wall.json")
    .then(function (r) { return r.json(); })
    .then(function (j) {
      data = j;
      var params = new URLSearchParams(window.location.search);
      if (params.get("view") === "dump") {
        var w = params.get("wall");
        if (w) {
          var chip = wallEl.querySelector('.chip[data-wall="' + w + '"]');
          if (chip) chip.click();
        }
        setView("dump");
      }
    })
    .catch(function () {});
})();

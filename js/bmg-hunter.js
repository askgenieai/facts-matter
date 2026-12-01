/**
 * Former-plaintiff hunter on the BMG door.
 * Packed public-record cases only. Never marks SENT without a packed send.
 */
(function () {
  var rootEl = document.querySelector("[data-bmg-hunter]");
  if (!rootEl) return;

  var spec = {};
  try {
    var jsonEl = rootEl.querySelector("[data-hunter-json]");
    if (jsonEl) spec = JSON.parse(jsonEl.textContent || "{}");
  } catch (e) {
    spec = {};
  }

  var cases = spec.cases || [];
  var scans = spec.scans || [];
  var queueSeed = spec.queue || [];
  var foundEl = rootEl.querySelector("[data-hunter-found]");
  var attyEl = rootEl.querySelector("[data-hunter-attorneys]");
  var sourceEl = rootEl.querySelector("[data-hunter-source]");
  var clockEl = rootEl.querySelector("[data-hunter-clock]");
  var queueEl = rootEl.querySelector("[data-hunter-queue]");
  var reduced =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var found = 0;
  var scanIdx = 0;
  var revealed = {};

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function stampClock() {
    if (!clockEl) return;
    var d = new Date();
    clockEl.textContent = pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
  }

  function setFound(n) {
    found = n;
    if (foundEl) foundEl.textContent = String(n);
  }

  function setSource(label) {
    if (sourceEl) sourceEl.textContent = label || "public records";
  }

  function paintQueue(fromIdx) {
    if (!queueEl) return;
    var labels = [];
    if (scans.length) {
      for (var i = 1; i <= 5; i += 1) {
        var s = scans[(fromIdx + i) % scans.length];
        if (s && s.label) labels.push(s.label);
      }
    }
    if (!labels.length) labels = queueSeed.slice(0, 5);
    queueEl.innerHTML = "";
    labels.forEach(function (label) {
      var li = document.createElement("li");
      li.textContent = label;
      queueEl.appendChild(li);
    });
  }

  function revealCase(row) {
    if (!row || revealed[row.id]) return;
    var el = rootEl.querySelector('[data-case="' + row.id + '"]');
    if (!el) return;
    revealed[row.id] = true;
    el.classList.remove("is-wait");
    el.classList.add("is-live");
    var pill = el.querySelector("[data-outreach-pill]");
    var status = row.outreach || "LOCATED";
    if (pill) {
      pill.textContent = status;
      pill.setAttribute("data-status", status);
    }
    el.setAttribute("data-outreach", status);
    setFound(found + 1);
  }

  function casesForScan(scanId) {
    return cases.filter(function (c) {
      return c.scan === scanId && !revealed[c.id];
    });
  }

  function tickScan() {
    if (!scans.length) return;
    var scan = scans[scanIdx % scans.length];
    setSource(scan.label);
    paintQueue(scanIdx);
    var hits = casesForScan(scan.id);
    if (hits.length) {
      hits.forEach(function (row, i) {
        window.setTimeout(function () {
          revealCase(row);
        }, reduced ? 0 : 280 + i * 180);
      });
    }
    scanIdx += 1;
  }

  cases.forEach(function (row) {
    var el = rootEl.querySelector('[data-case="' + row.id + '"]');
    if (el && !reduced) el.classList.add("is-wait");
  });
  if (attyEl) attyEl.textContent = String(spec.attorneys_contacted || 0);
  setFound(reduced ? cases.length : 0);
  if (reduced) {
    cases.forEach(function (row) {
      revealed[row.id] = true;
      var el = rootEl.querySelector('[data-case="' + row.id + '"]');
      if (el) el.classList.add("is-live");
    });
  }
  stampClock();
  window.setInterval(stampClock, 1000);
  paintQueue(0);
  if (scans[0]) setSource(scans[0].label);
  tickScan();
  window.setInterval(tickScan, reduced ? 8000 : 2200);
})();

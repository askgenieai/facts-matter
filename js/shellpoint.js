(function () {
  var root = document.documentElement.getAttribute("data-root") || "../../";
  var mill = document.querySelector("[data-shellpoint-mill]");
  if (!mill) return;

  var qEl = mill.querySelector("#shell-q");
  var labelEl = mill.querySelector("#shell-label");
  var countyEl = mill.querySelector("#shell-county");
  var packedEl = mill.querySelector("#shell-packed");
  var countEl = mill.querySelector("[data-shell-count]");
  var listEl = mill.querySelector("[data-shell-results]");
  if (!listEl) return;

  var INDEX = null;
  var timer = 0;
  var LIMIT = 80;

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function countyLabel(id) {
    if (INDEX && INDEX.counties && INDEX.counties[id] && INDEX.counties[id].label) {
      return INDEX.counties[id].label;
    }
    return id.replace(/_/g, " ");
  }

  function setCount(text) {
    if (countEl) countEl.textContent = text;
  }

  function render(rows, total) {
    if (!rows.length) {
      listEl.innerHTML = '<li class="empty">No matching clerk filenames in this index.</li>';
      setCount("0 matches");
      return;
    }
    var shown = rows.slice(0, LIMIT);
    var html = shown
      .map(function (r) {
        var dirty = r.l === "D";
        var label = dirty ? "DIRTY" : "CLEAN";
        var open = r.h
          ? '<a class="btn ghost fm-kills-open" href="' +
            esc(root + r.h) +
            '" data-viewer="pdf">OPEN</a>'
          : '<span class="status fm-shell-indexed">INDEXED</span>';
        return (
          '<li data-label="' +
          esc(label) +
          '">' +
          "<div><strong>" +
          esc(r.f) +
          '</strong><span class="meta">' +
          esc(countyLabel(r.c)) +
          " · " +
          label +
          "</span></div>" +
          open +
          "</li>"
        );
      })
      .join("");
    listEl.innerHTML = html;
    var extra = total > shown.length ? " Showing " + shown.length + " of " + total.toLocaleString("en-US") + "." : "";
    setCount(total.toLocaleString("en-US") + " match" + (total === 1 ? "" : "es") + "." + extra);
  }

  function apply() {
    if (!INDEX || !INDEX.rows) return;
    var q = (qEl && qEl.value ? qEl.value : "").trim().toLowerCase();
    var lab = labelEl && labelEl.value ? labelEl.value : "";
    var county = countyEl && countyEl.value ? countyEl.value : "";
    var packedOnly = packedEl && packedEl.checked;
    var packed = [];
    var rest = [];
    for (var i = 0; i < INDEX.rows.length; i++) {
      var r = INDEX.rows[i];
      if (lab && r.l !== lab) continue;
      if (county && r.c !== county) continue;
      if (packedOnly && !r.h) continue;
      if (q && String(r.f || "").toLowerCase().indexOf(q) === -1 && String(r.c || "").toLowerCase().indexOf(q) === -1) {
        continue;
      }
      if (r.h) packed.push(r);
      else rest.push(r);
    }
    var rows = packed.concat(rest);
    render(rows, rows.length);
  }

  function schedule() {
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(apply, 140);
  }

  setCount("Loading 47,826 classified filenames…");
  fetch(root + "data/shellpoint-index.json", { credentials: "omit" })
    .then(function (res) {
      if (!res.ok) throw new Error("index missing");
      return res.json();
    })
    .then(function (data) {
      INDEX = data;
      if (countyEl && data.counties) {
        var ids = Object.keys(data.counties);
        for (var i = 0; i < ids.length; i++) {
          var id = ids[i];
          var opt = document.createElement("option");
          opt.value = id;
          opt.textContent = data.counties[id].label || id;
          countyEl.appendChild(opt);
        }
      }
      apply();
    })
    .catch(function () {
      setCount("Index failed to load. Packed PDFs below are still live.");
    });

  if (qEl) qEl.addEventListener("input", schedule);
  if (labelEl) labelEl.addEventListener("change", apply);
  if (countyEl) countyEl.addEventListener("change", apply);
  if (packedEl) packedEl.addEventListener("change", apply);
})();

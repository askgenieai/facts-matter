(function () {
  var rootEl = document.querySelector("[data-headlines]");
  if (!rootEl) return;

  var out = rootEl.querySelector("[data-headline]");
  if (!out) return;

  var lines = [];
  try {
    var jsonEl = document.getElementById("headlines-json");
    if (jsonEl) lines = JSON.parse(jsonEl.textContent || "[]");
  } catch (e) {}
  if (!lines.length) {
    lines = [
      "39 Correction Instruments. One Company. 40 Families.",
      "Exposing Foreclosure Fraud in Dallas-Fort Worth — With Receipts.",
      "They Forged It. We Found It. Now Everyone Can See It.",
      "2,127 Public Records. 35 Homeowner Folders. Search Your Name.",
      "Every Document Here Is a Public Record. Every Crime Has a Statute.",
      "If You're On This Site, You Earned It.",
      "Built by AI. Powered by Public Records. Unstoppable."
    ];
  }

  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var holdMs = Number(rootEl.getAttribute("data-interval") || 6500);
  if (!isFinite(holdMs) || holdMs < 4000) holdMs = 6500;
  var i = 0;
  var timer = 0;
  var typing = false;

  function setText(s, withCursor) {
    out.textContent = s;
    if (withCursor) {
      var cur = document.createElement("span");
      cur.className = "fm-headline-cursor";
      cur.setAttribute("aria-hidden", "true");
      cur.textContent = "█";
      out.appendChild(cur);
    }
    rootEl.setAttribute("aria-label", s);
  }

  function typeLine(text, done) {
    typing = true;
    var n = 0;
    setText("", true);
    function step() {
      n += 1;
      setText(text.slice(0, n), n < text.length);
      if (n < text.length) {
        var delay = /[.,!—]/.test(text.charAt(n - 1)) ? 90 : 28;
        timer = window.setTimeout(step, delay);
      } else {
        typing = false;
        if (done) done();
      }
    }
    step();
  }

  function show(idx) {
    var text = lines[idx] || "";
    rootEl.classList.remove("is-out");
    if (reduced) {
      setText(text, false);
      return;
    }
    typeLine(text, function () {});
  }

  function next() {
    if (typing) return;
    rootEl.classList.add("is-out");
    window.setTimeout(function () {
      i = (i + 1) % lines.length;
      show(i);
    }, reduced ? 0 : 280);
  }

  show(0);
  window.setInterval(next, holdMs);
})();

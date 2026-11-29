(function () {
  var rootEl = document.querySelector("[data-scam-walk]");
  if (!rootEl) return;

  var steps = rootEl.querySelectorAll(".sw-step");
  var bar = rootEl.querySelector(".sw-bar-fill");
  var label = rootEl.querySelector(".sw-progress-label");
  var prev = rootEl.querySelector("[data-sw-prev]");
  var next = rootEl.querySelector("[data-sw-next]");
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var i = 0;
  var storyCount = 0;
  steps.forEach(function (s) {
    if (!s.hasAttribute("data-sw-final")) storyCount += 1;
  });

  function show(n, scroll) {
    if (n < 0) n = 0;
    if (n > steps.length - 1) n = steps.length - 1;
    i = n;
    steps.forEach(function (s, idx) {
      s.classList.toggle("is-on", idx === i);
      s.hidden = idx !== i;
    });
    var step = steps[i];
    var final = step && step.hasAttribute("data-sw-final");
    var num = final ? storyCount : Math.min(i + 1, storyCount);
    if (label) label.textContent = final ? "NOW YOU'VE SEEN IT" : "STEP " + num + " OF " + storyCount;
    if (bar) bar.style.width = ((i + 1) / steps.length) * 100 + "%";
    if (prev) prev.disabled = i === 0;
    if (next) next.textContent = i === steps.length - 1 ? "Back to start" : "Next";
    if (scroll) {
      rootEl.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }
    var url = new URL(window.location.href);
    if (i === 0) url.searchParams.delete("step");
    else url.searchParams.set("step", String(i + 1));
    history.replaceState(null, "", url);
  }

  if (prev) {
    prev.addEventListener("click", function () {
      show(i - 1, true);
    });
  }
  if (next) {
    next.addEventListener("click", function () {
      if (i === steps.length - 1) show(0, true);
      else show(i + 1, true);
    });
  }

  document.addEventListener("keydown", function (e) {
    if (!rootEl.contains(document.activeElement) && !rootEl.matches(":hover")) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      show(i + 1, false);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      show(i - 1, false);
    }
  });

  rootEl.querySelectorAll("[data-sw-dump]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      var gid = a.getAttribute("data-sw-dump");
      if (window.FactsMatterDump) {
        e.preventDefault();
        window.FactsMatterDump(gid || "self-dealing");
      }
    });
  });

  rootEl.querySelectorAll("[data-sw-ai]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      if (window.FactsMatterAssistantOpen) window.FactsMatterAssistantOpen();
      else {
        var launch = document.querySelector(".fm-assist-launch");
        if (launch) launch.click();
      }
    });
  });

  var wheelLock = false;
  rootEl.addEventListener(
    "wheel",
    function (e) {
      if (reduce) return;
      if (!rootEl.matches(":hover")) return;
      if (Math.abs(e.deltaY) < 48) return;
      if (wheelLock) return;
      var goingNext = e.deltaY > 0;
      if (goingNext && i >= steps.length - 1) return;
      if (!goingNext && i <= 0) return;
      e.preventDefault();
      wheelLock = true;
      show(goingNext ? i + 1 : i - 1, false);
      setTimeout(function () {
        wheelLock = false;
      }, 720);
    },
    { passive: false }
  );

  var start = parseInt(new URLSearchParams(window.location.search).get("step") || "1", 10);
  if (window.location.hash === "#scam-walk" && start) show(start - 1, false);
  else show(0, false);
})();

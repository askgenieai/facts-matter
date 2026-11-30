(function () {
  var HOLD = 9000;
  var stages = document.querySelectorAll("[data-evidence-carousel]");
  if (!stages.length) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  stages.forEach(function (stage) {
    var slides = stage.querySelectorAll(".fm-ecarousel-slide");
    if (!slides.length) return;
    var dots = stage.querySelectorAll("[data-ecarousel-dot]");
    var pauseBtn = stage.querySelector("[data-ecarousel-pause]");
    var bar = stage.querySelector("[data-ecarousel-bar]");
    var i = 0;
    var timer = 0;
    var inView = true;
    var paused = false;
    var hovering = false;

    function setDot(n) {
      dots.forEach(function (dot, idx) {
        var on = idx === n;
        dot.classList.toggle("is-on", on);
        if (on) dot.setAttribute("aria-current", "true");
        else dot.removeAttribute("aria-current");
      });
    }

    function restartBar() {
      if (!bar || reduce) return;
      bar.classList.remove("is-run");
      void bar.offsetWidth;
      if (!paused && inView && !document.hidden) bar.classList.add("is-run");
    }

    function show(n) {
      if (n === i && slides[n].classList.contains("is-on")) {
        restartBar();
        return;
      }
      slides[i].classList.remove("is-on");
      slides[i].setAttribute("aria-hidden", "true");
      i = (n + slides.length) % slides.length;
      slides[i].classList.add("is-on");
      slides[i].removeAttribute("aria-hidden");
      setDot(i);
      var next = slides[(i + 1) % slides.length].querySelector("img");
      if (next && next.loading === "lazy") next.loading = "eager";
      restartBar();
    }

    function stopTimer() {
      if (!timer) return;
      clearInterval(timer);
      timer = 0;
    }

    function canPlay() {
      return !reduce && !paused && !hovering && inView && !document.hidden && slides.length > 1;
    }

    function play() {
      stopTimer();
      if (!canPlay()) {
        if (bar) bar.classList.remove("is-run");
        return;
      }
      restartBar();
      timer = setInterval(function () {
        if (!canPlay()) return;
        show(i + 1);
      }, HOLD);
    }

    function setPaused(on) {
      paused = Boolean(on);
      if (pauseBtn) {
        pauseBtn.setAttribute("aria-pressed", paused ? "true" : "false");
        pauseBtn.textContent = paused ? "PLAY" : "PAUSE";
      }
      if (paused) {
        stopTimer();
        if (bar) bar.classList.remove("is-run");
      } else play();
    }

    if (pauseBtn) {
      pauseBtn.addEventListener("click", function () {
        setPaused(!paused);
      });
    }

    dots.forEach(function (dot, idx) {
      dot.addEventListener("click", function () {
        show(idx);
        play();
      });
    });

    stage.addEventListener("mouseenter", function () {
      hovering = true;
      stopTimer();
      if (bar) bar.classList.remove("is-run");
    });
    stage.addEventListener("mouseleave", function () {
      hovering = false;
      play();
    });

    stage.addEventListener("focusin", function () {
      hovering = true;
      stopTimer();
    });
    stage.addEventListener("focusout", function (ev) {
      if (stage.contains(ev.relatedTarget)) return;
      hovering = false;
      play();
    });

    stage.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowRight") {
        ev.preventDefault();
        show(i + 1);
        play();
      } else if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        show(i - 1);
        play();
      }
    });

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        stopTimer();
        if (bar) bar.classList.remove("is-run");
      } else play();
    });

    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(
        function (entries) {
          inView = entries.some(function (e) {
            return e.isIntersecting;
          });
          if (inView) play();
          else {
            stopTimer();
            if (bar) bar.classList.remove("is-run");
          }
        },
        { threshold: 0.35 }
      );
      io.observe(stage);
    }

    if (!reduce) play();
  });
})();

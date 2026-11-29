(function () {
  var HOLD = 6000;
  var reels = document.querySelectorAll("[data-reel]");
  if (!reels.length) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  reels.forEach(function (reel) {
    var slides = reel.querySelectorAll(".reel-slide");
    if (slides.length < 2) return;
    function start() {
      if (reel.getAttribute("data-reel") === "narrated") initNarrated(reel, slides);
      else if (!reduce) initSilent(reel, slides);
    }
    if (reel.hasAttribute("data-wait-intro")) {
      var intro = document.querySelector("[data-intro]");
      if (!intro || intro.getAttribute("data-intro-state") === "ended") start();
      else document.addEventListener("factsmatter:intro-ended", start, { once: true });
    } else {
      start();
    }
  });

  function showSlide(slides, from, to) {
    if (from === to) return to;
    slides[from].classList.remove("is-on");
    slides[from].setAttribute("aria-hidden", "true");
    slides[to].classList.add("is-on");
    slides[to].removeAttribute("aria-hidden");
    var next = slides[(to + 1) % slides.length].querySelector("img");
    if (next && next.loading === "lazy") next.loading = "eager";
    return to;
  }

  function initSilent(reel, slides) {
    var i = 0;
    var timer = 0;
    var inView = true;

    function show(n) {
      i = showSlide(slides, i, n);
    }

    function play() {
      if (timer || document.hidden || !inView) return;
      timer = setInterval(tick, HOLD);
    }

    function pause() {
      if (!timer) return;
      clearInterval(timer);
      timer = 0;
    }

    function tick() {
      if (document.hidden || !inView) return;
      show((i + 1) % slides.length);
    }

    play();

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) pause();
      else play();
    });

    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(
        function (entries) {
          inView = entries.some(function (e) {
            return e.isIntersecting;
          });
          if (inView) play();
          else pause();
        },
        { threshold: 0.2 }
      );
      io.observe(reel);
    }
  }

  function initNarrated(reel, slides) {
    var audio = reel.querySelector("audio");
    var theater = reel.closest(".theater");
    var btn = (theater && theater.querySelector(".reel-mute")) || reel.querySelector(".reel-mute");
    var cueEl = reel.querySelector(".reel-cues");
    var cues = [];
    try {
      cues = JSON.parse(cueEl && cueEl.textContent ? cueEl.textContent : "[]");
    } catch (err) {
      cues = [];
    }
    if (!audio || cues.length < 2) {
      if (!reduce) initSilent(reel, slides);
      return;
    }

    var i = 0;
    var timer = 0;
    var inView = true;
    var soundOn = !reduce && reel.getAttribute("data-sound") !== "off";
    var seeking = false;
    audio.loop = false;

    function currentIndex() {
      for (var k = 0; k < slides.length; k++) {
        if (slides[k].classList.contains("is-on")) return k;
      }
      return i;
    }

    function show(n) {
      i = showSlide(slides, i, n);
    }

    function slideAt(t) {
      var n = 0;
      for (var k = 0; k < cues.length; k++) {
        if (t + 0.08 >= cues[k]) n = k;
      }
      return n;
    }

    function cueEnd(idx) {
      if (idx + 1 < cues.length) return cues[idx + 1];
      return audio.duration || cues[idx] + HOLD / 1000;
    }

    function setMutedUI(muted) {
      if (!btn) return;
      btn.setAttribute("aria-pressed", muted ? "true" : "false");
      btn.setAttribute("aria-label", muted ? "Unmute narration" : "Mute narration");
      var lab = btn.querySelector(".reel-mute-label");
      if (lab) lab.textContent = muted ? "Unmute" : "Mute";
    }

    function stopSilent() {
      if (!timer) return;
      clearInterval(timer);
      timer = 0;
    }

    function startSilent() {
      if (timer || document.hidden || !inView) return;
      timer = setInterval(function () {
        if (document.hidden || !inView) return;
        show((i + 1) % slides.length);
      }, HOLD);
    }

    function playFrom(t, fromCurrentSlide) {
      if (document.hidden) return;
      var idx = fromCurrentSlide ? currentIndex() : slideAt(t || 0);
      var start = cues[idx] || 0;
      var end = cueEnd(idx);
      var target = start;
      if (fromCurrentSlide) {
        var cur = audio.currentTime || 0;
        if (!audio.ended && cur >= start - 0.05 && cur < end - 0.15) target = cur;
      } else if (typeof t === "number") {
        target = t;
        idx = slideAt(target);
        start = cues[idx] || 0;
      }
      seeking = true;
      soundOn = true;
      audio.muted = false;
      show(idx);
      stopSilent();

      function pin() {
        try {
          if (Math.abs((audio.currentTime || 0) - target) > 0.2) audio.currentTime = target;
        } catch (err) {}
      }

      function playing() {
        pin();
        seeking = false;
        setMutedUI(false);
      }

      function fail() {
        seeking = false;
        soundOn = false;
        setMutedUI(true);
        startSilent();
      }

      function begin() {
        pin();
        var p = audio.play();
        if (p && p.then) p.then(playing).catch(fail);
        else playing();
      }

      if (audio.readyState >= 1) begin();
      else audio.addEventListener("canplay", begin, { once: true });
    }

    audio.addEventListener("timeupdate", function () {
      if (!soundOn || audio.paused || seeking) return;
      show(slideAt(audio.currentTime));
    });

    audio.addEventListener("ended", function () {
      soundOn = false;
      seeking = false;
      try {
        audio.pause();
      } catch (err) {}
      setMutedUI(true);
      startSilent();
    });

    if (btn) {
      btn.addEventListener("click", function () {
        var muted = btn.getAttribute("aria-pressed") === "true";
        if (muted) {
          soundOn = true;
          audio.muted = false;
          stopSilent();
          playFrom(audio.currentTime || 0, true);
        } else {
          soundOn = false;
          audio.muted = true;
          audio.pause();
          setMutedUI(true);
          startSilent();
        }
      });
    }

    function syncView() {
      if (document.hidden) {
        audio.pause();
        stopSilent();
        return;
      }
      if (soundOn) {
        if (audio.paused) playFrom(audio.currentTime || 0, false);
      } else if (inView) startSilent();
      else stopSilent();
    }

    document.addEventListener("visibilitychange", syncView);

    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(
        function (entries) {
          inView = entries.some(function (e) {
            return e.isIntersecting;
          });
          syncView();
        },
        { threshold: 0.2 }
      );
      io.observe(reel);
    }

    setMutedUI(!soundOn);
    if (soundOn) playFrom(0, false);
    else startSilent();
  }
})();

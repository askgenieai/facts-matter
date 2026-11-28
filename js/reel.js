(function () {
  var HOLD = 6000;
  var reels = document.querySelectorAll("[data-reel]");
  if (!reels.length) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  reels.forEach(function (reel) {
    var slides = reel.querySelectorAll(".reel-slide");
    if (slides.length < 2) return;
    if (reduce) return;

    var i = 0;
    var timer = 0;
    var inView = true;

    function show(n) {
      slides[i].classList.remove("is-on");
      slides[i].setAttribute("aria-hidden", "true");
      i = n;
      slides[i].classList.add("is-on");
      slides[i].removeAttribute("aria-hidden");
      var next = slides[(i + 1) % slides.length].querySelector("img");
      if (next && next.loading === "lazy") next.loading = "eager";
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
  });
})();

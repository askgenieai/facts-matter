(function () {
  var intros = document.querySelectorAll("[data-intro]");
  if (!intros.length) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  intros.forEach(initIntro);

  function initIntro(intro) {
    var theater = intro.closest(".theater") || intro;
    var audio = intro.querySelector("audio");
    var lineEl = intro.querySelector(".intro-line");
    var cueEl = intro.querySelector(".intro-cues");
    var btn = theater.querySelector(".reel-mute");
    var cues = [];
    try {
      cues = JSON.parse(cueEl && cueEl.textContent ? cueEl.textContent : "[]");
    } catch (err) {
      cues = [];
    }

    var soundOn = !reduce;
    var finished = false;
    var seeking = false;

    function setMutedUI(muted) {
      if (!btn) return;
      btn.setAttribute("aria-pressed", muted ? "true" : "false");
      btn.setAttribute("aria-label", muted ? "Unmute narration" : "Mute narration");
      var lab = btn.querySelector(".reel-mute-label");
      if (lab) lab.textContent = muted ? "Unmute" : "Mute";
    }

    function uiMuted() {
      return !btn || btn.getAttribute("aria-pressed") === "true";
    }

    function lineAt(t) {
      var line = cues[0] && cues[0].line ? cues[0].line : "";
      for (var i = 0; i < cues.length; i++) {
        if (t + 0.05 >= (cues[i].start || 0)) line = cues[i].line || line;
      }
      return line;
    }

    function showLine(t) {
      if (!lineEl) return;
      var line = lineAt(t);
      if (lineEl.textContent !== line) lineEl.textContent = line;
    }

    function finish() {
      if (finished) return;
      finished = true;
      try {
        audio && audio.pause();
      } catch (err) {}
      if (btn) btn.removeEventListener("click", onMute);
      intro.classList.add("is-done");
      intro.setAttribute("data-intro-state", "ended");
      var reel = theater.querySelector("[data-reel]");
      if (reel) {
        reel.classList.remove("is-held");
        reel.setAttribute("data-sound", "off");
      }
      if (btn && (!reel || reel.getAttribute("data-reel") !== "narrated")) btn.hidden = true;
      setMutedUI(true);
      document.dispatchEvent(
        new CustomEvent("factsmatter:intro-ended", { detail: { id: intro.getAttribute("data-intro"), soundOn: false } })
      );
    }

    function onMute() {
      if (finished || !audio) return;
      if (uiMuted()) {
        soundOn = true;
        audio.muted = false;
        setMutedUI(false);
        playNow(true);
      } else {
        soundOn = false;
        audio.muted = true;
        setMutedUI(true);
      }
    }

    function playNow(fromUser) {
      if (!audio || finished || document.hidden) return;
      seeking = true;
      function ok() {
        seeking = false;
        audio.muted = !soundOn;
        setMutedUI(!soundOn);
      }
      function fallbackMuted() {
        audio.muted = true;
        soundOn = false;
        setMutedUI(true);
        var p2 = audio.play();
        if (p2 && p2.then) {
          p2.then(function () { seeking = false; }).catch(function () {
            seeking = false;
            soundOn = false;
            setMutedUI(true);
          });
        } else seeking = false;
      }
      function fail() {
        seeking = false;
        if (fromUser) {
          soundOn = false;
          audio.muted = true;
          setMutedUI(true);
          return;
        }
        if (soundOn) fallbackMuted();
        else setMutedUI(true);
      }
      audio.muted = !soundOn;
      var p = audio.play();
      if (p && p.then) p.then(ok).catch(fail);
      else ok();
    }

    if (audio) {
      audio.loop = false;
      audio.addEventListener("timeupdate", function () {
        if (finished || seeking) return;
        var t = audio.currentTime || 0;
        showLine(t);
        var dur = audio.duration || 0;
        if (dur && t >= dur - 0.15) finish();
      });
      audio.addEventListener("ended", finish);
      audio.addEventListener("error", finish);
    }

    if (btn) btn.addEventListener("click", onMute);

    document.addEventListener("visibilitychange", function () {
      if (finished || !audio) return;
      if (document.hidden) audio.pause();
      else if (soundOn) playNow(false);
    });

    showLine(0);
    setMutedUI(!soundOn);

    if (!audio || !cues.length) {
      finish();
      return;
    }
    if (reduce) {
      finish();
      return;
    }
    playNow(false);
  }
})();

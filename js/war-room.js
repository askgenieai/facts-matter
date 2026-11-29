(function () {
  var floor = document.querySelector("[data-war-room]");
  if (!floor) return;
  var root = document.documentElement.getAttribute("data-root") || "./";
  var clock = floor.querySelector("[data-countdown]");
  var pace = floor.querySelector("[data-pace]");
  var nextEl = floor.querySelector("[data-next-send]");

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function tick(target) {
    if (!clock || !target) return;
    function draw() {
      var ms = target.getTime() - Date.now();
      if (ms < 0) ms = 0;
      var s = Math.floor(ms / 1000);
      var h = Math.floor(s / 3600);
      var m = Math.floor((s % 3600) / 60);
      var sec = s % 60;
      clock.textContent = pad(h) + ":" + pad(m) + ":" + pad(sec);
    }
    draw();
    window.setInterval(draw, 1000);
  }

  fetch(root + "data/war-room/state.json")
    .then(function (r) {
      return r.json();
    })
    .then(function (state) {
      if (pace && state.pace_label) pace.textContent = state.pace_label;
      var statusEl = floor.querySelector("[data-war-status]");
      if (statusEl && state.status) statusEl.textContent = state.status;
      var target = state.next_send ? new Date(state.next_send) : null;
      if (target && target.getTime() < Date.now() && state.cadence_hours) {
        var step = Number(state.cadence_hours) * 3600 * 1000;
        var hops = Math.floor((Date.now() - target.getTime()) / step) + 1;
        target = new Date(target.getTime() + hops * step);
      }
      if (nextEl && target) nextEl.textContent = target.toISOString().replace("T", " ").replace(".000Z", " UTC");
      if (target) tick(target);
    })
    .catch(function () {});
})();

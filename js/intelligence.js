(function () {
  var floor = document.querySelector("[data-intel]");
  if (!floor) return;
  var root = document.documentElement.getAttribute("data-root") || "./";
  var stamp = floor.querySelector("[data-last-scan]");
  var count = floor.querySelector("[data-new-count]");

  fetch(root + "data/intelligence/feed.json")
    .then(function (r) {
      return r.json();
    })
    .then(function (feed) {
      if (stamp) stamp.textContent = feed.last_scan ? String(feed.last_scan).replace("T", " ").replace("Z", " UTC") : "waiting on first scan";
      if (count) count.textContent = String(feed.new_findings || 0);
    })
    .catch(function () {});
})();

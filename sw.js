/* Proxy county and UWM PDFs that GitHub Pages cannot host.
   Page hrefs stay on factsmatterproject.org/files/. */
self.addEventListener("install", function (event) {
  self.skipWaiting();
  event.waitUntil(Promise.resolve());
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url;
  try {
    url = new URL(req.url);
  } catch (err) {
    return;
  }
  if (url.origin !== self.location.origin) return;
  var path = url.pathname || "";
  var idx = path.indexOf("/files/");
  if (idx === -1) return;
  var rel = path.slice(idx + 1);
  if (
    rel.indexOf("files/carolcorp/county/") !== 0 &&
    rel.indexOf("files/uwm/") !== 0 &&
    rel.indexOf("files/everett/audio/FULL_Recording_Nov6_2026.mp3") !== 0 &&
    rel.indexOf("files/everett/audio/FULL_Recording_Nov10_2026.mp3") !== 0 &&
    rel.indexOf("files/everett/audio/FULL_Recording_Nov12_Court_Filing_Dispute.mp3") !== 0 &&
    rel.indexOf("files/everett/audio/FULL_Recording_Nov17_Bankruptcy_Court_Intake.mp3") !== 0
  ) return;
  event.respondWith(
    fetch(req)
      .then(function (res) {
        var ct = (res.headers.get("content-type") || "").toLowerCase();
        if (res.ok && ct.indexOf("text/html") === -1) return res;
        throw new Error("hosted miss");
      })
      .catch(function () {
        var raw =
          "https://raw.githubusercontent.com/askgenieai/facts-matter/main/" +
          rel.split("/").map(encodeURIComponent).join("/");
        return fetch(raw, { mode: "cors" });
      })
  );
});

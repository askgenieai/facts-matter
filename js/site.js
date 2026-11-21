(function () {
  var params = new URLSearchParams(window.location.search);
  if (params.get("sent") === "1") {
    var box = document.getElementById("flash");
    if (box) box.hidden = false;
  }
})();

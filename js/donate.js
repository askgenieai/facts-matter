(function () {
  function params() {
    return new URLSearchParams(window.location.search);
  }

  function parseAmount() {
    var q = params();
    var raw = q.get("amt") || q.get("amount") || q.get("tier") || "";
    var n = parseFloat(String(raw).replace(/[^0-9.]/g, ""));
    return isFinite(n) ? n : 0;
  }

  document.querySelectorAll("form[data-donate-custom]").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      var input = form.querySelector(".donate-custom-input");
      var hidden = form.querySelector("[data-donate-amount]");
      var ret = form.querySelector("[data-donate-return]");
      var n = parseFloat(input && input.value);
      if (!n || n < 1) {
        e.preventDefault();
        if (input) input.focus();
        return;
      }
      n = Math.round(n * 100) / 100;
      if (hidden) hidden.value = n.toFixed(2);
      if (ret && ret.value) {
        try {
          var u = new URL(ret.value, window.location.href);
          u.searchParams.set("tier", "custom");
          u.searchParams.set("amt", String(n));
          ret.value = u.toString();
        } catch (err) {}
      }
    });
  });

  var thanks = document.querySelector("[data-thanks]");
  if (thanks) {
    var amount = parseAmount();
    var tierEl = document.getElementById("thanks-tier");
    var pick = document.getElementById("thanks-pick");
    var upload = document.getElementById("thanks-upload");
    var watch = document.getElementById("thanks-watch");

    function apply(n) {
      amount = n;
      if (tierEl) {
        tierEl.textContent = n
          ? "Recorded gift: $" + (Math.round(n * 100) / 100).toFixed(2) + "."
          : "If PayPal did not pass the amount, pick the gift you sent.";
      }
      if (upload) upload.hidden = n < 5;
      if (watch) watch.hidden = n < 25;
      if (pick) pick.hidden = n > 0;
    }

    apply(amount);

    if (pick) {
      pick.querySelectorAll("[data-set-tier]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          apply(parseFloat(btn.getAttribute("data-set-tier") || "0"));
        });
      });
    }
  }
})();

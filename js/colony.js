(function () {
  var floor = document.querySelector("[data-colony]");
  if (!floor) return;
  var root = document.documentElement.getAttribute("data-root") || "./";

  function set(sel, text) {
    var el = floor.querySelector(sel);
    if (el && text != null && text !== "") el.textContent = String(text);
  }

  fetch(root + "data/colony/public.json")
    .then(function (r) {
      return r.json();
    })
    .then(function (pub) {
      var hunter = pub.hunter || {};
      var rec = pub.recruiter || {};
      var builder = pub.builder || {};
      var guard = pub.guard || {};
      var colony = pub.colony || {};
      var last = hunter.last_scan
        ? String(hunter.last_scan).replace("T", " ").replace("Z", " UTC")
        : "waiting on first scan";
      set("[data-last-scan]", last);
      set("[data-scans-logged]", hunter.scans_logged || 0);
      set("[data-leads-week]", hunter.leads_found_week || 0);
      set("[data-research]", hunter.research_leads || 0);
      set("[data-contactable]", hunter.contactable_leads || 0);
      set("[data-sent]", rec.sent || 0);
      set("[data-followups]", rec.followups || 0);
      set("[data-submitted]", builder.submitted || 0);
      set("[data-rejected]", builder.rejected || 0);
      set("[data-holding]", builder.holding || 0);
      set("[data-quarantine]", builder.quarantine || 0);
      set("[data-challenges]", guard.challenges || 0);
      set("[data-rebutted]", guard.rebutted || 0);
      set("[data-docs]", colony.documents || 0);
      set("[data-homeowners]", colony.homeowners || 0);
      set("[data-properties]", colony.properties || 0);
      var wow = colony.wow || {};
      set("[data-wow-docs]", wow.documents || 0);
    })
    .catch(function () {});
})();

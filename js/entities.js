(function () {
  var root = document.documentElement.getAttribute("data-root") || "./";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function wallHref(ent) {
    var cc = (ent.counts && ent.counts.carolcorp) || 0;
    var uw = (ent.counts && ent.counts.uwm) || 0;
    if (uw > cc && uw > 0) return root + "uwm/?entity=" + encodeURIComponent(ent.id) + "#evidence-wall";
    if (cc > 0) return root + "carolcorp/?entity=" + encodeURIComponent(ent.id) + "#evidence-wall";
    if (ent.href) return root + ent.href;
    return root + "entities/#" + encodeURIComponent(ent.id);
  }

  function linkTextNode(node, patterns) {
    var text = node.nodeValue;
    if (!text || !text.trim()) return;
    var parent = node.parentNode;
    if (!parent) return;
    var frag = document.createDocumentFragment();
    var remaining = text;
    var moved = false;
    while (remaining) {
      var best = null;
      for (var i = 0; i < patterns.length; i++) {
        var p = patterns[i];
        var idx = remaining.toLowerCase().indexOf(p.needle);
        if (idx === -1) continue;
        if (!best || idx < best.idx || (idx === best.idx && p.needle.length > best.needle.length)) {
          best = { idx: idx, needle: p.needle, href: p.href, length: p.needle.length };
        }
      }
      if (!best) {
        frag.appendChild(document.createTextNode(remaining));
        break;
      }
      if (best.idx > 0) frag.appendChild(document.createTextNode(remaining.slice(0, best.idx)));
      var a = document.createElement("a");
      a.className = "fm-ent-link";
      a.href = best.href;
      a.textContent = remaining.slice(best.idx, best.idx + best.length);
      frag.appendChild(a);
      remaining = remaining.slice(best.idx + best.length);
      moved = true;
    }
    if (moved) parent.replaceChild(frag, node);
  }

  function skipLink(el) {
    if (!el) return true;
    var tag = (el.nodeName || "").toLowerCase();
    if (tag === "a" || tag === "script" || tag === "style" || tag === "code" || tag === "pre" || tag === "input" || tag === "textarea" || tag === "button") return true;
    if (el.closest && (el.closest("a") || el.closest("script") || el.closest(".wall-docs") || el.closest(".fm-watch-feed") || el.closest(".fm-cast-ticker") || el.closest(".fm-cast-list") || el.closest(".fm-ent-card h2") || el.closest(".scheme-node"))) return true;
    return false;
  }

  function linkNames(entities) {
    var patterns = [];
    entities.forEach(function (e) {
      var names = [e.name].concat(e.link_names || []).filter(Boolean);
      names.forEach(function (n) {
        if (String(n).length < 4) return;
        patterns.push({ needle: String(n).toLowerCase(), href: wallHref(e) });
      });
    });
    patterns.sort(function (a, b) { return b.needle.length - a.needle.length; });
    var sel = "h1, h2, h3, .lede, .lede-inline, .prose p, .hero p, .door-card, .fm-watch-title, .fm-watch-sub, .fm-watch-target, td, .box span, .box strong";
    document.querySelectorAll(sel).forEach(function (el) {
      if (skipLink(el)) return;
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
        acceptNode: function (n) {
          return skipLink(n.parentNode) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        }
      });
      var nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(function (n) { linkTextNode(n, patterns); });
    });
  }

  fetch(root + "data/entities.json", { cache: "no-store" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (data) {
      if (!data || !data.entities) return;
      linkNames(data.entities);
    })
    .catch(function () {});

  var track = document.querySelector("[data-cast-ticker] .fm-cast-track");
  if (track && !reduce) {
    track.classList.add("is-roll");
  }
})();

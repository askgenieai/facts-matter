(function () {
  var root = document.documentElement.getAttribute("data-root") || "../../";
  var host = document.getElementById("scheme-graph");
  var panel = document.getElementById("scheme-graph-panel");
  if (!host) return;

  var COLORS = {
    originators: "#ff3b3b",
    people: "#e6c35a",
    servicers: "#7cff9a",
    uwm: "#6aa6ff",
    foreclosure: "#ff8a3b",
    rocket: "#c89bff",
    law: "#9ad4ff",
    courts: "#d0d0d0"
  };

  function load() {
    return fetch(root + "data/scheme-graph.json", { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("graph " + r.status);
        return r.json();
      });
  }

  function show(node, graph) {
    if (!panel || !node) return;
    var edges = (graph.edges || []).filter(function (e) {
      return e.source === node.id || e.target === node.id;
    });
    var byId = {};
    (graph.nodes || []).forEach(function (n) {
      byId[n.id] = n;
    });
    var inst = (node.instruments || []).map(function (n) {
      return "<li>Instrument #" + escapeHtml(n) + "</li>";
    }).join("");
    var rels = edges
      .map(function (e) {
        var other = e.source === node.id ? byId[e.target] : byId[e.source];
        var label = (other && other.name) || e.target;
        var instBit = e.instrument ? " · #" + e.instrument : "";
        return (
          '<li><span class="scheme-rel">' +
          escapeHtml(e.rel || "") +
          instBit +
          "</span> " +
          escapeHtml(label) +
          "</li>"
        );
      })
      .join("");
    panel.hidden = false;
    panel.innerHTML =
      "<h3>" +
      escapeHtml(node.name) +
      "</h3><p>" +
      escapeHtml(node.role || node.status || "") +
      "</p><p>" +
      (node.wall ? node.wall + " on the wall" : "map / hunt") +
      '</p><p><a href="' +
      escapeHtml(node.href || root + "carolcorp/") +
      '">Open documents</a></p>' +
      (inst ? "<p>Instruments</p><ul>" + inst + "</ul>" : "") +
      (rels ? "<p>Connections</p><ul>" + rels + "</ul>" : "");
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function layout(graph) {
    var w = host.clientWidth || 800;
    var h = host.clientHeight || 480;
    var nodes = (graph.nodes || []).map(function (n, i) {
      var angle = (i / Math.max(1, graph.nodes.length)) * Math.PI * 2;
      var ring = n.center ? 0 : n.kind === "person" ? 0.42 : 0.72;
      return {
        raw: n,
        x: w / 2 + Math.cos(angle) * (w * 0.38 * ring),
        y: h / 2 + Math.sin(angle) * (h * 0.38 * ring),
        vx: 0,
        vy: 0
      };
    });
    var index = {};
    nodes.forEach(function (n) {
      index[n.raw.id] = n;
    });
    var edges = (graph.edges || [])
      .map(function (e) {
        return { e: e, a: index[e.source], b: index[e.target] };
      })
      .filter(function (x) {
        return x.a && x.b;
      });
    for (var step = 0; step < 180; step++) {
      for (var i = 0; i < nodes.length; i++) {
        for (var j = i + 1; j < nodes.length; j++) {
          var a = nodes[i];
          var b = nodes[j];
          var dx = a.x - b.x;
          var dy = a.y - b.y;
          var dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
          var force = 900 / (dist * dist);
          var fx = (dx / dist) * force;
          var fy = (dy / dist) * force;
          a.vx += fx;
          a.vy += fy;
          b.vx -= fx;
          b.vy -= fy;
        }
      }
      edges.forEach(function (link) {
        var dx = link.b.x - link.a.x;
        var dy = link.b.y - link.a.y;
        var dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
        var pull = (dist - 140) * 0.02;
        var fx = (dx / dist) * pull;
        var fy = (dy / dist) * pull;
        link.a.vx += fx;
        link.a.vy += fy;
        link.b.vx -= fx;
        link.b.vy -= fy;
      });
      nodes.forEach(function (n) {
        if (n.raw.center) {
          n.x += (w / 2 - n.x) * 0.08;
          n.y += (h / 2 - n.y) * 0.08;
        }
        n.vx *= 0.72;
        n.vy *= 0.72;
        n.x += n.vx;
        n.y += n.vy;
        n.x = Math.max(18, Math.min(w - 18, n.x));
        n.y = Math.max(18, Math.min(h - 18, n.y));
      });
    }
    return { nodes: nodes, edges: edges, w: w, h: h };
  }

  function draw(graph) {
    var svgNS = "http://www.w3.org/2000/svg";
    host.innerHTML = "";
    var laid = layout(graph);
    var svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 " + laid.w + " " + laid.h);
    svg.setAttribute("class", "scheme-graph");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Interactive CarolCorp entity map");
    laid.edges.forEach(function (link) {
      var line = document.createElementNS(svgNS, "line");
      line.setAttribute("x1", link.a.x);
      line.setAttribute("y1", link.a.y);
      line.setAttribute("x2", link.b.x);
      line.setAttribute("y2", link.b.y);
      line.setAttribute("stroke", "#1c3a24");
      line.setAttribute("stroke-width", "1");
      svg.appendChild(line);
    });
    laid.nodes.forEach(function (n) {
      var g = document.createElementNS(svgNS, "g");
      g.setAttribute("tabindex", "0");
      g.setAttribute("role", "button");
      g.setAttribute("aria-label", n.raw.name);
      var c = document.createElementNS(svgNS, "circle");
      c.setAttribute("cx", n.x);
      c.setAttribute("cy", n.y);
      c.setAttribute("r", n.raw.center ? 10 : n.raw.kind === "person" ? 6 : 5);
      c.setAttribute("fill", COLORS[n.raw.group] || "#7cff9a");
      var t = document.createElementNS(svgNS, "text");
      t.setAttribute("x", n.x + 8);
      t.setAttribute("y", n.y + 3);
      t.setAttribute("fill", "#c8f0c8");
      t.setAttribute("font-size", n.raw.center ? "11" : "9");
      t.setAttribute("font-family", "ui-monospace, SF Mono, Menlo, monospace");
      t.textContent = (n.raw.chip || n.raw.name || "").slice(0, 18);
      g.appendChild(c);
      g.appendChild(t);
      g.addEventListener("click", function () {
        show(n.raw, graph);
      });
      g.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          show(n.raw, graph);
        }
      });
      svg.appendChild(g);
    });
    host.appendChild(svg);
  }

  load()
    .then(function (graph) {
      draw(graph);
      var center = (graph.nodes || []).find(function (n) {
        return n.id === graph.center || n.center;
      });
      if (center) show(center, graph);
    })
    .catch(function () {
      host.innerHTML = "<p class='empty'>Entity map JSON is not packed yet.</p>";
    });
})();

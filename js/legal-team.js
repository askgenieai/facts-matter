(function () {
  var box = document.querySelector("[data-legal-chat]");
  if (!box) return;

  var root = document.documentElement.getAttribute("data-root") || "./";
  var mode = box.getAttribute("data-legal-chat") || "team";
  var logEl = box.querySelector(".chat-log");
  var form = box.querySelector(".chat-form");
  var input = box.querySelector(".chat-input");
  var whoEl = box.querySelector(".chat-who");
  var ctx = null;
  var api = "";
  var history = [];

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fileHref(href) {
    if (!href) return "";
    if (/^https?:/i.test(href)) return href;
    if (href.indexOf("files/carolcorp/county/") === 0 || href.indexOf("files/uwm/") === 0) {
      return "https://raw.githubusercontent.com/askgenieai/facts-matter/main/" + href.split("/").map(encodeURIComponent).join("/");
    }
    return root + href.replace(/^\.\//, "");
  }

  function addMsg(role, html, specialist) {
    var art = document.createElement("article");
    art.className = "chat-msg chat-" + role;
    if (specialist) art.setAttribute("data-specialist", specialist);
    var label = role === "user" ? "You" : specialist || "Legal Team";
    art.innerHTML = "<p class='chat-role'>" + esc(label) + "</p><div class='chat-body'>" + html + "</div>";
    logEl.appendChild(art);
    logEl.scrollTop = logEl.scrollHeight;
  }

  function linksFor(docs) {
    return (docs || [])
      .slice(0, 8)
      .map(function (d) {
        var href = fileHref(d.href);
        var label = d.label || d.number || "Instrument";
        if (!href) return esc(label);
        var kind = /\.pdf(?:$|[?#])/i.test(href) ? " data-viewer='pdf'" : "";
        return "<a href='" + esc(href) + "'" + kind + ">" + esc(label) + "</a>";
      })
      .join("<br>");
  }

  function hay(obj) {
    return JSON.stringify(obj || {}).toLowerCase();
  }

  function scorePerson(p, q) {
    var h = ((p.names || []).join(" ") + " " + (p.address || "") + " " + (p.instruments || []).join(" ") + " " + (p.county || "")).toLowerCase();
    var n = 0;
    q.split(/\s+/).forEach(function (w) {
      if (w.length > 2 && h.indexOf(w) !== -1) n += w.length > 5 ? 3 : 1;
    });
    (p.instruments || []).forEach(function (num) {
      if (q.indexOf(String(num).toLowerCase()) !== -1) n += 8;
    });
    return n;
  }

  function findPeople(q) {
    var list = (ctx.people || []).map(function (p) {
      return { p: p, s: scorePerson(p, q) };
    });
    list.sort(function (a, b) {
      return b.s - a.s;
    });
    return list.filter(function (x) {
      return x.s > 0;
    }).slice(0, 3).map(function (x) {
      return x.p;
    });
  }

  function findPatterns(q) {
    var out = [];
    var patterns = ctx.patterns || {};
    Object.keys(patterns).forEach(function (key) {
      var spec = patterns[key];
      if (hay(spec).indexOf(q) !== -1 || q.indexOf(key.replace(/-/g, " ")) !== -1) out.push({ key: key, spec: spec });
    });
    return out;
  }

  function route(q) {
    if (/(complaint|nmls|attorney general|\bag\b|sec tip|ic3|fbi|notary unit)/.test(q)) return "drafter";
    if (/(lien release|demand letter|343\.108|release the lien)/.test(q)) return "letter";
    if (/(find more|search records|new instrument|investigator|look up)/.test(q)) return "investigator";
    if (/(what should i do|options|quiet title|dtpa|next step|advisor)/.test(q)) return "advisor";
    if (mode === "challenge") return "analyst";
    return "analyst";
  }

  function specialistName(id) {
    var list = (ctx.specialists || []).filter(function (s) {
      return s.id === id;
    });
    return (list[0] && list[0].name) || "Legal Team";
  }

  function intro() {
    if (mode === "challenge") {
      return "<p>Submit the claim you say is wrong. Name the instrument number, the entity, or the sentence. The Analyst will pull the clerk PDFs and answer on the record.</p>";
    }
    return "<p>Name a street, a homeowner, or an instrument number. Ask what is wrong, ask for a complaint, ask for a lien-release letter, ask what to do next, or ask to find more paper.</p>";
  }

  function analystAnswer(q, people, patterns) {
    var html = "";
    if (people.length) {
      people.forEach(function (p) {
        html += "<p><strong>" + esc((p.names || []).join(" &amp; ")) + "</strong> — " + esc(p.address || "") + " (" + esc(p.county || "") + " County).</p>";
        html += "<p>Recorded instruments in this household folder:</p><p>" + linksFor(p.docs) + "</p>";
        var nums = (p.instruments || []).join(" ");
        var hits = findPatterns(nums.toLowerCase() + " " + q);
        if (!hits.length) hits = patterns;
        hits.forEach(function (h) {
          html += "<p>" + esc(h.spec.title || h.key) + ". " + esc(h.spec.lede || "") + "</p>";
          (h.spec.groups || []).forEach(function (g) {
            html += "<p>" + esc(g.name || "") + " — " + esc(g.note || "") + "</p>";
          });
        });
        html += "<p>Self-dealing pattern on this wall: Carol L. Ussery signs both sides of PMG LLC → PMG Fund 1 assignments. Open the PDFs. The signature blocks are on the last pages.</p>";
      });
    } else if (patterns.length) {
      patterns.forEach(function (h) {
        html += "<p>" + esc(h.spec.title || h.key) + ". " + esc(h.spec.lede || "") + "</p>";
        (h.spec.groups || []).forEach(function (g) {
          html += "<p>" + esc(g.name || "") + " — " + esc(g.note || "") + "</p>";
          (g.items || []).forEach(function (it) {
            html += "<p>Instrument " + esc(it.number || "") + " — " + esc(it.label || "") + "</p>";
          });
        });
      });
    } else {
      html =
        "<p>I need a homeowner name, a street, or an instrument number from the wall. Try a name from Find Your Name, or a number like 202400223442 (Vallejo, Dallas Hubbard Hill).</p>";
      html += "<p>Crime patterns already on the wall: double-selling (Zamora, Angon, Fuentes), triple-stacking (Vallejo), name-swapping (Carcamo / Aguilera), 36 PMG LLC → PMG Fund 1 self-deals.</p>";
    }
    html += "<p>This is a reading of public records. It is not legal advice. Download the instrument and read the face.</p>";
    return html;
  }

  function drafterAnswer(people) {
    var p = people[0];
    var names = p ? (p.names || []).join(" and ") : "[homeowner name]";
    var addr = p ? p.address : "[street, city, ZIP]";
    var county = p ? p.county : "[county]";
    var nums = p ? (p.instruments || []).join(", ") : "[instrument numbers]";
    var html = "<p>Pre-filled complaint packet. Attach the PDFs from the folder. File at each portal. Keep a copy.</p>";
    html += "<p><strong>Subject:</strong> Public-record title defects — " + esc(names) + " — " + esc(addr) + "</p>";
    html +=
      "<pre class='chat-draft'>I am writing about recorded instruments on " +
      esc(addr) +
      " in " +
      esc(county) +
      " County, Texas.\n\nThe clerk index shows these instrument numbers: " +
      esc(nums) +
      ".\n\nThe face of those PDFs shows PMG LLC assigning a deed of trust into PMG Fund 1 with Carol L. Ussery signing both sides, and related double-sale / correction / name-swap patterns documented on Facts Matter.\n\nFacts Matter archive (public records):\nhttps://askgenieai.github.io/facts-matter/carolcorp/\n\nI request a review of the recorded chain, the NMLS record for Carol Ussery (NMLS 244917), and the PMG Fund I Form D (CIK 0001974172) claiming $0 sold against assigned volume.\n\nThis is a public-records complaint. It is not a settlement communication.</pre>";
    (ctx.portals || []).forEach(function (portal) {
      html += "<p><a href='" + esc(portal.url) + "'>" + esc(portal.name) + "</a>" + (portal.note ? " — " + esc(portal.note) : "") + "</p>";
    });
    if (p) html += "<p>Attach:</p><p>" + linksFor(p.docs) + "</p>";
    html += "<p>Not an attorney. Not legal advice. File only after you read the PDFs.</p>";
    return html;
  }

  function letterAnswer(people) {
    var p = people[0];
    var names = p ? (p.names || []).join(" and ") : "[your name]";
    var addr = p ? p.address : "[your street]";
    var num = p && p.instruments && p.instruments[0] ? p.instruments[0] : "[deed of trust instrument number]";
    var letter = (ctx.letter || {}).template;
    var html = "<p>Demand letter under Texas Finance Code §343.108. Mail certified, return receipt requested, to CarolCorp Inc, 8404 Fisher Dr, Frisco, TX 75033.</p>";
    html +=
      "<pre class='chat-draft'>Certified mail\n\nCarolCorp Inc\n8404 Fisher Dr\nFrisco, TX 75033\n\nRe: Demand for release of lien — " +
      esc(addr) +
      " — instrument " +
      esc(num) +
      "\n\nI am " +
      esc(names) +
      ". Under Texas Finance Code §343.108, I demand that you record a release of the lien described in the deed of trust recorded as instrument " +
      esc(num) +
      " and every later assignment of that instrument into PMG Fund 1.\n\nThe recorded chain is published as public record at https://askgenieai.github.io/facts-matter/carolcorp/\n\nMail the recorded release to me and file it with the county clerk of the county where the land sits.\n\nVery truly yours,\n" +
      esc(names) +
      "</pre>";
    if (letter) {
      html += "<p><a class='btn' href='" + esc(root + letter) + "' data-viewer='pdf'>Open the fill-in letter</a></p>";
    }
    if (p) html += "<p>" + linksFor(p.docs) + "</p>";
    html += "<p>Not an attorney. Not legal advice.</p>";
    return html;
  }

  function advisorAnswer(people) {
    var html = "<p>Options, in order, for a homeowner who just found their name on this wall:</p><ol>";
    html += "<li>Get a full title report from the county clerk and from a title company. Match every number to the folder on this site.</li>";
    html += "<li>File complaint packets: NMLS (Carol Ussery 244917), Texas SOS Notary Unit, Collin County DA (and the county where the house sits), Texas AG Consumer Protection, SEC TCR, FBI IC3.</li>";
    html += "<li>Mail a §343.108 lien-release demand certified to CarolCorp Inc, 8404 Fisher Dr, Frisco, TX 75033.</li>";
    html += "<li>Ask a licensed Texas attorney about quiet title / trespass to try title, and about a DTPA claim on the recorded defect. Bring the PDFs. Ask the five questions on How to Fight Back.</li>";
    html += "</ol>";
    html += "<p><a href='" + esc(root) + "carolcorp/#fight-back'>How to Fight Back</a> · <a href='" + esc(root) + "rights/'>Know Your Rights</a></p>";
    if (people[0]) html += "<p>" + linksFor(people[0].docs) + "</p>";
    html += "<p>This is a map of public records and public offices. It is not legal advice. A Texas lawyer should read your chain before you file a lawsuit.</p>";
    return html;
  }

  function investigatorAnswer(q, people) {
    var html = "<p>Public places to pull more paper. No login required for the clerk sites.</p><ul>";
    (ctx.portals || [])
      .filter(function (p) {
        return /clerk|nmls|sec|ic3/i.test(p.id + p.name);
      })
      .forEach(function (p) {
        html += "<li><a href='" + esc(p.url) + "'>" + esc(p.name) + "</a></li>";
      });
    html += "</ul>";
    html += "<p>Search the clerk for the homeowner name, the street, PMG LLC, PMG Fund 1, CarolCorp, SN Servicing, FBLIC, HOInvest400, August REI. Print the index. Compare it to the folder.</p>";
    html += "<p>Intelligence desk scans those names on a schedule and posts new hits at <a href='" + esc(root) + "intelligence/'>Intelligence</a>.</p>";
    if (people[0]) html += "<p>Already on the wall for this house:</p><p>" + linksFor(people[0].docs) + "</p>";
    else html += "<p>Give a name or instrument number and I will list the PDFs already loaded.</p>";
    return html;
  }

  function localAnswer(text) {
    var q = text.toLowerCase();
    var id = route(q);
    var people = findPeople(q);
    var patterns = findPatterns(q);
    var html;
    if (id === "drafter") html = drafterAnswer(people);
    else if (id === "letter") html = letterAnswer(people);
    else if (id === "advisor") html = advisorAnswer(people);
    else if (id === "investigator") html = investigatorAnswer(q, people);
    else html = analystAnswer(q, people, patterns);
    return { id: id, html: html };
  }

  function setWho(id) {
    if (whoEl) whoEl.textContent = specialistName(id);
  }

  function renderLocalLog() {
    var el = document.querySelector("[data-challenge-log]");
    if (!el || mode !== "challenge") return;
    try {
      var saved = JSON.parse(localStorage.getItem("fm-challenges") || "[]");
      if (!saved.length) return;
      el.innerHTML =
        "<ol class='war-log'>" +
        saved
          .slice(0, 20)
          .map(function (row) {
            return (
              "<li><time>" +
              esc(String(row.at || "").replace("T", " ").slice(0, 16)) +
              " UTC</time><strong>" +
              esc(row.q || "") +
              "</strong><p>" +
              esc(row.specialist || "") +
              "</p></li>"
            );
          })
          .join("") +
        "</ol>";
    } catch (e) {}
  }

  function reply(text) {
    addMsg("user", "<p>" + esc(text) + "</p>");
    history.push({ role: "user", content: text });
    var local = localAnswer(text);
    setWho(local.id);

    function finish(html, id) {
      addMsg("team", html, specialistName(id));
      history.push({ role: "assistant", content: html.replace(/<[^>]+>/g, " ") });
      if (mode === "challenge") {
        try {
          var key = "fm-challenges";
          var saved = JSON.parse(localStorage.getItem(key) || "[]");
          saved.unshift({ at: new Date().toISOString(), q: text, specialist: specialistName(id) });
          localStorage.setItem(key, JSON.stringify(saved.slice(0, 50)));
        } catch (e) {}
        renderLocalLog();
        if (api) {
          fetch(api.replace(/\/chat\/?$/, "") + "/challenge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question: text, answer_html: html, specialist: id })
          }).catch(function () {});
        }
      }
    }

    if (!api) {
      finish(local.html, local.id);
      return;
    }
    fetch(api, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: mode,
        specialist: local.id,
        message: text,
        history: history.slice(-8)
      })
    })
      .then(function (r) {
        return r.json();
      })
      .then(function (data) {
        if (data && data.html) finish(data.html, data.specialist || local.id);
        else finish(local.html, local.id);
      })
      .catch(function () {
        finish(local.html, local.id);
      });
  }

  fetch(root + "data/legal-context.json")
    .then(function (r) {
      return r.json();
    })
    .then(function (data) {
      ctx = data || {};
      api = (ctx.api && ctx.api.chat) || "";
      addMsg("team", intro(), "Legal Team");
      renderLocalLog();
    })
    .catch(function () {
      ctx = { people: [], specialists: [], patterns: {}, portals: [], letter: {} };
      addMsg("team", intro(), "Legal Team");
      renderLocalLog();
    });

  if (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = (input.value || "").trim();
      if (!text) return;
      input.value = "";
      reply(text);
    });
  }

  box.querySelectorAll("[data-ask]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      reply(btn.getAttribute("data-ask"));
    });
  });
})();

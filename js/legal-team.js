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
    var label = role === "user" ? "You" : specialist || (ctx && ctx.identity) || "Facts Matter AI";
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
    var h = (
      (p.names || []).join(" ") +
      " " +
      (p.address || "") +
      " " +
      (p.legal || "") +
      " " +
      (p.city || "") +
      " " +
      (p.instruments || []).join(" ") +
      " " +
      (p.county || "")
    ).toLowerCase();
    var n = 0;
    q.split(/\s+/).forEach(function (w) {
      if (w.length > 2 && h.indexOf(w) !== -1) n += w.length > 5 ? 3 : 1;
    });
    (p.instruments || []).forEach(function (num) {
      if (q.indexOf(String(num).toLowerCase()) !== -1) n += 8;
    });
    if (p.legal && q.indexOf(String(p.legal).toLowerCase().slice(0, 12)) !== -1) n += 4;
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
    if (/(cease and desist|cease-and-desist|\bc&d\b|demand you cease)/.test(q)) return "ced";
    if (/(take (it|this|them) down|remove (this|that|the (page|post|document))|unpublish|delete this)/.test(q)) return "takedown";
    if (/(sue (you|this site|the site)|lawsuit against|defam|libel|legal action against|i will sue|i'll sue)/.test(q)) return "legal-threat";
    if (/(complaint|nmls|attorney general|\bag\b|sec tip|ic3|fbi|notary unit)/.test(q)) return "drafter";
    if (/(lien release|demand letter|343\.108|release the lien)/.test(q)) return "letter";
    if (/(find more|search records|new instrument|investigator|look up|lot and block|subdivision)/.test(q)) return "investigator";
    if (/(what should i do|options|quiet title|dtpa|next step|advisor)/.test(q)) return "advisor";
    if (mode === "challenge" || /(challenge|inaccurate|that's false|that is false|prove it|you are wrong|you're wrong)/.test(q)) return "defender";
    return "analyst";
  }

  function specialistName(id) {
    if (id === "ced" || id === "takedown" || id === "legal-threat") id = "defender";
    var list = (ctx.specialists || []).filter(function (s) {
      return s.id === id;
    });
    return (list[0] && list[0].name) || (ctx && ctx.identity) || "Facts Matter AI";
  }

  function intro() {
    if (mode === "challenge") {
      return "<p>Name the instrument, the entity, or the sentence you say is wrong. The Defender pulls the clerk PDFs and answers on the record. The more you push, the more of the wall comes out.</p>";
    }
    return "<p>I sit on 2,127 public records. Name a street, a homeowner, or an instrument number. Ask what is wrong, ask for a complaint, ask for a lien-release letter, ask what to do next, or ask to find more paper. Challenge a fact and I answer with documents.</p>";
  }

  function disclaimerBlock(kind) {
    var lines = ctx.disclaimers || [];
    if (!lines.length) {
      lines = [
        "I am not an attorney. I do not provide legal advice. I explain public records and help you understand your options.",
        "Every document I reference is a recorded public instrument available for independent verification at your county clerk's office."
      ];
      if (kind === "homeowner") lines.push("Consult a licensed attorney before taking legal action.");
    }
    if (kind === "challenger") return "<p>" + esc(lines[1] || lines[0]) + "</p>";
    return lines.map(function (d) { return "<p>" + esc(d) + "</p>"; }).join("");
  }

  function patternDump() {
    var html = "";
    var k = ctx.knowledge || {};
    (k.patterns || []).forEach(function (line) {
      html += "<p>" + esc(line) + "</p>";
    });
    if (!html) {
      html += "<p>Self-dealing: Carol L. Ussery signs both sides of 36 PMG LLC → PMG Fund 1 assignments.</p>";
      html += "<p>Double-selling: Zamora, Angon, Fuentes. Triple-stacking: Vallejo Dallas 202400223442 / 202500047911 / 202600106645 / 202600109521. Name-swapping: Carcamo on Aguilera Town North Lot 14 Blk 3 — Dallas 202500043336 and 202600136330.</p>";
    }
    html += "<p>" + esc(k.form_d || "PMG Fund I, LLC CIK 0001974172, Form D $0 sold / 0 investors.") + "</p>";
    html += "<p>" + esc(k.corrections || "") + "</p>";
    html += "<p>Open the wall: <a href='" + esc(root) + "carolcorp/'>Evidence Room</a>.</p>";
    return html;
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
        html += "<p>Self-dealing pattern on this wall: Carol L. Ussery, NMLS 244917, signs both sides of PMG LLC → PMG Fund 1 assignments. Open the PDFs. The signature blocks are on the last pages.</p>";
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
    html += disclaimerBlock("homeowner");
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
    html += disclaimerBlock("homeowner");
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
    html += disclaimerBlock("homeowner");
    return html;
  }

  function advisorAnswer(people) {
    var html = "<p>Walk it in this order. Title search first. Then complaints. Then a licensed attorney.</p><ol>";
    html += "<li>Get a full title report from the county clerk and from a title company. Match every number to the folder on this site.</li>";
    html += "<li>File complaint packets: NMLS (Carol Ussery 244917), Texas SOS Notary Unit, Collin County DA (and the county where the house sits), Texas AG Consumer Protection, SEC TCR, FBI IC3.</li>";
    html += "<li>Mail a §343.108 lien-release demand certified to CarolCorp Inc, 8404 Fisher Dr, Frisco, TX 75033.</li>";
    html += "<li>Sit with a licensed Texas attorney. Bring the PDFs. Ask these five questions:</li>";
    html += "</ol>";
    var qs = ctx.lawyer_questions || [];
    if (qs.length) {
      html += "<ol>";
      qs.forEach(function (q) {
        html += "<li>" + esc(q) + "</li>";
      });
      html += "</ol>";
    }
    html += "<p><a href='" + esc(root) + "carolcorp/#fight-back'>How to Fight Back</a> · <a href='" + esc(root) + "rights/'>Know Your Rights</a></p>";
    if (people[0]) html += "<p>" + linksFor(people[0].docs) + "</p>";
    html += disclaimerBlock("homeowner");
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
    html += "<p>Search the clerk for the homeowner name, the street, the subdivision, lot and block, PMG LLC, PMG Fund 1, CarolCorp, SN Servicing, FBLIC (Family Benefit Life Insurance Company), HOInvest400, August REI. Print the index. Compare it to the folder.</p>";
    html += "<p>Intelligence desk scans those names on a schedule and posts new hits at <a href='" + esc(root) + "intelligence/'>Intelligence</a>.</p>";
    if (people[0]) {
      html += "<p>Already on the wall for this house:</p><p>" + linksFor(people[0].docs) + "</p>";
      if (people[0].legal) html += "<p>Legal description: " + esc(people[0].legal) + "</p>";
      var sub = (people[0].legal || "").toLowerCase().split(",")[0];
      if (sub) {
        var neighbors = (ctx.people || []).filter(function (p) {
          return p !== people[0] && (p.legal || "").toLowerCase().indexOf(sub) !== -1;
        });
        if (neighbors.length) {
          html += "<p>Same subdivision on this wall:</p>";
          neighbors.slice(0, 8).forEach(function (p) {
            html += "<p>" + esc((p.names || []).join(" and ")) + " — " + esc(p.address || "") + " — " + esc(p.legal || "") + "</p>";
          });
        }
      }
    } else html += "<p>Give a name, street, subdivision, or instrument number and I will list the PDFs already loaded.</p>";
    html += disclaimerBlock("homeowner");
    return html;
  }

  function defenderAnswer(q, people, patterns) {
    var html = "<p>Here are the documents.</p>";
    if (people.length) {
      people.forEach(function (p) {
        html += "<p><strong>" + esc((p.names || []).join(" &amp; ")) + "</strong> — " + esc(p.address || "") + " — " + esc(p.legal || "") + "</p>";
        html += "<p>" + linksFor(p.docs) + "</p>";
      });
    }
    if (/both sides|same person|self-deal/.test(q)) {
      html += "<p>The face of the PMG LLC → PMG Fund 1 assignments shows Carol L. Ussery signing as officer of the company giving the deed of trust and as officer of the company taking it. That is 36 recorded Dallas and Denton instruments. Recording it does not make it arm's length.</p>";
    }
    if (/form d|0 sold|zero sold|no investors/.test(q)) {
      html += "<p>PMG Fund I, LLC, CIK 0001974172, file 021-481155. The Form D / D/A on this wall prints $0 sold and 0 investors against assigned volume sitting in the county index. Open the SEC Form D door.</p>";
    }
    if (/instrument number is wrong|wrong number/.test(q)) {
      html += "<p>Every number on this wall is the clerk's number. Open the PDF. The instrument number is on the face. Independent verification: Dallas, Collin, and Denton public search.</p>";
    }
    html += patternDump();
    if (patterns.length) {
      patterns.forEach(function (h) {
        html += "<p>" + esc(h.spec.title || h.key) + ". " + esc(h.spec.lede || "") + "</p>";
        (h.spec.groups || []).forEach(function (g) {
          html += "<p>" + esc(g.name || "") + " — " + esc(g.note || "") + "</p>";
          (g.items || []).forEach(function (it) {
            html += "<p>Instrument " + esc(it.number || "") + " — " + esc(it.label || "") + "</p>";
          });
        });
      });
    }
    html += "<p>Submit supporting documentation if you have it. If you are right, we correct it. If you are wrong, this exchange stays on the record.</p>";
    html += disclaimerBlock("challenger");
    return html;
  }

  function legalThreatAnswer(people, patterns) {
    var line = (ctx.scripts && ctx.scripts.legal_threat) || "Every document on this site is a publicly recorded instrument or government filing. Instrument numbers are provided for independent verification. We welcome any challenge to the facts — submit your evidence and we will review it publicly.";
    return "<p>" + esc(line) + "</p>" + defenderAnswer("challenge", people, patterns);
  }

  function takedownAnswer(people, patterns) {
    var line = (ctx.scripts && ctx.scripts.takedown) || "We publish public records. If you believe a document is inaccurate, submit your challenge with supporting documentation. If you're right, we'll correct it. If you're wrong, the exchange stays on the record.";
    return "<p>" + esc(line) + "</p>" + defenderAnswer("challenge", people, patterns);
  }

  function cedAnswer(people, patterns) {
    var html = "<p>Point-by-point, on the public record.</p>";
    html += "<p><strong>1. Claim that the site publishes false statements.</strong> The files are unofficial copies of recorded county instruments and government filings. Instrument numbers are on the face. Independent verification is at the county clerk.</p>";
    html += "<p><strong>2. Demand to cease publication.</strong> " + esc((ctx.scripts && ctx.scripts.takedown) || "We publish public records.") + "</p>";
    html += "<p><strong>3. Claim that self-dealing is opinion.</strong> Carol L. Ussery, NMLS 244917, signs both signature blocks on 36 PMG LLC → PMG Fund 1 assignments. That is a fact on the last pages of those PDFs.</p>";
    html += "<p><strong>4. Claim that Fund 1 is a real offering to investors.</strong> PMG Fund I, LLC CIK 0001974172, Form D / D/A: $0 sold, 0 investors.</p>";
    html += "<p><strong>5. Claim that one household is an isolated error.</strong> Five patterns across 35 households: self-dealing, double-selling, triple-stacking, name-swapping, same-day clouding.</p>";
    html += defenderAnswer("cease and desist", people, patterns);
    return html;
  }

  function mediaOpen() {
    return "<p>Carol L. Ussery, NMLS 244917, signs both sides of 36 recorded PMG LLC → PMG Fund 1 assignments. PMG Fund I Form D (CIK 0001974172) prints $0 sold and 0 investors. The PDFs live in the <a href='" + esc(root) + "carolcorp/'>Evidence Room</a>.</p>";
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
    else if (id === "legal-threat") html = legalThreatAnswer(people, patterns);
    else if (id === "takedown") html = takedownAnswer(people, patterns);
    else if (id === "ced") html = cedAnswer(people, patterns);
    else if (id === "defender") html = defenderAnswer(q, people, patterns);
    else html = analystAnswer(q, people, patterns);
    if (/(reporter|newsroom|for a story|on background|interview this)/.test(q)) html = mediaOpen() + html;
    return { id: id, html: html, people: people };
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
    if (local.people && local.people[0] && local.people[0].id && window.FactsMatterVisit) {
      window.FactsMatterVisit(local.people[0].id, local.id === "drafter" ? "complaint" : "legal");
    }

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
      addMsg("team", intro(), ctx.identity || "Facts Matter AI");
      renderLocalLog();
    })
    .catch(function () {
      ctx = { people: [], specialists: [], patterns: {}, portals: [], letter: {}, identity: "Facts Matter AI" };
      addMsg("team", intro(), "Facts Matter AI");
      renderLocalLog();
    });

  var pin = new URLSearchParams(window.location.search).get("h");
  if (pin && window.FactsMatterVisit) window.FactsMatterVisit(pin, "legal");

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

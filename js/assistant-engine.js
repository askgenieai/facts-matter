/**
 * Facts Matter AI — on-site retrieval engine.
 * No API key. Answers from data/assistant-kb.json.
 * Optional LLM is a Worker URL in kb.api.chat (never a browser secret).
 */
(function (root) {
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fileHref(rootPath, href) {
    if (!href) return "";
    if (/^https?:/i.test(href)) return href;
    if (href.indexOf("files/carolcorp/county/") === 0 || href.indexOf("files/uwm/") === 0) {
      return (
        "https://raw.githubusercontent.com/askgenieai/facts-matter/main/" +
        href.split("/").map(encodeURIComponent).join("/")
      );
    }
    return rootPath + href.replace(/^\.\//, "");
  }

  function pageHref(rootPath, rel) {
    if (!rel) return rootPath;
    if (/^https?:/i.test(rel)) return rel;
    return rootPath + rel.replace(/^\.\//, "");
  }

  function hay(obj) {
    return JSON.stringify(obj || {}).toLowerCase();
  }

  function kindPlain(kb, kind) {
    var map = kb.kind_plain || {};
    return map[kind] || "";
  }

  function createEngine(kb, opts) {
    kb = kb || {};
    opts = opts || {};
    var rootPath = opts.root || "./";
    var lastPeople = [];

    function link(rel, label, pdf) {
      var href = pdf ? fileHref(rootPath, rel) : pageHref(rootPath, rel);
      if (!href) return esc(label);
      var extra = pdf && /\.pdf(?:$|[?#])/i.test(href) ? " data-viewer='pdf'" : "";
      return "<a href='" + esc(href) + "'" + extra + ">" + esc(label) + "</a>";
    }

    function docLink(d) {
      var label = d.label || d.number || "Instrument";
      return link(d.href, label, true);
    }

    function linksFor(docs) {
      return (docs || [])
        .slice(0, 12)
        .map(function (d) {
          return docLink(d);
        })
        .join("<br>");
    }

    function filterLink(key, label) {
      var filters = kb.filters || {};
      var rel = filters[key] || "carolcorp/";
      return link(rel, label || key, false);
    }

    function disclaimer(kind) {
      var never = kb.never || {};
      var lines = kb.disclaimers || [];
      if (!lines.length) {
        lines = [
          never.legal_advice ||
            "I am not an attorney. I do not provide legal advice. I explain public records and help you understand your options. Consult a licensed attorney before taking legal action.",
          "Every document I reference is a recorded public instrument available for independent verification at your county clerk's office."
        ];
      }
      if (kind === "challenger") {
        return "<p class='fm-disc'>" + esc(lines[1] || lines[0]) + "</p>";
      }
      return (
        "<p class='fm-disc'>" +
        esc(kb.disclaimer_short || lines[0]) +
        "</p>"
      );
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
        (p.county || "") +
        " " +
        (p.zip || "")
      ).toLowerCase();
      var n = 0;
      q.split(/\s+/).forEach(function (w) {
        if (w.length > 2 && h.indexOf(w) !== -1) n += w.length > 5 ? 3 : 1;
      });
      (p.instruments || []).forEach(function (num) {
        if (q.indexOf(String(num).toLowerCase()) !== -1) n += 10;
      });
      var street = String(p.address || "").toLowerCase();
      if (street && q.indexOf(street.split(",")[0]) !== -1) n += 12;
      var bits = street.split(/[,\s]+/);
      if (bits[0] && /^\d+$/.test(bits[0]) && q.indexOf(bits[0]) !== -1) {
        var streetName = (bits[1] || "") + " " + (bits[2] || "");
        if (streetName.trim().length > 3 && q.indexOf(streetName.trim()) !== -1) n += 14;
      }
      return n;
    }

    function findPeople(q) {
      var list = (kb.people || []).map(function (p) {
        return { p: p, s: scorePerson(p, q) };
      });
      list.sort(function (a, b) {
        return b.s - a.s;
      });
      return list
        .filter(function (x) {
          return x.s >= 4;
        })
        .slice(0, 3)
        .map(function (x) {
          return x.p;
        });
    }

    function findEntity(q) {
      var pool = [].concat(kb.entities || [], kb.people_named || []);
      var hits = [];
      pool.forEach(function (e) {
        var name = String(e.name || "").toLowerCase();
        if (!name) return;
        var tokens = name.replace(/[()]/g, " ").split(/\s+/).filter(function (t) {
          return t.length > 3 && t !== "llc" && t !== "inc." && t !== "inc";
        });
        var hit = name.length > 4 && q.indexOf(name) !== -1;
        if (!hit) {
          hit = tokens.filter(function (t) {
            return q.indexOf(t) !== -1;
          }).length >= Math.min(2, tokens.length);
        }
        if (hit) hits.push(e);
      });
      return hits;
    }

    function shelf(id) {
      var shelves = kb.shelves || [];
      for (var i = 0; i < shelves.length; i++) {
        if (shelves[i].id === id) return shelves[i];
      }
      return null;
    }

    function shelfDump(id, limit) {
      var s = shelf(id);
      if (!s) return "";
      var html =
        "<p><strong>" +
        esc(s.title) +
        "</strong> — " +
        esc(String(s.count)) +
        " faces on the wall. " +
        filterLink(id, "Open this shelf") +
        ".</p>";
      (s.items || []).slice(0, limit || 8).forEach(function (it) {
        var label = it.number ? it.number + " — " + (it.label || "") : it.label || "Instrument";
        html += "<p>" + (it.href ? link(it.href, label, true) : esc(label)) + "</p>";
      });
      return html;
    }

    function explainDocs(p) {
      var html = "";
      (p.docs || []).forEach(function (d) {
        var plain = kindPlain(kb, d.kind);
        html += "<p>" + docLink(d);
        if (d.kind) html += " — <em>" + esc(d.kind) + "</em>";
        if (plain) html += ". " + esc(plain);
        html += "</p>";
      });
      return html;
    }

    function propertyAnswer(people, asked) {
      if (!people.length) {
        return (
          "<p>Give me the street (for example 4021 Cedar Creek Dr) or a homeowner name from " +
          filterLink("find-your-name", "Find Your Name") +
          ". I will pull the recorded instruments and say what each one is in plain English.</p>" +
          disclaimer("homeowner")
        );
      }
      var html = "";
      people.forEach(function (p) {
        html +=
          "<p><strong>" +
          esc((p.names || []).join(" and ")) +
          "</strong> — " +
          esc(p.address || "") +
          " (" +
          esc(p.county || "") +
          " County).</p>";
        if (p.legal) html += "<p>Legal description: " + esc(p.legal) + "</p>";
        html += "<p>Recorded instruments on this house, in plain English:</p>";
        html += explainDocs(p);
        var nums = (p.instruments || []).join(" ");
        if (/202400223442|202500047911|202600106645|202600109521/.test(nums)) {
          html +=
            "<p>This is the published triple-stacking example. PMG LLC assigned the Hubbard Hill deed of trust into PMG Fund 1 twice (Dallas 202400223442 and 202500047911), then recorded a cancellation of the first assignment (Dallas 202600106645) and a correction of the first assignment (Dallas 202600109521). Carol L. Ussery signs both sides of the Fund 1 assignments.</p>";
          html += "<p>" + filterLink("triple-stacking", "Open the triple-stacking shelf") + ".</p>";
        }
        if (/2025-27075|2026-11460|2026-11461|202500093123|202500152479|202500227485|202500227453/.test(nums)) {
          html +=
            "<p>This file is on the double-selling shelf: the same recorded obligation assigned to more than one vehicle.</p>";
          html += "<p>" + filterLink("double-selling", "Open the double-selling shelf") + ".</p>";
        }
        if (/202500043336|202600136330/.test(nums)) {
          html +=
            "<p>This file is on the name-swapping shelf: Carcamo name on Aguilera Town North Lot 14 Blk 3 — Dallas 202500043336 and 202600136330.</p>";
          html += "<p>" + filterLink("name-swapping", "Open the name-swapping shelf") + ".</p>";
        }
        html +=
          "<p>Self-dealing on this wall: Carol L. Ussery, NMLS 244917, signs both sides of PMG LLC → PMG Fund 1 assignments. Open the PDFs. The signature blocks are on the last pages.</p>";
        html +=
          "<p>" +
          filterLink("find-your-name", "Find Your Name folder") +
          " · " +
          filterLink("fight-back", "How to Fight Back") +
          ".</p>";
      });
      html += disclaimer("homeowner");
      return html;
    }

    function entityAnswer(hits, q) {
      var html = "";
      var ent = kb.enterprise || {};
      if (/(carol\s*ussery|carol l\.? ussery|nmls\s*244917)/.test(q) || !hits.length) {
        if (/(carol|ussery|carolcorp|enterprise|who is carol)/.test(q)) {
          html += "<p>" + esc(ent.hub || "") + "</p>";
          (ent.pipelines || []).forEach(function (line) {
            html += "<p>" + esc(line) + "</p>";
          });
          html += "<p>" + esc(ent.payment_routing || "") + "</p>";
          html += "<p>" + esc(ent.form_d || "") + "</p>";
          html +=
            "<p>The 36 self-dealing faces: " +
            filterLink("self-dealing", "36 assignments") +
            ". Scheme map: " +
            filterLink("scheme", "enterprise map") +
            ". Players: " +
            filterLink("players", "every named person and entity") +
            ".</p>";
        }
      }
      hits.forEach(function (e) {
        html +=
          "<p><strong>" +
          esc(e.name) +
          "</strong> — " +
          esc(e.role || "") +
          (e.href ? " " + link(e.href, "Open the door", false) : "") +
          "</p>";
      });
      if (!html) {
        html =
          "<p>Name an entity on this wall: CarolCorp, PMG LLC, PMG Fund 1, SN Servicing, FBLIC (Family Benefit Life Insurance Company), HOInvest400, ICM, August REI, Jennington Group, Gold Coast Equity.</p>";
      }
      html += disclaimer("homeowner");
      return html;
    }

    function patternAnswer(id, q) {
      var html = "";
      if (id === "self-dealing" || /self[- ]deal/.test(q)) {
        html +=
          "<p>A self-dealing assignment is when the same person signs on both sides of a recorded transfer — as officer of the company giving the deed of trust and as officer of the company taking it. Recording it does not make it arm's length.</p>";
        html +=
          "<p>CarolCorp example: Carol L. Ussery, NMLS 244917, signs both sides of 36 PMG LLC → PMG Fund 1 assignments (Dallas 33, Denton 3). One face: Dallas 202400223442 on Hubbard Hill (Vallejo, 4021 Cedar Creek Dr).</p>";
        html += shelfDump("self-dealing", 6);
      } else if (id === "double-selling" || /double[- ]sell/.test(q)) {
        html +=
          "<p>Double-selling on this wall means the same recorded obligation assigned to more than one vehicle. The double-selling shelf has 7 faces. Published groups:</p>";
        html +=
          "<p>Zamora — Denton 2025-27075 (PMG LLC → PMG Fund 1), 2026-11460 (Ussery Member → Fund 1), 2026-11461 (Ussery Member → U.S. Bank Trust NA trustee).</p>";
        html +=
          "<p>Angon — Dallas 202500093123 (PMG LLC → Fund 1) then 202500152479 (PMG LLC → Advanta IRA Services).</p>";
        html +=
          "<p>Fuentes — same stamp date, Dallas 202500227485 (PMG LLC → Fund 1) and 202500227453 (PMG LLC → First National Bank of America).</p>";
        html += shelfDump("double-selling", 7);
      } else if (id === "triple-stacking" || /triple[- ]stack/.test(q)) {
        html +=
          "<p>Triple-stacking on this wall is three recorded layers on one file, plus a later attempt to paper over the first layer. The triple-stacking shelf has 4 faces, all Vallejo — Dallas Hubbard Hill, 4021 Cedar Creek Dr, Garland 75043-1912.</p>";
        html +=
          "<p>Dallas 202400223442 — first PMG LLC → PMG Fund 1 assignment (Carol Ussery both sides).</p>";
        html +=
          "<p>Dallas 202500047911 — second PMG LLC → PMG Fund 1 assignment on the same legal.</p>";
        html +=
          "<p>Dallas 202600106645 — cancellation of the first assignment.</p>";
        html +=
          "<p>Dallas 202600109521 — correction of the first assignment.</p>";
        html += shelfDump("triple-stacking", 4);
      } else if (id === "name-swapping" || /name[- ]swap/.test(q)) {
        html +=
          "<p>Name-swapping on this wall is identity movement on the recorded chain. The name-swapping shelf has 16 faces. Featured: Carcamo name on Aguilera Town North Lot 14 Blk 3 — Dallas 202500043336 (PMG → Fund 1 of Faustino’s deed of trust) and Dallas 202600136330 (same legal, Kelvin Oneal Carcamo and 1010 Irene Dr in the body).</p>";
        html += shelfDump("name-swapping", 8);
      } else if (id === "corrections" || /correction|forgery|void instrument/.test(q)) {
        var corrPlain = kindPlain(kb, "Correction") || "They came back later to paper over an earlier instrument.";
        html +=
          "<p>A correction instrument is a later filing at the county clerk. After the first deed, assignment, or affidavit is already on the public record, they record another paper labeled Correction. " +
          esc(corrPlain) +
          "</p>";
        html +=
          "<p>The recorded-corrections shelf has 40 faces, including the exhibit “39 times they tried to fix their own paperwork.” A correction is not a cure. Recording a later paper does not make the first paper lawful. It is a later recorded admission that the first paper was wrong.</p>";
        html +=
          "<p>Published example: Dallas 202600109521 is the correction of the first Vallejo assignment on Hubbard Hill (4021 Cedar Creek Dr), after Dallas 202400223442, Dallas 202500047911, and cancellation Dallas 202600106645.</p>";
        html +=
          "<p>Search your address in " +
          filterLink("find-your-name", "Find Your Name") +
          " to see if a correction sits on your chain. Open the " +
          filterLink("corrections", "corrections shelf") +
          ". If your property is on this wall, " +
          filterLink("fight-back", "How to Fight Back") +
          " walks the next public-records steps.</p>";
        html += shelfDump("corrections", 6);
      } else {
        html +=
          "<p>Crime patterns on this wall, with published counts:</p><ul>";
        html += "<li>36 self-dealing assignments — " + filterLink("self-dealing", "open assignments") + "</li>";
        html += "<li>7 double-selling faces — " + filterLink("double-selling", "open double-selling") + "</li>";
        html += "<li>4 triple-stacking faces — " + filterLink("triple-stacking", "open triple-stacking") + "</li>";
        html += "<li>16 name-swapping faces — " + filterLink("name-swapping", "open name-swapping") + "</li>";
        html += "<li>40 corrections — " + filterLink("corrections", "open corrections") + "</li>";
        html += "<li>11 SN Servicing self-dealing faces — " + filterLink("sn-self-dealing", "open SN self-dealing") + "</li>";
        html += "</ul>";
        html += "<p>Forgery and void-instrument questions live on the notary and signature blocks. Open the PDF. Quote the page. I do not invent a handwriting opinion.</p>";
      }
      html += disclaimer("homeowner");
      return html;
    }

    function statutesAnswer() {
      var html =
        "<p>Statutes people ask about when they read this wall. This is a map of the paper. It is not a charging decision and it is not legal advice.</p>";
      (kb.statutes || []).forEach(function (s) {
        html += "<p><strong>" + esc(s.cite) + "</strong> — " + esc(s.plain) + "</p>";
      });
      html +=
        "<p>" +
        filterLink("rights", "Know Your Rights") +
        " · " +
        filterLink("investigators", "Investigators") +
        ".</p>";
      html += disclaimer("homeowner");
      return html;
    }

    function fightBackAnswer(people) {
      var html =
        "<p>Walk it in this order. Title search first. Then complaints. Then a QWR. Then a licensed attorney. This is not legal advice.</p><ol>";
      (kb.fight_back || []).forEach(function (step) {
        html +=
          "<li><strong>" +
          esc(step.title) +
          "</strong> — " +
          esc(step.plain) +
          (step.href ? " " + link(step.href, "Open this step", false) : "") +
          "</li>";
      });
      html += "</ol>";
      html += "<p>Agency portals:</p>";
      (kb.portals || []).forEach(function (p) {
        html +=
          "<p><a href='" +
          esc(p.url) +
          "'>" +
          esc(p.name) +
          "</a>" +
          (p.note ? " — " + esc(p.note) : "") +
          "</p>";
      });
      if (people[0]) {
        html += "<p>Your folder on this wall:</p><p>" + linksFor(people[0].docs) + "</p>";
      }
      html += disclaimer("homeowner");
      return html;
    }

    function complaintAnswer(people) {
      var p = people[0];
      var names = p ? (p.names || []).join(" and ") : "[homeowner name]";
      var addr = p ? p.address : "[street, city, ZIP]";
      var county = p ? p.county : "[county]";
      var nums = p ? (p.instruments || []).join(", ") : "[instrument numbers]";
      var html =
        "<p>Pre-filled public-records complaint packet. Attach the PDFs. File at each portal. Keep a copy. This is not legal advice.</p>";
      html +=
        "<p><strong>Subject:</strong> Public-record title defects — " +
        esc(names) +
        " — " +
        esc(addr) +
        "</p>";
      html +=
        "<pre class='chat-draft'>I am writing about recorded instruments on " +
        esc(addr) +
        " in " +
        esc(county) +
        " County, Texas.\n\nThe clerk index shows these instrument numbers: " +
        esc(nums) +
        ".\n\nThe face of those PDFs shows PMG LLC assigning a deed of trust into PMG Fund 1 with Carol L. Ussery signing both sides, and related double-sale / correction / name-swap patterns documented on Facts Matter.\n\nFacts Matter archive (public records):\nhttps://askgenieai.github.io/facts-matter/carolcorp/\n\nI request a review of the recorded chain, the NMLS record for Carol Ussery (NMLS 244917), and the PMG Fund I Form D (CIK 0001974172) claiming $0 sold against assigned volume.\n\nThis is a public-records complaint. It is not a settlement communication. It is not legal advice.</pre>";
      (kb.portals || []).forEach(function (portal) {
        html +=
          "<p><a href='" +
          esc(portal.url) +
          "'>" +
          esc(portal.name) +
          "</a>" +
          (portal.note ? " — " + esc(portal.note) : "") +
          "</p>";
      });
      if (p) html += "<p>Attach:</p><p>" + linksFor(p.docs) + "</p>";
      html += "<p>" + filterLink("fight-back", "How to Fight Back") + " · " + filterLink("investigators", "Investigators") + ".</p>";
      html += disclaimer("homeowner");
      return html;
    }

    function qwrAnswer(people) {
      var qwr = kb.qwr || {};
      var p = people[0];
      var names = p ? (p.names || []).join(" and ") : "[your name as on the deed of trust]";
      var addr = p ? p.address : "[street, city, ZIP]";
      var nums = p ? (p.instruments || []).join(", ") : "[instrument numbers]";
      var legal = p && p.legal ? p.legal : "[lot and block]";
      var html = "<p>" + esc(qwr.what || "") + "</p>";
      html += "<p>" + esc(qwr.why || "") + "</p>";
      html += "<p>How to send one:</p><ol>";
      (qwr.how || []).forEach(function (line) {
        html += "<li>" + esc(line) + "</li>";
      });
      html += "</ol>";
      html +=
        "<pre class='chat-draft'>Certified mail, return receipt requested\n\nServicer of record\nRe: Qualified Written Request — RESPA 12 U.S.C. §2605(e)\n" +
        esc(names) +
        "\n" +
        esc(addr) +
        "\nLegal: " +
        esc(legal) +
        "\nInstrument numbers: " +
        esc(nums) +
        "\n\nI request in writing:\n1. The name of the current holder of the obligation and of the servicer.\n2. A copy of the note and of every assignment of the deed of trust.\n3. A complete payment history, including every lockbox and every unapplied amount.\n4. The authority of any substitute trustee named on this file.\n\nThe recorded chain is published as public record at https://askgenieai.github.io/facts-matter/carolcorp/\n\nThis is a Qualified Written Request. It is not a settlement communication. It is not legal advice.\n\n" +
        esc(names) +
        "</pre>";
      if (qwr.examples_href) {
        html += "<p>" + link(qwr.examples_href, "UWM QWR examples on this site", false) + ".</p>";
      }
      if (p) html += "<p>" + linksFor(p.docs) + "</p>";
      html += disclaimer("homeowner");
      return html;
    }

    function notaryAnswer(people) {
      var html =
        "<p>Amy Sayre is the notary named on Dallas County instruments in this chain. The Players door lists her as Amy Sayre / August REI. Lisa Ann Mitchell is the notary named on Collin County instruments in the chain.</p>";
      html +=
        "<p>Open the last pages of the assignment PDF. Quote the notary name, the commission, and the county of the acknowledgment. A blank notary block that still recorded is a defect you can see without a lawyer.</p>";
      html +=
        "<p>Texas SOS Notary Public Unit: <a href='https://www.sos.state.tx.us/statdoc/npcomp.shtml'>notary complaint</a>. Texas requires the complaint itself to be notarized. Attach the recorded page with the notary block.</p>";
      html += "<p>" + filterLink("notary", "Notary defects shelf") + ".</p>";
      if (people[0]) html += "<p>Your instruments:</p><p>" + linksFor(people[0].docs) + "</p>";
      html += disclaimer("homeowner");
      return html;
    }

    function countAnswer() {
      var c = kb.counts || {};
      var by = kb.by_county || {};
      var html =
        "<p>Find Your Name lists <strong>" +
        esc(String(c.households || 35)) +
        " households</strong> on recorded PMG LLC → PMG Fund 1 paper.</p>";
      html += "<p>Breakdown by county of those 35 folders:</p><ul>";
      Object.keys(by).forEach(function (k) {
        html += "<li>" + esc(k) + " — " + esc(String(by[k])) + "</li>";
      });
      html += "</ul>";
      html +=
        "<p>The evidence wall has " +
        esc(String(c.wall || 2127)) +
        " listings. County index shelves on the wall include Dallas, Collin, and Denton. Tarrant and Rockwall clerks are in the hunt list; published Find Your Name folders today are Dallas and Denton.</p>";
      html +=
        "<p>Pattern counts on the wall: 36 self-dealing, 7 double-selling, 4 triple-stacking, 16 name-swapping, 40 corrections.</p>";
      html += "<p>" + filterLink("find-your-name", "Find Your Name") + ".</p>";
      html += disclaimer("homeowner");
      return html;
    }

    function packageAnswer(people) {
      if (!people.length) {
        return (
          "<p>Give me your street or the name on the deed of trust. I will assemble a public-records packet: instruments, pattern shelves, complaints to file, and agencies to contact. This is not legal advice.</p>" +
          disclaimer("homeowner")
        );
      }
      var p = people[0];
      var html =
        "<p><strong>Evidence package — " +
        esc((p.names || []).join(" and ")) +
        " — " +
        esc(p.address || "") +
        "</strong></p>";
      html += "<p>1. Instruments on this house:</p>" + explainDocs(p);
      html +=
        "<p>2. Pattern doors to print: " +
        filterLink("self-dealing", "self-dealing") +
        ", " +
        filterLink("double-selling", "double-selling") +
        ", " +
        filterLink("triple-stacking", "triple-stacking") +
        ", " +
        filterLink("name-swapping", "name-swapping") +
        ", " +
        filterLink("corrections", "corrections") +
        ".</p>";
      html +=
        "<p>3. Complaints: NMLS 244917, CFPB, Texas SOS Notary Unit, Texas AG, county DA plus Collin County DA, SEC TCR (CIK 0001974172), FBI IC3.</p>";
      html +=
        "<p>4. Mail a §343.108 lien-release demand certified to CarolCorp Inc, 8404 Fisher Dr, Frisco, TX 75033. Send a RESPA QWR to the servicer on your statements.</p>";
      html +=
        "<p>5. Sit with a licensed Texas attorney. Bring this folder and a full title report. Five questions are on " +
        filterLink("fight-back", "How to Fight Back") +
        ".</p>";
      html += disclaimer("homeowner");
      return html;
    }

    function letterAnswer(people) {
      var p = people[0];
      var names = p ? (p.names || []).join(" and ") : "[your name]";
      var addr = p ? p.address : "[your street]";
      var num = p && p.instruments && p.instruments[0] ? p.instruments[0] : "[deed of trust instrument number]";
      var letter = (kb.letter || {}).template || "files/homeowners/templates/Lien-Release-Request-CarolCorp.pdf";
      var html =
        "<p>Demand letter under Texas Finance Code §343.108. Mail certified, return receipt requested, to CarolCorp Inc, 8404 Fisher Dr, Frisco, TX 75033. This is not legal advice.</p>";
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
      html += "<p>" + link(letter, "Open the fill-in letter", true) + "</p>";
      if (p) html += "<p>" + linksFor(p.docs) + "</p>";
      html += disclaimer("homeowner");
      return html;
    }

    function defenderAnswer() {
      var scripts = kb.scripts || {};
      var html =
        "<p>Here are the documents. Every file on this site is a publicly recorded instrument or government filing. Instrument numbers are on the face for independent verification at the county clerk.</p>";
      html += "<p>" + esc(scripts.legal_threat || "") + "</p>";
      html += patternAnswer("all", "patterns");
      return html;
    }

    function refuseRule408() {
      return "<p>" + esc((kb.never || {}).rule_408) + "</p>" + disclaimer("homeowner");
    }

    function refuseOperator() {
      return "<p>" + esc((kb.never || {}).operator) + "</p>" + disclaimer("challenger");
    }

    function route(q) {
      if (/(master letter|demand letter|settlement terms|what happens next|what this costs you|letter to all|rule 408|rule\s*408)/.test(q)) {
        return "rule408";
      }
      if (/(patrickbradspam|\bbrad sykes\b|\bsykes, brad\b|salis roofing|personal harm|harms packet)/.test(q)) {
        return "operator";
      }
      if (/(cease and desist|cease-and-desist|\bc&d\b|take (it|this|them) down|i will sue|i'll sue|defam|libel)/.test(q)) {
        return "defender";
      }
      if (/(how many (families|households|people|homeowners)|families are affected|35 household)/.test(q)) {
        return "count";
      }
      if (/(qualified written request|\bqwr\b|respa)/.test(q)) return "qwr";
      if (/(amy sayre|notary on (my|the) )/.test(q)) return "notary";
      if (/(build (my|our|a) case|evidence package|assemble (my|the) (file|packet|case))/.test(q)) {
        return "package";
      }
      if (/(lien release|343\.108|release the lien)/.test(q)) return "letter";
      if (/(complaint|nmls|attorney general|\bag\b|cfpb|sec tip|ic3|fbi|notary unit|how do i file)/.test(q)) {
        return "drafter";
      }
      if (/(what should i do|fight back|quiet title|next step|options)/.test(q)) return "advisor";
      if (/(what crimes|statute|wire fraud|bank fraud|mail fraud|rico|securities fraud|money laundering|tax fraud|respa|51\.0025|12\.002|ch\.?\s*521)/.test(q)) {
        return "statutes";
      }
      if (/triple[- ]stack/.test(q)) return "triple-stacking";
      if (/double[- ]sell/.test(q)) return "double-selling";
      if (/name[- ]swap/.test(q)) return "name-swapping";
      if (/self[- ]deal/.test(q)) return "self-dealing";
      if (/correction|forgery|void instrument/.test(q)) return "corrections";
      if (/(who is carol|carol ussery|carol l\.? ussery|carolcorp|who is pmg|enterprise|jennington|gold coast|sn servicing|fblic|hoinvest|amy sayre|shasteen|shastain|zaky|zuetel)/.test(q)) {
        return "entity";
      }
      if (/(what happened|my property|my (house|title|deed)|look up)/.test(q)) return "property";
      return "analyst";
    }

    function localAnswer(text) {
      var q = String(text || "").toLowerCase();
      var id = route(q);
      var people = findPeople(q);
      var reuse = { drafter: 1, advisor: 1, qwr: 1, letter: 1, package: 1, notary: 1, property: 1 };
      if (!people.length && lastPeople.length && reuse[id]) {
        people = lastPeople;
      }
      if (people.length) lastPeople = people;
      var entities = findEntity(q);
      var html;
      if (id === "rule408") html = refuseRule408();
      else if (id === "operator") html = refuseOperator();
      else if (id === "defender") html = defenderAnswer();
      else if (id === "count") html = countAnswer();
      else if (id === "qwr") html = qwrAnswer(people);
      else if (id === "notary") html = notaryAnswer(people);
      else if (id === "package") html = packageAnswer(people);
      else if (id === "letter") html = letterAnswer(people);
      else if (id === "drafter") html = complaintAnswer(people);
      else if (id === "advisor") html = fightBackAnswer(people);
      else if (id === "statutes") html = statutesAnswer();
      else if (
        id === "triple-stacking" ||
        id === "double-selling" ||
        id === "name-swapping" ||
        id === "self-dealing" ||
        id === "corrections"
      ) {
        html = patternAnswer(id, q);
      } else if (id === "entity") html = entityAnswer(entities, q);
      else if (id === "property" || people.length) html = propertyAnswer(people, q);
      else {
        html =
          "<p>Name a street, a homeowner, an instrument number, an entity, or a pattern. I sit on the 35 Find Your Name folders, the enterprise map, and the wall shelves (36 self-dealing, 7 double-selling, 4 triple-stacking, 16 name-swapping, 40 corrections).</p>";
        html +=
          "<p>Try: “What happened to 4021 Cedar Creek Dr?” · “Who is Carol Ussery?” · “How do I file a complaint?” · “What is a correction instrument?” · “What is triple-stacking?”</p>";
        html += disclaimer("homeowner");
      }
      return { id: id, html: html, people: people };
    }

    return {
      answer: localAnswer,
      route: route,
      findPeople: findPeople,
      welcome: function () {
        var w =
          kb.welcome ||
          "I'm the Facts Matter AI. I know every document on this site. Ask me anything about your property, the evidence, or how to fight back.";
        return "<p>" + esc(w) + "</p><p class='fm-disc'>" + esc(kb.disclaimer_short || "") + "</p>";
      }
    };
  }

  var api = { createEngine: createEngine, esc: esc, fileHref: fileHref };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.FactsMatterAssistantEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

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

    function escapeRe(s) {
      return String(s || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }

    function hasPhrase(q, phrase) {
      phrase = String(phrase || "").toLowerCase().trim();
      if (!phrase) return false;
      if (phrase.length <= 4) {
        return new RegExp("(^|[^a-z0-9])" + escapeRe(phrase) + "([^a-z0-9]|$)", "i").test(q);
      }
      return q.indexOf(phrase) !== -1;
    }

    function entityKeys(e) {
      var id = String(e.id || "").toLowerCase().replace(/-/g, " ");
      return [e.name, e.chip, id]
        .concat(e.aliases || [])
        .concat(e.people || [])
        .map(function (k) {
          return String(k || "").toLowerCase().trim();
        })
        .filter(Boolean);
    }

    function matchEntity(e, q, looseOneToken) {
      var keys = entityKeys(e);
      var i;
      for (i = 0; i < keys.length; i++) {
        if (hasPhrase(q, keys[i])) return true;
      }
      var name = String(e.name || "").toLowerCase();
      if (!name) return false;
      var tokens = name.replace(/[()/,]/g, " ").split(/\s+/).filter(function (t) {
        return t.length > 3 && t !== "llc" && t !== "inc." && t !== "inc" && t !== "llp";
      });
      if (
        tokens.filter(function (t) {
          return hasPhrase(q, t);
        }).length >= Math.min(2, tokens.length)
      ) {
        return true;
      }
      if (looseOneToken) {
        return tokens.some(function (t) {
          return t.length >= 5 && hasPhrase(q, t);
        });
      }
      return false;
    }

    function scoreEntity(e, q) {
      var s = 0;
      var chip = String(e.chip || "").toLowerCase();
      var id = String(e.id || "").toLowerCase().replace(/-/g, " ");
      var name = String(e.name || "").toLowerCase();
      if (chip && hasPhrase(q, chip)) s += chip.length <= 4 ? 25 : 12;
      if (id && hasPhrase(q, id)) s += 15;
      (e.aliases || []).forEach(function (a) {
        var al = String(a).toLowerCase();
        if (hasPhrase(q, al)) s += al.length <= 4 ? 22 : 10 + Math.min(al.length, 12);
      });
      if (name && hasPhrase(q, name)) s += 14;
      return s;
    }

    function findEntity(q) {
      var hits = [];
      (kb.entities || []).forEach(function (e) {
        if (matchEntity(e, q, false)) hits.push(e);
      });
      (kb.people_named || []).forEach(function (e) {
        if (matchEntity(e, q, true)) hits.push(e);
      });
      hits.sort(function (a, b) {
        return scoreEntity(b, q) - scoreEntity(a, q);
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
          "<p>Tell me your address and I'll look it up. Street and city is enough — I will search the recorded instruments on this wall and tell you what they show.</p>" +
          disclaimer("homeowner")
        );
      }
      var html = "";
      people.forEach(function (p) {
        html +=
          "<p>This is <strong>" +
          esc((p.names || []).join(" and ")) +
          "</strong> at " +
          esc(p.address || "") +
          " in " +
          esc(p.county || "") +
          " County.</p>";
        var nums = (p.instruments || []).join(" ");
        if (/202400223442|202500047911|202600106645|202600109521/.test(nums)) {
          html +=
            "<p>The Dallas clerk shows PMG LLC assigning the Hubbard Hill deed of trust into PMG Fund 1 twice (202400223442 and 202500047911), then a cancellation (202600106645) and a correction (202600109521). That is the published triple-stacking pattern. Carol L. Ussery signs both sides of those Fund 1 assignments. A later correction is not a cure.</p>";
        } else if (/2025-27075|2026-11460|2026-11461|202500093123|202500152479|202500227485|202500227453/.test(nums)) {
          html +=
            "<p>The same recorded obligation was assigned to more than one vehicle. That is the double-selling pattern on this wall. Carol L. Ussery signs both sides of the PMG LLC → PMG Fund 1 assignment.</p>";
        } else if (/202500043336|202600136330/.test(nums)) {
          html +=
            "<p>A recorded assignment puts the Carcamo name on the Aguilera legal (Town North Lot 14 Blk 3) — Dallas 202500043336 and 202600136330. That is the name-swapping pattern on this wall.</p>";
        } else {
          html +=
            "<p>The clerk shows these recorded instruments: " +
            esc((p.instruments || []).join(", ")) +
            ". Carol L. Ussery, NMLS 244917, signs both sides of the PMG LLC → PMG Fund 1 assignment on this chain — officer of the company giving it and the company taking it.</p>";
        }
      });
      html += disclaimer("homeowner");
      return html;
    }

    function dumpEntity(e) {
      var html = "<p><strong>" + esc(e.name || "Named entity") + "</strong>";
      if (e.chip && String(e.chip).toLowerCase() !== String(e.name).toLowerCase()) {
        html += " (" + esc(e.chip) + ")";
      }
      html += " — " + esc(e.role || "Named on this archive.") + "</p>";
      var also = (e.aliases || []).filter(function (a) {
        var al = String(a || "").trim();
        return al && al.toLowerCase() !== String(e.name || "").toLowerCase();
      });
      if (also.length) {
        html += "<p>Also named: " + esc(also.slice(0, 8).join(", ")) + ".</p>";
      }
      if (e.address) html += "<p>" + esc(e.address) + "</p>";
      if (e.href) html += "<p>" + link(e.href, "Open the " + (e.chip || e.name) + " door", false) + ".</p>";
      return html;
    }

    function entityAnswer(hits, q) {
      var ent = kb.enterprise || {};
      var html = "";
      if (/(carolcorp|ussery|who is carol|nmls\s*244917|private mortgage group|\bpmg\b)/.test(q)) {
        html +=
          "<p>CarolCorp is Carol L. Ussery's shop in Frisco (NMLS 244917). Same enterprise as Private Mortgage Group (PMG LLC) and PMG Fund 1. She originates the paper, then signs both sides of the PMG LLC → PMG Fund 1 assignments — officer of the company giving the deed of trust and the company taking it.</p>";
        html +=
          "<p>Thirty-five Dallas–Fort Worth households on this wall sit on that recorded chain. Homeowners were told to pay August REI; the paper routes money to SN Servicing / Family Benefit Life Insurance Company.</p>";
        html += disclaimer("homeowner");
        return html;
      }
      if (/\bbmg\b|black mann|black, mann/.test(q)) {
        html +=
          "<p>BMG is <strong>Black Mann &amp; Graham LLP</strong>. Closing counsel, substitute trustee, and fee recipient — a triple-role conflict. Office: 2905 Corporate Cir, Flower Mound TX. The national-pattern shelf on the BMG door lists 2,500+ families.</p>";
        html += "<p>" + link("uwm/bmg/", "Open the BMG door", false) + ".</p>";
        html += disclaimer("homeowner");
        return html;
      }
      if (/\buwmc?\b|united wholesale|nyse:\s*uwmc|uwm holdings/.test(q)) {
        html +=
          "<p><strong>UWM</strong> is United Wholesale Mortgage. The public company is UWM Holdings Corp, NYSE: UWMC. Pontiac, Michigan. First-lien file on this wall.</p>";
        html += "<p>" + link("uwm/", "Open the UWM door", false) + ".</p>";
        html += disclaimer("homeowner");
        return html;
      }
      if (/mccarthy|holthus/.test(q)) {
        html +=
          "<p><strong>McCarthy Holthus LLP</strong> is foreclosure counsel on the UWM chain — the foreclosure mill. In re Allen $75k sanctions sit on the packed shelf.</p>";
        html += "<p>" + link("uwm/mccarthy-holthus/", "Open the McCarthy Holthus door", false) + ".</p>";
        html += disclaimer("homeowner");
        return html;
      }
      if (/\bsn servicing\b|\bsn\b/.test(q)) {
        html +=
          "<p><strong>SN Servicing</strong> is SN Servicing Corporation. It services CarolCorp paper. Homeowners were told to pay August REI; the recorded routing runs to SN Servicing / Family Benefit Life Insurance Company. 500 NW St, Garland TX.</p>";
        html += "<p>" + link("carolcorp/sn-self-dealing/", "Open the SN self-dealing shelf", false) + ".</p>";
        html += disclaimer("homeowner");
        return html;
      }
      if (hits.length) {
        hits.slice(0, 3).forEach(function (e) {
          html += dumpEntity(e);
        });
      } else {
        html =
          "<p>" +
          esc(ent.hub || "Carol L. Ussery, NMLS 244917, signs both sides of the PMG LLC → PMG Fund 1 assignments.") +
          "</p>";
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
      } else if (id === "double-selling" || /double[- ]sell/.test(q)) {
        html +=
          "<p>Double-selling on this wall means the same recorded obligation assigned to more than one vehicle. The double-selling shelf has 7 faces. Published groups:</p>";
        html +=
          "<p>Zamora — Denton 2025-27075 (PMG LLC → PMG Fund 1), 2026-11460 (Ussery Member → Fund 1), 2026-11461 (Ussery Member → U.S. Bank Trust NA trustee).</p>";
        html +=
          "<p>Angon — Dallas 202500093123 (PMG LLC → Fund 1) then 202500152479 (PMG LLC → Advanta IRA Services).</p>";
        html +=
          "<p>Fuentes — same stamp date, Dallas 202500227485 (PMG LLC → Fund 1) and 202500227453 (PMG LLC → First National Bank of America).</p>";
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
        html += "<p>" + filterLink("triple-stacking", "Open the triple-stacking shelf") + ".</p>";
      } else if (id === "name-swapping" || /name[- ]swap/.test(q)) {
        html +=
          "<p>Name-swapping on this wall is identity movement on the recorded chain. Featured: Carcamo name on Aguilera Town North Lot 14 Blk 3 — Dallas 202500043336 and Dallas 202600136330.</p>";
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
        "<p>Here is a clear order. This is not legal advice.</p><ol>";
      html +=
        "<li>Pull your title. Get every deed, deed of trust, assignment, correction, and release from the county clerk.</li>";
      html +=
        "<li>Sit those papers next to this wall. If a number is here and missing from their report, that is the point.</li>";
      html +=
        "<li>Write the servicer a Qualified Written Request asking who holds the obligation and for every assignment.</li>";
      html +=
        "<li>Sit with a Texas lawyer. Ask whether the same person signing both sides of an assignment is a quiet-title case.</li>";
      html += "</ol>";
      if (people[0]) {
        html +=
          "<p>I already have a folder for " +
          esc((people[0].names || []).join(" and ")) +
          " at " +
          esc(people[0].address || "") +
          ". I can walk those instruments with you.</p>";
      } else {
        html += "<p>If you give me your address, I will look up what is on this wall first.</p>";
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
        ".\n\nThe face of those PDFs shows PMG LLC assigning a deed of trust into PMG Fund 1 with Carol L. Ussery signing both sides, and related double-sale / correction / name-swap patterns documented on Facts Matter.\n\nFacts Matter archive (public records):\nhttps://factsmatterproject.org/carolcorp/\n\nI request a review of the recorded chain, the NMLS record for Carol Ussery (NMLS 244917), the CFPB file, and an FBI IC3 referral, plus the PMG Fund I Form D (CIK 0001974172) claiming $0 sold against assigned volume.\n\nThis is a public-records complaint. It is not a settlement communication. It is not legal advice.</pre>";
      html +=
        "<p>File that packet at NMLS, CFPB, and FBI IC3. Attach the clerk PDFs. Keep a copy.</p>";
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
        "\n\nI request in writing:\n1. The name of the current holder of the obligation and of the servicer.\n2. A copy of the note and of every assignment of the deed of trust.\n3. A complete payment history, including every lockbox and every unapplied amount.\n4. The authority of any substitute trustee named on this file.\n\nThe recorded chain is published as public record at https://factsmatterproject.org/carolcorp/\n\nThis is a Qualified Written Request. It is not a settlement communication. It is not legal advice.\n\n" +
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
        " and every later assignment of that instrument into PMG Fund 1.\n\nThe recorded chain is published as public record at https://factsmatterproject.org/carolcorp/\n\nMail the recorded release to me and file it with the county clerk of the county where the land sits.\n\nVery truly yours,\n" +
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
      if (
        findEntity(q).length &&
        /(^who\b|\bwho is\b|\bwho are\b|\bwho['’]s\b|^what (is|are)\b|\bwhat is\b|\bwhat are\b|tell me about)/.test(q)
      ) {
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
          "<p>Tell me your address, a name on the deed of trust, or what you want to know — who BMG, CarolCorp, UWM, McCarthy Holthus, or SN Servicing is, what a correction is, or what to do next. I will look it up on the recorded file and explain it in plain English.</p>";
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
          "I'm the Facts Matter AI. Tell me your address and I'll look up what's on the public record.";
        return "<p>" + esc(w) + "</p><p class='fm-disc'>" + esc(kb.disclaimer_short || "") + "</p>";
      }
    };
  }

  var api = { createEngine: createEngine, esc: esc, fileHref: fileHref };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.FactsMatterAssistantEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

export function shellpointEvidenceHtml(root, helpers, lib) {
  const {
    esc,
    scrapeFeedHtml,
    targetIdentityHtml,
    killShotsHtml,
    targetTabsHtml,
    watchPanelHtml,
    connectedEntitiesHtml,
    targetAgentsHtml,
    findPropertySectionHtml,
    canDoHtml,
    docList
  } = helpers;

  const totals = lib.totals || {};
  const dirtyN = Number(totals.dirty || 0).toLocaleString("en-US");
  const cleanN = Number(totals.clean || 0).toLocaleString("en-US");
  const classifiedN = Number(totals.classified || 0).toLocaleString("en-US");
  const packedN = Number(totals.packed_pdfs || 0).toLocaleString("en-US");
  const bymel = lib.bymel || {};
  const hon = bymel.honesty || {};
  const ddocs = lib.defendant_docs || {};
  const lawsuit = lib.lawsuit || { docs: [], counts: [], note: "" };

  const RAW = "https://raw.githubusercontent.com/askgenieai/facts-matter/main/";

  const rawHref = (href) => {
    if (!href) return "";
    if (/^https?:/i.test(href)) return href;
    return RAW + String(href).split("/").map(encodeURIComponent).join("/");
  };

  const docs = (rows) =>
    docList(
      (rows || []).map((d) => ({
        href: d.href || "",
        label: d.title || d.filename || "",
        meta: d.status || d.label || "",
        status: d.href
          ? ""
          : d.status === "FILED"
            ? "FILED — packed confirmation not on this shelf"
            : "Not in the packed file",
        root
      })),
      "None packed."
    );

  const packedNote = (c) => {
    if ((c.dirty || 0) + (c.clean || 0) === 0) return "empty source folder";
    if (c.full) return "ALL packed";
    return "8 dirty + 8 clean samples";
  };

  const countyRows = (lib.counties || [])
    .map(
      (c) => `<tr>
      <td>${esc(c.label)}</td>
      <td class="is-dirty">${Number(c.dirty || 0).toLocaleString("en-US")}</td>
      <td class="is-clean">${Number(c.clean || 0).toLocaleString("en-US")}</td>
      <td>${esc(packedNote(c))}</td>
    </tr>`
    )
    .join("");

  const receiptsByCounty = {};
  for (const r of lib.receipts || []) {
    const key = r.county;
    if (!receiptsByCounty[key]) receiptsByCounty[key] = { dirty: [], clean: [] };
    if (r.label === "CLEAN") receiptsByCounty[key].clean.push(r);
    else receiptsByCounty[key].dirty.push(r);
  }

  const packedLists = (lib.counties || [])
    .map((c) => {
      const bag = receiptsByCounty[c.id] || { dirty: [], clean: [] };
      if (!bag.dirty.length && !bag.clean.length) return "";
      const toDocs = (rows, label) =>
        docs(
          rows.map((r) => ({
            href: "files/uwm/shellpoint/" + r.rel,
            title: r.filename,
            label
          }))
        );
      return `<details class="fm-shell-county"${c.full ? " open" : ""}>
      <summary>${esc(c.label)} — ${bag.dirty.length} dirty packed${bag.clean.length ? ` / ${bag.clean.length} clean packed` : ""}</summary>
      ${bag.dirty.length ? `<h4>DIRTY</h4>${toDocs(bag.dirty, "DIRTY")}` : ""}
      ${bag.clean.length ? `<h4>CLEAN</h4>${toDocs(bag.clean, "CLEAN")}` : ""}
    </details>`;
    })
    .join("");

  const fmtDur = (sec) => {
    const n = Number(sec || 0);
    if (!n) return "";
    const m = Math.floor(n / 60);
    const s = n % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const podcastRows = (bymel.podcasts || [])
    .map((ep) => {
      const src = rawHref(ep.href_mp3);
      const notes = ep.href_notes
        ? `<a class="btn ghost" href="${esc(root + ep.href_notes)}" download>Show notes</a>`
        : "";
      const apple = ep.apple
        ? `<a class="btn ghost" href="${esc(ep.apple)}" target="_blank" rel="noopener">Apple</a>`
        : "";
      return `<details class="fm-shell-ep">
        <summary><span class="fm-shell-ep-id">${esc(ep.ep || "")}</span> ${esc(ep.date || "")} — ${esc(ep.title || "")}${ep.duration ? ` <span class="fm-shell-ep-dur">${esc(ep.duration)}</span>` : ""}</summary>
        ${
          src
            ? `<figure class="fm-audio"><audio controls preload="none" src="${esc(src)}">Your browser does not play this recording. <a href="${esc(src)}" download>Download the MP3</a>.</audio>
        <p class="fm-audio-dl"><a class="btn ghost" href="${esc(src)}" download>Download MP3</a> ${apple} ${notes}</p></figure>`
            : `<p class="lede-inline">Audio not packed.</p>`
        }
      </details>`;
    })
    .join("");

  const videoRows = (rows, empty) => {
    const list = rows || [];
    if (!list.length) return `<p class="lede-inline">${esc(empty)}</p>`;
    return list
      .map((v) => {
        const srt = v.href_srt
          ? `<a class="btn ghost" href="${esc(root + v.href_srt)}" download>Transcript</a>`
          : "";
        const yt = v.youtube
          ? `<a class="btn ghost" href="${esc(v.youtube)}" target="_blank" rel="noopener">YouTube</a>`
          : "";
        const dur = fmtDur(v.seconds);
        const disk = v.on_disk_mp4 ? "on preservation disk" : "YouTube listing";
        return `<li class="fm-shell-vid">
          <div><strong>${esc(v.title || v.id || "Untitled")}</strong>
          <span class="meta">${esc([v.date, v.channel, dur, disk].filter(Boolean).join(" · "))}</span></div>
          <div class="fm-shell-vid-btns">${yt} ${srt}</div>
        </li>`;
      })
      .join("");
  };

  const countList = (lawsuit.counts || [])
    .map((c) => `<li>${esc(c)}</li>`)
    .join("");

  const identityLede =
    "Dallas County Original Petition dated December 3, 2026 — 19 pages, 10 counts, 8 defendants. Public-record enforcement, class-action dockets, and 47,826 classified clerk instruments. NewRez LLC d/b/a Shellpoint Mortgage Servicing is a division of Rithm Capital Corp (NYSE: RITM).";

  const evidence = `<p class="section-jump">
      <a href="#who">Who they are</a> ·
      <a href="#lawsuit">The lawsuit</a> ·
      <a href="#defendants">The defendants</a> ·
      <a href="#bymel">Bill Bymel / Debt Doctor</a> ·
      <a href="#warning-timeline">Served and ran</a> ·
      <a href="#enforcement">Enforcement</a> ·
      <a href="#class-actions">Class actions</a> ·
      <a href="#dirty-mill">39,918 dirty instruments</a> ·
      <a href="#clean-mill">7,908 clean</a> ·
      <a href="#transfer-file">The transfer file</a> ·
      <a href="#regulatory">Regulatory complaints</a>
    </p>

    <section id="who">
      <p class="kicker">WHO THEY ARE</p>
      <h2>NewRez LLC d/b/a Shellpoint Mortgage Servicing</h2>
      <ul class="fm-shell-who">
        <li><strong>NewRez LLC</strong> — 1100 Virginia Drive Suite 125, Fort Washington, PA 19034</li>
        <li><strong>Shellpoint Mortgage Servicing</strong> division — 75 Beattie Place Suite 300, Greenville, SC</li>
        <li><strong>Parent:</strong> Rithm Capital Corp (NYSE: RITM)</li>
        <li><strong>NMLS 3013</strong></li>
        <li><strong>Spencer Mosness</strong> — Chief Legal / Audit / Risk Officer (signed the 48-state $15.5M order)</li>
        <li><strong>Jessica Julia</strong> — General Counsel</li>
      </ul>
    </section>

    <section id="lawsuit">
      <p class="kicker">THE LAWSUIT</p>
      <h2>Dallas County Original Petition — December 3, 2026</h2>
      <p class="lede-inline">${esc(lawsuit.note || "")}</p>
      <p class="lede-inline">Eight defendants. Ten counts. Four forensic exhibits tendered with the petition.</p>
      <ol class="fm-shell-counts">${countList}</ol>
      ${docs(lawsuit.docs)}
    </section>

    <section id="defendants">
      <p class="kicker">THE DEFENDANTS</p>
      <h2>Eight names on the caption</h2>
      <p class="lede-inline">Each defendant on the December 3, 2026 Dallas County Original Petition. Public records only.</p>

      <article id="defendant-uwm" class="fm-shell-defendant">
        <h3>1. United Wholesale Mortgage, LLC</h3>
        <p>The originator who ran. Michigan limited liability company, NMLS 3038, 585 South Blvd E, Pontiac, MI 48341. Named as the originator of the note and deed of trust. The Oct 30, 2026 transfer notice moves the file off UWM after the warnings.</p>
        ${docs(ddocs.uwm)}
      </article>

      <article id="defendant-cenlar" class="fm-shell-defendant">
        <h3>2. Cenlar FSB</h3>
        <p>The subservicer with the ghost codes. Federal savings bank, CIK 0000820081, 425 Phillips Boulevard, Ewing, NJ 08618. Collected on this file through November 17, 2026. Batch 836 and investor-code paper sit in the transfer file. Dedicated Cenlar FSB door: <a href="${esc(root)}uwm/cenlar-fsb/">/uwm/cenlar-fsb/</a>.</p>
        ${docs(ddocs.cenlar)}
      </article>

      <article id="defendant-shellpoint" class="fm-shell-defendant">
        <h3>3. NewRez LLC d/b/a Shellpoint Mortgage Servicing</h3>
        <p>The collector who was warned. Delaware LLC, NMLS 3013. Fort Washington, PA and Greenville, SC. Boarding date on the file is November 18, 2026 — two days after UPS 1ZV8964A0106242471 delivered to EVANS, Greenville SC, November 16, 2026, 9:42 a.m. Written warnings went November 9–13.</p>
        ${docs(ddocs.shellpoint)}
      </article>

      <article id="defendant-rithm" class="fm-shell-defendant">
        <h3>4. Rithm Capital Corp (NYSE: RITM)</h3>
        <p>The parent company. Delaware corporation, CIK 0001556593, 799 Broadway, 8th Floor, New York, NY 10003. Public parent of NewRez LLC and, through that ownership, of Shellpoint Mortgage Servicing. 10-K and 10-Q packed below do not name Shellpoint or the $23.15M consent figures on their face — they are the parent’s own SEC filings.</p>
        ${docs(ddocs.rithm)}
      </article>

      <article id="defendant-flic" class="fm-shell-defendant">
        <h3>5. FLIC Residential Mortgage Loan Trust 1</h3>
        <p>The unregistered trust. EDGAR company-name search for “FLIC Residential” returns no matching companies. Full-text search across all filings returns zero hits. Wilmington Savings Fund Society, FSB appears as owner trustee on clerk instruments in this mill (Cleveland County, Oklahoma; Duval County, Florida; Palm Beach County, Florida; Suffolk County, New York). Those clerk PDFs are in the mill below.</p>
      </article>

      <article id="defendant-first-lien" class="fm-shell-defendant">
        <h3>6. First Lien Capital LP</h3>
        <p>Bymel’s outfit. Two Form Ds on EDGAR and nothing else. CIK 0001857969, File No. 021-396615, Delaware limited partnership. Form D filed April 21, 2021. Form D/A filed April 26, 2021, signed William Bymel, Manager of General Partner. Offering amount $50,000,000; amount sold $2,560,000. EDGAR address 18100 Von Karman Ave, Suite 870, city spelled IRIVE, CA 92612. Investor deck (July 2024) lists 4755 Technology Way, Suite 104, Boca Raton, FL 33431.</p>
        ${docs(ddocs.first_lien)}
      </article>

      <article id="defendant-wilmington" class="fm-shell-defendant">
        <h3>7. Wilmington Savings Fund Society, FSB</h3>
        <p>The trustee. Named as owner trustee of FLIC Residential Mortgage Loan Trust 1 on clerk instruments in this mill. CLEAN on this mill means a complete chain onto NewRez / New Penn / Shellpoint / FLIC / Wilmington as FLIC trustee.</p>
      </article>

      <article id="defendant-bymel" class="fm-shell-defendant">
        <h3>8. Bill Bymel, individually</h3>
        <p>The Debt Doctor. Host of the Debt Doctor podcast (Apple id 1813214837, 93 episodes). CEO / CIO of First Lien Capital LP. Founder of First Lien Resolutions. Principal behind FLIC Residential Mortgage Loan Trust 1. Signed the April 26, 2021 Form D/A as Manager of General Partner. The archive is <a href="#bymel">below</a>.</p>
        ${docs(ddocs.bymel)}
      </article>
    </section>

    <section id="bymel">
      <p class="kicker">BILL BYMEL — THE DEBT DOCTOR</p>
      <h2>He talked about his operation on tape 93 times.</h2>
      <p class="lede-inline">Debt Doctor RSS audio is complete: <strong>${Number(hon.mp3_packed || 0)}</strong> of ${Number(hon.mp3_of || 93)} MP3 files packed on this page. Apple Podcasts id 1813214837. Spotify show 1TIcQFJRNspRTiIz4D0zxb. Feed <a href="https://anchor.fm/s/104a17df4/podcast/rss" target="_blank" rel="noopener">anchor.fm/s/104a17df4/podcast/rss</a>. Site <a href="https://billbymel.com/podcasts/" target="_blank" rel="noopener">billbymel.com/podcasts/</a>.</p>
      <p class="lede-inline"><strong>${Number(hon.srt_packed || 0)}</strong> speech transcripts packed (YouTube auto-captions). Auto-captions are not certified transcripts. The MP3 is the evidence.</p>
      <p class="lede-inline">GitHub cannot host ~40 GB of video. This page lists every Debt Doctor channel title, every Win-Win Investor title, and every guest appearance with the YouTube URL. Preservation disk: ${Number(hon.debt_doctor_videos_on_disk || 0)} Debt Doctor channel MP4s, ${Number(hon.winwin_on_disk || 0)} of 43 Win-Win Investor MP4s (17 bot-blocked at pull), ${Number(hon.guest_on_disk || 0)} of 17 guest MP4s. Three Debt Doctor playlist items were bot-blocked (<code>hKY0uEb4gb0</code>, <code>o2heWAhM9z0</code>, <code>3VlZmAn6cek</code>). Real Estate Lowdown predecessor RSS was empty on the pull date — those 158 episodes are not on this page.</p>
      <p class="lede-inline"><a class="btn ghost" href="${esc(bymel.apple || "https://podcasts.apple.com/us/podcast/debt-doctor/id1813214837")}" target="_blank" rel="noopener">Apple</a> <a class="btn ghost" href="${esc(bymel.spotify || "https://open.spotify.com/show/1TIcQFJRNspRTiIz4D0zxb")}" target="_blank" rel="noopener">Spotify</a> <a class="btn ghost" href="${esc(bymel.youtube_channel || "https://www.youtube.com/@billbymeldebtdoctor")}" target="_blank" rel="noopener">YouTube</a></p>

      <h3 id="bymel-podcasts">93 Debt Doctor episodes</h3>
      <p class="lede-inline">Play them here. Newest on Apple is E092. E001 is the Underground Goldmine episode.</p>
      ${podcastRows}

      <h3 id="bymel-youtube">Debt Doctor channel videos</h3>
      <p class="lede-inline">${Number(hon.debt_doctor_videos_listed || 0)} titles listed. ${Number(hon.debt_doctor_videos_on_disk || 0)} MP4s on the preservation disk. Video files are not on GitHub. Open YouTube.</p>
      <ul class="docs fm-shell-vids">${videoRows(bymel.youtube, "No channel videos listed.")}</ul>

      <h3 id="bymel-winwin">Win-Win Investor</h3>
      <p class="lede-inline">Older Bymel channel. ${Number(hon.winwin_listed || 0)} titles listed. ${Number(hon.winwin_on_disk || 0)} of 43 MP4s on the preservation disk. 17 remaining were bot-blocked at pull and were not retried.</p>
      <ul class="docs fm-shell-vids">${videoRows(bymel.winwin, "No Win-Win videos listed.")}</ul>

      <h3 id="bymel-guests">Guest appearances</h3>
      <p class="lede-inline">${Number(hon.guest_listed || 0)} of 17 packed as listings. MP4s complete on the preservation disk. Video files are not on GitHub.</p>
      <ul class="docs fm-shell-vids">${videoRows(bymel.guests, "No guest appearances listed.")}</ul>
    </section>

    <section id="warning-timeline">
      <p class="kicker">THE WARNING TIMELINE — SERVED AND RAN</p>
      <h2>They were warned. They did not listen. Now they are defendants.</h2>
      <ol class="fm-shell-timeline">
        <li><strong>November 9–13, 2026</strong> — written warnings to the incoming servicer, NewRez / Shellpoint / Rithm officers, and the record.</li>
        <li><strong>SD card cover letter + Shellpoint Package FINAL</strong> — the boarding file they were handed.</li>
        <li><strong>November 16, 2026, 9:42 a.m.</strong> — UPS 1ZV8964A0106242471 delivered to EVANS, Greenville SC.</li>
        <li><strong>November 18, 2026</strong> — boarding date on the file. Two days after delivery.</li>
        <li><strong>December 3, 2026</strong> — Dallas County Original Petition names all eight defendants.</li>
      </ol>
      ${docs(lib.warning_timeline)}
    </section>

    <section id="enforcement">
      <p class="kicker">ENFORCEMENT ACTIONS</p>
      <h2>$23.15M settled on the public record</h2>
      <p class="lede-inline">$15.5M CSBS / NYDFS 48-state order (Aug 12, 2026) + $3.0M Washington DFI (Nov 17, 2026) + $4.65M Massachusetts AG SLS successor settlement (Dec 17, 2025). Pennsylvania DoBS Docket 260028 joined the $15.5M order. Separate PA docket PDF is not in the packed file.</p>
      ${docs(lib.enforcement)}
    </section>

    <section id="class-actions">
      <p class="kicker">CLASS ACTIONS</p>
      <h2>Complaints and dockets on disk</h2>
      <p class="lede-inline">Packed complaints: Alvarez and Hodges. Packed dockets: Murray, Dinh, Parks, Smith, Williamson, Story. Named without a packed PDF: Colbert, Castellon, Ingram, Shelia, Reynolds. Story was dismissed without prejudice. A docket is not a verdict.</p>
      ${docs(lib.class_actions_packed)}
      ${docs(lib.class_actions_named)}
    </section>

    <section id="dirty-mill" class="fm-shell-mill" data-shellpoint-mill>
      <p class="kicker">THE 39,918 DIRTY INSTRUMENTS</p>
      <h2>${dirtyN} dirty. ${cleanN} clean. ${classifiedN} classified.</h2>
      <p class="lede-inline">CLEAN means the instrument shows a complete unbroken assignment from the original mortgagee to NewRez / New Penn / Shellpoint / FLIC / Wilmington as FLIC trustee. DIRTY means that chain is not on the instrument. NewRez or Shellpoint as assignor is DIRTY. Unreadable scans default DIRTY.</p>
      <p class="lede-inline">GitHub Pages cannot host the 45 GB mill. This page indexes every classified clerk filename. OPEN is live for Dallas County (all), Cleveland / Duval / Palm Beach / Suffolk court files (all), and eight dirty plus eight clean samples from each large Texas county — ${packedN} packed PDFs. Search the rest by filename.</p>
      <table class="fm-shell-counties">
        <thead><tr><th>County</th><th>Dirty</th><th>Clean</th><th>On this page</th></tr></thead>
        <tbody>${countyRows}</tbody>
      </table>
      <form class="fm-shell-search" role="search" onsubmit="return false">
        <input type="search" id="shell-q" placeholder="Search clerk filename or county" aria-label="Search the mill">
        <select id="shell-label" aria-label="Dirty or clean">
          <option value="">All</option>
          <option value="D">DIRTY only</option>
          <option value="C">CLEAN only</option>
        </select>
        <select id="shell-county" aria-label="County">
          <option value="">All counties</option>
        </select>
        <label class="fm-shell-packed"><input type="checkbox" id="shell-packed"> Packed PDFs only</label>
      </form>
      <p class="fm-shell-count" data-shell-count></p>
      <ul class="docs wall-docs" data-shell-results></ul>
      <p class="lede-inline"><a class="btn ghost" href="${esc(root)}files/uwm/shellpoint/receipts/CLASSIFICATION.csv" download>Download classification index (CSV)</a></p>
      ${packedLists}
    </section>

    <section id="clean-mill">
      <p class="kicker">THE 7,908 CLEAN INSTRUMENTS</p>
      <h2>They know how to do it right.</h2>
      <p class="lede-inline">${cleanN} instruments in this pull show a complete chain onto NewRez / Shellpoint / FLIC. Filter the mill search to CLEAN. Packed clean samples sit under each large Texas county above.</p>
    </section>

    <section id="transfer-file">
      <p class="kicker">THE TRANSFER FILE</p>
      <h2>Boarding file, barcodes, and delivery</h2>
      <p class="lede-inline">Oct 30 transfer notice batch 4-836-JJD94. Nov 25 welcome letter barcode 7-811-27119. Nov 27 statement barcode 8-811-27142, face math $5,135.78 + $5,135.78 + $60.00 = $10,331.56. 811 is the Black Knight MSP servicer code. UPS 1ZV8964A0106242471 delivered to EVANS, Greenville SC, Nov 16, 2026, 9:42 a.m. Boarding date on the file is Nov 18.</p>
      ${docs(lib.transfer_file)}
    </section>

    <section id="regulatory">
      <p class="kicker">REGULATORY COMPLAINTS FILED</p>
      <h2>Agencies on the UWM / Shellpoint file</h2>
      <p class="lede-inline">SEC TCR 17915-172-253-844 and FBI IC3 ac283121c4f9423180848a54e5cc5581 are the UWM file numbers. They are not the CarolCorp filings. CFPB count is 13,913 complaints naming Shellpoint Partners, LLC from Jan 1, 2022 through Dec 2, 2026.</p>
      ${docs(lib.regulatory)}
    </section>

    ${findPropertySectionHtml(root, {
      people: [],
      wallSearch: true,
      lede: "Search this page by name or address. Matching files show in the mill and the packed lists."
    })}
    ${canDoHtml(root)}`;

  return `${scrapeFeedHtml("shellpoint")}
  ${targetIdentityHtml("shellpoint", identityLede)}
  ${killShotsHtml("shellpoint", root)}
  ${targetTabsHtml({
    evidence,
    watch: `${watchPanelHtml("shellpoint", root)}
  ${connectedEntitiesHtml("shellpoint", root)}
  ${targetAgentsHtml(root)}`
  })}`;
}

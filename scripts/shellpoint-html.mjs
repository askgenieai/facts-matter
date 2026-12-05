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

  const identityLede =
    "Public-record enforcement, class-action dockets, and 47,826 classified clerk instruments. NewRez LLC d/b/a Shellpoint Mortgage Servicing is a division of Rithm Capital Corp (NYSE: RITM).";

  const evidence = `<p class="section-jump">
      <a href="#who">Who they are</a> ·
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

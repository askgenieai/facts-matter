/** Everett evidence body. Quotes and facts are pulled from packed PDFs. Do not rewrite. */

export function everettEvidenceHtml(root, h) {
  const { esc, killOpenButton, publicFileHref, docList } = h;
  const open = (href) => killOpenButton(root, href);
  const docs = (rows) =>
    docList(
      rows.map(([href, label, meta]) => ({ root, href, label, type: meta || "" })),
      "Receipt loads next."
    );
  const RAW_AUDIO = "https://raw.githubusercontent.com/askgenieai/facts-matter/main/files/everett/audio/";
  const LARGE_AUDIO = new Set([
    "FULL_Recording_Nov6_2026.mp3",
    "FULL_Recording_Nov10_2026.mp3",
    "FULL_Recording_Nov12_Court_Filing_Dispute.mp3",
    "FULL_Recording_Nov17_Bankruptcy_Court_Intake.mp3",
  ]);
  const audio = (file, label, quote) => {
    const href = LARGE_AUDIO.has(file)
      ? `${RAW_AUDIO}${file}`
      : publicFileHref(root, `files/everett/audio/${file}`);
    return `<figure class="fm-audio">
      <figcaption>${esc(label)}</figcaption>
      ${quote ? `<blockquote>${esc(quote)}</blockquote>` : ""}
      <audio controls preload="none" src="${esc(href)}">Your browser does not play this recording. <a href="${esc(href)}" download>Download the MP3</a>.</audio>
      <p class="fm-audio-dl"><a class="btn ghost" href="${esc(href)}" download>Download</a></p>
    </figure>`;
  };
  const beat = (date, title, body, href) => `<li>
      <time>${esc(date)}</time>
      <div>
        <h3>${esc(title)}</h3>
        <p>${esc(body)}</p>
        ${href ? open(href) : ""}
      </div>
    </li>`;

  return `<p class="section-jump"><a href="#hook">The hook</a> · <a href="#the-record">The record</a> · <a href="#who-he-is">Who he is</a> · <a href="#double-standard">The double standard</a> · <a href="#the-money">The money</a> · <a href="#the-conflict">The conflict</a> · <a href="#the-timeline">The timeline</a> · <a href="#the-audio">The audio</a> · <a href="#the-receipts">The receipts</a> · <a href="#jefs">Financial disclosures</a> · <a href="#the-pattern">The pattern</a> · <a href="#watch">We're watching</a></p>

  <section class="fm-hook" id="hook">
    <p class="fm-kills-kicker">THE HOOK</p>
    <h2>Same judge. Same courthouse. Same time.</h2>
    <p class="lede-inline">Packed one-pager. Haynes and Boone column on the left. This family on the right. Sources printed on the face of the PDF: Trellis biography; TSG2CIT, LP, 24-80056-swe7, Dkt. 215 and Dkt. 372; Merit Street Media, Inc., 25-80156-swe, Dkt. 630.</p>
    <div class="fm-hook-grid">
      <article class="fm-hook-col is-hb">
        <h3>What Judge Everett did for Haynes and Boone</h3>
        <ul>
          <li>$682,911.37 in Haynes and Boone fees approved. Case No. 24-80056-swe7, Dkt. 372, entered December 18, 2024. Fees $676,066.86 plus expenses $6,844.51.</li>
          <li>Employment order Dkt. 215, entered September 24, 2024, granting the application to employ Haynes and Boone, LLP as counsel for the Official Committee of Unsecured Creditors.</li>
          <li>David Staab of Haynes and Boone: 10 docket entries as filer (Dkt. 165, 167, 195, 196, 306, 307, 309, 347, 350, 364).</li>
          <li>Hearing minute Dkt. 377: fee application GRANTED AS MODIFIED ON THE RECORD.</li>
          <li>32-page Merit Street Media opinion about fairness. Case No. 25-80156-swe, Dkt. 630, signed November 18, 2025. “The bankruptcy process must both be fair and appear fair.”</li>
        </ul>
      </article>
      <article class="fm-hook-col is-sykes">
        <h3>What Judge Everett did for the Sykes family</h3>
        <ul>
          <li>One-sentence denial. No hearing. Order denying expedited setting, November 12, 2026.</li>
          <li>11 days of silence on the emergency motion.</li>
          <li>Two adversary proceedings lost to the scanner.</li>
          <li>Case dismissed on the clerk's deficiency.</li>
          <li>Motion to vacate ignored.</li>
          <li>Audio proof ignored.</li>
          <li>ECF 48 — recusal denied, signed December 1, 2026.</li>
        </ul>
      </article>
    </div>
    <p class="fm-hook-open">${open("files/everett/hook/SAME_JUDGE_SAME_COURTHOUSE_SAME_TIME.pdf")}</p>
  </section>

  <section id="the-record">
    <p class="fm-kills-kicker">THE RECORD</p>
    <h2>ECF 48. The affidavit. The motion that answers it.</h2>
    <p class="lede-inline">On December 1, 2026, Judge Everett signed the order denying recusal in 26-34868-swe13 (BNC00006 / ECF 48). The same day the Debtor executed a five-page Affidavit of Fact — wet-ink, notarized, thumbprinted, sealed. The packed Motion to Correct the Record (Fed. R. Bankr. P. 9024) answers the four statements in that order. Bergreen’s November 20 and November 23 emails sit in the same chain: papers forwarded; then a holding pattern until chambers spoke.</p>
    ${docs([
      ["files/everett/orders/2026-12-01_Court_ECF48_Order_Denying_Recusal_26-34868-swe13.pdf", "ECF 48 — Order Denying Motion for Recusal — signed December 1, 2026 (BNC00006)", "PDF"],
      ["files/everett/affidavits/2026-12-01_Scan_Affidavit_of_Fact_Signed_Notarized_Sealed.pdf", "Affidavit of Fact — signed, notarized, thumbprinted, sealed December 1, 2026", "PDF"],
      ["files/everett/motions/2026-12-02_Motion_to_Correct_the_Record.pdf", "Motion to Correct the Record — Fed. R. Bankr. P. 9024 — answers ECF 48", "PDF"],
      ["files/everett/emails/2026-12-01_Bergreen_Forwarded_to_Everett.pdf", "Bergreen November 20, 10:59 a.m. — “forwarded to Judge Everett for review.”", "PDF"],
      ["files/everett/emails/2026-12-01_Bergreen_Holding_Pattern.pdf", "Bergreen November 23, 9:37 a.m. — “holding pattern until I hear from the Judge Everett.”", "PDF"],
      ["files/everett/orders/2026-12-01_Larson_Mere_Minutes_Order.pdf", "Larson sua sponte dismissal — “crossed by mere minutes.” — November 24, 2026 — 26-35398-mvl13", "PDF"]
    ])}
  </section>

  <section id="who-he-is">
    <p class="fm-kills-kicker">WHO HE IS</p>
    <h2>Career timeline</h2>
    <p class="lede-inline">Trellis judicial biography of Hon. Scott W. Everett. State Bar of Texas #00796522. Earle Cabell Federal Building, 1100 Commerce Street, Room 1254, Dallas.</p>
    <ul class="fm-career">
      <li><strong>1992</strong> — B.A., University of Colorado, political science.</li>
      <li><strong>1996</strong> — J.D., Texas Tech University School of Law. Law Review. Order of the Coif. Texas Bar 1996, #00796522.</li>
      <li><strong>Law clerk</strong> — Hon. Ronald B. King, U.S. Bankruptcy Court, Western District of Texas.</li>
      <li><strong>1998–2014</strong> — Haynes and Boone, LLP. Named partner. Sixteen years. Martindale practice areas: Bankruptcy, Debt Collection, Creditor-Debtor, Bankruptcy &amp; Business Restructuring, Workouts.</li>
      <li><strong>2015</strong> — Briefing attorney, U.S. Bankruptcy Appellate Panel for the Tenth Circuit, then Hon. Mark X. Mullin, N.D. Tex.</li>
      <li><strong>2021–2022</strong> — Briefing attorney, Tenth Circuit BAP (Trellis).</li>
      <li><strong>June 2, 2022</strong> — Appointed United States Bankruptcy Judge, Northern District of Texas, by the Fifth Circuit. Dallas 1421 / Wichita Falls 222.</li>
    </ul>
    <p>Clerk phone (214) 753-2016. Courtroom deputy (214) 753-2060. Judicial support specialist (214) 753-2088. Courtroom deputy Jenni Bergreen, swe_settings@txnb.uscourts.gov, (214) 753-2071.</p>
    ${docs([
      ["files/everett/bio/Trellis_Judge_Scott_W_Everett_biography.pdf", "Trellis biography — Hon. Scott W. Everett", "PDF"],
      ["files/everett/prebench/2026-12-01_2112_Report_Judge_Everett_PreBench_Career.pdf", "Pre-bench career report — Haynes and Boone 1998–2014 (11 pages)", "PDF"],
      ["files/everett/prebench/2026-12-01_2239_Report_Judge_Everett_PreBench_Appearances.pdf", "Pre-bench appearances report — six packed Haynes and Boone dockets (7 pages)", "PDF"],
      ["files/everett/prebench/2026-12-01_Six_Cases_Cover_Pages.pdf", "Six cases cover pages — Wooley, Frazin (circuit and adversary), UniCourt, Lehman, Stage Stores", "PDF"]
    ])}
  </section>

  <section id="double-standard">
    <p class="fm-kills-kicker">THE DOUBLE STANDARD</p>
    <h2>Dr. Phil got 32 pages. This family got a form.</h2>
    <p class="lede-inline">In re Merit Street Media, Inc., Case No. 25-80156-swe, Dkt. 630, 32 pages. Quotes with page cites as set out in the Fifth Circuit complaint dated November 22, 2026, ¶8. Law360, September 29, 2025, reported the lost-sleep coverage. The Sykes column is the docket in 26-34868-swe13.</p>
    <div class="fm-hook-grid">
      <article class="fm-hook-col is-hb">
        <h3>Merit Street Media / Dr. Phil — 25-80156-swe</h3>
        <blockquote>“The bankruptcy process must both be fair and appear fair.” (p. 9)</blockquote>
        <blockquote>“In a nutshell, facts matter. And the Court has carefully considered them.” (p. 15)</blockquote>
        <blockquote>“Again, facts matter.” (p. 21)</blockquote>
        <blockquote>“I lost sleep after Mr. Broadbent’s testimony.” (p. 18)</blockquote>
        <blockquote>“the Court lost sleep over the Ruling.” (p. 28)</blockquote>
      </article>
      <article class="fm-hook-col is-sykes">
        <h3>26-34868-swe13</h3>
        <p>BTXN 060 form. One operative sentence. Zero pages of analysis. Zero findings. No hearing. No notice that the stay was about to die. A checkbox. Signed November 19, 2026.</p>
        <blockquote>“The Court has reviewed the status of the case and is not convinced that an expedited setting the Motion is appropriate under the circumstances. For these reasons, the Motion is DENIED.”</blockquote>
        <p>Order Denying Motion for Expedited Setting, Adv. No. 26-3117-swe, signed November 12, 2026. Docket 15. One sentence. No hearing.</p>
      </article>
    </div>
    ${docs([
      ["files/everett/dr-phil/Merit_Street_Media_25-80156_Dkt630_Memorandum_Decision_32p.pdf", "Merit Street Media memorandum decision — 25-80156-swe Dkt 630 (32 pages)", "PDF"],
      ["files/everett/dr-phil/Fifth_Circuit_Complaint_Judge_Everett_v2.pdf", "Fifth Circuit judicial-conduct complaint v2 — November 22, 2026", "PDF"],
      ["files/everett/pride/Pride_Over_People_A_Bully_With_a_Gavel.pdf", "Pride Over People — A Bully With a Gavel (24 pages)", "PDF"],
      ["files/everett/orders/2026-11-12_Order_Denying_Expedited_Setting.pdf", "Order denying expedited setting — November 12, 2026", "PDF"],
      ["files/everett/orders/2026-11-19_Order_Dismissing_Case_26-34868-swe13.pdf", "Order dismissing case — BTXN 060 — November 19, 2026", "PDF"],
      ["files/everett/orders/2026-12-01_Court_ECF48_Order_Denying_Recusal_26-34868-swe13.pdf", "ECF 48 — Order denying recusal — December 1, 2026", "PDF"],
      ["files/everett/orders/2026-12-01_Larson_Mere_Minutes_Order.pdf", "Larson order — “crossed by mere minutes.” — November 24, 2026", "PDF"]
    ])}
  </section>

  <section id="the-money">
    <p class="fm-kills-kicker">THE MONEY</p>
    <h2>$682,911.37 to Haynes and Boone. Dkt 372.</h2>
    <p class="lede-inline">TSG2CIT, LP f/k/a Tubular Synergy Group, LP. U.S. Bankruptcy Court, Northern District of Texas. Case No. 24-80056-swe7 (originally 24-80056-swe11). Judge Scott W. Everett. CourtListener docket 68928163. Official PDFs of Dkt 306 / 372 / 314 were not in RECAP at pull. Docket text is packed.</p>
    <ul>
      <li>Dkt 306 — Haynes and Boone, LLP (Staab, David) first and final fee application. Requested total $488,237.72.</li>
      <li>Dkt 372 — entered December 18, 2024, 8:16 p.m. CST. Clerk: Dugan, Sue. Order granting first and final application for compensation. Approved fees $676,066.86. Approved expenses $6,844.51. <strong>Approved total $682,911.37.</strong></li>
      <li>Hearing minute Dkt 377: application GRANTED AS MODIFIED ON THE RECORD (December 18, 2024 hearing).</li>
      <li>David Staab, Haynes and Boone, as filer: Dkt 165, 167, 195, 196, 306, 307, 309, 347, 350, 364 — ten entries.</li>
      <li>Employment application Dkt 165 filed August 29, 2024. Employment order Dkt 215 entered September 24, 2024.</li>
    </ul>
    ${docs([
      ["files/everett/money/TSG_24-80056_Dkt372_CourtListener_docket_text.pdf", "CourtListener docket text — Dkt 372 fee approval $682,911.37", "PDF"],
      ["files/everett/money/TSG_24-80056_CourtListener_docket_page5_showing_Dkt372.pdf", "CourtListener docket page 5 showing Dkt 372", "PDF"],
      ["files/everett/money/TSG_HB_Docket_Entries_List.txt", "Every Haynes / Haynes and Boone docket entry on 24-80056-swe7", "TXT"]
    ])}
  </section>

  <section id="the-conflict">
    <p class="fm-kills-kicker">THE CONFLICT</p>
    <h2>Jernigan overlap at Haynes and Boone, 1998–2006</h2>
    <p class="lede-inline">Fifth Circuit complaint v2 ¶10. Chief Judge Stacey G.C. Jernigan practiced at Haynes and Boone 1989–2006; Head of the Business Reorganization and Bankruptcy Practice Group 2000–2006; Partner 1997–2006; appointed May 12, 2006. Judge Everett worked in that same group from 1998 to 2006. They overlapped eight years as colleagues. For six of those years she was his department head. She is now his Chief Judge and would handle reassignment. She also serves as Bankruptcy Observer to the Fifth Circuit Judicial Council — the body that adjudicates the judicial-conduct complaint.</p>
    ${docs([
      ["files/everett/dr-phil/Fifth_Circuit_Complaint_Judge_Everett_v2.pdf", "Fifth Circuit complaint v2 ¶10 — Jernigan conflict", "PDF"],
      ["files/everett/conflict/Letter_Chief_Judge_Jernigan.pdf", "Letter to Chief Judge Jernigan requesting reassignment", "PDF"],
      ["files/everett/conflict/Jernigan_Hon_Stacey_ACB_directory.pdf", "American College of Bankruptcy directory — Hon. Stacey G.C. Jernigan", "PDF"],
      ["files/everett/conflict/Jernigan_Hon_Stacey_AIRA_bio.pdf", "AIRA biography — Hon. Stacey G.C. Jernigan", "PDF"],
      ["files/everett/conflict/Jernigan_Hon_Stacey_DFW13_Seminars_bio.pdf", "DFW Area Chapter 13 Seminars biography — Hon. Stacey G.C. Jernigan", "PDF"],
      ["files/everett/conflict/Jernigan_Hon_Stacey_GC_SMU_bio_2025.pdf", "SMU biography 2025 — Hon. Stacey G.C. Jernigan", "PDF"]
    ])}
  </section>

  <section id="the-timeline">
    <p class="fm-kills-kicker">THE TIMELINE</p>
    <h2>November 2 through December 2. A receipt on every beat.</h2>
    <ol class="fm-timeline">
      ${beat("Nov 2", "EDS confirmation", "mario_zavala@txnb.uscourts.gov, 12:28 p.m. Form submission from Electronic Document Submission System. Case 26-34868-swe13. https://www.txnb.uscourts.gov/node/2564/submission/229.", "files/everett/emails/2026-11-02_Court_Email_NDTX_EDS_Form_Submission_Confirmation.pdf")}
      ${beat("Nov 3", "Letter to Trustee Powers", "Debtor to Thomas Powers: filed because entities claiming against the homestead manufactured a default. Packed PDF, page 1.", "files/everett/emails/2026-11-03_Brad_Sent_Email_Thomas_Powers.pdf")}
      ${beat("Nov 5", "Trustee: call me at 2 p.m.", "Tom Powers, tomp@dallasch13.com, 7:55 a.m.: “Mr. Sykes, please call me at 2 pm today.” Follow-up 2:05 p.m.: “Are you going to call?” Pages 3–4 of the same PDF.", "files/everett/emails/2026-11-03_Brad_Sent_Email_Thomas_Powers.pdf")}
      ${beat("Nov 6", "Hand delivery. “It’s not in here.”", "Room 1254 beginning 2:19:47 p.m. CLIP_1. Clerk: “It's not in here.” Scanner jammed. Zip drives “not going to be documented.” Same afternoon, 14th-floor district clerk accepted the RICO complaint. FULL_Recording_Nov6_2026.mp3 (1:03:21).", "files/everett/audio/CLIP_1_Its_Not_In_Here_Nov6.mp3")}
      ${beat("Nov 9", "“Per the judge we will not be hearing this on an emergency basis.”", "Jenni Bergreen, swe_settings@txnb.uscourts.gov, 5:11:09 p.m. CST. “Mr. Sykes, the papers have been forwarded to Judge Everett for review.” Binders and 130-page emergency motion handed across the counter that afternoon.", "files/everett/emails/2026-11-09_Court_Email_Bergreen_No_Emergency_Hearing.pdf")}
      ${beat("Nov 10", "“We don’t have that.”", "Senior clerk, Room 1254. CLIP_2. Callback promised from (214) 753-2000. No call came. FULL_Recording_Nov10_2026.mp3 (29:04).", "files/everett/audio/CLIP_2_We_Dont_Have_That_Nov10.mp3")}
      ${beat("Nov 11", "Chambers on notice — two adversaries missing", "Email to Bergreen: two adversary complaints remain missing. Eight days before the form dismissal. Thread PDF page 6.", "files/everett/emails/2026-11-09_to_11-11_Court_Email_Bergreen_Thread_26-3117.pdf")}
      ${beat("Nov 12", "One-sentence DENIED. 56-minute filing dispute.", "Order denying expedited setting, Adv. 26-3117 Dkt 15. Same day: FULL_Recording_Nov12_Court_Filing_Dispute.mp3.", "files/everett/orders/2026-11-12_Order_Denying_Expedited_Setting.pdf")}
      ${beat("Nov 13", "Related district docket — TRO denied", "NDTX 3:26-cv-03913-S. ORDER denying [8] Motion for TRO. Judge Karen Gren Scholer. This is the related civil docket, not 26-34868.", "files/everett/related/2026-11-16_Court_NEF_Dkt214_Order_Denying_TRO_Dkt8.md")}
      ${beat("Nov 15", "Comparative processing affidavit", "Same courthouse, same day: 14th floor accepted the RICO filing and a USB drive. Room 1254 lost the e-file.", "files/everett/affidavits/2026-11-15_Scan_AFFIDAVIT_Comparative_Processing_Same_Courthouse.pdf")}
      ${beat("Nov 16", "Related district docket — Dkt 215 unfile / revoke ECF", "3:26-cv-03913-S-BW. Magistrate Judge Brian McKay. Unfiled notices; electronic filing restricted. Related civil docket, not Everett’s bankruptcy docket.", "files/everett/related/2026-11-16_Dkt_215_Order_Unfile_160-213_Revoke_ECF.pdf")}
      ${beat("Nov 17", "Intake found the lost adversaries. $88 receipt. IFP granted on the civil docket.", "Intake clerk: “I did locate them, so evidently they fixed that for you.” Receipt 3002413, $88. Bergreen issued summonses in 26-03119-swe and 26-03120-swe. Related civil docket: Mag. McKay granted amended IFP (Dkt 219).", "files/everett/orders/2026-11-17_Court_BK_Installment_Receipt_88_26-34868-swe13.pdf")}
      ${beat("Nov 19", "Form dismissal. Stay gone.", "BTXN 060 (rev. 10/19). “ORDERED Other: that this case is DISMISSED.” Boxes checked: Official Form 106Dec, Chapter 13 plan, employee income records — the papers handed across the counter on November 6.", "files/everett/orders/2026-11-19_Order_Dismissing_Case_26-34868-swe13.pdf")}
      ${beat("Nov 20", "Recusal. Bergreen forwards the file. Trustee: “The dismissal is easily resolved.”", "Motion for recusal under 28 U.S.C. § 455(a) and Rule 5004(a). Notice of Intent, FTCA administrative claim. Jenni Bergreen, 10:59 a.m. CST: “All documents you have filed have been forwarded to Judge Everett for review.” Tom Powers, 13:33:43 +0000: “The dismissal is easily resolved.” No Plaud audio for this date is on disk.", "files/everett/emails/2026-12-01_Bergreen_Forwarded_to_Everett.pdf")}
      ${beat("Nov 22", "Fifth Circuit judicial-conduct complaint", "28 U.S.C. § 351(a). Chief Judge Jennifer W. Elrod, 600 S. Maestri Place, New Orleans. Envelope marked COMPLAINT OF MISCONDUCT.", "files/everett/dr-phil/Fifth_Circuit_Complaint_Judge_Everett_v2.pdf")}
      ${beat("Nov 23", "Holding pattern. New case. New judge.", "Bergreen, 9:37 a.m. CST: “I am in a holding pattern until I hear from the Judge Everett.” Adversaries 26-03117 / 26-03119 / 26-03120 dismissed citing § 455(a). New Chapter 13 26-35398-mvl13, Judge Michelle V. Larson, entered 3:52 p.m. Receipt 3002431, $50.", "files/everett/emails/2026-12-01_Bergreen_Holding_Pattern.pdf")}
      ${beat("Nov 24", "“Crossed by mere minutes.” Recusal motion and § 1307(b) notice.", "Judge Larson, 26-35398-mvl13: “The Order Vacating Dismissal and the new filing crossed by mere minutes.” Sua sponte dismissal without prejudice, no fee. Same day: court recusal motion and notice of voluntary dismissal under 11 U.S.C. § 1307(b) in 26-34868-swe13.", "files/everett/orders/2026-12-01_Larson_Mere_Minutes_Order.pdf")}
      ${beat("Dec 1", "ECF 48. Affidavit of Fact sealed.", "Judge Everett signed the order denying recusal (BNC00006 / ECF 48). Same day: five-page Affidavit of Fact, wet-ink, notarized, thumbprinted, sealed.", "files/everett/orders/2026-12-01_Court_ECF48_Order_Denying_Recusal_26-34868-swe13.pdf")}
      ${beat("Dec 2", "Motion to Correct the Record", "Packed Fed. R. Bankr. P. 9024 motion answering the four statements in ECF 48. Captioned 26-35398-mvl13. Not e-filed from this page.", "files/everett/motions/2026-12-02_Motion_to_Correct_the_Record.pdf")}
    </ol>
  </section>

  <section id="the-audio">
    <p class="fm-kills-kicker">THE AUDIO</p>
    <h2>Play the recordings. Each one is labeled.</h2>
    <p class="lede-inline">Courthouse visits with Plaud on disk: November 6, 9, 10, 12, 17. November 20 has no Plaud file in the 100-file list. Clips first. Full recordings under each date. Transcripts sit with the receipts.</p>
    ${audio("CLIP_1_Its_Not_In_Here_Nov6.mp3", "CLIP 1 — November 6 — “It's not in here.”", "“So y'all didn't get my paperwork. / It's not in here. / No. Thank God I brought it.” 33:05–33:10.")}
    ${audio("CLIP_2_We_Dont_Have_That_Nov10.mp3", "CLIP 2 — November 10 — “We don't have that.”", "Judge Everett’s senior clerk, 22:43–22:44. Next line on the tape: “Well, I filed it over here with this lady.”")}
    ${audio("FULL_Recording_Nov6_2026.mp3", "November 6 full — Room 1254 and 14th floor (1:03:21)", "Hand delivery. Scanner jam. Zip drives refused as docketed evidence. RICO accepted upstairs.")}
    ${audio("FULL_Recording_Nov6_Meeting_Evidence_Prep.mp3", "November 6 — meeting / evidence prep", "")}
    ${audio("FULL_Recording_Nov9_Court_Filing.mp3", "November 9 — court filing, binders (17:26)", "Emergency motion and binders. Travis credited on the tape. Same-day 5:11 p.m. Bergreen email.")}
    ${audio("FULL_Recording_Nov10_2026.mp3", "November 10 full (29:04)", "“We don't have that.” “Neither can we accept that.” “I'm going to call you later today.”")}
    ${audio("FULL_Recording_Nov10_Call_Summary.mp3", "November 10 — call summary", "")}
    ${audio("FULL_Recording_Nov12_Court_Filing_Dispute.mp3", "November 12 — filing dispute (56:14)", "Same day as the one-sentence DENIED order.")}
    ${audio("FULL_Recording_Nov17_Bankruptcy_Court_Intake.mp3", "November 17 — bankruptcy court intake (33:50)", "Intake clerk located the two missing adversaries. “You did the right thing.”")}
    ${audio("FULL_Recording_Nov17_Courtroom_Misconduct.mp3", "November 17 — courtroom misconduct (2:15)", "")}
    ${audio("FULL_Recording_Nov17_Emergency_TRO.mp3", "November 17 — emergency TRO (4:47)", "")}
    ${docs([["files/everett/audio/2026-11-20_USB_Drive_Audio_Evidence_Cover.pdf", "USB drive audio evidence cover", "PDF"]])}
  </section>

  <section id="the-receipts">
    <p class="fm-kills-kicker">THE RECEIPTS</p>
    <h2>Emails, motions, orders, transcripts.</h2>
    <h3>Bergreen / Zavala / Powers</h3>
    ${docs([
      ["files/everett/emails/2026-11-09_Court_Email_Bergreen_No_Emergency_Hearing.pdf", "Bergreen November 9 — “not an emergency” / papers forwarded to Judge Everett", "PDF"],
      ["files/everett/emails/2026-12-01_Bergreen_Forwarded_to_Everett.pdf", "Bergreen November 20, 10:59 a.m. — “All documents you have filed have been forwarded to Judge Everett for review.”", "PDF"],
      ["files/everett/emails/2026-12-01_Bergreen_Holding_Pattern.pdf", "Bergreen November 23, 9:37 a.m. — “holding pattern until I hear from the Judge Everett.”", "PDF"],
      ["files/everett/emails/2026-11-09_to_11-11_Court_Email_Bergreen_Thread_26-3117.pdf", "Bergreen thread November 9–11, including missing-filings warning", "PDF"],
      ["files/everett/emails/2026-11-12_Jenni_Bergreen_Email_Lost_Adversaries.txt", "Bergreen — lost adversaries", "TXT"],
      ["files/everett/emails/2026-11-17_Court_Email_Bergreen_Summons_26-03119_and_26-03120.md", "Bergreen November 17 — summonses 26-03119 and 26-03120", "MD"],
      ["files/everett/emails/2026-11-20_Email_SENT_Bergreen_Reply_CLIP1_FTCA.txt", "SENT November 20 — Bergreen reply with CLIP 1 and FTCA notice", "TXT"],
      ["files/everett/emails/Ex_F_Court_Refusal_After_Documented_Harm.pdf", "Exhibit F — court refusal after documented harm", "PDF"],
      ["files/everett/emails/2026-11-02_Court_Email_NDTX_EDS_Form_Submission_Confirmation.pdf", "Mario Zavala / EDS confirmation — November 2, 12:28 p.m.", "PDF"],
      ["files/everett/emails/2026-11-02_NDTX_EDS_Gmail_Print.pdf", "EDS Gmail print — November 2", "PDF"],
      ["files/everett/emails/2026-11-03_Brad_Sent_Email_Thomas_Powers.pdf", "Powers — November 3 letter and November 5 “call me at 2 pm”", "PDF"],
      ["files/everett/emails/2026-11-20_tomp_RE_URGENT_Case_26-34868-swe13_The_Court_Lost_My_Filings_and_Dismissed_My_Case.txt", "Powers inbound November 20 — “The dismissal is easily resolved.”", "TXT"],
      ["files/everett/emails/2026-11-20_Email_SENT_Thomas_Powers_Urgent_Lost_Filings.txt", "SENT November 20 — Powers, lost filings", "TXT"]
    ])}
    <h3>Motions</h3>
    ${docs([
      ["files/everett/motions/2026-11-19_Emergency_Motion_Vacate_Dismissal.pdf", "Emergency motion to vacate dismissal — 33 pages", "PDF"],
      ["files/everett/motions/2026-11-20_Brad_Motion_Recusal_and_Reassignment_Bankruptcy_Judge.pdf", "Motion for recusal and reassignment — § 455(a) / Rule 5004(a) — November 20", "PDF"],
      ["files/everett/motions/2026-11-24_Court_Motion_Recusal_Judge_Everett_26-34868-swe13.pdf", "Court recusal motion — November 24", "PDF"],
      ["files/everett/motions/2026-12-02_Motion_to_Correct_the_Record.pdf", "Motion to Correct the Record — Fed. R. Bankr. P. 9024 — answers ECF 48", "PDF"],
      ["files/everett/dr-phil/Fifth_Circuit_Complaint_Judge_Everett_v2.pdf", "Fifth Circuit judicial-conduct complaint", "PDF"],
      ["files/everett/motions/2026-11-20_Notice_of_Intent_FTCA_Administrative_Claim.pdf", "FTCA notice of intent (administrative claim). Standalone SF-95 form is not on disk.", "PDF"],
      ["files/everett/pride/Pride_Over_People_A_Bully_With_a_Gavel.pdf", "Pride Over People — A Bully With a Gavel", "PDF"],
      ["files/everett/motions/2026-11-24_Court_Notice_Voluntary_Dismissal_1307b_26-34868-swe13.pdf", "Notice of voluntary dismissal — § 1307(b)", "PDF"],
      ["files/everett/motions/Voluntary_Dismissal_UWM.pdf", "Voluntary dismissal — UWM adversary 26-03117-swe", "PDF"],
      ["files/everett/motions/Voluntary_Dismissal_Rocket.pdf", "Voluntary dismissal — Rocket adversary 26-03119-swe", "PDF"],
      ["files/everett/motions/Voluntary_Dismissal_CarolCorp.pdf", "Voluntary dismissal — CarolCorp adversary 26-03120-swe", "PDF"],
      ["files/everett/motions/2026-11-08_Emergency_Motion_Strip_Lien_130pg.pdf", "Emergency motion to strip lien — 130 pages", "PDF"]
    ])}
    <h3>Orders and receipts</h3>
    ${docs([
      ["files/everett/orders/2026-11-12_Order_Denying_Expedited_Setting.pdf", "Order denying expedited setting — November 12", "PDF"],
      ["files/everett/orders/2026-11-19_Order_Dismissing_Case_26-34868-swe13.pdf", "Order dismissing case — November 19", "PDF"],
      ["files/everett/orders/2026-12-01_Court_ECF48_Order_Denying_Recusal_26-34868-swe13.pdf", "ECF 48 — Order denying recusal — December 1, 2026", "PDF"],
      ["files/everett/orders/2026-12-01_Larson_Mere_Minutes_Order.pdf", "Larson order — “crossed by mere minutes.” — November 24, 2026 — 26-35398-mvl13", "PDF"],
      ["files/everett/orders/2026-11-17_Court_BK_Installment_Receipt_88_26-34868-swe13.pdf", "Installment receipt $88 — 3002413 — November 17", "PDF"],
      ["files/everett/orders/2026-11-17_Court_Summons_Adversary_26-03119-swe_Rocket.pdf", "Summons — adversary 26-03119-swe Rocket", "PDF"],
      ["files/everett/orders/2026-11-17_Court_Summons_Adversary_26-03120-swe_CarolCorp.pdf", "Summons — adversary 26-03120-swe CarolCorp", "PDF"],
      ["files/everett/orders/2026-11-23_Court_Notice_of_Bankruptcy_Case_Filing_26-35398-mvl13.pdf", "Notice of bankruptcy case filing — 26-35398-mvl13, Judge Larson", "PDF"],
      ["files/everett/orders/2026-11-23_Court_Receipt_3002431_50_26-35398-mvl13.pdf", "Receipt 3002431 $50 — November 23", "PDF"]
    ])}
    <h3>Transcripts</h3>
    ${docs([
      ["files/everett/transcripts/2026-11-06_Plaud_Full_Transcript_14pg.pdf", "November 6 Plaud full transcript — 14 pages", "PDF"],
      ["files/everett/transcripts/2026-11-06_Plaud_Timestamped_Transcript_22pg.pdf", "November 6 Plaud timestamped transcript — 22 pages", "PDF"],
      ["files/everett/transcripts/2026-11-06_Plaud_Court_Filing_Room1254.txt", "November 6 Plaud — Room 1254", "TXT"],
      ["files/everett/transcripts/2026-11-20_Exhibit_C_Nov6_Timestamped_Transcript_23pg.pdf", "Exhibit C — November 6 timestamped transcript — 23 pages", "PDF"],
      ["files/everett/transcripts/2026-11-09_Transcript_Court_Filing.txt", "November 9 court-filing transcript", "TXT"],
      ["files/everett/transcripts/2026-11-10_Plaud_Court_Filing_Room1254.txt", "November 10 Plaud — Room 1254", "TXT"],
      ["files/everett/transcripts/2026-11-10_Plaud_Call_Summary.txt", "November 10 Plaud call summary", "TXT"],
      ["files/everett/transcripts/2026-11-12_Transcript_Court_Filing_Dispute.txt", "November 12 filing-dispute transcript", "TXT"],
      ["files/everett/transcripts/2026-11-17_Transcript_Bankruptcy_Court_Intake.txt", "November 17 intake transcript", "TXT"],
      ["files/everett/transcripts/2026-11-17_Transcript_Courtroom_Misconduct.txt", "November 17 courtroom-misconduct transcript", "TXT"],
      ["files/everett/transcripts/2026-11-17_Transcript_Emergency_TRO.txt", "November 17 emergency TRO transcript", "TXT"]
    ])}
    <h3>Affidavits</h3>
    ${docs([
      ["files/everett/affidavits/2026-12-01_Scan_Affidavit_of_Fact_Signed_Notarized_Sealed.pdf", "Affidavit of Fact — signed, notarized, thumbprinted, sealed December 1, 2026", "PDF"],
      ["files/everett/affidavits/2026-11-15_Scan_AFFIDAVIT_Comparative_Processing_Same_Courthouse.pdf", "Affidavit of comparative processing — same courthouse", "PDF"],
      ["files/everett/affidavits/2026-11-20_Brad_Affidavit_Clerk_Lost_Filings.pdf", "Affidavit — clerk lost filings", "PDF"],
      ["files/everett/affidavits/2026-10-14_Scan_AFFIDAVIT_BINDER_COVER.pdf", "Affidavit binder cover (closest packed cover for the document stacks)", "PDF"]
    ])}
    <h3>Related NDTX civil docket 3:26-cv-03913-S (Scholer / McKay)</h3>
    <p class="lede-inline">Dkt 214, Dkt 215, and Dkt 219 sit on the federal RICO case, not on 26-34868-swe13. They are packed here because they landed in the same November cluster.</p>
    ${docs([
      ["files/everett/related/2026-11-16_Court_NEF_Dkt214_Order_Denying_TRO_Dkt8.md", "Dkt 214 — TRO denied by Judge Karen Gren Scholer, November 13, 2026", "MD"],
      ["files/everett/related/2026-11-16_Dkt_215_Order_Unfile_160-213_Revoke_ECF.pdf", "Dkt 215 — unfile notices / restrict ECF, Mag. Brian McKay, November 16, 2026", "PDF"],
      ["files/everett/related/2026-11-18_Court_NEF_Dkt219_Order_Granting_Amended_IFP.md", "Dkt 219 — amended IFP granted, Mag. Brian McKay, November 17, 2026", "MD"]
    ])}
    <h3>Pre-bench Haynes and Boone</h3>
    ${docs([
      ["files/everett/prebench/2026-12-01_Six_Cases_Cover_Pages.pdf", "Six cases cover pages — Wooley, Frazin (circuit and adversary), UniCourt, Lehman, Stage Stores", "PDF"],
      ["files/everett/prebench/2026-12-01_2112_Report_Judge_Everett_PreBench_Career.pdf", "Pre-bench career report (11 pages)", "PDF"],
      ["files/everett/prebench/2026-12-01_2239_Report_Judge_Everett_PreBench_Appearances.pdf", "Pre-bench appearances report (7 pages)", "PDF"]
    ])}
    <h3>SEC — GSMBS 2021-PJ8 / GS Mortgage depositor</h3>
    ${docs([
      ["files/everett/sec/2021-08-04_SEC_ABS15G_GSMBS_2021-PJ8_GS_Mortgage_Depositor.pdf", "Form ABS-15G — GS Mortgage Securities Corp. depositor — GSMBS 2021-PJ8 — filed August 4, 2021 — CIK 0000807641", "PDF"],
      ["files/everett/sec/SEC_Trust_Data_Exhibit_GSMBS_2021-PJ8_7pg.pdf", "SEC trust data exhibit — GSMBS 2021-PJ8 — 7 pages — GS Mortgage Securities Corp. CIK 0000807641", "PDF"]
    ])}
    <p class="fm-missing">Not on disk at build: November 20 Plaud audio or transcript; standalone SF-95 form (FTCA notice of intent is packed); courthouse-visit photographs of document stacks; official PACER PDF of TSG Dkt 372 / 306; Stanford recusal Adv. 25-4034; Jones recusal precedent.</p>
  </section>

  <section id="jefs">
    <p class="fm-kills-kicker">FINANCIAL DISCLOSURES</p>
    <h2>JEFS — pub.jefs.uscourts.gov — decoded</h2>
    <p class="lede-inline">Five reports for Scott W. Everett. Downloaded November 20, 2026. Source: https://pub.jefs.uscourts.gov/. No periodic transaction reports and no amendments were in the public database.</p>
    <div class="table-wrap">
      <table class="fm-jefs">
        <thead><tr><th>Report</th><th>Certified</th><th>Period</th><th>What it shows</th></tr></thead>
        <tbody>
          <tr>
            <td>Initial 2021 (6 pages)</td>
            <td>10/06/2022</td>
            <td>01/01/2021–09/30/2022</td>
            <td>Part II agreements: 2006 Haynes and Boone LLP Partners Retirement Plan (defined benefit) (frozen); no control. 2014 Haynes and Boone LLP Partners cash balance plan; no control. 1999 Haynes and Boone LLP 401K, managed by Charles Schwab. Part VII Haynes &amp; Boone 401K Charles Schwab (3 funds): Morley Stable Value O = $500,001–$1,000,000; Vanguard Inst. Index VINIX L = $50,001–$100,000; PIMCO Total Return PTTRX J = $15,000 or less. Walmart common K. Denver Fire Dept FCU cash O. Huntington Bank cash M. Wells Fargo cash J. Citi credit card J (paid monthly). Signature s/ Scott W. Everett.</td>
          </tr>
          <tr>
            <td>Annual 2022 (6 pages)</td>
            <td>05/12/2023</td>
            <td>CY 2022</td>
            <td>Packed PDF on this page.</td>
          </tr>
          <tr>
            <td>Annual 2023 (6 pages)</td>
            <td>08/12/2024</td>
            <td>CY 2023</td>
            <td>Packed PDF on this page.</td>
          </tr>
          <tr>
            <td>Annual 2024 (7 pages)</td>
            <td>08/13/2025</td>
            <td>CY 2024</td>
            <td>Part VI Liabilities, line 3: Goldman Sachs Mastercard — “Credit card (paid off every month)” — value code J. Packed one-page extract plus the full 7-page annual.</td>
          </tr>
          <tr>
            <td>Annual 2025 (3 pages)</td>
            <td>electronically signed Oct 12, 2026 / Aug 13, 2026</td>
            <td>CY 2025</td>
            <td>Part II: Haynes and Boone, LLP Partners cash balance plan; no control — “Rolled over into IRA in November 2025.” Citi credit card; TCU tuition $15,001–$50,000; Mastercard; Chase credit card. Investments include Walmart, Denver Fire Dept FCU, T. Rowe Price accounts, Huntington, Wells Fargo.</td>
          </tr>
        </tbody>
      </table>
    </div>
    ${docs([
      ["files/everett/jefs/2026-11-20_JEFS_Everett_Scott_W_Initial_2021.pdf", "JEFS Initial 2021 — Haynes and Boone retirement agreements", "PDF"],
      ["files/everett/jefs/2026-11-20_JEFS_Everett_Scott_W_Annual_2022.pdf", "JEFS Annual 2022", "PDF"],
      ["files/everett/jefs/2026-11-20_JEFS_Everett_Scott_W_Annual_2023.pdf", "JEFS Annual 2023", "PDF"],
      ["files/everett/jefs/2026-11-20_JEFS_Everett_Scott_W_Annual_2024.pdf", "JEFS Annual 2024", "PDF"],
      ["files/everett/jefs/2026-12-01_JEFS_2024_Goldman_Sachs_Mastercard.pdf", "JEFS 2024 p.3 — Goldman Sachs Mastercard — Part VI Liabilities", "PDF"],
      ["files/everett/jefs/2026-11-20_JEFS_Everett_Scott_W_Annual_2025.pdf", "JEFS Annual 2025 — Haynes Boone cash-balance rolled to IRA November 2025", "PDF"],
      ["files/everett/jefs/00_INVENTORY.txt", "JEFS inventory — five reports, source pub.jefs.uscourts.gov", "TXT"]
    ])}
  </section>

  <section id="the-pattern">
    <p class="fm-kills-kicker">THE PATTERN</p>
    <h2>Jernigan, Highland Capital. Stanford and Jones are not packed.</h2>
    <p>Chief Judge Jernigan’s recusal fight in the Highland Capital matter is a public docket: <em>In re Highland Capital Management, L.P.</em>, N.D. Tex. 3:23-cv-00726-S. The packed PDF is the recusal mandamus paper from CourtListener RECAP. District Judge Karen Gren Scholer sat on that civil case.</p>
    ${docs([["files/everett/pattern/Jernigan_Highland_Capital_Recusal_Mandamus_3-23-cv-00726.pdf", "Jernigan / Highland Capital recusal mandamus — 3:23-cv-00726-S", "PDF"]])}
    <p class="fm-missing">Stanford recusal request, Adv. 25-4034, is not on this disk and did not return a matching N.D. Tex. hit on CourtListener at build. Jones recusal precedent is not packed on this disk. Those two stay off this page until the PDF is in the folder.</p>
  </section>`;
}

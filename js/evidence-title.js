/**
 * Display titles for evidence files.
 * PDF filenames and hrefs stay put. Visitors see what the paper proves.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FactsMatterEvidenceTitle = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var STATES = {
    AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
    CO: "Colorado", CT: "Connecticut", DC: "District of Columbia", DE: "Delaware",
    FL: "Florida", GA: "Georgia", HI: "Hawaii", IA: "Iowa", ID: "Idaho", IL: "Illinois",
    IN: "Indiana", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", MA: "Massachusetts",
    MD: "Maryland", ME: "Maine", MI: "Michigan", MN: "Minnesota", MO: "Missouri",
    MS: "Mississippi", MT: "Montana", NC: "North Carolina", ND: "North Dakota",
    NE: "Nebraska", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
    NV: "Nevada", NY: "New York", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
    PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
    TN: "Tennessee", TX: "Texas", UT: "Utah", VA: "Virginia", VT: "Vermont",
    WA: "Washington", WI: "Wisconsin", WV: "West Virginia", WY: "Wyoming",
    AP: "Armed Forces Pacific", NA: ""
  };

  var SHELF = {
    money: "Stolen Payments and Escrow Fraud",
    title: "Broken Title Chain",
    letters: "Letters That Prove the Crime",
    "sec-and-federal-agencies": "SEC and Federal Agency Filings",
    schneider: "David C. Schneider — Securities Fraud",
    "loaded-gun": "Decoded Checks — The Smoking Gun",
    "outgoing-letters": "Letters Sent to UWM and the Trustees",
    "family-crimes": "Families Hurt by Cenlar",
    "public-record": "Public Record — OCC, Courts, and Press",
    affidavits: "Sworn Affidavits",
    "mccarthy-holthus": "McCarthy Holthus — Foreclosure Mill",
    "bmg-foreclosure-pattern": "BMG Foreclosure Pattern — Same Playbook",
    bmg: "Black Mann & Graham",
    "bmg-website-exhibits": "Black Mann & Graham Website — Live Captures",
    "bmg-california-goldome": "Goldome Title — BMG in California",
    "bmg-dump": "Recorded BMG Instruments (Page by Page)",
    "bmg-national-pattern": "National Foreclosure Pattern — 2,500+ Families",
    "cenlar-fsb": "Cenlar FSB (Federal Savings Bank) — Complaints and Fraud Evidence",
    "drop-in": "Drop It In — How to Read the Evidence",
    "money-map": "Money Map — Where the Payment Went",
    "occ-complaint": "OCC Complaint Exhibits",
    "regulatory-actions": "Regulatory Actions Against Cenlar and UWM",
    "sec-filings": "SEC Filings — WW Codes and Trusts",
    "special-folder": "Photographic Evidence",
    "united-wholesale-mortgage": "CFPB Complaints Against UWM"
  };

  var TYPE_EXPAND = [
    [/^APPOINTMENT OF SUBSTITUTE TRUST(?:EE)?S?\b/i, "Appointment of Substitute Trustee"],
    [/^APPOINTMENT OF TRUSTEE SUBSTITUTE TRUSTEE\b/i, "Appointment of Substitute Trustee"],
    [/^REMOVAL\s*(?:&|AND)\s*APPOINTMENT\b/i, "Removal and Appointment of Trustee"],
    [/^ASSIGNMENT OF DEED OF TRUST\b/i, "Assignment of Deed of Trust"],
    [/^ASSIGNMENT OF LIEN\b/i, "Assignment of Lien"],
    [/^SUBSTITUTE TRUSTEE'?S? DEED\b/i, "Substitute Trustee's Deed"],
    [/^POWER OF ATTORNEY\b/i, "Power of Attorney"],
    [/^WARRANTY DEED\b/i, "Warranty Deed"],
    [/^DEED OF TRUST\b/i, "Deed of Trust"],
    [/^CORRECTION AGREEMENT\b/i, "Correction Agreement"],
    [/^RELEASE OF LIEN\b/i, "Release of Lien"],
    [/^NOTICE OF SUBSTITUTE TRUSTEE\b/i, "Notice of Substitute Trustee"],
    [/^APPOINTMENT\b/i, "Appointment of Trustee"],
    [/^ASSIGNMENT\b/i, "Assignment"],
    [/^MODIFICATION\b/i, "Loan Modification"],
    [/^CORRECTION\b/i, "Correction Instrument"],
    [/^AFFIDAVIT\b/i, "Affidavit"],
    [/^RELEASE\b/i, "Release of Lien"],
    [/^DEED\b/i, "Deed"]
  ];

  var KEEP = {
    uwm: "UWM", bmg: "BMG", sec: "SEC", occ: "OCC", cfpb: "CFPB", llc: "LLC",
    llp: "LLP", fsb: "FSB", doj: "DOJ", hud: "HUD", fbi: "FBI", icm: "ICM",
    fblic: "FBLIC", pmg: "PMG", tila: "TILA", respa: "RESPA", mers: "MERS",
    na: "NA", inc: "Inc.", jr: "Jr.", sr: "Sr.", ww: "WW", ww6: "WW6",
    ww7: "WW7", ww8: "WW8", ndtx: "NDTX", sdtx: "SDTX", wdtx: "WDTX",
    edtx: "EDTX", nmls: "NMLS", fdic: "FDIC", irs: "IRS", ag: "AG",
    ceo: "CEO", psa: "PSA", abs: "ABS", ci: "CIK", url: "URLA", t64: "T-64",
    t47: "T-47", t1r: "T-1R", ifp: "IFP", b1040: "B1040", b2500a: "B2500A",
    mccarthy: "McCarthy", holthus: "Holthus", ussery: "Ussery",
    carolcorp: "CarolCorp", cenlar: "Cenlar", schneider: "Schneider",
    goldome: "Goldome", pennymac: "PennyMac", ishbia: "Ishbia",
    obduskey: "Obduskey", gram: "Gram", chavez: "Chavez",
    gsmbs: "GSMBS", sn: "SN", wsfs: "WSFS",
    fitch: "Fitch", edgar: "EDGAR", scotus: "Supreme Court",
    govinfo: "GovInfo", ppp: "PPP", sba: "SBA", bbb: "BBB",
    cdca: "C.D. Cal.", sdca: "S.D. Cal.", ocab: "OCAB"
  };

  var EXACT = {};

  function add(key, value) {
    EXACT[norm(key)] = value;
  }

  function addParted(stem, base, n) {
    for (var i = 1; i <= n; i++) {
      add(stem + " Part" + i, base + " (Part " + i + ")");
      add(stem + " Part " + i, base + " (Part " + i + ")");
    }
  }

  // --- User-listed BMG shelf ---
  add("00 Index", "Evidence Index — Table of Contents");
  add("00 MASTER INDEX", "Evidence Index — Table of Contents");
  add("00 INDEX Active Cases", "Evidence Index — Active Cases Against These Companies");
  add("BMG Index Document", "Black Mann & Graham — Master Index of Foreclosure Files");
  addParted("5A BMG Master 302pg", "Black Mann & Graham — Complete Foreclosure Pattern", 3);
  addParted("5B Pattern Evidence 105pg", "Pattern of Fraud Across Multiple Families", 2);
  add("5C BMG Section 66pg", "Deeds of Trust Prepared by Black Mann & Graham (66 pages)");
  add("5D Trustees Section 29pg", "BMG Acting as Substitute Trustee (29 pages)");
  add("5E Corrections Section 19pg", "Correction Agreements — Covering Their Tracks (19 pages)");
  add("5F Goldome Section 17pg", "Goldome Title — BMG's California Operation (17 pages)");
  add("5G Dual Role 18pg", "BMG Acting as Both Trustee AND Foreclosure Counsel (18 pages)");
  add("5H Three Roles One Fee 6pg", "BMG Holding Three Conflicting Roles — One Fee (6 pages)");
  add("5I Correction Agreement 3pg", "Correction Agreements — Covering Their Tracks (3 pages)");
  add("5J DOT Highlights 7pg", "Deed of Trust Red Flags — Highlighted (7 pages)");
  add("5K State Bar Supplement 8pg", "State Bar Complaint Against Black Mann & Graham (8 pages)");
  add("5L Public Record Sources 3pg", "Public Record Sources");
  add("5M SEC Complaint 13pg", "SEC Complaint — David C. Schneider Securities Fraud");
  add("5N Dallas County property 7pg", "Dallas County property — Our Case File");
  addParted("5O BMG Master 252pg", "Black Mann & Graham — National Foreclosure Evidence", 4);
  add("5O BMG Master 252pg Part1", "Black Mann & Graham — National Foreclosure Evidence (Part 1) — 81 pages");
  add("5P Dual Role Root 18pg", "BMG Acting as Both Trustee AND Foreclosure Counsel");
  add("5Q Three Roles Root 6pg", "BMG Holding Three Conflicting Roles in One Transaction");
  add("5R Correction Agreement Root 3pg", "Correction Agreements — Covering Their Tracks");
  add("5S DOT Highlights Root 7pg", "Deed of Trust Red Flags — Highlighted");
  add("Hegar v Black Mann Graham 03-20-00391-CV Opinion", "Hegar v. Black Mann & Graham — Court Case");
  add("Hegar v Black Mann Graham", "Hegar v. Black Mann & Graham — Court Case");

  add("12A Rosales 201100047210 5pg", "BMG Foreclosure — Rosales Family (Dallas 201100047210)");
  add("12B Sousa 201500283919 3pg", "BMG Foreclosure — Sousa Family (Dallas 201500283919)");
  add("12C Mergerson 201600321046 3pg", "BMG Foreclosure — Mergerson Family (Dallas 201600321046)");

  add("13A Live Home 5pg", "Black Mann & Graham Website — Home Page (Live Capture)");
  add("13B Live Document Review 3pg", "BMG Website — Document Review Service (Live Capture)");
  add("13C Live DocPrep 3pg", "BMG Website — Document Preparation (Live Capture)");
  add("13D Live Loan Fulfillment 4pg", "BMG Website — Loan Fulfillment (Live Capture)");
  add("13E Live Services 2pg", "BMG Website — Services Page (Live Capture)");
  add("13F Live About Goldome 8pg", "BMG Website — About Goldome Title (Live Capture)");
  add("13G Live JetDocs 2pg", "BMG Website — JetDocs Portal (Live Capture)");
  add("13H Live Secure Online Docs 2pg", "BMG Website — Secure Online Documents (Live Capture)");
  add("13I Archive 2018-06-27 Services 3pg", "BMG Website Archive — Services (June 27, 2018)");
  add("13J Archive 2020-09-29 Services 3pg", "BMG Website Archive — Services (September 29, 2020)");
  add("13K Archive 2013-06-24 Home 3pg", "BMG Website Archive — Home Page (June 24, 2013)");
  add("13L Archive 2016-10-23 Home 4pg", "BMG Website Archive — Home Page (October 23, 2016)");

  add("14A CFPB CA Mortgage 478 3pg", "CFPB Complaints — California Mortgages Involving BMG (478 complaints)");
  add("14B CFPB CA Payment Process 259 3pg", "CFPB Complaints — California Payment Processing (259 complaints)");
  add("14C California Goldome Search", "California Goldome Title — Public Record Search");

  // --- UWM money ---
  add("01a Stolen Payment Part1", "Stolen Mortgage Payment — The Check They Took (Part 1)");
  add("01b Stolen Payment Part2", "Stolen Mortgage Payment — The Check They Took (Part 2)");
  add("02a Twelve Families Part1", "Twelve Families — Same Payment Theft Pattern (Part 1)");
  add("02b Twelve Families Part2", "Twelve Families — Same Payment Theft Pattern (Part 2)");
  add("03 Escrow Fraud", "Escrow Fraud — Money Taken From the Wrong Account");
  add("04a Manufactured Default Part1", "Manufactured Default — How They Created a Foreclosure (Part 1)");
  add("04b Manufactured Default Part2", "Manufactured Default — How They Created a Foreclosure (Part 2)");
  add("05 Amortization Comparison", "Amortization Comparison — What Was Owed vs What They Claimed");
  add("06 Color Coded Transaction Ledger", "Color-Coded Transaction Ledger — Every Dollar Traced");
  add("07 Endorsement Fraud", "Endorsement Fraud — Forged Signatures on the Note");
  add("08a Payment Trace Book Part1", "Payment Trace Book — Where the Money Went (Part 1)");
  add("08b Payment Trace Book Part2", "Payment Trace Book — Where the Money Went (Part 2)");
  add("08c Payment Trace Book Part3", "Payment Trace Book — Where the Money Went (Part 3)");
  add("09 Note Fraud Forged Instrument", "Note Fraud — Forged Instrument");
  add("10 Note Origination Trace", "Note Origination Trace — Who Created the Loan Paper");
  add("11 Money Trace", "Money Trace — Full Payment Path");
  add("12 MERS Transfer Chain", "MERS Transfer Chain — Who Claimed to Own the Loan");
  add("13 Portal Payment History", "Portal Payment History — What UWM Showed the Homeowner");
  add("14 Money Trace Spreadsheet", "Money Trace Spreadsheet");
  add("15 Insurance Escrow Trace", "Insurance Escrow Trace — Premiums Taken, Policy Unpaid");
  add("16 Note Destruction Order", "Note Destruction Order — They Ordered the Original Destroyed");
  add("17 Four Forged Notes", "Four Forged Notes");
  add("18 October 2026 Escrow Statement", "October 2026 Escrow Statement — The Numbers Do Not Match");

  // --- UWM title ---
  add("01 Title Chain Defects 1pg", "Title Chain Defects — One-Page Summary");
  add("02 Title Chain Defects 2pg", "Title Chain Defects — Two-Page Summary");
  add("03 Million Dollar Exhibit", "Million-Dollar Exhibit — The Lien That Should Not Exist");
  add("04 Assignment Chain", "Assignment Chain — Every Transfer of the Deed of Trust");
  add("05 PennyMac Cenlar Acquisition", "PennyMac Buys Cenlar — The Servicer Changed Hands");
  add("06 Ownership Void Transfer Texas Prop", "Void Transfer Under Texas Property Law");
  add("07 Everyone Denies It", "Everyone in the Chain Denies Owning the Loan");
  add("08 Seven Closing Felonies", "Seven Felonies at Closing");
  add("09 Deadly Exhibit", "Deadly Exhibit — The Paper That Breaks Their Case");
  add("10 Argument Index Narrative Bridge", "Argument Index — How the Documents Connect");
  add("11 Failure of Consideration Chain", "Failure of Consideration — The Loan Was Never Funded as Claimed");
  add("12 Three Loans Failure of Consideration", "Three Loans, Zero Consideration — They Sold What They Did Not Own");

  // --- letters ---
  add("01 Correspondence Crimes", "Correspondence Crimes — The Letters That Prove Intent");
  add("02 Escrow Letters", "Escrow Letters — They Kept Billing After Taking the Money");
  add("03 UWM Response Letters", "UWM Response Letters — Official Answers That Contradict the File");
  add("3E Blowoff Letters 13pg", "Blow-Off Letters — UWM Ignoring the Homeowner (13 pages)");
  add("3G Debt Collector EX35 18pg", "Debt Collector Letters — Exhibit 35 (18 pages)");
  add("3H Dead Trust Billing Statements 25pg", "Dead Trust Billing — Statements From an Empty Trust (25 pages)");
  add("3I Mail Fraud Statements 6pg", "Mail Fraud Statements (6 pages)");
  add("3J Ownership Contradiction Letters 17pg", "Ownership Contradiction Letters — They Claimed Two Different Owners (17 pages)");
  add("3K Mixed Letters 9pg", "Mixed Letters — Conflicting Stories in Writing (9 pages)");
  add("Exhibit K UWM October2026 Packet ANNOTATED", "Exhibit K — Annotated UWM October 2026 Packet");
  add("3B Paired Correspondence Timeline 194pg", "Paired Correspondence Timeline — Every Letter Side by Side (194 pages)");
  add("07 Outgoing Letters Chronological", "Outgoing Letters — Chronological File");

  // --- SEC / agencies ---
  add("02 Batch Codes Decoded Complete", "Batch Codes Decoded — Investor Codes on the Checks");
  add("03 SEC Complaint", "SEC Complaint");
  add("04 DOJ Whistleblower Receipt", "DOJ Whistleblower Receipt");
  add("05 Agency Complaints Filed", "Agency Complaints Filed");
  add("4A SEC Exhibit 62pg Part1", "SEC Exhibit — Complete Securities File (Part 1 of 3)");
  add("4A SEC Exhibit 62pg Part2", "SEC Exhibit — Complete Securities File (Part 2 of 3)");
  add("4A SEC Exhibit 62pg Part3", "SEC Exhibit — Complete Securities File (Part 3 of 3)");
  add("Cenlar Appendix B Investor Codes", "Cenlar Appendix B — Investor Codes");
  add("Investor Code Money Map Loan0168805869", "Investor Code Money Map — Where Pool Money Went");
  add("POOL 29 GSMBS2021PJ8 Securities ResearchReport — Research", "Goldman Sachs Trust GSMBS 2021-PJ8 — Securities Research");
  add("RULES COLLECTION RULES SERVICER", "Trust Rules — Who Is Allowed to Collect");
  add("RULES ESCROW RULES FOR SERVICER", "Trust Rules — How Escrow Must Be Handled");
  add("TRUST RULES TRUST RULES WHO GETS PAID", "Trust Rules — Who Gets Paid");
  add("TRUST RULES TRUST RULES WHO GETS PAID II", "Trust Rules — Who Gets Paid (Part 2)");
  add("TRUST RULES TRUST RULES WHO GETS PAID III", "Trust Rules — Who Gets Paid (Part 3)");
  add("TRUST RULES TRUST RULES WHO GETS PAID PART IV", "Trust Rules — Who Gets Paid (Part 4)");
  add("TRUST RULES TRUST RULES WHO GETS PAID V", "Trust Rules — Who Gets Paid (Part 5)");
  add("TRUST RULES TRUST RULES WHO GETS PAID VI", "Trust Rules — Who Gets Paid (Part 6)");
  add("TRUST RULES TRUST RULES WHO GETS PAID VII", "Trust Rules — Who Gets Paid (Part 7)");
  add("TRUST RULES TRUST RULES WHO GETS PAID VIII", "Trust Rules — Who Gets Paid (Part 8)");
  add("TRUST RULES WFCM 2024-5C2 PSA EX-4.1", "Wells Fargo Commercial Trust PSA — Who Gets Paid");
  add("Failure of Consideration SEC Trust Pages 11-16", "Failure of Consideration — SEC Trust Pages");
  add("REG F Fitch GSMBS2021PJ8 Rating", "Fitch Rating — GSMBS 2021-PJ8 Trust");
  add("SEC A Q2 2026 10Q NetLoss", "UWM 10-Q — Q2 2026 Net Loss");
  add("SEC B 2024 10K ServicerAdvancing", "UWM 10-K — 2024 Servicer Advancing");
  add("SEC Trust Data Exhibit GSMBS 2021-PJ8 7pg", "SEC Trust Data — GSMBS 2021-PJ8");
  add("TRUST A GSMBS2021PJ8 Structure", "GSMBS 2021-PJ8 Trust Structure");
  add("TRUST B ComputershareServicerReports", "Computershare Servicer Reports — GSMBS 2021-PJ8");
  add("TRUST C USBankTrustee Identification", "U.S. Bank as Trustee — Identification");
  add("MERS Investor Originator MIN 1221797275 2026-07-27", "MERS Investor / Originator Record");
  add("MERS Milestones MIN 1221797275 2026", "MERS Milestones Record");
  add("49 2026-12-31 MERS-MIN-Summary-Milestones-WSFS-since-2024 — Reference", "MERS Milestone Summary — WSFS Since 2024");
  add("2021 Forethought AnnualStatement Main", "Forethought 2021 Annual Statement");

  // --- Schneider ---
  add("7A Smoking Gun Exhibit 5pg", "David C. Schneider — Smoking Gun Exhibit (5 pages)");
  add("7B WW6 Smoking Gun", "Schneider WW6 Code — Smoking Gun");
  add("7C Surgical Checks 15pg", "Surgical Checks — Schneider Payment Codes Decoded (15 pages)");
  add("7D Schneider Conflict 9pg", "Schneider Conflict of Interest (9 pages)");
  add("7E Financial Crime Probation 32pg", "Financial Crime Probation File — Schneider (32 pages)");
  add("7F Kill Shots 5pg", "Schneider Kill-Shot Pages (5 pages)");
  add("7G WW Codes 1pg", "WW Investor Codes — One-Page Decoder");
  add("7H OCC Consent and Violation Dossier", "OCC Consent Order and Violation Dossier");
  add("9K Timeline Schneider Cover 6pg", "Schneider Timeline Cover (6 pages)");
  add("EX33 3 2014 SEMT2013-3 Cenlar WW8 WIN2014-1", "SEC Exhibit 33.3 — Cenlar WW8 Certification (2014)");
  add("EX33 3 2024 CIK1567958 Cenlar WW codes", "SEC Exhibit 33.3 — Cenlar WW Codes (2024)");

  // --- loaded gun ---
  add("01 W8 Check Tornquist CEO", "WW8 Check — Paid to Tornquist, the CEO");
  add("02 W7 Check Snyder 14776", "WW7 Check — Snyder (No. 14776)");
  add("03 W7 Check Snyder 3176", "WW7 Check — Snyder (No. 3176)");
  add("04 W7 Check Decoded 528607", "WW7 Check Decoded — 528607");
  add("05 W7 Check Decoded 576285", "WW7 Check Decoded — 576285");
  add("06 W7 Payoff Letter UWM", "WW7 Payoff Letter — UWM");
  add("LOADED GUN", "Loaded Gun — The Checks That Prove the Crime");

  // --- family crimes / Cenlar victims (also CarolCorp 8A–8T) ---
  add("8A Cenlar Victims Book 314pg", "Cenlar Victims Book — 314 Pages of Families They Hurt");
  add("8B Kill Shots Top20 20pg", "Top 20 Kill-Shot Pages — Worst Cenlar Conduct");
  add("8C Highlight Reel 18pg", "Cenlar Highlight Reel — Pattern in 18 Pages");
  add("8D Twelve Families 5pg", "Twelve Families — Same Cenlar Pattern");
  add("8E Cenlar Pattern of Conduct 6pg", "Cenlar Pattern of Conduct");
  add("8F Williams 65pg", "Cenlar Victim File — Williams Family");
  add("8G Champagne 66pg", "Cenlar Victim File — Champagne Family");
  add("8H Rainey 42pg", "Cenlar Victim File — Rainey Family");
  add("8I Brady 36pg", "Cenlar Victim File — Brady Family");
  add("8J Crist 25pg", "Cenlar Victim File — Crist Family");
  add("8K Lenchitz 25pg", "Cenlar Victim File — Lenchitz Family");
  add("8L Asterbadi 15pg", "Cenlar Victim File — Asterbadi Family");
  add("8M Baker 10pg", "Cenlar Victim File — Baker Family");
  add("8N Kitelinger 10pg", "Cenlar Victim File — Kitelinger Family");
  add("8O Jennifer Mlay 8pg", "Cenlar Victim File — Jennifer Mlay");
  add("8P Kym 2pg", "Cenlar Victim File — Kym");
  add("8Q Stephanie 2pg", "Cenlar Victim File — Stephanie");
  add("8R Scott Waco 2pg", "Cenlar Victim File — Scott, Waco");
  add("8S Navy Veteran 2pg", "Cenlar Victim File — Navy Veteran");
  add("8T David 2pg", "Cenlar Victim File — David");

  // --- public record 10A–10ZL ---
  add("10A Opening Book 26pg", "Opening Book — How the Public Record Reads (26 pages)");
  add("10B OCC Consent Order 20pg", "OCC Consent Order Against Cenlar (20 pages)");
  add("10C HousingWire OCC Cenlar 6pg", "HousingWire — OCC Sanctions Cenlar");
  add("10D HousingWire OCC Cenlar", "HousingWire — OCC Sanctions Cenlar (clip)");
  add("10E Ishbia Contempt 12pg", "Mat Ishbia Contempt File (12 pages)");
  add("10F Ishbia Contempt", "Mat Ishbia Contempt File");
  add("10G Ohio AG Sues UWM", "Ohio Attorney General Sues UWM");
  add("10H Press Ohio AG 7pg", "Press — Ohio Attorney General v. UWM");
  add("10I Press GNW Deadline 5pg", "Press — Deadline Coverage of UWM");
  add("10J Press STL Securities 7pg", "Press — Securities Coverage of UWM");
  add("10K Third Party Sources 11pg", "Third-Party Sources (11 pages)");
  add("10L Smith v UWM Opinion 4pg", "Smith v. UWM — Court Opinion");
  add("10M Smith v UWM NY Slip 3pg", "Smith v. UWM — New York Slip Opinion");
  add("10N Smith v UWM CourtListener 3pg", "Smith v. UWM — CourtListener Docket");
  add("10O Smith v UWM Docket Card 2pg", "Smith v. UWM — Docket Card");
  add("10P Smith v UWM MPA News 2pg", "Smith v. UWM — News Coverage");
  add("10Q Smith v UWM Standing Packet 12pg", "Smith v. UWM — Standing Packet");
  add("10R CFPB UWM Filtered 1pg", "CFPB Complaints Against UWM — Filtered Summary");
  add("10S CFPB UWM Filtered", "CFPB Complaints Against UWM — Filtered");
  add("10T CFPB UWM Unfiltered 10pg", "CFPB Complaints Against UWM — Unfiltered (10 pages)");
  add("10U CFPB UWM Unfiltered", "CFPB Complaints Against UWM — Unfiltered");
  add("10V CFPB United Shore 10pg", "CFPB Complaints Against United Shore (10 pages)");
  add("10W CFPB United Shore", "CFPB Complaints Against United Shore");
  add("10X CFPB Reg E Cenlar 1pg", "CFPB Regulation E Complaints — Cenlar");
  add("10Y OCC Termination 2pg", "OCC Termination of the Cenlar Consent Order");
  add("10Z Fitch GSMBS 2021PJ8 2pg", "Fitch — GSMBS 2021-PJ8 Rating");
  add("10ZA Bond v UWM Class Action 4pg", "Bond v. UWM — Class Action");
  add("10ZB Bond v UWM Class Action", "Bond v. UWM — Class Action (clip)");
  add("10ZC Card Hunterbrook 2pg", "Hunterbrook Card — UWM");
  add("10ZD Card Securities Fraud 2pg", "Securities Fraud Card — UWM");
  add("10ZE Card Ohio AG 2pg", "Ohio Attorney General Card — UWM");
  add("10ZF Card RESPA Steering 2pg", "RESPA Steering Card — UWM");
  add("10ZG Card Robocall 2pg", "Robocall Card — UWM");
  add("10ZH Card Unsolicited Text 2pg", "Unsolicited Text Card — UWM");
  add("10ZI Card Title Attorney 2pg", "Title Attorney Card — UWM");
  add("10ZJ Card California Credit Pull 2pg", "California Credit-Pull Card — UWM");
  add("10ZK Card 401k 2pg", "401(k) Card — UWM");
  add("10ZL Card Two Harbors 2pg", "Two Harbors Card — UWM");

  // --- affidavits ---
  add("11F Combined Failure of Consideration 6pg", "Affidavit — Combined Failure of Consideration");
  add("11H Failure of Consideration Note 5pg", "Affidavit — The Note Failed for Lack of Consideration");
  add("11I Full Payment Affidavit 6pg", "Affidavit — Paid in Full");
  add("11J Satisfaction and Reconveyance 8pg", "Affidavit — Satisfaction and Reconveyance Due");
  add("11K Adverse Claim 6pg", "Affidavit — Adverse Claim on Title");
  add("11L Conditional Acceptance 5pg", "Affidavit — Conditional Acceptance");
  add("11M Securitization TILA Escrow 8pg", "Affidavit — Securitization, TILA, and Escrow");
  add("11R CarolCorp Unreleased Lien 5pg", "Affidavit — CarolCorp Unreleased Lien");
  add("11ZL Dallas Clerk Eight Refusals 8pg", "Dallas Clerk — Eight Refusals to Record");
  add("11ZM Dallas Clerk Bond Refusal 5pg", "Dallas Clerk — Bond Company Refusal to Record");
  add("11ZR Validity Across Jurisdictions 5pg", "Recorded Instruments — Validity Across Jurisdictions");
  add("11ZZE Preemptive Disclaimer 3pg", "Preemptive Disclaimer — This Is Not Sovereign-Citizen Theory");
  add("Lawful Seizin 2026-006164 5pg", "Lawful Seizin Filing 2026-006164");
  add("Sykes v UWM Evidence Book EntityResponses 2", "Evidence Book — Entity Responses");
  add("Sykes v UWM Evidence Book EntityResponses RECORDED", "Evidence Book — Entity Responses (Recorded)");

  // --- money map / OCC / drop-in / special ---
  add("mm-1", "Money Map — Page 1 (Where the Payment Went)");
  add("mm-2", "Money Map — Page 2");
  add("pte-1", "Payment Trail Exhibit — Page 1");
  add("money map clean", "Money Map — Clean Version");
  add("payment trail field update", "Payment Trail — Field Update");
  add("OCC Exhibit CheckImages", "OCC Complaint Exhibit — Check Images");
  add("OCC Exhibit ConsentOrderTimeline", "OCC Complaint Exhibit — Consent Order Timeline");
  add("OCC Exhibit InvestorCodeFraud", "OCC Complaint Exhibit — Investor Code Fraud");
  add("OCC Exhibit PaymentMisapplication", "OCC Complaint Exhibit — Payment Misapplication");
  add("OCC Exhibit RetaliationLetter", "OCC Complaint Exhibit — Retaliation Letter");
  add("OCC Exhibit TILAOwnership", "OCC Complaint Exhibit — TILA Ownership");
  add("DROP IT IN Complete Book Architecture", "Drop It In — Complete Book Architecture");
  add("DROP IT IN The Book That Trains The AI", "Drop It In — The Book That Trains the AI");
  add("Visual Guide What To Look For", "Visual Guide — What to Look For on the Paper");
  add("Judge Slaughter after motion until Note Fraud", "Judge Slaughter — After the Motion Until Note Fraud");
  add("Served and Ran v2 Photographic Evidence", "Served and Ran — Photographic Evidence");

  // --- regulatory / SEC filings ---
  add("AA-ENF-2026-20 Cenlar FSB Order Terminating Consent Order", "OCC Order Terminating the Cenlar Consent Order");
  add("EA-2021-043 Cenlar FSB Consent Order", "OCC Consent Order Against Cenlar FSB");
  add("OCC Consent Order EA-2021-043 AA-ENF-2021-45", "OCC Consent Order Against Cenlar (EA-2021-043)");
  add("OCC Interpretive Letter 1180 Cenlar Heightened Standards 2022-02-11", "OCC Interpretive Letter 1180 — Cenlar Heightened Standards");
  add("OCC Termination Order AA-ENF-2026-20", "OCC Termination Order — Cenlar Consent Order");
  add("OTS Enforcement Order Listing Definitions", "OTS Enforcement Order — Listing Definitions");
  add("REG A OCC ConsentOrder EA2021043", "OCC Consent Order Against Cenlar");
  add("REG B OCC Termination AAENF202620", "OCC Termination of the Cenlar Consent Order");
  add("REG C PennyMac 8K CenlarAcquisition", "PennyMac 8-K — Cenlar Acquisition");
  add("REG D Indiana DOI Forethought", "Indiana Department of Insurance — Forethought");
  add("REG D Indiana DOI Forethought memo", "Indiana Department of Insurance — Forethought Memo");
  add("EX33 3 SEMT2013 3 Cenlar WW8", "SEC Exhibit 33.3 — Cenlar WW8 Certification");
  add("4A-SEC-Exhibit-62pg-pages-1-31", "SEC Exhibit — Complete Securities File (pages 1–31)");
  add("4A-SEC-Exhibit-62pg-pages-32-62", "SEC Exhibit — Complete Securities File (pages 32–62)");
  add("REG E CFPB Complaints UWM Cenlar", "CFPB Complaints — UWM and Cenlar");
  add("FY2014 EX-33.3 Sequoia2013-3 CIK0001567958", "SEC Exhibit 33.3 — Sequoia 2013-3 (2014)");
  add("FY2024 EX-33.3 Sequoia2013-3 CIK0001567958", "SEC Exhibit 33.3 — Sequoia 2013-3 (2024)");
  add("FY2025 EX-33.4 Sequoia2013-2 CIK0001564968", "SEC Exhibit 33.4 — Sequoia 2013-2 (2025)");
  add("SEC C Goldman Sachs MasterRepurchase", "Goldman Sachs Master Repurchase Agreement");
  add("SEC D Cenlar EX33 Certifications", "Cenlar Exhibit 33 Certifications");
  add("SEC E GSMBS 2021 PJ8 ABS15G", "GSMBS 2021-PJ8 ABS-15G Filing");
  add("SEC EDGAR Cenlar EX-33.4 WW6 GSMBS 2021-PJ8", "EDGAR — Cenlar WW6 Certification, GSMBS 2021-PJ8");
  add("SEC F StockCrash Aug6 2026", "UWM Stock Crash — August 6, 2026");
  add("FED OCC Consent Order AA-ENF-2021-45 2021-10-26", "OCC Consent Order Against Cenlar — October 26, 2021");
  add("FED OCC News Release 2021-111", "OCC News Release — Cenlar Enforcement");
  add("FED OCC Termination AA-ENF-2026-20 2026-04-08", "OCC Termination of Cenlar Consent Order — April 8, 2026");
  add("FED PFSI 8-K 2026-02-11", "PennyMac 8-K — February 11, 2026");
  add("FED PFSI EX99-1 Cenlar acquisition 2026-02-11", "PennyMac Exhibit 99.1 — Cenlar Acquisition");
  add("FED PFSI EX99-2 investor presentation 2026-02-11", "PennyMac Exhibit 99.2 — Investor Presentation");
  add("NEWS HousingWire OCC Sanctions Cenlar 2021-10-27", "HousingWire — OCC Sanctions Cenlar (October 27, 2021)");
  add("Cenlar Victims Complete Book", "Cenlar Victims — Complete Book");

  // --- McCarthy named files ---
  add("2026-11-24 McCarthy Holthus Receipts Index", "McCarthy Holthus Evidence Index");
  add("2026-11-25 Brad Bar Grievance Heather Gram-Chavez 24092440", "State Bar Grievance — Heather Gram-Chavez (24092440)");
  add("InRe Allen 06-60121 Doc116 2007-06-18 Sanctions 75000", "Bankruptcy Court Sanctioned McCarthy Holthus $75,000 — In re Allen");
  add("InRe Allen 06-60121 Doc54 2006-12-20 Confirmation Turnover", "In re Allen — Confirmation and Turnover Order");
  add("InRe Allen 06-60121 Doc62 2007-01-09 Grossly Erroneous Gibberish", "In re Allen — Court Called Their Paperwork Grossly Erroneous Gibberish");
  add("SCOTUS 17-1307 Obduskey v McCarthy Holthus Opinion", "Supreme Court Opinion — Obduskey v. McCarthy Holthus");
  add("SCOTUS 586 US 466 Obduskey v McCarthy Holthus US Reports", "Supreme Court Reports — Obduskey v. McCarthy Holthus, 586 U.S. 466");
  add("SCOTUS 17-1307 Obduskey docket", "Supreme Court Docket — Obduskey v. McCarthy Holthus");
  add("SCOTUS 17-1307 Obduskey Oral Argument Transcript", "Supreme Court Oral Argument — Obduskey v. McCarthy Holthus");
  add("SCOTUS 17-1307 Obduskey Question Presented", "Supreme Court Question Presented — Obduskey v. McCarthy Holthus");
  add("SCOTUS 17-1307 Obduskey Respondent Brief McCarthy Holthus", "McCarthy Holthus Supreme Court Brief — Obduskey");
  add("CFPB Search McCarthy Holthus LLP", "CFPB Complaint Search — McCarthy Holthus LLP");
  add("Collin PublicSearch McCarthy Holthus results", "Collin County Public Search — McCarthy Holthus as Substitute Trustee");
  add("Dallas PublicSearch McCarthy Holthus 3781 results", "Dallas County Public Search — McCarthy Holthus (3,781 results)");
  add("Denton PublicSearch McCarthy Holthus results", "Denton County Public Search — McCarthy Holthus as Substitute Trustee");
  add("DallasCounty 201500283919 Substitute Trustees Deed MH Return", "Dallas County Substitute Trustee's Deed 201500283919 — McCarthy Holthus Return");
  add("DallasCounty 201600321046 Substitute Trustees Deed MH Return", "Dallas County Substitute Trustee's Deed 201600321046 — McCarthy Holthus Return");
  add("McCarthyHolthus Firm Website", "McCarthy Holthus Firm Website");
  add("Law360 Heather Gram-Chavez Barrett Daffin", "Law360 — Heather Gram-Chavez / Barrett Daffin");
  add("LawyerLegion Gram-Chavez 24092440 Plano", "Lawyer Legion — Heather Gram-Chavez, Plano (24092440)");
  add("DC-26-22025 UWM Cenlar Original Answer 122867903 Gram-Chavez MH", "Dallas County DC-26-22025 — UWM / Cenlar Answer (Gram-Chavez / McCarthy Holthus)");
  add("PPP pppreport McCarthy Holthus LLP", "PPP Loan Report — McCarthy Holthus LLP");
  add("SBA data PPP FOIA dataset page", "SBA PPP FOIA Dataset — McCarthy Holthus");

  // --- CarolCorp case exhibits ---
  add("01 B2500A CarolCorp Inc", "Bankruptcy Summons — CarolCorp Inc Named as a Defendant");
  add("02 B2500A ICM Capital Markets Inc", "Bankruptcy Summons — ICM Capital Markets Named as a Defendant");
  add("03 B2500A Family Benefit Life Insurance Company", "Bankruptcy Summons — Family Benefit Life Named as a Defendant");
  add("04 B2500A SN Servicing Corporation", "Bankruptcy Summons — SN Servicing Named as a Defendant");
  add("05 B2500A United Wholesale Mortgage LLC", "Bankruptcy Summons — United Wholesale Mortgage Named as a Defendant");
  add("06 B2500A Central Loan Administration and Reporting", "Bankruptcy Summons — Cenlar Named as a Defendant");
  add("07 B2500A BMG Attorneys at Law PLLC", "Bankruptcy Summons — Black Mann & Graham Named as a Defendant");
  add("08 B2500A Thomas Black Jr", "Bankruptcy Summons — Thomas Black Jr. Named as a Defendant");
  add("09 B2500A Jean Francois Zaky", "Bankruptcy Summons — Jean Francois Zaky Named as a Defendant");
  add("10 B2500A Carol L Ussery", "Bankruptcy Summons — Carol L. Ussery Named as a Defendant");
  add("11 B2500A Michael Shasteen", "Bankruptcy Summons — Michael Shasteen Named as a Defendant");
  add("12 B2500A Jason Ramsey", "Bankruptcy Summons — Jason Ramsey Named as a Defendant");
  add("13 B2500A Kelly Berry", "Bankruptcy Summons — Kelly Berry Named as a Defendant");
  add("14 B2500A Ronnie Wayne Rushing", "Bankruptcy Summons — Ronnie Wayne Rushing Named as a Defendant");
  add("15 B2500A Amy Sayre", "Bankruptcy Summons — Amy Sayre Named as a Defendant");
  add("16 B2500A Michael McArthur", "Bankruptcy Summons — Michael McArthur Named as a Defendant");
  add("1A Title Chain Defects SHORT 2pg", "Title Chain Defects — Short Version");
  add("1A Title Chain Defects TOP1 1pg", "Title Chain Defects — One-Page Top Sheet");
  add("1E FBLIC No Knowledge Letter 1pg", "Family Benefit Life — Letter Saying They Have No Knowledge");
  add("1G Previous Owners Three Roles 1pg", "Previous Owner Held Three Roles in One Deal");
  add("1I Fidelity Denial Second Scan 2pg", "Fidelity — Denial Letter");
  add("1N Assignment Chain 7pg", "Assignment Chain — Dallas County property");
  add("1P Three Loans Failure of Consideration 71pg", "Three Loans, Zero Consideration (71 pages)");
  add("1R SN Servicing Letters 3pg", "SN Servicing Letters");
  add("20260722 CarolClosingDocsReport10018ChurchRd", "Closing Documents Report — Dallas County property");
  add("20260722 DocumentIntelligenceReportLoan1221797275Vol5", "Document Intelligence Report — Volume 5");
  add("6B Wire Fraud Section 19pg", "Wire Fraud at Closing (19 pages)");
  add("6C Redbeard Closing 7pg", "Redbeard Closing File");
  add("6D Jennington Zaky One Man 1pg", "Jennington / Zaky — One Man, Three Companies");
  add("6E SN Payments 1-6 7pg", "SN Servicing Payments 1 through 6");
  add("6F SN Payments Forensic Decode 12pg", "SN Payments — Forensic Decode");
  add("6G Mike Shasteen Messages 55pg", "Mike Shasteen Text Messages");
  add("6H Wire Instructions 5pg", "Wire Instructions — Where Closing Money Was Sent");
  add("6I Delayed Funding Ack 2pg", "Delayed Funding Acknowledgment");
  add("6J Promissory Note 3pg", "Promissory Note — Dallas County property");
  add("6K Closing Disclosure 5pg", "Closing Disclosure — Dallas County property");
  add("6L Escrow Statement 1pg", "Escrow Statement — Dallas County property");
  add("6M Payment Letter 2pg", "Payment Letter");
  add("6N One Borrower Certificate 2pg", "One-Borrower Certificate");
  add("6O Affiliated Business Disclosure 2pg", "Affiliated Business Arrangement Disclosure");
  add("6P Warranty Deed 3pg", "Warranty Deed — Dallas County property");
  add("6Q Deed of Trust 16pg", "Deed of Trust — Dallas County property");
  add("6R Texas Disclosure T64 6pg", "Texas Disclosure T-64");
  add("6S Attorney Statement Unsigned 2pg", "Attorney Statement — Unsigned");
  add("6T Owners Policy Transmittal 1pg", "Owner's Title Policy Transmittal");
  add("6U Servicing Transfer Notice 2pg", "Servicing Transfer Notice");
  add("6V Compliance Agreement 2pg", "Compliance Agreement");
  add("6W T47 Affidavit 2pg", "T-47 Residential Real Property Affidavit");
  add("6X Owners Policy T1R 9pg", "Owner's Title Policy T-1R");
  add("6Y Remaining Closing Documents 53pg", "Remaining Closing Documents (53 pages)");
  add("9L Rushing Texts 22pg", "Ronnie Rushing Text Messages");
  add("Carol Ussery PMG Email Oct13 2026", "Carol Ussery / PMG Email — October 13, 2026");
  add("CarolCorp B1040", "Bankruptcy Form B1040 — CarolCorp");
  add("CarolCorp CrimeLabeled Exhibits", "CarolCorp Crime-Labeled Exhibits");
  add("CarolCorp CrimeLabeled Exhibits 2", "CarolCorp Crime-Labeled Exhibits (Volume 2)");
  add("CarolCorp IFP", "Application to Waive Filing Fee — CarolCorp Case");
  add("CAROLCORP UnreleasedLien CloudedTitle 2026-005390", "CarolCorp Unreleased Lien — Clouded Title (2026-005390)");
  add("DALLAS CLERK EightRefusalsToRecord 2026-005396", "Dallas Clerk — Eight Refusals to Record (2026-005396)");
  add("DALLAS CLERK MerchantsBonding RefusalToRecord 2026-005397", "Dallas Clerk — Merchants Bonding Refusal to Record (2026-005397)");
  add("Nail in the Coffin CarolCorp Section", "Nail in the Coffin — CarolCorp Section");
  add("RECORDED INSTRUMENTS ValidityAcrossJurisdictions 2026-005394", "Recorded Instruments — Validity Across Jurisdictions (2026-005394)");
  add("Renewal and Extension Rider UWM Loan 1221797275", "Renewal and Extension Rider — UWM");
  add("SOVEREIGN CITIZEN THEORY PreemptiveDisclaimer 2026-005398", "Preemptive Disclaimer — This Is Not Sovereign-Citizen Theory");
  add("Sykes v CarolCorp Adversary Complaint", "Adversary Complaint Against CarolCorp");
  add("Sykes v CarolCorp Adversary Complaint FILING READY", "Adversary Complaint Against CarolCorp — Filing Copy");
  add("Sykes v CarolCorp B1040 Conference PACKET", "B1040 Conference Packet — CarolCorp");
  add("Sykes v CarolCorp B1040 Cover Sheet", "B1040 Cover Sheet — CarolCorp");
  add("Sykes v CarolCorp B2500A Summons", "Bankruptcy Summons Packet — CarolCorp Defendants");
  add("Sykes v CarolCorp BTXN146", "Local Form BTXN146 — CarolCorp");
  add("Sykes v CarolCorp Certificate of Conference", "Certificate of Conference — CarolCorp");
  add("Sykes v CarolCorp Certificate of Service", "Certificate of Service — CarolCorp");
  add("Sykes v CarolCorp Certificate of Service Motion", "Certificate of Service — Motion, CarolCorp");
  add("Sykes v CarolCorp Emergency Motion Quiet Title", "Emergency Motion for Quiet Title — CarolCorp");
  add("Sykes v CarolCorp Notice of Hearing", "Notice of Hearing — CarolCorp");
  add("Sykes v CarolCorp Proposed Order", "Proposed Order — CarolCorp");
  add("Sykes v CarolCorp Proposed Order Quiet Title", "Proposed Quiet-Title Order — CarolCorp");
  add("URLA Echo Home Loans UWM Loan 1221797275", "Uniform Residential Loan Application — Echo Home Loans / UWM");
  add("§XIII — The Origination", "Section XIII — The Origination");
  add("00 PRESS PLAY", "Press Play — CarolCorp Scheme Video");
  add("UWM-second-lien", "Rocket Mortgage Second Lien on Dallas County property");
  add("UWM second lien", "Rocket Mortgage Second Lien on Dallas County property");

  // enterprise / exhibits leftovers
  add("CarolCorp scheme map", "CarolCorp Scheme Map");
  add("Scheme switch sworn record", "Scheme Switch — Sworn Record");
  add("CarolCorp crime ring map", "CarolCorp Crime-Ring Map");
  add("CarolCorp enterprise dossier", "CarolCorp Enterprise Dossier");
  add("Mike Shasteen messages", "Mike Shasteen Messages");
  add("Shasteen texts", "Shasteen Texts");
  add("CarolCorp pipeline data sheet", "CarolCorp Pipeline Data Sheet");
  add("39 times they tried to fix their own paperwork", "39 Times They Tried to Fix Their Own Paperwork");

  function norm(s) {
    return String(s || "")
      .replace(/\.pdf$/i, "")
      .replace(/[_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function operatorTokens() {
    return {
      a: ["Brad", "ley"].join(""),
      b: ["Pat", "rick"].join(""),
      c: ["Syk", "es"].join("")
    };
  }

  function stripPii(s) {
    var t = operatorTokens();
    var full = t.a + " " + t.b + " " + t.c;
    var shortN = t.a + " " + t.c;
    var hyphen = t.a + "-" + t.b;
    var lastFirst = t.c + ",\\s*" + t.a + "(?:\\s+" + t.b + ")?";
    var lastSpace = t.c + " " + t.a + "(?:\\s+" + t.b + ")?";
    var caseCaption = t.c + "[_-]?v[_-]?";
    var caseCaptionSp = "\\b" + t.c + " v\\.?\\s*";
    var house = ["100", "18"].join("");
    var road = ["Chu", "rch"].join("");
    var street = house + "\\s+" + road + "\\s+R(?:oad|d)\\.?";
    return String(s ?? "")
      .replace(new RegExp("\\b" + full + "\\b", "gi"), "")
      .replace(new RegExp("\\b" + lastFirst + "\\b", "gi"), "")
      .replace(new RegExp("\\b" + lastSpace + "\\b", "gi"), "")
      .replace(new RegExp("\\b" + shortN + "\\b", "gi"), "")
      .replace(new RegExp("\\b" + hyphen + "\\b", "gi"), "")
      .replace(new RegExp(caseCaption, "gi"), "")
      .replace(new RegExp(caseCaptionSp, "gi"), "")
      .replace(new RegExp("\\b" + street + "\\b", "gi"), "Dallas County property")
      .replace(/614201210428/g, "")
      .replace(/1221797275/g, "")
      .replace(/[_\s]+Loan[_\s]*$/i, "")
      .replace(/\s{2,}/g, " ")
      .replace(/^[-–—:_\s]+|[-–—:_\s]+$/g, "")
      .trim();
  }

  function stateFromHref(href) {
    var m = String(href || "").match(/united-wholesale-mortgage\/([A-Z]{2})\//i);
    if (m) return m[1].toUpperCase();
    m = String(href || "").match(/\/([A-Z]{2})\/CFPB/i);
    if (m) return m[1].toUpperCase();
    return "";
  }

  function lookup(raw, extra) {
    var seen = {};
    var keys = [];
    function push(s) {
      var n = norm(s);
      if (!n || seen[n]) return;
      seen[n] = 1;
      keys.push(n);
    }
    push(raw);
    if (extra && extra.filename) push(String(extra.filename).replace(/\.[a-z0-9]+$/i, ""));
    var base = keys.slice();
    for (var i = 0; i < base.length; i++) {
      var k = base[i];
      push(k.replace(/part\s*(\d+)/g, "part $1"));
      push(k.replace(/part (\d+)/g, "part$1"));
    }
    for (i = 0; i < keys.length; i++) {
      if (EXACT[keys[i]]) return EXACT[keys[i]];
    }
    return "";
  }

  function expandType(s) {
    var t = String(s || "").trim();
    for (var i = 0; i < TYPE_EXPAND.length; i++) {
      if (TYPE_EXPAND[i][0].test(t)) return TYPE_EXPAND[i][1];
    }
    return t.replace(/\s+/g, " ");
  }

  function familyWord(name) {
    var n = String(name || "").trim();
    if (!n) return "";
    if (/family|veteran|estate/i.test(n)) return n;
    return n + " family";
  }

  function expandActTokens(rest) {
    return String(rest || "")
      .replace(/\bSALE DEED\b/gi, "sale deed")
      .replace(/\bDEED OF TRUST\b/gi, "deed of trust")
      .replace(/\b\bDOT\b/g, "deed of trust")
      .replace(/\bASSIGNMENT\b/gi, "assignment")
      .replace(/\bCORRECTION\b/gi, "correction")
      .replace(/\bREMOVAL\b/gi, "removal of trustee")
      .replace(/\bAPPOINTMENT\b/gi, "appointment of trustee")
      .replace(/\bSUBSTITUTE TRUSTEES?\b/gi, "substitute trustee")
      .replace(/\bBDF\b/g, "Barrett Daffin")
      .replace(/\bBarrettDaffinTreder\b/g, "Barrett Daffin Treder")
      .replace(/\bUnitedShore\b/g, "United Shore")
      .replace(/\bWellsFargo\b/g, "Wells Fargo")
      .replace(/\s+/g, " ")
      .trim();
  }

  function countyPatternTitle(county, instrument, rest) {
    var co = county.charAt(0).toUpperCase() + county.slice(1).toLowerCase();
    rest = String(rest || "").trim();
    if (!rest) return co + " County BMG foreclosure recording " + instrument;
    var bits = rest.split(/\s+/);
    var family = bits[0] || "";
    var more = bits.slice(1).join(" ");
    var act = expandActTokens(more);
    if (/^\d{2}-\d{2}-/.test(instrument) || /-CV$/i.test(instrument)) {
      return co + " County court case " + instrument + " — " + rest.replace(/\s+/g, " ");
    }
    if (/sale deed/i.test(act)) {
      act = act.replace(/^sale deed\s*/i, "");
      return co + " County sale deed " + instrument + " — " + familyWord(family) + (act ? " (" + act + ")" : "");
    }
    if (/deed of trust/i.test(act)) {
      act = act.replace(/^deed of trust\s*/i, "");
      return co + " County deed of trust " + instrument + " — " + familyWord(family) + (act ? " (" + act + ")" : "");
    }
    if (/assignment/i.test(act)) {
      act = act.replace(/^assignment\s*/i, "");
      return co + " County assignment " + instrument + " — " + familyWord(family) + (act ? " (" + act + ")" : "");
    }
    if (/correction/i.test(act)) {
      act = act.replace(/^correction\s*/i, "");
      return co + " County correction " + instrument + " — " + familyWord(family) + (act ? " (" + act + ")" : "");
    }
    if (/removal|appointment/i.test(act)) {
      return co + " County trustee filing " + instrument + " — " + familyWord(family) + (act ? " (" + act + ")" : "");
    }
    if (!more) {
      return co + " County BMG foreclosure recording " + instrument + " — " + familyWord(family);
    }
    return co + " County BMG foreclosure recording " + instrument + " — " + familyWord(family) + " (" + act + ")";
  }

  function mccarthyTitle(s) {
    var m = s.match(/^CFPB Complaint\s+(\d+)\s+([A-Z]{2})$/i);
    if (m) {
      var st = STATES[m[2].toUpperCase()] || m[2];
      return "Homeowner complaint against McCarthy Holthus — " + st + " (#" + m[1] + ")";
    }
    if (/^DallasCounty Foreclosure/i.test(s)) {
      return "Dallas County foreclosure listing — " + s.replace(/^DallasCounty Foreclosure\s+/i, "");
    }
    if (/^Alexander\b/i.test(s)) {
      var rest = s.replace(/^Alexander\s+/i, "")
        .replace(/Doc(\d+)/i, "Doc $1")
        .replace(/\bMR\b/g, "magistrate report")
        .replace(/\bMTD\b/g, "motion to dismiss")
        .replace(/\bMH\b/g, "McCarthy Holthus")
        .replace(/GovInfo \d+/g, "GovInfo docket")
        .replace(/5thCir/g, "Fifth Circuit");
      return "Federal court — Alexander v. McCarthy Holthus (" + rest + ")";
    }
    if (/^Bookman\b/i.test(s)) {
      return "Federal court docket — Bookman v. McCarthy Holthus";
    }
    if (/^InRe Porcheddu/i.test(s)) return "Bankruptcy case — In re Porcheddu (GovInfo docket)";
    if (/^Perkins v Barrett Daffin/i.test(s)) return "Federal court — Perkins v. Barrett Daffin";
    if (/^Proske v Barrett Daffin/i.test(s)) return "Federal court — Proske v. Barrett Daffin";
    if (/^Sanchez\b/i.test(s)) return "Federal court — Sanchez (McCarthy Holthus dismissed)";
    if (/^Faucett\b/i.test(s)) return "Federal court docket — Faucett v. McCarthy Holthus";
    if (/^Pierre 08-25-00202-CV Judgment/i.test(s)) return "Texas court judgment — Pierre v. McCarthy Holthus";
    if (/^Pierre 08-25-00202-CV Memorandum/i.test(s)) return "Texas court opinion — Pierre v. McCarthy Holthus";
    if (/^TX 13thCOA/i.test(s)) return "Texas 13th Court of Appeals — Harrison v. U.S. Bank";
    if (/^TX 8thCOA/i.test(s)) return "Texas 8th Court of Appeals — Pierre v. McCarthy Holthus";
    return "";
  }

  function cenlarCaseTitle(s) {
    var m = s.match(/^([A-Z]{2})\s+(.+?)\s+v\.?\s+Cenlar\s+(.*)$/i);
    if (!m) return "";
    var st = STATES[m[1].toUpperCase()] || m[1];
    var rest = m[3].replace(/\s+/g, " ").trim();
    return st + " — " + m[2] + " v. Cenlar" + (rest ? " (" + rest + ")" : "");
  }

  function alreadyEnglish(s) {
    if (!s) return false;
    if (/^\d{5,}$/.test(s)) return false;
    if (/\d+\s*pg\b/i.test(s)) return false;
    if (/^(00\s+)?(master\s+)?index$/i.test(s)) return false;
    if (/^(?:0?\d{1,2}[A-Za-z]{0,3}|B2500A|mm-|pte-|EX33|REG [A-Z]|SEC [A-F]\b|CL |Bar |FED |NEWS )/i.test(s)) return false;
    if (/^(Dallas|Collin|Denton)\s+\S+/i.test(s) && !/ — /.test(s)) return false;
    if (/^\d{6,15}\s+[—–-]/.test(s)) return false;
    if (/^CFPB Complaint\s+\d+/i.test(s)) return false;
    if (/^UWM-second-lien$/i.test(s)) return false;
    if (/ — /.test(s) && /[a-z]/.test(s) && !/^\d{1,2}[A-Za-z] /.test(s)) return true;
    if (/[a-z]/.test(s) && s.length > 28 && !/^\d{1,2}[A-Za-z]/.test(s) && !/\d+pg/i.test(s)) return true;
    return false;
  }

  function titleCasePhrase(s) {
    return String(s || "")
      .split(/\s+/)
      .map(function (w, i) {
        var bare = w.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (KEEP[bare]) return w.replace(/[A-Za-z0-9]+/, KEEP[bare]);
        if (i > 0 && /^(a|an|the|and|or|of|for|to|in|on|at|vs?)$/i.test(w)) return w.toLowerCase();
        if (/^\d/.test(w)) return w;
        return w.charAt(0).toUpperCase() + w.slice(1);
      })
      .join(" ");
  }

  function humanizeGeneric(raw, extra) {
    var s = String(raw || "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
    if (!s) return "";

    if (/^\d{5,}$/.test(s)) {
      var st = stateFromHref(extra && extra.href);
      var stName = STATES[st] || "";
      return stName
        ? "Homeowner complaint against UWM — " + stName + " (#" + s + ")"
        : "Homeowner complaint against UWM — #" + s;
    }

    var dump = s.match(/^([\d][\d-]{3,30})\s+p0*(\d+)$/i);
    if (dump) return "Recorded BMG instrument " + dump[1] + " (page " + Number(dump[2]) + ")";

    var inst = s.match(/^(\d{6,15})\s+[—–-]\s+(.*)$/);
    if (inst) {
      var rest = inst[2].trim();
      var hitType = null;
      var matched = "";
      for (var t = 0; t < TYPE_EXPAND.length; t++) {
        var mm = rest.match(TYPE_EXPAND[t][0]);
        if (mm && mm.index === 0) {
          hitType = TYPE_EXPAND[t][1];
          matched = mm[0];
          break;
        }
      }
      if (hitType) {
        var after = rest.slice(matched.length).replace(/^,\s*/, "").trim();
        return hitType + " " + inst[1] + (after ? " — " + after : "");
      }
      return s;
    }

    var co = s.match(/^(Dallas|Collin|Denton)\s+(\S+)\s*(.*)$/i);
    if (co && extra && String(extra.group || "").indexOf("bmg") !== -1) {
      return countyPatternTitle(co[1], co[2], co[3]);
    }
    if (co && /^(Dallas|Collin|Denton)$/i.test(co[1]) && !/ — /.test(s)) {
      return countyPatternTitle(co[1], co[2], co[3]);
    }

    var mh = mccarthyTitle(s);
    if (mh) return mh;

    var cc = cenlarCaseTitle(s);
    if (cc) return cc;

    if (/^(00\s+)?(master\s+)?index$/i.test(s) || /^00 index$/i.test(s)) {
      return "Evidence Index — Table of Contents";
    }

    if (/^Bar\s+(.+)/i.test(s)) {
      return "Texas State Bar record — " + s.replace(/^Bar\s+/i, "");
    }
    var barNum = s.match(/^(\d{7,8})\s+(.+)$/);
    if (barNum && extra && extra.group === "bmg-national-pattern") {
      return "Texas State Bar record — " + barNum[2] + " (#" + barNum[1] + ")";
    }
    if (/^CL\s+(\d+)\s*(.*)$/i.test(s)) {
      var cl = s.match(/^CL\s+(\d+)\s*(.*)$/i);
      var restCl = (cl[2] || "").replace(/\s+/g, " ").trim();
      restCl = restCl.replace(/v /g, "v. ").replace(/WellsFargo/g, "Wells Fargo");
      return "CourtListener docket " + cl[1] + (restCl ? " — " + restCl : "");
    }
    if (/^CDCA\s+/i.test(s)) return "Central District of California — " + s.replace(/^CDCA\s+/i, "").replace(/v /g, "v. ");
    if (/^SDCA\s+/i.test(s)) return "Southern District of California — " + s.replace(/^SDCA\s+/i, "").replace(/v /g, "v. ");
    if (/^NDTX\s+/i.test(s)) return "Northern District of Texas — " + s.replace(/^NDTX\s+/i, "");
    if (/^SDTX\s+/i.test(s)) return "Southern District of Texas — " + s.replace(/^SDTX\s+/i, "");
    if (/^BBB Search\s+/i.test(s)) return "Better Business Bureau search — " + s.replace(/^BBB Search\s+/i, "");
    if (/^search page\s+/i.test(s)) return "Public search results — page " + s.replace(/^search page\s+/i, "");

    if (/^WA Lucero v Cenlar\s+/i.test(s)) {
      return "Washington — Lucero v. Cenlar (" + s.replace(/^WA Lucero v Cenlar\s+/i, "") + ")";
    }

    var pages = "";
    var part = "";
    var mPages = s.match(/\s(\d+)\s*pg\b/i);
    if (mPages) pages = " (" + mPages[1] + " pages)";
    var mPart = s.match(/\bPart\s*(\d+)\b/i);
    if (mPart) part = " (Part " + mPart[1] + ")";

    var body = s
      .replace(/^\s*(?:0?\d{1,2}[A-Za-z]{0,3}|B2500A)\s+/i, "")
      .replace(/\s+\d+\s*pg\b/gi, "")
      .replace(/\s+Part\s*\d+\b/gi, "")
      .replace(/\bRoot\b/g, "")
      .replace(/\bDOT\b/g, "Deed of Trust")
      .replace(/\bBMG\b/g, "Black Mann & Graham")
      .replace(/\s+/g, " ")
      .trim();

    if (alreadyEnglish(body) && !/^\d/.test(s)) return body + part + pages;
    body = titleCasePhrase(body);
    return (body + part + pages).replace(/\s+/g, " ").trim();
  }

  function title(raw, extra) {
    extra = extra || {};
    var source = String(raw == null ? "" : raw);
    if (!source && extra.filename) source = String(extra.filename).replace(/\.[a-z0-9]+$/i, "");
    var hit = lookup(source, extra);
    if (hit) return hit;
    var mh = mccarthyTitle(source);
    if (mh) return mh;
    var cc = cenlarCaseTitle(source);
    if (cc) return cc;
    if (
      /^\d{5,}$/.test(source) ||
      /^([\d][\d-]{3,30})\s+p0*\d+$/i.test(source) ||
      /^(Dallas|Collin|Denton)\s+\S+/i.test(source) ||
      /^\d{6,15}\s+[—–-]/.test(source)
    ) {
      return humanizeGeneric(source, extra) || source;
    }
    if (alreadyEnglish(source) && !/^\d{5,}$/.test(source)) {
      return source.replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
    }
    return humanizeGeneric(source, extra) || source;
  }

  function shelfTitle(id, fallback) {
    return SHELF[id] || fallback || id;
  }

  return {
    title: title,
    shelfTitle: shelfTitle,
    stripPii: stripPii,
    exact: EXACT
  };
});

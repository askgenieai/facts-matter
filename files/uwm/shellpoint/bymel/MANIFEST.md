# Bill Bymel / Debt Doctor — evidence preservation

Pulled 2026-12-04. Originals copied here. Nothing in this folder was invented.

Host: Bill Bymel, CEO/CIO First Lien Capital LP, founder First Lien Resolutions, principal behind FLIC Residential Mortgage Loan Trust 1.

## Status

| Bucket | Status | Count / size |
|---|---|---|
| Debt Doctor RSS audio | **COMPLETE** | **93/93 mp3**, 3.0 GB, 0 failed |
| Debt Doctor RSS XML | COMPLETE | `00_CATALOG/Debt_Doctor_RSS_2026-12-04.xml` (iTunes trackCount 93; feed `https://anchor.fm/s/104a17df4/podcast/rss`) |
| YouTube `@billbymeldebtdoctor` + playlist | STOPPED | **83 mp4** on disk; last 3 of the 136-item Debt Doctor playlist bot-blocked (`hKY0uEb4gb0`, `o2heWAhM9z0`, `3VlZmAn6cek`). Did not restart. |
| Guest appearances (other channels) | **COMPLETE** | **17/17 mp4** |
| Win-Win Investor (older Bymel channel `UCdRoHqCOcwX7ji8-r-poZlg`) | STOPPED | **26 mp4**; 17 videos bot-blocked at the end of the 43-item channel. Did not restart. |
| Speech transcripts | COPIED 2026-12-04 18:32 | **140 .srt** in `04_TRANSCRIPTS/` (106 from 02_YOUTUBE including Win-Win, 33 from 03_GUEST, plus original E001). 93 RSS show-notes unchanged. |
| Real Estate Lowdown RSS | Feed is empty (show ended 2025-07-30; Buzzsprout `2008244.rss` has 0 items). Site still lists 158 episodes. Not on this RSS. YouTube / site pages are the remaining path. |

Apple: https://podcasts.apple.com/us/podcast/debt-doctor/id1813214837 (`id1813214837`)  
Spotify: https://open.spotify.com/show/1TIcQFJRNspRTiIz4D0zxb  
YouTube: https://www.youtube.com/@billbymeldebtdoctor  
Site: https://billbymel.com/podcasts/

Spotify/Apple play the same Anchor RSS. The 93 mp3 files **are** the Spotify/Apple episodes.

## Layout

```
15_BYMEL_PODCAST/
├── 00_CATALOG/           RSS xml, episode json, download log
├── 01_DEBT_DOCTOR_AUDIO/ 93 mp3, original filenames kept as E###_YYYY-MM-DD_Title.mp3
├── 02_YOUTUBE/           channel + playlist video, captions, info json
│   └── WIN_WIN_INVESTOR/
├── 03_GUEST_APPEARANCES/ interviews of Bymel on other shows
├── 04_TRANSCRIPTS/
│   ├── 00_SHOW_NOTES/    93 RSS descriptions
│   └── E001_…Goldmine…  YouTube auto-caption .srt + .txt
├── 05_KEY_TOPIC_HITS/    copies of topic-hit mp3s + Goldmine quotes
└── MANIFEST.md
```

## Key-topic map (from titles, RSS notes, and E001 caption)

| Topic | Where it is on disk |
|---|---|
| Underground goldmine | **E001** title + YouTube caption. Quotes in `05_KEY_TOPIC_HITS/QUOTES_E001_Underground_Goldmine.md` |
| Scratch and dent | **E001** caption ("what we call scratch and dent loans") |
| Buying notes at a discount | **E001** caption (discount to face / LTV; billion dollars of loans bought at discounts) |
| Distressed debt acquisition | E001, E002, E005, E006, E079, E083 and others in `05_KEY_TOPIC_HITS/` |
| Foreclosure timelines | E001 ("we do have to foreclose or take to court"); E018 HUD auctions / DIL; E057; E071; E080 |
| Returns to investors | E001 ("double-digit returns regardless of market cycles") |
| Resolution | E001 ("hundreds of millions of dollars of acquisitions and resolutions"); E007 high-yield recovery |
| FDIC / name-my-price pool | **E001** caption: 2,000-loan pool from a failed bank; "I'm talking to the FDIC and I can basically name my price" |
| Signature Bank / SVB | **E092** with Bill Nelson (Fed discount window). RSS notes name Silicon Valley Bank and Signature Bank. Speech transcript pending YouTube `.srt`. |

## Guest interviews queued (not his own show)

Julia La Roche `ICs3RjxRHfo`; Real Estate Pros / Investor Fuel `BFeEgFI4Nf4`; The Capital Reset `iVYSIrJHytk`; The AI Edge `ESAAHR_wMss`; FinanceFriday `DTyltiueVrg`; Mission Matters `8eOCpeki9zU` `f-5SITEctlg` `28F29foBhRc`; JKAM `7oEvOU61o6s`; author conversation `2TQeiHfu5sU`; Harborside GI289 `i48aPYRJm74` `cRXrz5GvUvo`; Chrisman Commentary `bUl5DT6Kp5I`; MortgagePoint `Okh78eIyGhI`; podcast EP 55 `zYHZDPzzUDg`; Property Profits `Xlu1gq373vU`; We Close Notes `vsrdcRCBR3s`.

2026-12-04 18:32 — yt-dlp jobs exited. Copied 139 `.srt` into `04_TRANSCRIPTS/` (keep names). Final: 93 RSS mp3; 83 Debt Doctor / channel mp4; 26 Win-Win mp4; 17 guest mp4; 140 `.srt`. Folder 45G. Bot-blocked leftovers not retried.

## Not yet on disk

- 3 Debt Doctor playlist videos and 17 Win-Win videos (YouTube bot-check). Full YouTube speech `.srt` for those missing videos.
- Real Estate Lowdown 158 episodes (RSS empty; need YouTube/site scrape).
- iHeart "Lenders Playbook" ep 103 *How to Buy Performing & Non-Performing Notes with Bill Bymel* (6 Mar 2026) — no YouTube hit in the first search.
- Human-verified (non-auto) transcripts.

Do not treat auto-captions as the official transcript. The mp3/mp4 is the evidence.

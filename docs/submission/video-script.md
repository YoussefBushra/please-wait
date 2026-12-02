# Demo video script (target 2:50)

> Superseded by [`docs/DEMO_SCRIPT.md`](../DEMO_SCRIPT.md) (2026-12-02), which has the proof for each claim. Kept for history.

Record the phone with a screen recorder, the desktop with a screen capture. Fictional answers
only (use `fixtures/imm5257/synthetic_page1.json` / `synthetic_page2.json`). No music unless it
is licensed for this use. Thumbnail: the PLEASE WAIT… title card or the headstone entrance;
never the Canada wordmark, the Arms of Canada or a flag (canada.ca terms, `forms/SOURCES.md`).
Any IMM 5645 shot in Reader or Preview: same rule (its header carries the `CanadaFip` and `IRCCFIP`
signatures); show only cropped answer rows. App UI may be shown in full.

| Time | Picture | Voice-over (approximate) |
|---|---|---|
| 0:00–0:15 | Phone: Chrome shows the downloaded IMM 5257 with "Please wait…" (crop or skip the canada.ca page header: it carries the Government of Canada signature and Canada wordmark, which may not be reproduced) | "This is Canada's visitor visa form on a phone. It never loads. It's XFA, a format removed from PDF 2.0." |
| 0:15–0:25 | Title card: PLEASE WAIT… | "So we brought it back." |
| 0:25–0:40 | App welcome screen (same "Please wait…" quote at the top), tap Choose the file, pick the PDF | "You bring IRCC's own file. The app checks it's the exact version it was built for." |
| 0:40–1:15 | Two or three sections; type R2D2 as a name, see the error; answer No to "other name" and watch the alias fields disappear | "The checks are the form's own scripts, translated and reviewed. Say you've never used another name, and the form's own rule hides those fields." |
| 1:15–1:30 | Review screen: tally, grouped answers, open "Checks not run", open Technical details | "Every check we don't run is listed, with where it comes from. Nothing is skipped silently." |
| 1:30–1:40 | Tick, Download PDF, status shows the file name | "Nothing was uploaded. The answers go into the original PDF." |
| 1:40–2:00 | Desktop: Adobe Acrobat Reader (macOS) with `out/adobe-check/imm5257-fictional-filled.pdf` (the check-4 file; caption on screen: "fictional answers, file generated on a computer"), press Validate, the "Validation completed successfully" message. Frame only the Validate button and the message box: the form's pages carry the Canada wordmark and flag (template `draw` elements `wordmark`, `flag`), which may not be reproduced, so no page header and no whole page in shot | "This is the official IMM 5257, filled with made-up answers. In Adobe Acrobat Reader, the form's own Validate button says 'Validation completed successfully'." |
| 2:00–2:15 | XFDL demo app on the phone, fill two fields, download | "It's a kit. The same core revives XFDL, IBM's Lotus Forms format, here on a synthetic form." |
| 2:15–2:45 | Kiro: the spec task list; a live `propose_rule` call being rejected for a wrong citation, then accepted; the reviewed file with `reviewed: null`; the summon-plugin scaffold | "Kiro read 816 scripts with us. Our MCP server refuses any translation that isn't cited word for word and tested, and nothing runs until a person signs it off." |
| 2:45–2:50 | README plugin table and the survey table | "One core, one plugin per dead technology: two official IRCC forms and an XFDL demo. Ten forms surveyed: five map today, five stop with a stated reason." |

Before recording: run `npm test` (green), use the hosted build or `npm run demo -w apps/ircc-visa`,
check the footer shows the model and the checks count, and clear old downloads so the file
shown is the new one.

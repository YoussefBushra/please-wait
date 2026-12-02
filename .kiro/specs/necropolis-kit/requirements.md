# Requirements: Necropolis Kit (generic revival core + second plugin)

## Introduction

`xfa-revival-core` proved one revival end to end: IRCC IMM 5257 page 1, filled on a phone, written
back into the original official PDF, accepted by Adobe Reader's Validate. This spec turns that
proof into a kit: the browser-side core (model, engine, step form, review gate) must work for any
dead form technology that has a plugin, and a second plugin must prove it.

The second technology is **XFDL** (Extensible Forms Description Language, PureEdge, later IBM
Lotus Forms / IBM Forms). IBM stopped developing the IBM Forms Viewer; the viewer no longer embeds
in current browsers. The plugin is built from the public W3C Note *XFDL Version 4.0* (the only
public specification). No real government XFDL form is used: the fixture is a synthetic form
written from the Note, and the README says so.

Decided 2026-11-30 by the user: "I want that to be proof of a more generic thing that can be used
to revive old tech."

## Requirements

### K1: Plugin contract

1. `core/plugin.ts` SHALL define `RevivalPlugin` with `id`, `technology`, and the four verbs
   `inspect`, `map`, `verify`, `prepare`, plus a browser-safe `prepare` entry point.
2. `Check` SHALL live in `core/` and be re-exported from `plugins/xfa/src/verify.ts`.
3. The XFA plugin SHALL export an object satisfying `RevivalPlugin`; so SHALL the XFDL plugin.
4. A test SHALL assert that `core/` imports nothing from `plugins/` or `apps/`.

### K2: Generic browser UI in `core/ui/`

1. The step form, controls, review view-model, review screen and download SHALL live in
   `core/ui/` and import only `core/` plus a `prepare` function passed in by the app.
2. Steps SHALL come from `model.sections` (`id`, `title`, `fields`), in model order. No
   form-specific table SHALL live in `core/`.
3. Step titles and groupings for a form SHALL be data next to the plugin's reviewed files
   (`steps.json`), applied at map time; a field not covered SHALL land in an "Other fields" step,
   never be dropped.
4. An app SHALL be configuration: model, original file, file name, plugin `prepare`. Each app's
   `main.ts` SHALL stay under 80 lines.

### K3: XFDL plugin (`plugins/xfdl/`)

1. **inspect** SHALL list pages, items by type (field, popup, list, combobox, check, radio,
   cell, button, label, signature), format options, computes and signatures.
2. **map** SHALL translate the declarative `format` option deterministically:
   `mandatory` → `required`; `length` → `pattern` on length; `range` on integer/float/dollar →
   `range`; `template` (wildcards `? * # % @ !`) → `pattern`; data types integer/float/dollar →
   `pattern`. Anything else (computes, `ae content="compute"` flags, other data types, `void`)
   SHALL become `unsupported` with a reason and the SHA-256 of the item's XML.
3. Popups and lists SHALL get options from the cells of their `group`; radios with one `group`
   SHALL become one field whose options are the radio sids.
4. **prepare** SHALL write values by replacing only the text of each item's `<value>` element
   (or inserting one), leaving every other byte unchanged; it SHALL reject unknown fields,
   derived fields and remaining errors, as XFA prepare does. Popups store the selected cell sid;
   radios and checks store `on`/`off`.
5. **verify** SHALL check that outside the replaced `<value>` spans the output equals the
   original byte for byte, and that every written value reads back.
6. The plugin SHALL be scaffolded with `tools/summon-plugin.ts` (the summon-plugin hook) and its
   generated failing test SHALL be made to pass, not deleted.

### K4: Second app

1. `apps/xfdl-demo` SHALL render the synthetic XFDL form with the same `core/ui` and download the
   filled `.xfdl`, with the same CSP (`connect-src 'none'`) and no network calls.

### K5: IMM 5257 page 2 (from xfa-revival-core M5)

1. The IMM 5257 model SHALL cover page 2 in addition to page 1, with steps from `steps.json`.
2. Page-2 `validateForm` functions SHALL be translated through the Necropolis MCP server
   (`propose_rule`) and stay `needs-review` until a person signs them off.

### K6: Hosted build and first-run experience (added 2026-12-01 after an independent review)

1. A hosted build of each app SHALL be producible without the official file in the bundle
   (`EMBED_ORIGINAL=0`); it SHALL then ask the user to choose their own copy and check its SHA-256.
   The IMM 5257 hosted build SHALL NOT contain the official PDF.
2. Every app SHALL open on a welcome screen (not an error screen) that says what the app does,
   what the user needs, what happens to their data, and either starts or asks for the file.
   A file whose hash does not match SHALL get a specific message (for IMM 5257: IRCC may have
   published a newer version) and a way to try again.
3. Field errors SHALL be announced: `aria-invalid` and `aria-describedby` on the control; radio
   groups SHALL be a `fieldset` with a `legend`.
   (Extended 2026-12-02, when the missing test was written.) On every screen of the three apps,
   at phone size, in the Kiroween theme and the plain theme: every control SHALL have an
   accessible name; Tab SHALL reach every visible focusable element in DOM order; text SHALL meet
   WCAG 2.2 AA contrast (4.5:1, large text 3:1); every tap target SHALL be at least 44×44 CSS px
   (links inside a sentence exempt). Checked in headless Chrome by `tests/ui-a11y.test.ts`.
4. The review screen SHALL summarize skipped checks in plain words and keep SOM paths and hashes
   behind a "Technical details" disclosure.
5. A GitHub Pages workflow SHALL build both hosted apps without downloading the official form.

6. (added 2026-12-02) The GitHub Pages site SHALL be built by one script
   (`tools/build-pages.ts`, `npm run build:site`) used by both the workflow and local checks. It
   SHALL contain the three apps (IMM 5257, IMM 5645, XFDL demo) under `imm5257/`, `imm5645/`,
   `xfdl/`, and a landing page linking them that tells visitors which blank form each XFA app
   needs and where canada.ca publishes it. Asset paths SHALL be relative, so the site works under
   any base path (`https://<user>.github.io/<repo>/`). No page needs a login, and the site build
   SHALL NOT need the official PDFs.

### K7: Kiroween entrance and theme (added 2026-12-01, user request)

1. Each app SHALL open, by default, on an entrance: the dead format as a headstone (name, what it
   was and when it died, and the message today's viewers show, when known), with "Revive it"
   and "Skip". Revive plays a short rising animation, skipped under `prefers-reduced-motion`.
2. The default look SHALL be the Kiroween theme (dark surroundings, lantern accent); the form
   sheet SHALL stay paper-white for readability. A footer control SHALL switch to the plain look.
   The choice SHALL NOT be stored on the device.

### K8: Onboard a second XFA form (IMM 5645), timed (added 2026-12-01)

1. The IMM 5645 official PDF SHALL be SHA-256 pinned in `scripts/fetch-forms.mjs` (formerly `tools/fetch-fixtures.ts`) and never
   committed; its model SHALL be produced by the same `map` with only form data added
   (`plugins/xfa/forms/imm5645/steps.json`, reviewed files if any).
2. XFA validation pictures (`<validate><picture>`) SHALL be translated: XFA's formatTest checks
   the value against the validation picture when there is one, else the display picture; the
   message is `<message><text name="formatTest">`.
3. A click script whose only statements are `this.resolveNode("<Sibling>").rawValue = "0";` for
   sibling checkboxes SHALL translate deterministically to "at most one of these is checked"
   (it is what the script enforces by unchecking the others).
4. The time from download to a working app SHALL be logged.
5. (added during K.13) Data binding and SOM SHALL see through unnamed subforms: IMM 5645 puts
   its signature-date fields in an unnamed wrapper subform, and the resolver found no data path
   for them, so the export would have refused a value the applicant typed.
6. (added during K.13) IMM 5645 is a static XFA form: it carries an AcroForm copy of its fields,
   so other viewers show its pages (no "Please wait…") but read the AcroForm values, which the
   writer does not change (pdf-rules: only the datasets object is replaced). The app SHALL NOT
   show the "Please wait…" message for it, SHALL quote canada.ca's own warning instead, and SHALL
   tell the applicant that other viewers show the form's fields empty. pdf.js cannot be the
   independent render check for a static form; the Adobe Reader check is the only one.

### K9: Shared answers between forms (added 2026-12-01)

A visitor-visa applicant fills IMM 5257 and IMM 5645. Answers both forms ask for SHALL be
copyable from a filled IMM 5257 into the IMM 5645 app, without storage or network.

1. The carrier SHALL be the applicant's own filled IMM 5257 PDF, chosen in the IMM 5645 app. The
   app reads its XFA datasets in the browser; nothing is stored. The file SHALL be accepted only
   if its template packet hash equals the pinned IMM 5257 template hash; otherwise nothing is
   copied and the applicant is told why.
2. Which answers are copied SHALL come from a reviewed pairs file
   (`plugins/xfa/shared/<source>-to-<target>.json`), proposed by the agent and signed off by a
   person (`reviewed.by`). Pairs SHALL NOT be inferred from field names at runtime. Until signed
   off, `map` puts no pairs in the model and the app offers no copying.
3. Each pair SHALL cite both fields by SOM path and verbatim caption, and choice values by
   verbatim option label; a check SHALL fail when any of these no longer match either model.
4. Transforms SHALL be limited to: `copy` (same text), `values` (explicit table of source value
   to target value), `optionLabel` (the source option's label as text), `dateParts` (YYYY, MM, DD
   to YYYY-MM-DD, digits only). A source value with no table entry, or date parts that are not
   all digits of the right length, SHALL NOT be copied.
5. Target fields the forms ask differently (one name field against two, one address line against
   parts, married against married-present/married-not-present) SHALL be listed as not mapped,
   with the reason, instead of being joined or chosen by a guess.
6. Copied answers SHALL go through the same rule engine, SHALL be marked "Copied from your
   IMM 5257" in the form and on the review screen, and the welcome screen SHALL say how many
   were copied and how many were not, and why.

### K10: A custom Kiro agent for form mapping (added 2026-12-01)

1. `.kiro/agents/necropolis-translator.md` SHALL define an agent whose tools are file reading and
   the Necropolis MCP tools only. It SHALL have no shell tool, and its writes SHALL be limited to
   `plugins/xfa/reviewed/**` and `plugins/xfa/shared/**` (anything else denied).
2. Its prompt SHALL carry the non-negotiables: blank forms only, cite verbatim, never guess, write
   proposals with `reviewed: null`, never sign off.
3. The MCP server SHALL gain `propose_shared`, which runs the K9.3 checks and writes a new pairs
   file only when they pass (never overwrites).
4. The agent SHALL only be claimed in the write-up for work it actually did, recorded in
   `docs/kiro-log.md`. If the agent cannot be run in this environment, the log SHALL say so and
   the write-up SHALL NOT claim it was used.

### K11: IRCC reuse terms (added 2026-12-02, requested by the user)

The official forms are Government of Canada works, reproducible for non-commercial purposes under
https://www.canada.ca/en/transparency/terms.html if the reproduction is accurate, names the
complete title and author, and says it is a copy of the version at its URL. The Canada wordmark,
Arms and flag may not be reproduced.

1. Blank official PDFs SHALL NOT be committed. `scripts/fetch-forms.mjs` SHALL download each
   pinned canada.ca URL into `forms/` (gitignored PDFs), verify its SHA-256 and refuse on a
   mismatch (exit 1, "IRCC may have published a newer version"); a download failure SHALL exit 2.
   It is for local development and tests only: `npm test` and the README setup run it; the
   Pages workflow and any deployed build SHALL NOT run it (corrected 2026-12-02 by the user).
   The deployed site SHALL never bundle or serve an IRCC PDF; it only asks the visitor to bring
   the file. `tests/site.test.ts` SHALL fail if a PDF (by name or by content) is in the built
   site, or if the workflow runs the fetch script.
2. `forms/SOURCES.md` SHALL give, per form: complete title, author (IRCC), source URL, version
   folder and printed edition, SHA-256, and the statements that a local copy is a copy of an
   official work published by the Government of Canada, not produced in affiliation with or
   endorsed by it, reproduced under the terms above.
3. The README and NOTICE SHALL carve `forms/` out of the MIT license.
4. No Canada wordmark, Arms or flag in any logo, favicon, banner or thumbnail; no paid tier or
   donation link; the apps' own wording (welcome, entrance, labels) SHALL be ours, not copied
   from IRCC guides. Field captions, option labels and the form's own messages stay verbatim by
   design (never guess, always cite) and are attributed to the form.
5. (added 2026-12-02) No filled sample PDF SHALL be hosted publicly. The README and the Devpost
   text SHALL carry no screenshot or banner of a form's header or of the canada.ca page header;
   images, if any, are of the app's UI only.
6. (added 2026-12-02) Every interaction model SHALL carry `form.attribution` (complete title,
   author, and "a copy of the version available at <URL>"), read from
   `plugins/<tech>/forms/<form>/source.json`, so the script excerpts it reproduces are
   attributed wherever the file goes. `forms/SOURCES.md` and `NOTICE` SHALL give the same per
   form and per set of excerpts, and SHALL state that this project does not redistribute IRCC
   forms and uses no Government of Canada symbols.
7. (added 2026-12-02) The Devpost testing instructions SHALL say the XFDL demo needs no file,
   that IMM 5257 and IMM 5645 need the judge to download the blank form from the two canada.ca
   links and choose it in the app, and SHALL list fictional answers to type.

### K12: Judge demo shortcut (added 2026-12-02, approved by the user)

IMM 5257 has 20 sections and the review gate refuses a download until every required question
is answered, so a judge with five minutes never sees the filled PDF.

1. The file gate (welcome screen) of an app configured with demo answers SHALL show a button
   "Fill with fictional answers (for judges)" and say that the answers are fictional and that the
   shortcut exists so a judge can see the review and the download in under a minute.
2. The demo answers SHALL be the committed fictional fixtures (IMM 5257:
   `synthetic_page{1,2,3}.json`; IMM 5645: `synthetic_values.json`), passed in by the app's
   configuration; `core/ui` holds no form data.
3. Pressing it SHALL still require the original file (bundled, or chosen and hash-checked) and
   SHALL then open the review screen with those answers. The review gate (no errors,
   acknowledgement), the export path and the list of checks not run SHALL be unchanged.
4. If answers already exist when it is pressed (for example copied from another form), the app
   SHALL ask before replacing them; "keep my answers" leaves them as they were.
5. Every form and review screen reached this way SHALL show a banner that the answers are
   fictional and not the user's, including next to the download button.
6. It is in every build, hosted included: a build flag would not make the hosted demo safer,
   since the hosted site is the only deployment and is what both judges and applicants reach;
   the safety comes from 3–5.

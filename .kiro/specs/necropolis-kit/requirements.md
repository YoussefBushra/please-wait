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
4. The review screen SHALL summarize skipped checks in plain words and keep SOM paths and hashes
   behind a "Technical details" disclosure.
5. A GitHub Pages workflow SHALL build both hosted apps without downloading the official form.

### K7: Kiroween entrance and theme (added 2026-12-01, user request)

1. Each app SHALL open, by default, on an entrance: the dead format as a headstone (name, what it
   was and when it died, and the message today's viewers show, when known), with "Revive it"
   and "Skip". Revive plays a short rising animation, skipped under `prefers-reduced-motion`.
2. The default look SHALL be the Kiroween theme (dark surroundings, lantern accent); the form
   sheet SHALL stay paper-white for readability. A footer control SHALL switch to the plain look.
   The choice SHALL NOT be stored on the device.

### K8: Onboard a second XFA form (IMM 5645), timed (added 2026-12-01)

1. The IMM 5645 official PDF SHALL be SHA-256 pinned in `tools/fetch-fixtures.ts` and never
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

# Tasks: XFA Revival Core

Design: [design.md](./design.md) · Requirements: [requirements.md](./requirements.md)

Every task is test-first: write the failing test named in the task, run `npm test` to see it fail,
implement until it passes, then `npm run typecheck`. Each task ends green and is committed with:

```
Kiro-Task: xfa-revival-core#<id>
Kiro-Mode: spec
```

Add `Reviewed-by: <tool>` only when a review actually changed committed content.

**Ordering principle:** the first milestone is an *honest* end-to-end phone demo of IMM 5257 page 1.
It maps fields, enforces only the static required checks, and lists every other page-1 rule as
skipped with its citation. Each later milestone moves rules from `unsupported` to `supported`
without changing the flow. If time runs out, what ships is still truthful.

| Milestone | Dates (2026) | Exit criterion |
|---|---|---|
| **M1 Phone demo** | Sat 11-21 → Mon 11-23 | fill page 1 on a phone → download the official PDF → desktop Adobe Reader shows the values, UR3 intact |
| **M2 Deterministic rules + MCP** | Tue 11-24 → Wed 11-25 | page-1 library calls, pictures, dates translated; MCP server operational; **cut decision for second app 11-25** |
| **M3 Cross-field + proof** | Thu 11-26 → Sat 11-28 | enable/require logic, provenance UI, property tests, differential tests, coverage ≥ 80% |
| **M4 Freeze** | Sun 11-29 → **Wed 12-02** (moved from 11-30 on 2026-11-30) | final Adobe check recorded, docs, no open red tests |
| Post-freeze | 12-03 → **Fri 12-04** | bug fixes only, demo video, submission |

---

## M0: Workspace and hooks

- [x] **0.1** Guardian hook: `.kiro/hooks/guardian.kiro.hook` (fileEdited `plugins/**/*.ts`,
  `core/**/*.ts` → `npm test`)
  - _Requirements: 10.1, 10.2, 10.3, 10.4_
  - _Design: §9_
  - _Test: manual verification in Kiro IDE_

- [x] **0.2** Summon-plugin hook plus `tools/summon-plugin.ts`, tested by `tests/summon-plugin.test.ts`
  (temp dir, exit code 2 on existing dir, stubs, failing test, package scripts)
  - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, P11.1_
  - _Design: §9_
  - _Test: `tests/summon-plugin.test.ts`_

- [x] **0.3** Add `core` and `apps` to `tsconfig.json` `include`; add `"workspaces": ["apps/*"]` to
  root `package.json`; `npm run typecheck` green
  - _Requirements: 3 (P3.1 depends on typecheck)_
  - _Design: §2_
  - _Test: `npm run typecheck` exits 0_

---

## M1: Phone demo of page 1 (target Mon 11-23)

### Interaction model

- [x] **1.1** `core/provenance.ts`: `sha256Hex(bytes|string)` on `crypto.subtle`
  - Test first: known vectors (`""`, `"abc"`) and the IMM 5257 fixture hash equal to the pin in
    `tools/fetch-fixtures.ts`
  - _Requirements: 2.1, 3.5_
  - _Design: §3.1_
  - _Test: `tests/provenance.test.ts`_

- [x] **1.2** `core/schema.ts`: types from design §3 and `parseModel(json)` runtime validator
  - Test first (`tests/schema.test.ts`): a minimal valid model parses; each of these throws: unknown
    `status`, unknown `ruleType`, unknown `implementation.kind`, `status ≠ supported` without
    `reason`, rule `somPath` not in `fields` or `containers`, non-hex `scriptHash`, regex source
    with a back-reference
  - `containers: string[]` field is included in `InteractionModel` (design §3)
  - `Check` moves to `core/schema.ts`, re-exported from `plugins/xfa/src/verify.ts`
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 2.7, 9.5, P2.3, P3.1_
  - _Design: §3, §3.2_
  - _Test: `tests/schema.test.ts`_

### Map v0: fields, bindings, inventory

- [x] **1.3** Binding resolver `plugins/xfa/src/map/binding.ts`
  - Test first on the real template: `form1.Page1.ButtonsHeader.Age` → `form1/Page1/Age`
    (ButtonsHeader has `bind match="none"`); `…Fragment1.PreviousCOR.Row2.Country` →
    `form1/Page1/PersonalDetails/PreviousCOR/Row2/Country`; the AliasNameIndicator exclGroup →
    `…/AliasName/AliasNameIndicator/AliasNameIndicator`; buttons (`match="none"`) → no data path;
    every resolved page-1 path passes `getDatasetValue`
  - _Requirements: 2.2, P2.2_
  - _Design: §4.2_
  - _Test: `tests/map-binding.test.ts`_

- [x] **1.4** Page-1 field table `plugins/xfa/src/map/fields.ts`
  - Test first: FamilyName has caption "Family name (as shown on your passport…", `required: true`,
    `maxChars: 100`; DOBYear `maxChars: 4`; `CORDates.FromYr` is `role: "derived"`;
    `ApplicationValidatedFlag` (access="protected") is `role: "derived"`; field count under
    `form1.Page1` matches the inspect inventory
  - Captions strip a leading `*` (the form's own required marker) and fall back to `<assist><speak>`
  - _Requirements: 3.1, 6.3_
  - _Design: §4.1_
  - _Test: `tests/map-fields.test.ts`_

- [x] **1.5** Choice options from `bindItems` + the `LOV` script object
  - Test first: Citizenship has more than 150 options; Albania is `{value: "081", label: "Albania"}`;
    Sex options resolved from GenderMelList; AliasNameIndicator exclGroup →
    `[{N, "No"}, {Y, "Yes"}]` (any order) from each child field's `<items>` and caption; blank options (lic="" and empty label) dropped; static-only lists pair display/save `<items>`;
    a list with `bindItems` plus non-blank static items is left without options (fail closed;
    1.6 reports it `unsupported`), **unless every static value/label pair is also in the LOV list**:
    then the LOV list is used (both readings allow the static items, and pdf.js 4.10.38 renders the
    LOV list for that field). Changed 2026-11-30 (X.3): the PreviousCOR Row3 `Status` list
    ("Student"/"05") was unanswerable in the app while row-3 rules require it
  - _Requirements: 6.4, 2.2_
  - _Design: §4.1, §1.5_
  - _Test: `tests/map-fields.test.ts`_

- [x] **1.6** Source inventory + fallback translator `plugins/xfa/src/map/sources.ts`
  - Every page-1 `<validate>` attribute, validate/calculate script, `<picture>` and behavioural
    event script (`exit`, `click`, `change`, `initialize`, `ready`) becomes a `Rule`
    (`unsupported`, reason "no translator yet", hash per design §3.1) or an `InertSource`
    (empty / comments-only)
  - `nullTest="error"` → supported `required` rule (the only deterministic translator in M1)
  - Test first: page 1 has **33 validate scripts**, 13 inert, 20 with content (§1.2); **16
    nullTest="error"** attributes on page 1; coverage assertion (design §4.6) throws when a source
    is removed from the output
  - _Requirements: 2.1, 2.4, 2.7, 5.6_
  - _Design: §4.3, §4.6_
  - _Test: `tests/map-sources.test.ts`_

- [x] **1.7** `plugins/xfa/cli/map.ts` + `npm run map -- <pdf> <out.json> [--scope] [--now]`;
  prints coverage table
  - Test first: two runs with the same `--now` give byte-identical JSON; output passes `parseModel`;
    commit `fixtures/imm5257/interaction_model.json` (no PDF bytes)
  - _Requirements: 2.1, 2.7, 3.5, P1.1_
  - _Design: §4_
  - _Test: `tests/map-cli.test.ts`_

- [x] **1.8** `verifyModel` `plugins/xfa/src/verify-model.ts` (+ `npm run verify -- --model`)
  - Test first: passes on the committed model; fails when one `scriptHash` is altered (P2.1), a
    `dataPath` is altered (P2.2), or a duplicate (`somPath`, `event`) has another hash (P3.2)
  - _Requirements: 9.4, P2.1, P2.2, P3.2_
  - _Design: §7_
  - _Test: `tests/verify-model.test.ts`_

### Engine v0 + prepare

- [x] **1.9** `core/rule-engine.ts` v0: load gate, status gate, `required`, `fieldState`
  - Test first (`tests/rule-engine.test.ts`): blank required field → issue with `somPath` and
    `caption`; `unsupported` rule not executed and listed in `skipped`; `needs-review` skipped
    unless an override with matching `ruleId`+`scriptHash` exists; override with a stale hash is
    ignored; forged rule kind → `EngineError("unknown-rule")`; same input twice → deep-equal output
    (P5.1)
  - _Requirements: 5.1, 5.6, 5.7, 9.5, P5.1_
  - _Design: §5.1, §5.2_
  - _Test: `tests/rule-engine.test.ts`_

- [x] **1.10** `plugins/xfa/src/prepare.ts` `prepareXfa(original, model, values, {now})`
  - Test first (`tests/prepare.test.ts`): wrong PDF hash → `form-mismatch`; unknown key → throws;
    remaining `error` issue → throws; synthetic page-1 values → `verifyFill` all ok and
    `renderCheck` shows the text values; first `len(original)` bytes unchanged (P8.2);
    `globalThis.fetch` and `XMLHttpRequest` replaced by throwing stubs during the call (P8.1);
    filename `imm5257-filled-2026-11-23.pdf` for that `now`
  - Fictional page-1 values (SOM-keyed) live in `fixtures/imm5257/synthetic_page1.json`; the old
    data-path-keyed `synthetic_values.json` stays for `tests/fill.test.ts`
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, P8.1, P8.2_
  - _Design: §6.4_
  - _Test: `tests/prepare.test.ts`_

- [x] **1.11** Browser-safety test: static import walk confirms no `node:` import is reachable from
  `core/` or `plugins/xfa/src/prepare.ts`
  - _Requirements: 8.1_
  - _Design: §6.1_
  - _Test: `tests/browser-safety.test.ts`_

### App v0

- [x] **1.12** `apps/ircc-visa` Vite scaffold: vite and `@vitejs/plugin-basic-ssl` pinned exact;
  Vite plugin exposes the verified fixture PDF as the virtual module `virtual:official-pdf`
  (no runtime fetch); CSP meta (`connect-src 'none'`); loads model with `parseModel`; checks the
  PDF SHA-256, refusing on mismatch; "use my own copy" picker fallback
  - Test first: `vite build` succeeds in `npm run build -w apps/ircc-visa`; `dist/` contains no
    `reviewed/` data
  - _Requirements: 8.1, 8.5_
  - _Design: §6.1_
  - _Test: `tests/app-build.test.ts`_

- [x] **1.13** `steps.ts` `buildSteps(model)` (pure) + section titles from the template
  - Test first: every page-1 field appears in exactly one step (P6.1); steps in template order
  - _Requirements: 6.1, P6.1_
  - _Design: §6.2_
  - _Test: `tests/steps.test.ts`_

- [x] **1.14** Form renderer: one section per screen, progress, Back/Next, control mapping
  (`textEdit` → `input`, `dateTimeEdit` → `input type=date`, `choiceList` → `select`,
  `exclGroup` → radio group), `*` required marker from `fieldState`, inline issues on input
  (150 ms debounce) and blur
  - Test first: pure `controlFor(field)` mapping (`dateTimeEdit` → `type=date`, `choiceList` →
    `select`, `maxChars` → `maxlength`)
  - _Requirements: 6.1, 6.2, 6.3, 6.4_
  - _Design: §6.2_
  - _Test: `tests/form-renderer.test.ts`_

- [x] **1.15** Review screen view-model `review.ts` (pure) + screen + gate
  - Test first: lists every non-empty field (P7.1); lists every unsupported/needs-review rule,
    filled-field ones first (P7.2); `canDownload` false with an `error` issue or without
    acknowledgement; acknowledgement resets on value change
  - _Requirements: 7.1, 7.2, 7.4, 7.5, P7.1, P7.2_
  - _Design: §6.3_
  - _Test: `tests/review.test.ts`_

- [x] **1.16** Download: `prepareXfa` → Blob → `<a download>`; screen explains "open on a computer
  in Adobe Acrobat Reader and press Validate"
  - _Requirements: 8.2, 8.4_
  - _Design: §6.4_
  - _Test: manual_

- [x] **1.17 DEMO CHECKPOINT M1:** on a real phone over HTTPS, fill page 1 with fictional values →
  download → move to desktop → Adobe Acrobat Reader: values visible, no usage-rights warning.
  Record in `docs/adobe-check.md` (Reader version, OS, file SHA-256, screenshot). Fix-forward only
  what blocks this.
  - _Requirements: 6, 7, 8 (end to end)_
  - _Design: §8 manual check_

---

## M2: Deterministic translators + MCP server (Tue 11-24 → Wed 11-25)

### Pulled forward after the first Adobe check (2026-11-30)

The first real Adobe Validate cleared answers that the app had accepted (alias Yes/No with alias
names filled; Status not "06" with "Other" text; citizen-type Status with dates). These tasks come
before 2.3–2.6.

- [x] **X.1** Engine: `Cond`, `enabledIf` (fixed point, `clearWhenDisabled`), `dateCompare`,
  `splitDate`; disabled fields are excluded from validation and export; `today` from `opts.now`
  in local time
  - Test first: disabled target's value is dropped from `values` and has no required issue;
    `dateCompare` From > today → issue; `splitDate` writes Yr/MM/DD; same input twice → same output
  - _Requirements: 5.4, 5.5, P5.1, P5.2_
  - _Design: §5.2_
  - _Test: `tests/rule-engine-xfield.test.ts`_

- [x] **X.2** `plugins/xfa/reviewed/imm5257/validate-form.json`: translations of
  `validateNames`, `validateCOR`, `validatePCOR`, `validateCWA`, `validateMaritalStatus` (page 1),
  each with citation, `ignored`, and positive + negative cases; `map` binds them by `scriptHash` +
  `fnHash`; unreviewed → `needs-review`
  - Test first (`tests/reviewed.test.ts`): every case passes through the real engine; citation is a
    substring of the cut function; altered `fnHash` → `needs-review`; `reviewed: null` →
    `needs-review`
  - _Requirements: 2.3, 5.4, P2.1_
  - _Design: §4.5_
  - _Test: `tests/reviewed.test.ts`_

- [x] **X.3** App: hide disabled fields with a note; prepare writes `splitDate` outputs; the
  row-3 Status list is resolved or explained
  - _Requirements: 6.5, 8.1_
  - _Test: `tests/prepare.test.ts`, manual Adobe re-check_

### Deterministic translators

- [x] **2.1** `map/js-tokens.ts` tokenizer + inert / ui-only / blocklist classifiers
  - Test first with real snippets: `//Nothing` → inert; `xfa.host.setFocus(DOBMonth)` change script
    → inert ui-only; `console.show();` → unsupported; `this.h = '1.3071in'` → unsupported (layout);
    `JavaScriptMessage.presence = "hidden"` → unsupported (layout);
    `xfa.resolveNode("a[" + i + "]")` → unsupported (dynamic SOM);
    `globValidatePressed.value = …` → unsupported (form state)
  - _Requirements: 2.2, 2.4_
  - _Design: §4.3, §4.4_
  - _Test: `tests/map-tokens.test.ts`_

- [x] **2.2** `core/picture.ts` compiler + interpreter for `num{99}`, `date{YYYY-MM-DD}`, the
  3-alternative edit date picture; anything else → `unsupported`
  - Test first: `num{99}` formats `3` → `03`, rejects `123`; date edit accepts `2026/11/21` and
    `20261121`, normalises to `2026-11-21`, rejects `2026-02-30`; property `parse(format(x)) = x`
    over generated values
  - _Requirements: 2.6, 5.2_
  - _Design: §5.3_
  - _Test: `tests/picture.test.ts`_

- [x] **2.3** Script-object function extractor + `fnHash` (cut `function name(…) {…}` from `val`,
  `util`, `utilDates`, `color` by token-aware brace matching)
  - Test first: extracts `val.validateName` and `util.validateFormat`; hash stable across runs;
    unbalanced input → throws
  - _Requirements: 2.1, 3.3_
  - _Design: §4.3_
  - _Test: `tests/map-extractor.test.ts`_

- [x] **2.4** Library-call matcher + XFA implicit SOM scoping
  - Done 2026-11-30: superseded. Call sites are bound through the `validateForm` callers (`alsoFunctions`, tasks X.2, 2.5), not by a per-field matcher with implicit SOM scoping; the per-field exit scripts stay `unsupported`.
  - Test first: `val.validateDOBDD(DOBYear, DOBMonth, this, ButtonsHeader.Age)` at DOBDay binds 4
    absolute SOM paths; an ambiguous name → unsupported "ambiguous SOM reference"; extra statements
    → no match
  - _Requirements: 2.2, 2.8_
  - _Design: §4.3_
  - _Test: `tests/map-library.test.ts`_

- [x] **2.5** Reviewed format checks (agent-assisted, each with ≥ 2 cases) in
  `plugins/xfa/reviewed/imm5257/format-checks.json`: `util.validateFormat` cases Name, POB, Digits
  and the default (Open Text), bound to the fields that `val.validateName` / `validatePOBText` /
  `validateUCI` / `validateOpenText` are called on from `validateForm` (`alsoFunctions` hashes);
  regex copied verbatim. `val.validateDropDown` only checks mandatory + empty, which the
  `required` / `requiredIf` rules already enforce, so it gets no separate rule.
  (Changed 2026-11-30: bound by call site in `validateForm`, as for X.2, instead of a per-field
  library-call matcher.)
  - Test first (`tests/reviewed.test.ts`): runs all `cases`; library hash mismatch → `needs-review`
  - _Requirements: 2.3, 5.2, P2.1_
  - _Design: §4.3, §4.5, §10_
  - _Test: `tests/reviewed.test.ts`_

- [x] **2.6** DOB: `validateDOBYYYY` / `MM` / `DD` (called from `validateForm.validateGenderSection`)
  → `pattern` (util.validateFormat "Date"), `range` (year 1900..this year, month 1..12, stars
  `*`, `**`, `****`, `*****` allowed as in `isStars`), `dayOfMonth` (utilDates.validateDayRange);
  engine gets `range` and `dayOfMonth`; data-picture mismatch is no longer an error (design §5.3).
  `checkDOBAsWhole` (whole date ≤ today, `validateDateOfBirth`) and Age are not translated yet
  (listed in `ignored`). Stored in `plugins/xfa/reviewed/imm5257/dob.json`, needs review.
  - Test first: 2026-02-29 rejected, 2024-02-29 accepted, year 1899 rejected, `****` accepted,
    `**` month accepted, with `now` injected
  - _Requirements: 5.2, 5.3, 5.5_
  - _Design: §4.3, §5.2, §5.3_
  - _Test: `tests/rule-engine-xfield.test.ts`, `tests/reviewed.test.ts`_

- [x] **2.11** Whole DOB and duplicate names (added 2026-11-30): `val.checkDOBAsWhole`
  (date ≤ today with star handling, `utilDates.validateDateOfBirth` star combinations) and
  `val.validateDuplicateName` (alias = real name) → `datePartsCompare`, `forbidIf`, `notEqualFields`;
  engine and schema get the new kinds (design §3); stored in `reviewed/imm5257/dob-whole.json`
  and `duplicate-name.json`, needs review
  - Test first: 2027-01-01 rejected, `1990/**/15` rejected, `****/**/**` accepted, alias equal to
    the name (any case, extra spaces) rejected, alias differing in one part accepted
  - _Requirements: 5.3, 5.4_
  - _Design: §3_
  - _Test: `tests/rule-engine-xfield.test.ts`, `tests/reviewed.test.ts`_

- [x] **2.7** Dates: `validateDateWithHiddenFields` → `dateCompare` + `splitDate` into
  - Done 2026-11-30: by X.1/X.2: `dateCompare` + `splitDate` from `validateCOR`/`PCOR`/`CWA`/`MaritalStatus`; prepare writes the parts (`tests/prepare.test.ts`). The 9 per-field exit scripts stay `unsupported`.
  `CORDates.*`, `PCRDatesR1/R2.*`, `CWADates.*`; prepare writes the derived parts. Page 1 has
  **9** exit scripts calling this function.
  - Test first: From after today → issue; valid From → `FromYr/FromMM/FromDD` in prepared datasets
    (round-trip via `getDatasetValue`)
  - _Requirements: 5.4, 5.5, 2.8_
  - _Design: §4.3_
  - _Test: `tests/rule-engine.test.ts`_

- [x] **2.8** FormCalc: the 5 barcode echoes → unsupported "barcode: generated by Adobe on
  - Done 2026-11-30: reason names the copied field ("FormCalc calculate copying Barcodes.PaperFormsBarcodeN"); the claim that Adobe generates the barcode is not made from the name. Mapping page 5 itself fails closed (five same-named bound `TextField1` fields), recorded as a test.
  Validate"; empty page-count scripts → inert
  - _Requirements: 2.5_
  - _Design: §4.3_
  - _Test: `tests/map-formcalc.test.ts`_

- [x] **2.9** Regenerate the model; coverage table in the commit description; phone re-check that
  - Done 2026-11-30: model regenerated after each step; coverage printed by `npm run map`; phone re-check is Adobe check 3.
  the new inline errors show
  - _Requirements: 2.7, 6.2_

- [x] **2.10 Cut decision 11-25:** second app (US court form) — cut unless 2.1–2.9 are done.
  - Done: cut on 2026-11-25 (recorded in product.md, Out of Scope).
  Record the decision in `product.md`.

### MCP server (Necropolis)

- [x] **M2.A** `tools/mcp-server/index.ts`: MCP server skeleton; registers the four tools;
  `inspect_form` calls the existing `inspectXfa` pipeline
  - Test first (`tests/mcp-server.test.ts`): server starts; `inspect_form` with the fixture PDF
    returns a report with the correct field count
  - _Requirements: 2.3_
  - _Design: §10_
  - _Test: `tests/mcp-server.test.ts`_

- [x] **M2.B** `get_script(somPath, event)`: reads the last-loaded template, returns source text,
  SHA-256, and surrounding context (parent subform, field caption)
  - Test first: `get_script("form1.Page1.PersonalDetails.UCIClientID", "validate")` returns the
    correct text and hash matching the hash in `interaction_model.json`
  - _Requirements: 2.3_
  - _Design: §10.2_
  - _Test: `tests/mcp-server.test.ts`_

- [x] **M2.C** `propose_rule(entry)`: validates against schema (hash matches template, citation is
  substring of source, cases non-empty, all `RuleImpl` kinds known) and writes to `reviewed/` on
  success
  - Test first: valid entry is written; hash mismatch → error; missing citation → error; empty
    cases → error; writing to a path outside `plugins/xfa/reviewed/` → error
  - _Requirements: 2.3, P2.1_
  - _Design: §10.2_
  - _Test: `tests/mcp-server.test.ts`_

- [x] **M2.D** `run_rule_tests()`: runs `npm test -- --test-name-pattern reviewed` and returns
  pass/fail counts; `.kiro/settings/mcp.json` updated with the necropolis server entry
  - Test first: when reviewed tests pass, returns `{pass: n, fail: 0}`
  - _Requirements: 2.3_
  - _Design: §10.3, §10.4_
  - _Test: `tests/mcp-server.test.ts`_

---

## M3: Cross-field rules, provenance UI, proof (Thu 11-26 → Sat 11-28)

- [x] **3.1** Engine: `Cond`, `enabledIf` (fixed point, `clearWhenDisabled`), `requiredIf`,
  - Done 2026-11-30: as X.1 (`enabledIf` fixed point, `clearWhenDisabled`, `requiredIf`; calculations are `splitDate` only, so no topological order was needed).
  topological calculate order; cycle → map error
  - Test first: P5.2 (A filled and B required → issue when B empty); disabled field excluded from
    validation and export
  - _Requirements: 5.4, P5.2_
  - _Design: §5.2_
  - _Test: `tests/rule-engine.test.ts`_

- [x] **3.2** Reviewed site entries for page-1 behaviour (agent-assisted via MCP, each with
  - Done 2026-11-30: as X.2 from the `validateForm` functions. VisaType "Transit" (targets page 3) is not translated and stays `unsupported`.
  citation and cases): AliasNameIndicator Yes/No, PCRIndicator Yes/No, SameAsCORIndicator Yes/No,
  CurrentCOR/PreviousCOR/CWA `Status` exit ("06" → Other required; "03–05" → dates required),
  PreviousCOR Row3 validate (any filled → all required), MaritalStatus exit ("01"/"03" → marriage
  date + spouse names). VisaType "Transit" targets page 3: recorded with reason "targets outside
  scope".
  - _Requirements: 2.3, 2.8, 5.4, 6.5_
  - _Design: §4.5_
  - _Test: `tests/reviewed.test.ts`_

- [x] **3.3** Dependency graph `dependencies` + tests (PCRIndicator → PreviousCOR row fields)
  - _Requirements: 2.8, 3.4_
  - _Design: §4.7_
  - _Test: `tests/map-deps.test.ts`_

- [x] **3.4** UI: hide/show on `fieldState.enabled` with the condition note; ⓘ skip-reason sheet;
  provenance detail on review (full hash, method, reason, ≤ 400-char excerpt stored at map time)
  - _Requirements: 6.5, 6.6, 7.3_
  - _Design: §6.2, §6.3_
  - _Test: `tests/review.test.ts`_

- [x] **3.5** `core/test-harness.ts` seeded generator (`PBT_SEED` replay) +
  `tests/properties.test.ts`: P4.1 × 100, P4.2 × 50, P5.1, P5.2, P6.1, P7.1, P7.2, P1.1, P1.2
  (P4.1/P4.2 × 100/50 run on the minimal synthetic form; P4.1 on IMM 5257 × 3, to keep `npm test` fast)
  - _Requirements: 9.1, 9.2, 9.3, P1.1, P1.2, P4.1, P4.2_
  - _Design: §8_
  - _Test: `tests/properties.test.ts`_

- [x] **3.6** Differential tests: run original `util.validateFormat` and `val.validateDOBYYYY` in
  `node:vm` with stubs; compare accept/reject with our rules on generated inputs
  - _Requirements: 2.3 (evidence for translations)_
  - _Design: §8_
  - _Test: `tests/differential.test.ts`_

- [x] **3.7** Verify R4.4: `PdfDocument.revisions()`; double fill → each `startxref` ≥ previous
  revision length
  - _Requirements: 4.4, P4.2_
  - _Design: §7_
  - _Test: `tests/verify.test.ts`_

- [x] **3.8** `npm run coverage` with 80% line + branch thresholds on `fill.ts`, `datasets.ts`,
  `rule-engine.ts` (and `core/picture.ts`). Measured 2026-11-30: lines 98.75%, branches 92.08%
  - _Requirements: P9.1_
  - _Design: §8_
  - _Test: `npm run coverage` exits 0_

- [ ] **3.9** Guardian check in Kiro: save a file in `plugins/xfa/src`, confirm the hook fires,
  then break a test and confirm the failure is shown; log to `docs/kiro-log.md`
  - _Requirements: 10.1–10.4, P10.1_
  - _Design: §9_

---

## M5: Page 2 (added 2026-11-30, before the 12-02 freeze)

Page 2 maps today (`npm run map -- … --scope form1.Page2`): 91 fields (72 input), 43 supported
rules (required + pictures), 115 unsupported. Adobe's first message after page 1 is page 2
question 11, so page 2 is the next scope. The app keeps page 1 only until P2.4 passes in Adobe.

- [x] **P2.1** Model and app scope `form1.Page1,form1.Page2`; step table for page 2 (marital
  - 2026-11-30: done via necropolis-kit K.9 (scope pages 1-2, steps.json).
  history, languages, passport, national ID, US card, contact, details of visit)
  - Test first: every page-2 field in exactly one step; map CLI and verify pass with both pages
- [x] **P2.2** Reviewed `validateForm` page-2 functions (agent-assisted via the Necropolis MCP
  - 2026-11-30: done via necropolis-kit K.10: page2-validate-form.json, page2-format-checks.json, page2-dob.json (needs review).
  server, `propose_rule`, then a person signs off): `validatePrevMarriedSection` (needs Page1
  MaritalStatus: cross-page condition), `validateLanguageSection`, `validatePassportSection`,
  `validateIdentityDocument`, `validateUSCard`
- [~] **P2.3** Reviewed contact functions: `validateMailingAddress`, `validateResidentialAddress`,
  - 2026-11-30: partly: page2-contact.json (residential address gate, P.O. box conflict, phone type exclusivity for phone, alternate phone and fax) and page2-email.json (needs review). Province/postal-code and phone-number formats are not translated and stay unsupported.
  `validateUniqueTelephone`, `validateTelephone`, `validateAlternateTelephone`, `validateFaxNumber`,
  `validateEmail` (+ util.validateFormat Phone, AreaCode, Email, PostalCode cases)
- [ ] **P2.4** Phone fill of pages 1–2 → Adobe Validate; record as check 4. Pass = first message
  is on page 3
- [x] **P2.5** `validateDetailsOfVisit` and the VisaType "Transit" rule that targets page 3: either
  - 2026-12-01: done with page 3: the Transit rule hides purpose, Other and funds (page3-validate-form.json, needs review).
  translated or listed with reason "targets outside scope"

## M6: Pages 3-5 (added 2026-12-01)

- [x] **P3.1** Scope pages 1-5; page-3 steps (visit, education, employment, background, consent);
  page 4 has no fields; page 5 (barcodes) is derived and listed as created by Adobe Reader
- [x] **P3.2** Page-3 translations through the MCP propose_rule tool code (needs review):
  validateDetailsOfVisit, validateEducation, validateEmployment, validateBackGroundInformation;
  open-text and funds checks
- [ ] **P3.3** Human review of the page 2-3 files, then Adobe check on all pages

## M4: Freeze (Sun 11-29 → Wed 12-02)

- [ ] **4.1** Full manual Adobe check (design §8 checklist) on a PDF downloaded from the phone;
  record the Validate result as observed in `docs/adobe-check.md`
  - _Requirements: 8.2_

- [x] **4.2** README: phone demo steps, honest scope ("IMM 5257 page 1"), unsupported-rule count,
  not-affiliated notice

- [ ] **4.3 Feature freeze 2026-12-02:** tag `freeze-2026-12-02`; from here, only fixes for red
  tests or demo blockers

---

## Post-freeze (12-03 → 12-04)

- [ ] **5.1** Demo video: phone fill → review with skipped rules → download → Adobe Reader

- [ ] **5.2 Submission 2026-12-04**

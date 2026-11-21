# Design: XFA Revival Core (Necropolis Kit)

Status: draft for review · Requirements: [requirements.md](./requirements.md) (approved, unchanged) ·
Feature freeze 2026-11-30 · Submission 2026-12-04

This design builds on the working spike in `plugins/xfa/src` (PDF reader, AESV2, incremental
writer, `fillXfa`, `inspectXfa`, `verifyFill`, `renderCheck`) and the 13 passing tests in `tests/`.
Nothing in that code path is rewritten. New code adds the interaction model, the map/verify/prepare
verbs on top of it, and the browser app.

---

## 1. What the real scripts look like (IMM 5257, version 01-11-2026)

The rule design comes from `npm run inspect -- fixtures/imm5257/imm5257e.pdf out/inspect` and a
sample of `out/inspect/packet_template.xml`. These findings drive the rest of this document.

### 1.1 Validation is a thin call into shared script objects

Almost every `<validate>` script is a single call into a **script object** declared in
`<variables>` (9 script objects: `val`, `util`, `utilDates`, `color`, `messages`, `validateForm`,
`LOVUtils`, `LOV`, `BC`):

```js
// form1.Page1.PersonalDetails.Name.FamilyName  <validate nullTest="error" scriptTest="warning">
//val.validateName(this);            ← commented out: inert
// form1.Page1.PersonalDetails.DOBYear  <validate nullTest="error">
val.validateDOBYYYY(this, ButtonsHeader.Age);
// form1.Page1.PersonalDetails.DOBDay
val.validateDOBDD(DOBYear, DOBMonth, this, ButtonsHeader.Age);
// form1.Page1.PersonalDetails.UCIClientID  <validate scriptTest="warning">
val.validateUCI(this);
```

The real logic is in the library. `val.validateName` trims the value, then calls
`util.validateFormat("Name", v)`, which is a regular expression:

```js
case "Name":  r = /^[a-zA-Za-zéàèùâêîôûëïöüæçœÉÀÈÙÂÊÎÔÛËÏÖÜÆÇŒ\r\s][a-zA-Z-'a-zéàè…ŒÆ\r\s]*$/
case "POB":   r = /^[a-zA-ZéàèùâêîôûëïöüæçœÉÀÈÙÂÊÎÔÛËÏÖÜÆÇŒ\'\-\s\,\.\/\&""]*$/
case "Digits": r.compile("^[0-9]+$");
case "Date":  r = /^[0-9]+$|^[*]+$/;
```

and `util.validateField("DOBYear", v)` is a numeric range (`1900 ≤ v ≤ today's year`, or all `*`).

**Consequence:** the unit of translation is the **library function**, not the call site. Each
library function used by the hero form gets one reviewed translation, keyed by the SHA-256 of its
source. Call sites are matched deterministically and bound to that translation (§4.3).

### 1.2 Inventory numbers that shape the plan

| Item | Whole form | Page 1 |
|---|---|---|
| `<validate>` scripts | 150 (83 distinct texts) | 34: 13 inert (empty or commented out), 20 single library calls, 1 with inline logic |
| `<validate>` elements | 176: 46 `nullTest="error"`, 22 `scriptTest="warning"` | 24 fields with `nullTest="error"` |
| `<calculate>` scripts | 15 JS + 4 empty FormCalc | none |
| FormCalc scripts | 5: `Barcodes.PaperFormsBarcodeN` echoes on Page 5, plus empty page-count scripts | none |
| `exit` / `click` / `change` / `initialize` with behaviour | many | 7 date checks via `val.validateDateWithHiddenFields`, 3 drop-down checks, 16 other exit, 9 click, 2 change, 4 initialize |
| `<picture>` | 103 | `num{99}` (DOB month/day), `date{YYYY-MM-DD}` (format/bind), `date{YYYY-MM-DD}\|date{YYYYMMDD}\|date{YYYY/MM/DD}` (ui/edit) |
| Choice lists | 35 | options come from `<bindItems ref="xfa.datasets.LOVFile.LOV.…[*]" labelRef="$" valueRef="lic">`, loaded at runtime from the `LOV` script object (an XML document, 507 KB) |

### 1.3 Real behaviour lives outside `<validate>`

Requirements 2, 5 and 6 talk about validate and calculate scripts, but in IMM 5257 a large part of
the observable behaviour is in **event scripts**:

- **Dates:** `exit` on every `dateTimeEdit` calls
  `val.validateDateWithHiddenFields(this, "<=", utilDates.getToday(), CORDates.FromYr, …)`. It checks
  the date against today and **writes the split year/month/day into hidden fields**
  (`PersonalDetails/CORDates/FromYr` …). The `<validate>` copy of the same call is commented out.
- **Enable/require:** `click` on the Yes/No `exclGroup`s and `exit` on status drop-downs call
  `util.enableField(X.somExpression, bool)` and `color.markRequired(X)`, for example
  "Previous country of residence = Yes → enable and require Country, Status, From, To".
- **Derived fields:** `ButtonsHeader.Age` is cleared by the DOB validators and recomputed by
  `validateForm.updateAge`.
- **UI-only:** `xfa.host.setFocus`, `color.markCorrect`, `xfa.host.messageBox`, `console.show()`.

The map verb therefore inventories validate, calculate, picture **and** the behavioural events
(`exit`, `click`, `change`, `initialize`, `ready`) of in-scope fields. Every one of those sources
ends up as a rule (supported / unsupported / needs-review) or as an *inert* entry with a reason.
None is dropped without a record (§4.6, P2.4 below).

### 1.4 Template SOM path ≠ data path

The template nests fields in subforms that do not exist in the data:

| Template SOM | Data path (datasets) |
|---|---|
| `form1.Page1.ButtonsHeader.Age` | `form1/Page1/Age` |
| `form1.Page1.PersonalDetails.Fragment1.PreviousCOR.Row2.Country` | `form1/Page1/PersonalDetails/PreviousCOR/Row2/Country` |
| `form1.Page1.PersonalDetails.AliasName.AliasNameIndicator.AliasNameIndicator` (exclGroup) | `…/AliasName/AliasNameIndicator/AliasNameIndicator` |

The model stores both. `fillXfa` keeps taking data paths, and provenance keeps template SOM paths.
The binding resolver (§4.2) computes the data path and fails closed on any binding it does not
model.

---

## 2. Components

```
                   DEVELOPER TIME (Node, agents allowed)                    APPLICANT TIME (browser, zero AI, zero upload)
 official PDF ──► inspect ──► map ─────────────► interaction_model.json ──► rule engine ─► step form ─► review gate ─► prepare ─► download
  (SHA pinned)    (exists)    │  ▲                   (data only)            (core)          (app)        (app)          (plugin)
                              │  └─ reviewed/imm5257/*.json  (agent-proposed, human-reviewed, cited, tested)
                              └──► verify (model integrity + fill structure + pdf.js render) ──► CI / guardian hook
```

| Verb / part | Location | Runs in | Status |
|---|---|---|---|
| **inspect** | `plugins/xfa/src/inspect.ts`, `cli/inspect.ts` | Node (browser-safe lib) | exists; add determinism and the field-count property test (R1) |
| **map** | `plugins/xfa/src/map/*.ts`, `cli/map.ts` | Node (browser-safe lib) | new (R2) |
| **verify** | `plugins/xfa/src/verify.ts` (+ `verify-model.ts`), `cli/verify.ts` | Node | extend (R2.1/2.2, R3, R4) |
| **prepare** | `plugins/xfa/src/prepare.ts` | Browser + Node tests | new (R8) |
| Interaction model types + runtime validator | `core/schema.ts` | both | new (R3) |
| Rule engine | `core/rule-engine.ts` | both | new (R5) |
| Picture clauses | `core/picture.ts` | both | new (R2.6, R5.2) |
| Provenance helpers | `core/provenance.ts` | both | new (R2.1, R7.3) |
| PBT harness | `core/test-harness.ts` | Node tests | new (R9) |
| App | `apps/ircc-visa/` | Browser (Vite) | new (R6, R7, R8) |
| Hooks | `.kiro/hooks/*.kiro.hook`, `tools/summon-plugin.ts` | Kiro / Node | new (R10, R11) |

`core/` knows nothing about XFA. It defines the model, evaluates rules and formats pictures.
XFA-specific parsing (SOM, script objects, bindItems, LOV) stays in `plugins/xfa`. The app
imports `core/` and `plugins/xfa/src/prepare.ts` only.

### Plugin contract (core/plugin.ts)

```ts
export interface PluginVerbs<Inspection> {
  inspect(original: Uint8Array): Promise<Inspection>;
  map(original: Uint8Array, opts: MapOptions): Promise<InteractionModel>;          // dev time
  verify(original: Uint8Array, model: InteractionModel): Promise<Check[]>;         // dev time
  prepare(original: Uint8Array, model: InteractionModel, values: ValueMap): Promise<Uint8Array>; // runtime
}
```

`Check` is the existing type from `plugins/xfa/src/verify.ts`. It moves to `core/schema.ts` and is
re-exported so current imports keep working. `tools/summon-plugin.ts` scaffolds exactly these four
verbs (R11).

---

## 3. Interaction model schema (`core/schema.ts`) — R3

Erasable TypeScript only (string-literal unions, no enums). The JSON on disk is
`fixtures/imm5257/interaction_model.json`. It is committed: it contains no official PDF bytes, only
paths, captions, option lists and hashes. A runtime validator `parseModel(json): InteractionModel`
mirrors the types exactly and is the single entry point for loading a model in the app and in tests
(P3.1, P2.3).

```ts
export const SCHEMA_VERSION = 1;

export type UiType =
  | "textEdit" | "checkButton" | "choiceList" | "picture" | "dateTimeEdit"
  | "button" | "barcode" | "numericEdit" | "signature" | "exclGroup";

export type RuleStatus = "supported" | "unsupported" | "needs-review";               // R2.7, R3.2
export type RuleType = "required" | "format" | "range" | "cross-field" | "picture" | "calculate"; // R3.2
export type TranslationMethod = "deterministic" | "agent-assisted" | "manual";       // R3.3
export type Severity = "error" | "warning";      // from <validate nullTest|scriptTest|formatTest="error|warning">

export interface FormMetadata {                                                     // R3.5
  formName: string;            // "IMM 5257 E"
  version: string;             // "01-11-2026"
  sha256: string;              // of the original official PDF, hex
  inspectedAt: string;         // ISO 8601
  mappedAt: string;            // ISO 8601
  templateSha256: string;      // of the decoded template packet, for P2.1 re-checks
  scope: string[];             // template SOM prefixes mapped, e.g. ["form1.Page1"]
  schemaVersion: typeof SCHEMA_VERSION;
}

export interface Option { value: string; label: string }   // value = what is written to datasets (e.g. LOV "lic")

export interface Field {                                                            // R3.1
  somPath: string;             // template SOM, e.g. "form1.Page1.PersonalDetails.Name.FamilyName"
  dataPath: string;            // datasets slash path passed to fillXfa, e.g. "form1/Page1/PersonalDetails/Name/FamilyName"
  uiType: UiType;
  caption: string;             // from <caption>, else <assist><speak>, else "" (never invented)
  required: boolean;           // static nullTest="error" (dynamic requiredness is a cross-field rule)
  maxChars: number | null;     // <value><text maxChars>
  role: "input" | "derived";   // derived = only written by calculate rules (hidden Yr/MM/DD, Age)
  section: string;             // step id, see §6.2
  options?: Option[];          // choiceList (from <items> or bindItems+LOV) and exclGroup (from child <items>)
  pictures?: { edit?: string; display?: string; data?: string }; // raw clauses; compiled rules reference them
  sourceSha256: string;        // SHA-256 of the serialized <field> element, so P2.2/P2.1 can re-locate it
}

export interface Provenance {                                                       // R2.1, R3.3
  sourceSomPath: string;       // template SOM of the element holding the source
  sourceEvent: string;         // "validate" | "calculate" | "picture" | "nullTest" | "exit" | "click" | …
  sourceKind: "script" | "picture" | "attribute" | "bindItems";
  scriptHash: string;          // SHA-256 (hex) of the source text, defined in §3.1
  language?: "javascript" | "formcalc";
  library?: { object: string; fn: string; fnHash: string }[]; // script-object functions the translation relies on
  translationMethod: TranslationMethod;
  reviewed?: { by: string; at: string; file: string };         // required when method ≠ "deterministic"
}

export interface Rule {                                                             // R3.2
  id: string;                  // stable: `${somPath}#${eventOrElement}#${scriptHash.slice(0,12)}#${n}`
  somPath: string;             // the field the rule is attached to (template SOM)
  eventOrElement: string;      // same vocabulary as Provenance.sourceEvent
  scriptHash: string;
  status: RuleStatus;
  ruleType: RuleType;
  severity: Severity;
  implementation: RuleImpl | null;   // null unless status is "supported" (or "needs-review" with a proposal)
  reason?: string;             // required when status ≠ "supported"
  message?: string;            // label from <validate><message> (e.g. "4. Date of Birth: Year"); never invented text
  provenance: Provenance;
}

export interface InertSource {        // a source that does nothing we must reproduce; recorded, not dropped
  somPath: string; eventOrElement: string; scriptHash: string;
  why: "empty" | "comments-only" | "ui-only" | "out-of-scope-target";
  detail?: string;                    // e.g. "xfa.host.setFocus(DOBMonth)"
}

export interface InteractionModel {
  form: FormMetadata;
  fields: Field[];
  rules: Rule[];
  inert: InertSource[];
  dependencies: Record<string, string[]>;   // somPath → somPaths whose rules read it (R2.8, R3.4)
  sections: { id: string; title: string; fields: string[] }[];   // ordered steps (R6.1)
  overrides: Override[];                    // R5.7: developer-reviewed promotions of needs-review rules
}

export interface Override { ruleId: string; scriptHash: string; by: string; at: string; note: string }
```

### 3.1 Source text and hashing (R2.1, P2.1)

`scriptHash = hex(SHA-256(UTF-8(sourceText)))`, computed with `crypto.subtle.digest` (browser-safe,
in `core/provenance.ts`). `sourceText` is defined per `sourceKind`:

| sourceKind | sourceText |
|---|---|
| `script` | `textContent` of the `<script>` element exactly as parsed by `@xmldom/xmldom` (entities decoded, no trimming, no newline normalization) |
| `picture` | `textContent` of the `<picture>` element |
| `attribute` | `` `${localName}@${attr}=${value}` ``, e.g. `validate@nullTest=error` |
| `bindItems` | `` `${ref}|${labelRef}|${valueRef}` `` plus `\n` and the SHA-256 of the `LOV` script object text |

Library functions (`Provenance.library[].fnHash`) hash the function's source text as cut from the
script object by the extractor (§4.3). That means a changed library function invalidates every
translation that depends on it, even when the call site is unchanged.

### 3.2 Rule implementations (data, not code) — P2.3

`RuleImpl` is a **closed** discriminated union. The engine has one interpreter per `kind`. An
unknown `kind` makes `parseModel` throw, and the engine never sees it (R9.5).

```ts
export type Ref = { field: string };                          // template SOM of another field
export type Operand = Ref | { literal: string } | { today: "date" | "year" };
export type Cond =
  | { op: "empty" | "notEmpty"; field: string }
  | { op: "equals" | "notEquals"; field: string; value: string }
  | { op: "in"; field: string; values: string[] }
  | { op: "all" | "any"; of: Cond[] }
  | { op: "not"; cond: Cond };

export type RuleImpl =
  | { kind: "required"; emptyValues: string[] }               // validateDropDown treats "null" as empty
  | { kind: "pattern"; source: string; flags: "" | "u"; normalize?: "trim"; allowEmpty: true; name: string } // util.validateFormat("Name")
  | { kind: "range"; min?: Operand; max?: Operand; numeric: true; alsoAllow?: string /* regex source, e.g. "^\\*{1,4}$" */ }
  | { kind: "dayOfMonth"; year: Ref; month: Ref; alsoAllow?: string }          // validateDOBDD
  | { kind: "dateCompare"; left: Ref; op: "<" | "<=" | ">" | ">="; right: Operand; format: string /* picture */ }
  | { kind: "requiredIf"; when: Cond; targets: string[] }                       // color.markRequired
  | { kind: "enabledIf"; when: Cond; targets: string[]; clearWhenDisabled: boolean } // util.enableField
  | { kind: "notEqualFields"; fields: string[]; normalize: "trim-casefold" }   // validateDuplicateName, if reviewed
  | { kind: "picture"; role: "edit" | "display" | "data"; clause: PictureClause }
  | { kind: "splitDate"; source: Ref; format: string; year: string; month: string; day: string } // validateDateWithHiddenFields
  | { kind: "clearIf"; when: Cond; target: string };                           // e.g. Age cleared by DOB validators
```

Regex sources are copied verbatim from the cited library text (the citation's `fnHash` covers
them). The engine compiles them with `new RegExp(source, flags)`. `parseModel` refuses any source
longer than 2 KB or containing back-references or lookbehind, which limits ReDoS. There is no
`eval`, no `Function`, and no string that is executed as code (P2.3). `verify` checks this
structurally by running every rule through `parseModel`.

---

## 4. Map pipeline (`plugins/xfa/src/map/`) — R2

```
inspectXfa(pdf) ─► template DOM ─► 4.1 scope + field table ─► 4.2 binding resolver (dataPath)
                                   │
                                   ├─► 4.3 sources: validate attrs, validate/calculate scripts, pictures,
                                   │       behavioural events, bindItems
                                   ▼
                     4.4 translator chain (first match wins; order fixed):
                       a. inert detector            → InertSource
                       b. blocklist                 → unsupported (reason)
                       c. deterministic translators → supported
                       d. reviewed translations     → supported | needs-review (hash mismatch)
                       e. fallback                  → unsupported "no translator"
                                   ▼
                     4.5 dependency graph  ─►  4.6 coverage assertion  ─►  interaction_model.json + map report
```

CLI: `npm run map -- <form.pdf> <out.json> [--scope form1.Page1] [--reviewed plugins/xfa/reviewed/imm5257]`.
It prints a coverage table (supported / needs-review / unsupported / inert by event) and exits
non-zero if §4.6 fails. Output is byte-stable: sorted keys, sorted arrays, and `mappedAt` comes from
`--now` in tests. This gives P1.1-style determinism for map too.

### 4.1 Scope and field table
Walk the template DOM. Record `field` and `exclGroup` elements under the `--scope` prefixes. Read
`ui` type, caption text (whitespace-collapsed; `<assist><speak>` as fallback, labelled as such),
`maxChars`, `nullTest`, pictures, `<items>`, and `bindItems`. `role = "derived"` when the field is
`presence="hidden"`/`invisible`, or when it has no UI and is the target of a translated
`calculate`/`splitDate`. Otherwise `role = "input"`. Buttons, barcodes and signatures are recorded
as fields with `role: "derived"` and are never written (the barcode is Adobe's job).

**Choice options (bindItems + LOV):** `xfa.datasets.LOVFile.LOV.<List>.<Item>[*]` with
`labelRef="$"` and `valueRef="lic"` is resolved against the XML in the `LOV` script object
(`<LOV><CountryOfCitizenshipList><CountryOfCitizenship lic="…">Label</…>`). This is a fixed data
lookup, not script execution, so it is *deterministic*. Any other bindItems ref shape becomes an
`unsupported` rule of type `format` with reason "dynamic list source", and the field falls back to
free text in the UI with that reason shown. Hierarchical lists filled by
`LOVUtils.setDDLFromLOV` (child lists that depend on a parent choice) are `needs-review` until a
reviewed translation exists.

### 4.2 Binding resolver
The data path is computed by XFA *normal* binding. Descend through named subforms. Treat unnamed
subforms and subforms with `<bind match="none">` as transparent for data. Use `<bind match="dataRef"
ref="$.A.B">` when present. Fields with `match="none"` have no data path and are never written.
`match="global"`, `$record` refs other than simple `$.a.b`, and repeated subforms (`occur max≠1`)
make the field `unsupported`: no data path, a reason, and it is excluded from export. Every computed
data path is checked against the actual datasets packet with `getDatasetValue` (P2.2). A miss is a
map error, not a warning.

### 4.3 Deterministic translators (no LLM) — R2.2, R2.5, R2.6

All of these are pure functions of template text plus committed data. They never call a model or
the network.

| Translator | Input | Output |
|---|---|---|
| `nullTest` | `<validate nullTest="error\|warning">` | `required` rule, `sourceKind: attribute`, severity from the attribute |
| `pictures` | `<picture>` under `ui`/`format`/`bind` | `picture` rule per role (§5.3) |
| `maxChars` | `<text maxChars="n">` | field property (enforced by `<input maxlength>` and by the engine as a `format` check) |
| `library-call` | script whose only statement (after stripping comments) is `val.F(args…);` or `var x = val.F(args…);` | the reviewed **library translation** for `val.F`, instantiated with bound arguments |
| `formcalc-echo` | FormCalc whose whole text is a single SOM reference (`Barcodes.PaperFormsBarcode1`) | `unsupported`, reason "barcode content: generated by Adobe Reader on Validate" (R2.5) |
| `formcalc-empty` | empty FormCalc (`CurrentPage`, `PageCount`) | inert |

**Library-call matching.** A small JS tokenizer (`map/js-tokens.ts`: strings, comments, regex
literals, punctuation) is enough here. It is not a JS parser. It recognises the exact statement
shapes above and nothing else. Arguments must be `this`, a dotted name (`ButtonsHeader.Age`,
`CORDates.FromYr`), a string literal or `utilDates.getToday()`. Dotted names resolve to template SOM
paths by XFA's implicit scoping: search the current container, then each ancestor. More than one
match, or none, makes the rule `unsupported` with reason "ambiguous SOM reference". Anything with
`[` + a variable, `resolveNode(` with concatenation, or `.somExpression` built from strings fails
the match and goes to the blocklist.

**Library translations** live in `plugins/xfa/reviewed/imm5257/library.json`:

```jsonc
{
  "object": "val", "fn": "validateName", "params": ["oField"],
  "fnHash": "<sha256 of the function source cut from the val script object>",
  "uses": [{ "object": "util", "fn": "validateFormat", "fnHash": "…", "case": "Name" },
           { "object": "util", "fn": "trim", "fnHash": "…" },
           { "object": "util", "fn": "checkLeadingSpace", "fnHash": "…" }],
  "rules": [{ "ruleType": "format", "impl": { "kind": "pattern", "normalize": "trim", "allowEmpty": true,
              "name": "util.validateFormat#Name", "source": "^[a-zA-Za-zéàè…\\r\\s][a-zA-Z-'a-zéàè…\\r\\s]*$", "flags": "" } }],
  "ignored": ["color.markCorrect/markIncorrect: UI colouring", "xfa.host.messageBox: we show our own inline error",
              "validateForm.setGlobFirstField: Adobe 'Validate' button focus"],
  "method": "agent-assisted", "reviewed": { "by": "<reviewer>", "at": "<ISO date>" },
  "cases": [{ "in": "NEFERTARI", "ok": true }, { "in": "O'NEIL-RÉE", "ok": true }, { "in": "R2D2", "ok": false }, { "in": "", "ok": true }]
}
```

A library entry is applied only if `fnHash` and every `uses[].fnHash` match the hashes recomputed
from the current template. If any differs, every call site using it becomes `needs-review` with
reason "library function changed since review". Translating a library function is agent-assisted
work done once at developer time. Applying it to its 20+ call sites is deterministic.

Page-1 library set (from §1.2): `val.validateUCI`, `validateDropDown`, `validateName`,
`validateOpenText`, `validatePOBText`, `validateDOBYYYY`, `validateDOBMM`, `validateDOBDD`,
`validateDateWithHiddenFields` (+ `validateDate`, `utilDates.reformatHelper`), and later
`validateDuplicateName`.

### 4.4 Blocklist → `unsupported` (R2.4)
Detected by the tokenizer anywhere in a source that did not match a translator. The reason string
names the feature found:

`xfa.resolveNode`/`resolveNodes` with a non-literal argument (dynamic SOM) · `xfa.layout.*` ·
`.presence =` / `.h =` / `.w =` (layout manipulation) · `xfa.host.*` other than `setFocus`/`messageBox` ·
`app.*`, `console.*` · `Net.*`, `SOAP`, `submit`, `xfa.connectionSet`, `launchURL` (network) ·
`eval`, `Function(`, `execEvent`, `execCalculate`, `execValidate` · writes to `globValidatePressed`
or other form variables (`variables`-scoped state) · `BC.*` (barcode).

### 4.5 Agent-assisted translations (stored, reviewed data) — R2.3
Scripts with inline logic (cross-field enable/require, date logic, status-dependent "Other") are
translated **once at developer time** with agent help and committed as data in
`plugins/xfa/reviewed/imm5257/sites/<section>.json`:

```jsonc
{
  "somPath": "form1.Page1.PersonalDetails.PCRIndicator.Yes", "event": "click",
  "scriptHash": "<sha256 of the exact click script>",
  "rules": [{ "ruleType": "cross-field", "severity": "error",
              "impl": { "kind": "enabledIf", "clearWhenDisabled": false,
                        "when": { "op": "equals", "field": "form1.Page1.PersonalDetails.PCRIndicator", "value": "Y" },
                        "targets": ["…PreviousCOR.Row2.Country", "…PreviousCOR.Row2.Status", "…Row2.FromDate", "…Row2.ToDate"] } },
            { "ruleType": "cross-field", "severity": "error",
              "impl": { "kind": "requiredIf", "when": { "op": "equals", "field": "…PCRIndicator", "value": "Y" }, "targets": ["…"] } }],
  "citation": "util.enableField(Fragment1.PreviousCOR.Row2.Country.somExpression, true); color.markRequired(...)",
  "library": [{ "object": "util", "fn": "enableField", "fnHash": "…" }],
  "method": "agent-assisted", "reviewed": { "by": "…", "at": "…" },
  "cases": [{ "values": { "…PCRIndicator": "Y" }, "expect": { "issues": ["…Row2.Country#required"] } },
            { "values": { "…PCRIndicator": "N" }, "expect": { "issues": [] } }]
}
```

Rules for this data:
1. **Exact hash binding.** An entry applies only when `scriptHash` equals the recomputed hash of the
   source at `somPath`/`event`. A mismatch gives `needs-review`, with the stored proposal kept in
   `implementation` (inactive, R5.7).
2. **Citation required.** `citation` is a verbatim excerpt of the source. `verify` checks that it
   is a substring of the hashed text.
3. **Tests required.** Each entry has at least one positive and one negative `case`.
   `tests/map.test.ts` runs every case through the real rule engine, so a reviewed translation
   without passing cases fails `npm test`.
4. **Partial translations are explicit.** If an entry covers only part of a script (for example it
   enables fields but does not reproduce the colour change), the untranslated behaviour is listed in
   `ignored` with a reason. Only UI-only behaviour may be ignored. If a behavioural part is left out,
   the whole entry must be `needs-review`.
5. **Never at runtime.** The app loads `interaction_model.json` only. The `reviewed/` folder is not
   bundled. `map` reads it and nothing at runtime does.

The agent workflow (Kiro session): `npm run map` lists unsupported sources. The developer asks the
agent to propose an entry for one source hash. The agent writes JSON with citation and cases, the
developer reviews it against the script, sets `reviewed`, and runs `npm test`. Prompts and
transcripts are not part of the model.

### 4.6 Coverage assertion (supports P2.1, R5.6, R7.2)
After translation, every source found in §4.3 must appear exactly once as a `Rule` or an
`InertSource`. `map` throws if any source is unaccounted for. This is how the design meets
"unsupported rules are shown, not hidden": nothing can be quietly left out.

### 4.7 Dependency graph — R2.8, R3.4
For each rule, collect every `field` referenced in `impl` (`Ref`, `Cond.field`, `targets`, `year`,
`month`). `dependencies[ref]` lists the `somPath` of every rule's owner and targets that must be
re-evaluated when `ref` changes. Unsupported rules contribute dependencies too, taken from the
resolved SOM names in their source when resolution is unambiguous. That way the review screen can
say "this skipped rule involves fields A and B".

---

## 5. Rule engine (`core/rule-engine.ts`) — R5

### 5.1 API

```ts
export interface EngineOptions { now: Date }              // injected: no hidden clock (P5.1)
export interface Issue { ruleId: string; somPath: string; caption: string; severity: Severity; code: string; message: string }
export interface SkippedRule { rule: Rule; fieldFilled: boolean }
export interface FieldState { enabled: boolean; required: boolean }
export interface Evaluation {
  values: ValueMap;                                 // input values + calculate outputs (derived fields)
  issues: Issue[];                                  // sorted by section order, then ruleId
  skipped: SkippedRule[];                           // every unsupported / needs-review rule (R5.6, R5.7)
  fieldState: Record<string, FieldState>;           // drives enable/required UI (R6.3, R6.5)
}
export function evaluate(model: InteractionModel, input: ValueMap, opts: EngineOptions): Evaluation;
export function evaluateField(model, input, somPath, opts): Evaluation;  // same result restricted to dependents
```

`ValueMap` is keyed by template SOM path. `prepare` converts it to data paths. `evaluate` is pure:
no I/O, no `Date.now()`, no `Math.random()`, and arrays come out in a fixed order (P5.1).

### 5.2 Evaluation order
1. **Load gate:** `parseModel` has already rejected unknown kinds and fields. The engine also
   asserts that each rule's `somPath` is in `fields`. A failure throws `EngineError("unknown-rule")`
   and the app shows a blocking error screen (R9.5).
2. **Status gate:** `status !== "supported"` → do not execute; push to `skipped` (R5.6). A
   `needs-review` rule runs only if `model.overrides` has an entry with the same `ruleId` **and**
   `scriptHash`. Overrides are written by a developer in reviewed data, never by the applicant
   (R5.7).
3. **Enable state:** apply `enabledIf` to a fixed point (at most `rules.length` passes; a cycle is
   a map error caught in verify). Values in disabled fields are excluded from validation and from
   export when `clearWhenDisabled`.
4. **Calculations:** `splitDate`, `clearIf` in dependency (topological) order; write only `derived`
   fields (R5.5).
5. **Validation:** `required` (static `field.required` plus `requiredIf`), `pattern`, `range`,
   `dayOfMonth`, `dateCompare`, `picture` (edit role), `notEqualFields` (R5.1–R5.4). Each produces at
   most one issue per rule. Required checks report `somPath` and `caption` (R5.1).

### 5.3 Picture clauses (`core/picture.ts`) — R2.6, R5.2
The compiler parses `category{pattern}` with `|` alternatives into a token list (`PictureClause`
data in the model). A runtime interpreter matches and formats; nothing is generated as code. It
covers exactly the clauses in IMM 5257, and anything else is `unsupported`:

| Clause | Used for | Match (regex derived from tokens) | Format |
|---|---|---|---|
| `num{99}` | DOB month/day (ui, format, bind) | `^\d{1,2}$` | left-pad to 2 (`3` → `03`) |
| `date{YYYY-MM-DD}` | format + bind of every date | `^\d{4}-\d{2}-\d{2}$` + calendar check | identity, from ISO |
| `date{YYYY-MM-DD}\|date{YYYYMMDD}\|date{YYYY/MM/DD}` | ui (edit) | any alternative | normalise to bind picture |
| `text{99999-9999}\|text{99999}` (+ bind `text{999999999}\|text{99999}`) | US ZIP, page 2 | per alternative | strip literal `-` for data |
| `num{zzzzzzzzzzzz9}` | phone ext, page 2 | `^\d{1,13}$` | no padding |
| `null{}\|num{$zzz,zzz,zzz,zz9.zz}` | funds, page 3 | empty, or currency | en_CA symbol/grouping from `localeSet` |

Roles: **edit** validates what the user typed, **display** formats it for the review screen,
**data** produces what goes into datasets. The app writes `data`-role output, which is what Adobe
expects when it reads the bind picture back. A property test checks
`parse(format(x)) = x` for every supported clause over generated values.

### 5.4 Fail-closed semantics in one place
- Unknown rule kind, unknown field, bad regex: **reject load** (no form shown).
- `unsupported` / `needs-review`: **not executed**, always listed in review (R7.2). Download needs
  explicit acknowledgement (§6.4).
- Supported rule with severity `error` failing: **blocks download**.
- Severity `warning` failing (XFA `scriptTest="warning"`, which Adobe lets the user dismiss): shown
  inline and on review, does not block. This matches the original form.
- A value for a field with no `dataPath` or `role: derived`: `prepare` throws.

---

## 6. Browser flow (`apps/ircc-visa/`) — R6, R7, R8

### 6.1 Build and hosting
- Vite with no UI framework: plain TypeScript and DOM, keeping with "minimal dependencies". `vite`
  is pinned to an exact version in `apps/ircc-visa/package.json` (dev dependency only). `.ts` import
  extensions work as is.
- The app imports `core/*.ts` and `plugins/xfa/src/prepare.ts` through relative paths.
  `@xmldom/xmldom` is pure JS and bundles as is. pdf.js is **not** bundled (it is used only in Node
  render checks).
- **Getting the official PDF:** at dev/build time a small Vite plugin copies the
  SHA-256-verified `fixtures/imm5257/imm5257e.pdf` (downloaded by `npm run fixtures`, gitignored)
  into the served assets. At runtime the app fetches it from its own origin once, before any
  personal data exists, and checks `sha256 === model.form.sha256`. On mismatch it refuses to start.
  Fallback: "Use my own copy" file picker (same hash check) for builds that do not ship the PDF.
- CSP meta: `default-src 'self'; connect-src 'self'; script-src 'self'`. No analytics, no fonts
  from CDNs, no service calls.
- **Phone demo:** `npm run dev -w apps/ircc-visa -- --host` serves on the LAN, and the phone opens
  `http://<laptop-ip>:5173`. Note: WebCrypto `crypto.subtle` exists only in **secure contexts**.
  `http://192.168.x.x` is *not* secure, so the LAN demo uses `vite --host` with a local HTTPS
  certificate (`@vitejs/plugin-basic-ssl`, pinned) or a static HTTPS deploy of `dist/`. Plain
  `localhost` is fine for desktop development.

### 6.2 Step-by-step form (R6.1–R6.6)
- `buildSteps(model)` (pure, in `apps/ircc-visa/src/steps.ts`) returns `model.sections` in order.
  Sections come from the template's top-level subforms under the scope, titled from the form's own
  section headers (`SectionHeader` draws, e.g. "Personal Details"). Page 1 becomes 7 steps:
  Application details (UCI, service language, visa type) · Name and other names · Sex, date and place
  of birth · Citizenship and current residence · Previous residence · Country where applying ·
  Marital status.
- One section per screen, a progress bar ("Step 3 of 7"), and large Back/Next buttons fixed at the
  bottom. Layout is a single column 16 px from the edges at 360 px width.
- Control mapping (R6.4): `textEdit` → `<input type=text maxlength>` (`inputmode=numeric` when the
  field's only pattern is digits/`num{}`), `dateTimeEdit` → `<input type=date>` (its value is
  already `YYYY-MM-DD`, the bind picture), `choiceList` → native `<select>` with model options,
  `exclGroup` of checkButtons → radio group, `numericEdit` → `inputmode=decimal`.
- Required marker (R6.3): `*` plus visually hidden "required", driven by `fieldState.required`, so
  dynamic `requiredIf` shows up too.
- Real-time validation (R6.2): on `input`, debounced 150 ms, run `evaluateField` and show the
  field's issues below it (`aria-describedby`). On `blur`, run the full `evaluate` so dependent
  fields update. Next is never blocked; issues are collected for review.
- Dependencies (R6.5): fields with `enabled=false` are hidden with a one-line note ("Shown when you
  answer Yes to 'previous countries of residence'"), using the cited rule's condition.
- Skip reasons (R6.6): a field with any skipped rule shows an ⓘ button. It opens a sheet with the
  reason and the provenance (SOM path, event, hash prefix, method). The same component is used on
  the review screen.
- Derived fields (`role: derived`) are not editable. They appear as read-only rows in their step
  ("Filled automatically: date parts for 'From'"), so every field is reachable (P6.1).
- State lives in memory only. Nothing is written to `localStorage`, because personal data on a
  shared phone is a real risk. A reload loses the draft, and the app warns about that once.

### 6.3 Review screen with provenance (R7)
- **Your answers** (R7.1, P7.1): every field with a non-empty value, in step order, showing caption
  and display-formatted value, each with an "Edit" link back to the step and field (R7.4).
- **Problems to fix:** `error` issues (block download), then `warning` issues.
- **Skipped validations** (R7.2, P7.2): every `unsupported`/`needs-review` rule. The ones on
  fields the user filled come first, under "Checks we could not run on your answers", and the rest
  follow under "Other checks on this page we did not run". Each row shows field caption, SOM path,
  event and reason. Tapping a row (R7.3) opens provenance: full `scriptHash`, `translationMethod`,
  reason, and the verbatim script excerpt (bundled into the model at map time as `excerpt`, at most
  400 characters, so the applicant can see the real source).
- **Gate** (R7.5): "Download PDF" is enabled only when there are zero `error` issues **and** the
  applicant ticks: "I understand the checks listed above were not run here, and that I must still
  open the PDF in Adobe Reader and press Validate." The ticked state resets when any value changes.
- Footer on every screen: "Not affiliated with IRCC. Not legal advice."

### 6.4 Export via `fillXfa` in the browser (R8) — `plugins/xfa/src/prepare.ts`

```ts
export async function prepareXfa(original: Uint8Array, model: InteractionModel, values: ValueMap,
                                 opts: { now: Date }): Promise<{ pdf: Uint8Array; filename: string; checks: Check[] }>
```

1. `sha256(original) === model.form.sha256`, else throw `PdfError("form-mismatch")`.
2. Re-run `evaluate`. If any `error` issue remains, throw (defence in depth behind the UI gate).
3. Map SOM → `dataPath`. Apply `data`-role pictures (`num{99}` padding, date normalisation). Drop
   disabled fields with `clearWhenDisabled`. Include derived outputs (split date parts). Reject
   any key not in the model.
4. `fillXfa(original, dataValues)`: the existing function, which already escapes XML through
   `XMLSerializer` (R8.3; covered by the `"NEFERTARI & <SONS>"` test) and rejects characters XML
   cannot store.
5. `verifyFill(original, pdf, dataValues)` in the browser (prefix, startxref, UR3 range, round-trip;
   all browser-safe). Any failed check → throw, and do not offer a broken file (P8.2).
6. Filename `imm5257-filled-YYYY-MM-DD.pdf` from `opts.now` in local time (R8.4).

The app wraps the bytes in a `Blob` (`application/pdf`), creates an object URL and clicks an
`<a download>`. iOS Safari saves it to Files, and Android saves it to Downloads. The phone cannot
finish the job: Adobe Acrobat on mobile does not render dynamic XFA. The demo step "opens in Adobe
with the values" happens in **desktop** Adobe Acrobat Reader after the file is moved from the phone
(AirDrop, email to self, or a cable). The UI says this plainly on the download screen.

No network during export (R8.5, P8.1): `prepare` uses only `Uint8Array`, `TextEncoder`,
`crypto.subtle`, `CompressionStream`/`DecompressionStream` (R8.1). Tests stub `globalThis.fetch` and
`XMLHttpRequest` to throw while `prepare` runs.

---

## 7. Verify — R4, plus model integrity

`verifyFill` (exists) covers R4.1–R4.3. Additions:

- **R4.4 incremental revisions:** walk the `/Prev` chain of the filled file and check that each
  revision's `startxref` ≥ the byte length of the revision before it. This needs a
  `PdfDocument.revisions()` helper; `document.ts` already follows `/Prev`.
- **`verifyModel(original, model)`** (`plugins/xfa/src/verify-model.ts`), run by `npm run verify --
  --model` and by the test suite on load (R9.4):
  - P2.1: recompute every `scriptHash` from the template at `provenance.sourceSomPath` and
    `sourceEvent`. Also check every library `fnHash`.
  - P2.2: every `dataPath` resolves in the datasets packet.
  - P2.3 / P3.1: `parseModel(JSON.parse(JSON.stringify(model)))` succeeds.
  - P3.2: no two rules share (`somPath`, `eventOrElement`) with different `scriptHash`.
  - Coverage (§4.6) re-run against the template.
  - No dependency cycles in `enabledIf`/calculate.
  - `form.sha256` equals the fixture's pinned SHA-256 in `tools/fetch-fixtures.ts`.

---

## 8. Testing strategy — R9

All tests use `node:test` and run under `npm test` (which runs `pretest` → fetch fixtures).
There are no new test dependencies.

| Layer | What | Files |
|---|---|---|
| Unit | schema validator accepts/rejects, each `RuleImpl` interpreter, picture parse/format, tokenizer, binding resolver, library-call matcher, SOM scoping, hashing | `tests/schema.test.ts`, `rule-engine.test.ts`, `picture.test.ts`, `map-*.test.ts` |
| Reviewed-data cases | every `cases[]` in `plugins/xfa/reviewed/**` runs through `evaluate` | `tests/reviewed.test.ts` |
| Differential (dev-only, Node) | runs the **original** library function (e.g. `util.validateFormat`, `val.validateDOBYYYY`) inside `node:vm` with stub `color`/`messages`/`xfa.host` objects and compares accept/reject with our rule on generated inputs. This is real evidence for "rule preservation" without trusting the translation. Applies to the pure library functions; ones that touch the XFA DOM stay in the case tests. | `tests/differential.test.ts` |
| Property-based | hand-rolled seeded generator in `core/test-harness.ts` (xorshift; seed printed on failure, `PBT_SEED=` to replay). Generates strings of 1–100 chars from a mix of ASCII, Latin-1 accents, `&<>'"` and emoji (no XML-forbidden code points), dates 1900–2100, choices from model options (R9.1). | `tests/properties.test.ts` |
| — P4.1 round-trip | 100 random value maps over page-1 data paths: `extract(fill(p, v)) = v` (R9.2) | |
| — P4.2 compose | 50 random pairs: `verify(p, fill(fill(p, v1), v2), v1 ∪ v2)` (R9.3) | |
| — P5.1 determinism, P5.2 cross-field, P7.1/P7.2 completeness, P6.1 reachability, P1.1/P1.2 inspect | generated value maps against the real IMM 5257 model | |
| — P8.2 prefix, P8.1 offline | `prepare` under a throwing `fetch` | |
| — P2.1 integrity | `verifyModel` once per model load (R9.4) | |
| — R9.5 fail-closed | model with an unknown rule kind / id → `parseModel` throws; engine with a forged rule → `EngineError` | |
| Coverage (P9.1) | `npm run coverage` = `node --test --experimental-test-coverage --test-coverage-include=plugins/xfa/src/fill.ts --test-coverage-include=plugins/xfa/src/datasets.ts --test-coverage-include=core/rule-engine.ts --test-coverage-lines=80 --test-coverage-branches=80 "tests/**/*.test.ts"` | |
| pdf.js render check | existing `renderCheck` on the output of `prepare` for the synthetic page-1 values. pdf.js (Firefox's XFA engine) must show each text value under its field name. Choice fields are checked only if pdf.js populates `bindItems`; otherwise they are listed as "Adobe-only" in the manual check rather than passed silently. Negative control (blank form fails) stays. | `tests/fill.test.ts`, `tests/prepare.test.ts` |
| Browser smoke | `vite build` succeeds. A Node test imports the built `prepare` chunk's source set and asserts it has no `node:` imports (R8.1). | `tests/browser-safety.test.ts` |
| Manual Adobe check | checklist in `docs/adobe-check.md`, recorded per run: Reader version and OS, SHA-256 of the file tested. (1) opens without the "extended features no longer available" warning (UR3 intact); (2) every page-1 value visible in the right box; (3) drop-downs show the label for the stored code; (4) hidden date parts consistent; (5) press **Validate** and record what Adobe reports, without claiming it passes; (6) Save in Reader still works. Run on the PDF downloaded **from the phone**. | `docs/adobe-check.md` |

Test data is only the fictional `synthetic_values.json` (extended for page 1) and generated values.

---

## 9. Hooks — R10, R11

**`.kiro/hooks/guardian.kiro.hook`**: `fileEdited` on `plugins/**/*.ts` and `core/**/*.ts` runs
`npm test` (R10.1). Kiro shows the command's output, and a non-zero exit is reported as a failure
(R10.2, R10.4). A passing run only adds a log entry; it opens no prompt or dialog (R10.3). The 2 s
in P10.1 is about the hook starting; the IMM 5257 suite itself takes longer (pdf.js render).

**`.kiro/hooks/summon-plugin.kiro.hook`**: `userTriggered`. It asks the agent to get a kebab-case
name from the user (R11.1) and run `node tools/summon-plugin.ts <name>`. That deterministic, tested
script:
- validates the name against `^[a-z][a-z0-9]*(-[a-z0-9]+)*$`; refuses `xfa` and existing
  directories with exit code **2** and no writes (P11.1);
- creates `plugins/<name>/src/{inspect,map,verify,prepare}.ts` with TODO stubs that throw
  "not implemented", and `plugins/<name>/cli/{inspect,map,verify}.ts` (R11.2, R11.3);
- creates `tests/<name>.test.ts` with one failing "not implemented" test (R11.4);
- adds `inspect:<name>`, `map:<name>`, `verify:<name>` to `package.json` scripts, preserving the
  file's 2-space formatting (R11.5).

Running the scaffolder makes the guardian go red on purpose: the new plugin starts with a failing
test.

---

## 10. Requirement traceability

| Req | Design § | Verified by |
|---|---|---|
| 1.1–1.5 | existing `inspect.ts`; 1.1 output already has UI-type counts, scripts by language/event, template export, picture count, encryption | `tests/inspect.test.ts` (new: P1.1 idempotence, P1.2 sum = total) |
| 2.1 | §3.1, §4 | P2.1 in `verifyModel` |
| 2.2 | §4.3 | `map-deterministic.test.ts` (runs with no network, no reviewed data) |
| 2.3 | §4.5 | `reviewed.test.ts` cases; citation substring check |
| 2.4 | §4.4 | blocklist unit tests with real snippets (`console.show()`, `this.h = …`, `JavaScriptMessage.presence = "hidden"`) |
| 2.5 | §4.3 formcalc rows | test on the 5 real FormCalc scripts |
| 2.6 | §5.3 | `picture.test.ts` + round-trip property |
| 2.7 | §3 `RuleStatus` | `parseModel` requires it |
| 2.8 | §4.7 | dependency test (PCRIndicator → PreviousCOR row fields) |
| 3.1–3.5 | §3 | `schema.test.ts`, P3.1 via `parseModel`, P3.2 in `verifyModel` |
| 4.1–4.3 | §7 (existing `verifyFill`) | existing tests |
| 4.4 | §7 revisions | `verify.test.ts` double fill |
| 5.1–5.5 | §5.2 | `rule-engine.test.ts` |
| 5.6, 5.7 | §5.2 steps 2, §5.4 | engine tests for skipped + override with stale hash |
| 6.1–6.6 | §6.2 | `steps.test.ts` (pure), phone demo |
| 7.1–7.5 | §6.3 | `review.test.ts` (pure view-model), phone demo |
| 8.1–8.5 | §6.4 | `prepare.test.ts`, `browser-safety.test.ts`, render check, Adobe check |
| 9.1–9.5 | §8 | `properties.test.ts`, `npm run coverage` |
| 10.1–10.4 | §9 | hook file + manual check in Kiro |
| 11.1–11.5 | §9 | `tests/summon-plugin.test.ts` (runs the script against a temp copy) |

## 11. Risks and decisions

- **Hidden date-part fields.** Adobe's own Validate logic reads `CORDates.*`. If `splitDate` is not
  translated by the demo date, the page-1 date fields are disabled in the app and listed as
  skipped, rather than writing dates without their parts. *Decision:* translate
  `validateDateWithHiddenFields` early (task 3.4).
- **`Age` / `AdultFlag`.** Recomputed by `validateForm.updateAge` (large function). It stays
  `unsupported` at first: derived, not written. The manual Adobe check records whether Validate
  recomputes it.
- **Library hash drift.** IRCC republishes forms. A new version changes `sha256` and the fixture
  fetch fails loudly. After re-pinning, changed library hashes turn rules into `needs-review`
  automatically.
- **Scope.** Page 1 only until the phone demo works end to end (product.md). The second app (US
  court form) is decided on **2026-11-25**, and this plan assumes it is cut unless milestone M2 is
  done by then.
- **No claims.** The app and README say "revived for this form", never "any XFA form", "first" or
  "ready to submit".

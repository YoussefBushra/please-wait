# Design: XFA Revival Core (Necropolis Kit)

> First draft by Claude (2026-11-21); reviewed and revised by Kiro.

Status: revised 2026-11-22 · Requirements: [requirements.md](./requirements.md) (approved, unchanged) ·
Feature freeze 2026-11-30 · Submission 2026-12-04

This design builds on the working spike in `plugins/xfa/src` (PDF reader, AESV2, incremental
writer, `fillXfa`, `inspectXfa`, `verifyFill`, `renderCheck`) and the passing tests in `tests/`.
Nothing in that code path is rewritten. New code adds the interaction model, the map/verify/prepare
verbs on top of it, and the browser app.

---

## 1. What the real scripts look like (IMM 5257, version 01-11-2026)

The rule design comes from `npm run inspect -- fixtures/imm5257/imm5257e.pdf out/inspect` and
direct analysis of `out/inspect/packet_template.xml`. All numbers below were verified by running
query scripts against the real file on 2026-11-22.

### 1.1 Validation is a thin call into shared script objects

Almost every `<validate>` script is a single call into a **script object** declared at the
`form1` level (9 script objects total: `val`, `util`, `utilDates`, `color`, `messages`,
`validateForm`, `LOVUtils`, `LOV`, `BC`):

```js
// form1.Page1.PersonalDetails.DOBYear  <validate nullTest="error">
val.validateDOBYYYY(this, ButtonsHeader.Age);
// form1.Page1.PersonalDetails.DOBDay
val.validateDOBDD(DOBYear, DOBMonth, this, ButtonsHeader.Age);
// form1.Page1.PersonalDetails.UCIClientID  <validate scriptTest="warning">
val.validateUCI(this);
// form1.Page1.PersonalDetails.Name.FamilyName  <validate nullTest="error" scriptTest="warning">
//val.validateName(this);            ← commented out: inert
```

The real logic is in the library. `val.validateName` trims the value, then calls
`util.validateFormat("Name", v)`, which is a regular expression. `util.validateField("DOBYear", v)`
is a numeric range check.

**Consequence:** the unit of translation is the **library function**, not the call site. Each
library function used by the hero form gets one reviewed translation, keyed by the SHA-256 of its
source. Call sites are matched deterministically and bound to that translation (§4.3).

### 1.2 Inventory numbers that shape the plan

These numbers come from direct query of `packet_template.xml`. "Page 1" means the content under
`<subform name="Page1">` up to but not including `<subform name="Page2">`.

| Item | Whole form | Page 1 only |
|---|---|---|
| `<validate>` elements | 176 (46 `nullTest="error"`) | **41** (16 `nullTest="error"`, 13 `scriptTest="warning"`) |
| `<validate>` scripts | 150 (see below) | **33**: 13 inert (empty or commented out), **19 single library calls**, 1 with inline logic |
| `<calculate>` scripts | 15 JS + 4 empty FormCalc | 0 |
| FormCalc scripts | 5: `Barcodes.PaperFormsBarcodeN` echoes (Page 5), plus empty `PageCount`/`CurrentPage` | 0 on page 1 |
| Event scripts with behaviour (exit, click, change, initialize, ready) | many | exit: **32** (of which **9** call `val.validateDateWithHiddenFields`); click: **9**; change: **2**; initialize: **4**; ready: **1** |
| `<picture>` elements | 103 | **33** (3 distinct clauses) |
| Distinct picture clauses | **7** (whole form) | **3** on page 1: `num{99}`, `date{YYYY-MM-DD}`, `date{YYYY-MM-DD}\|date{YYYYMMDD}\|date{YYYY/MM/DD}` |
| Choice lists (LOV) | 35 | 13 `bindItems` elements on page 1; options resolved from `LOV` script object |

The design table in the previous draft cited "34 validate scripts, 13 inert, 20 single library
calls, 1 with inline logic" and "7 date checks". The correct figures are those above. The
`nullTest="error"` count on page 1 is 16, not 24 as an earlier draft implied.

### 1.3 Real behaviour lives outside `<validate>`

Requirements 2, 5 and 6 talk about validate and calculate scripts, but in IMM 5257 a large part of
the observable behaviour is in **event scripts**:

- **Dates:** `exit` on every `dateTimeEdit` calls
  `val.validateDateWithHiddenFields(this, "<=", utilDates.getToday(), CORDates.FromYr, …)`. It
  checks the date against today and **writes the split year/month/day into hidden fields**
  (`PersonalDetails/CORDates/FromYr`, etc.). The `<validate>` copy of the same call is commented
  out. There are **9** such exit scripts on page 1.
- **Enable/require:** `click` on Yes/No `exclGroup`s and `exit` on status drop-downs call
  `util.enableField(X.somExpression, bool)` and `color.markRequired(X)`. Example:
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

| Template SOM | Data path (datasets) | Why |
|---|---|---|
| `form1.Page1.ButtonsHeader.Age` | `form1/Page1/Age` | `ButtonsHeader` has `<bind match="none">` → transparent for data |
| `form1.Page1.PersonalDetails.Fragment1.PreviousCOR.Row2.Country` | `form1/Page1/PersonalDetails/PreviousCOR/Row2/Country` | `Fragment1` is unnamed in data binding |
| `form1.Page1.PersonalDetails.AliasName.AliasNameIndicator.AliasNameIndicator` (exclGroup) | `…/AliasName/AliasNameIndicator/AliasNameIndicator` | exclGroup binding is by name chain |

The model stores both. `fillXfa` keeps taking data paths; provenance keeps template SOM paths.
The binding resolver (§4.2) computes the data path and fails closed on any binding it does not
model.

### 1.5 LOV (choice list) structure

`bindItems` elements use `ref="xfa.datasets.LOVFile.LOV.<ListName>.<ItemName>[*]"`,
`labelRef="$"` (the element's text content), and `valueRef="lic"` (the `lic` attribute). Example:

```xml
<CountryOfCitizenshipList>
  <CountryOfCitizenship lic=""/>
  <CountryOfCitizenship lic="081">Albania</CountryOfCitizenship>
  <CountryOfCitizenship lic="252">Afghanistan</CountryOfCitizenship>
  ...
</CountryOfCitizenshipList>
```

The `LOV` script object contains a 507 KB XML string. Resolving it is a fixed data lookup (no
script execution), so it is deterministic. The resolver walks the decoded XML, extracts
`{value: lic, label: textContent}` pairs, and drops entries where both are empty (the placeholder
row). Any `bindItems` whose `ref` does not match the `xfa.datasets.LOVFile.LOV.*[*]` pattern
becomes an `unsupported` rule with reason "dynamic list source".

---

## 2. Components

```
                   DEVELOPER TIME (Node, agents allowed)                    APPLICANT TIME (browser, zero AI, zero upload)
 official PDF ──► inspect ──► map ─────────────► interaction_model.json ──► rule engine ─► step form ─► review gate ─► prepare ─► download
  (SHA pinned)    (exists)    │  ▲                   (data only)            (core)          (app)        (app)          (plugin)
                              │  └─ reviewed/imm5257/*.json  (agent-proposed, human-reviewed, cited, tested)
                              │  ▲
                              └──┘ Necropolis MCP server (§10)
                              └──► verify (model integrity + fill structure + pdf.js render) ──► CI / guardian hook
```

| Verb / part | Location | Runs in | Status |
|---|---|---|---|
| **inspect** | `plugins/xfa/src/inspect.ts`, `cli/inspect.ts` | Node (browser-safe lib) | exists; add determinism and field-count property test (R1) |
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
| **Necropolis MCP server** | `tools/mcp-server/` | Node (developer only) | new (§10) |

`core/` knows nothing about XFA. It defines the model, evaluates rules and formats pictures.
XFA-specific parsing (SOM, script objects, bindItems, LOV) stays in `plugins/xfa`. The app
imports `core/` and `plugins/xfa/src/prepare.ts` only.

### Plugin contract (`core/plugin.ts`)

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

export interface Option { value: string; label: string }   // value = lic attribute; label = element text

export interface Field {                                                            // R3.1
  somPath: string;             // template SOM, e.g. "form1.Page1.PersonalDetails.Name.FamilyName"
  dataPath: string;            // datasets slash path passed to fillXfa
  uiType: UiType;
  caption: string;             // from <caption>, else <assist><speak>, else "" (never invented)
  required: boolean;           // static nullTest="error" (dynamic requiredness is a cross-field rule)
  maxChars: number | null;     // <value><text maxChars>
  role: "input" | "derived";   // derived = only written by calculate rules (hidden Yr/MM/DD, Age)
  section: string;             // step id, see §6.2
  options?: Option[];          // choiceList (from bindItems+LOV) and exclGroup (from child <items>)
  pictures?: { edit?: string; display?: string; data?: string }; // raw clauses; compiled rules reference them
  sourceSha256: string;        // SHA-256 of the serialized <field> element, for P2.2/P2.1 re-checks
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
  somPath: string;             // the field or container the rule is attached to (template SOM)
  eventOrElement: string;      // same vocabulary as Provenance.sourceEvent
  scriptHash: string;
  status: RuleStatus;
  ruleType: RuleType;
  severity: Severity;
  implementation: RuleImpl | null;   // null unless status is "supported" (or "needs-review" with a proposal)
  reason?: string;             // required when status ≠ "supported"
  message?: string;            // label from <validate><message> (e.g. "4. Date of Birth: Year"); never invented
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
  /** Template SOM paths of subforms that carry scripts (e.g. "form1" for form-level events).
   *  Rules may attach to these paths in addition to fields. */
  containers: string[];
}

export interface Override { ruleId: string; scriptHash: string; by: string; at: string; note: string }
```

**Additions 2026-11-30 (task 2.11), from the DOB and duplicate-name scripts:**

- `Cond` gains `{ op: "matches"; field; source }`: the trimmed value matches the regex `source`
  (same limits as `pattern`: no back-references or lookbehind). Needed for `util.hasAlphas`
  (`!/^[0-9]*$/`).
- `RuleImpl` gains `{ kind: "forbidIf"; when: Cond }`: an issue when `when` holds. Used for the
  star combinations `utilDates.validateDateOfBirth` rejects.
- `RuleImpl` gains `{ kind: "datePartsCompare"; year; month; day: Ref; op; right: { today: "date" } }`:
  compares a date held in three boxes, following `utilDates.dateCompareWithStars`: a non-numeric
  year passes; a non-numeric month compares the year only; a non-numeric day compares year and
  month. Any part empty → not checked (the required rules report it).
- `notEqualFields` semantics are fixed as: `fields` is `[a1…an, b1…bn]`; an issue when every
  `ai` equals `bi` after trim + upper-case and the `b` values are not all empty
  (`val.validateDuplicateName`).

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
script object by the extractor (§4.3). A changed library function invalidates every translation
that depends on it, even when the call site is unchanged.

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
`maxChars`, `nullTest`, pictures, `<items>`, and `bindItems`. `role = "derived"` when the field has
`presence="hidden"` or `presence="invisible"`, or `access="protected"` / `readOnly` /
`nonInteractive`, or when it has no UI and is the target of a translated
`calculate`/`splitDate`. Otherwise `role = "input"`. Buttons, barcodes and signatures are recorded
as fields with `role: "derived"` and are never written (the barcode is Adobe's job).

Also record subforms under the scope that carry event scripts (e.g. `form1`, `form1.Page1`), stored
in `containers[]`. Rules that attach to subforms (not fields) reference these paths.

**Choice options (bindItems + LOV):** `xfa.datasets.LOVFile.LOV.<List>.<Item>[*]` with
`labelRef="$"` (element text content) and `valueRef="lic"` (the `lic` attribute) is resolved
against the XML in the `LOV` script object. The LOV XML contains items like
`<CountryOfCitizenship lic="081">Albania</CountryOfCitizenship>`. The resolver decodes the
embedded XML entities, extracts `{value: lic, label: textContent}` pairs, and drops entries where
both are empty (the placeholder row). This is a fixed data lookup, not script execution, so it is
*deterministic*. Any other `bindItems` ref shape becomes an `unsupported` rule with reason "dynamic
list source", and the field falls back to free text in the UI.

### 4.2 Binding resolver

The data path is computed by XFA *normal* binding. Descend through named subforms. Treat unnamed
subforms and subforms with `<bind match="none">` as transparent for data (this is why `ButtonsHeader`
drops out of the Age data path). Use `<bind match="dataRef" ref="$.A.B">` when present. Fields with
`match="none"` have no data path and are never written. `match="global"`, `$record` refs other than
simple `$.a.b`, and repeated subforms (`occur max≠1`) make the field `unsupported`. Every computed
data path is checked against the actual datasets packet with `getDatasetValue` (P2.2). A miss is a
map error, not a warning.

### 4.3 Deterministic translators (no LLM) — R2.2, R2.5, R2.6

All of these are pure functions of template text plus committed data.

| Translator | Input | Output |
|---|---|---|
| `nullTest` | `<validate nullTest="error\|warning">` | `required` rule, `sourceKind: attribute`, severity from the attribute |
| `pictures` | `<picture>` under `ui`/`format`/`bind` | `picture` rule per role (§5.3) |
| `maxChars` | `<text maxChars="n">` | field property (enforced by `<input maxlength>` and engine as `format` check) |
| `library-call` | script whose only statement (after stripping comments) is `val.F(args…);` | reviewed library translation for `val.F`, instantiated with bound arguments |
| `formcalc-echo` | FormCalc whose whole text is a single SOM reference | `unsupported`, reason "barcode content: generated by Adobe Reader on Validate" (R2.5) |
| `formcalc-empty` | empty FormCalc (`CurrentPage`, `PageCount`) | inert |

**Library-call matching.** A small JS tokenizer (`map/js-tokens.ts`) recognises single-statement
calls and nothing else. Arguments must be `this`, a dotted name (`ButtonsHeader.Age`), a string
literal, or `utilDates.getToday()`. Dotted names resolve to template SOM paths by XFA's implicit
scoping: search the current container, then each ancestor. More than one match, or none, → unsupported
with reason "ambiguous SOM reference". Anything with `[` + a variable, `resolveNode(` with
concatenation, or `.somExpression` built from strings fails the match and falls through to the
blocklist.

**Library translations** live in `plugins/xfa/reviewed/imm5257/library.json`:

```jsonc
{
  "object": "val", "fn": "validateName", "params": ["oField"],
  "fnHash": "<sha256 of the function source cut from the val script object>",
  "uses": [{ "object": "util", "fn": "validateFormat", "fnHash": "…", "case": "Name" }],
  "rules": [{ "ruleType": "format", "impl": { "kind": "pattern", "normalize": "trim", "allowEmpty": true,
              "name": "util.validateFormat#Name", "source": "^[a-zA-Za-zéàè…\\r\\s][a-zA-Z-'a-zéàè…\\r\\s]*$", "flags": "" } }],
  "ignored": ["color.markCorrect/markIncorrect: UI colouring", "xfa.host.messageBox: we show our own inline error"],
  "method": "agent-assisted", "reviewed": { "by": "<reviewer>", "at": "<ISO date>" },
  "cases": [{ "in": "NEFERTARI", "ok": true }, { "in": "O'NEIL-RÉE", "ok": true }, { "in": "R2D2", "ok": false }]
}
```

A library entry is applied only if `fnHash` and every `uses[].fnHash` match the hashes recomputed
from the current template. If any differs, every call site becomes `needs-review` with reason
"library function changed since review".

Page-1 library set (from §1.2): `val.validateUCI`, `validateDropDown`, `validateName`,
`validateOpenText`, `validatePOBText`, `validateDOBYYYY`, `validateDOBMM`, `validateDOBDD`,
`validateDateWithHiddenFields` (+ `validateDate`, `utilDates.reformatHelper`).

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
translated **once at developer time** with agent help through the Necropolis MCP server (§10) and
committed as data in `plugins/xfa/reviewed/imm5257/sites/<section>.json`:

```jsonc
{
  "somPath": "form1.Page1.PersonalDetails.PCRIndicator.Yes", "event": "click",
  "scriptHash": "<sha256 of the exact click script>",
  "rules": [{ "ruleType": "cross-field", "severity": "error",
              "impl": { "kind": "enabledIf", "clearWhenDisabled": false,
                        "when": { "op": "equals", "field": "form1.Page1.PersonalDetails.PCRIndicator", "value": "Y" },
                        "targets": ["…PreviousCOR.Row2.Country", "…Row2.Status", "…Row2.FromDate", "…Row2.ToDate"] } },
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
   source at `somPath`/`event`. A mismatch gives `needs-review`, keeping the stored proposal in
   `implementation` (inactive; R5.7).
2. **Citation required.** `citation` is a verbatim excerpt of the source. `verify` checks that it
   is a substring of the hashed text.
3. **Tests required.** Each entry has at least one positive and one negative `case`.
   `tests/map.test.ts` runs every case through the real rule engine, so a reviewed translation
   without passing cases fails `npm test`.
4. **Partial translations are explicit.** If an entry covers only part of a script, the untranslated
   behaviour is listed in `ignored` with a reason. Only UI-only behaviour may be ignored.
5. **Never at runtime.** The app loads `interaction_model.json` only. The `reviewed/` folder is not
   bundled.

**Form-level Validate functions (added 2026-11-30 after the first Adobe check).** Adobe's
Validate button runs `validateCompletedForm()` in the `validateForm` script object (under `form1`
`<variables>`). For page 1 it calls `validateNames`, `validateCOR`, `validatePCOR`, `validateCWA`
and `validateMaritalStatus`, which **clear** answers they consider contradictory (for example the
alias Yes/No answer when it is No but alias names are filled, or a Status when "Other" text is
filled but the status is not "06"). These functions are the source of truth for page-1 cross-field
behaviour, so reviewed entries may cite them instead of the per-field click/exit scripts:

```jsonc
// plugins/xfa/reviewed/imm5257/validate-form.json
{ "source": { "somPath": "form1", "event": "variables", "script": "validateForm",
              "scriptHash": "<sha256 of the whole script object>" },
  "translatedBy": "Kiro (agent-assisted)", "method": "agent-assisted",
  "reviewed": null,                       // or { "by": "<person>", "at": "<ISO date>" }
  "entries": [{ "fn": "validateNames", "fnHash": "<sha256 of the cut function>",
                "citation": "<verbatim excerpt of the function>",
                "rules": [{ "id": "…", "owner": "<field SOM>", "ruleType": "cross-field",
                            "severity": "error", "impl": { "kind": "enabledIf", … } }],
                "ignored": ["color.mark*: UI colouring", …],
                "cases": [{ "values": { … }, "expect": { "enabled": { … }, "issues": [ … ] } }] }] }
```

An entry may also list `alsoFunctions` (`script`, `fn`, `fnHash`, `citation`) for wrapper and
caller functions in other script objects (e.g. `val.validateName` and the `validateForm` caller
for a `util.validateFormat` case). An entry may also list `extraSources` (`somPath`, `event`, `scriptHash`, `citation`) when the
function triggers a field script, e.g. `oPCORInd.Yes.execEvent("click")`. Rules built from these
entries carry `provenance.translatedBy` (pdf-rules: every translated rule names its translator).
`map` binds an entry only when `scriptHash`, `fnHash` and every `extraSources[].scriptHash` match the current template; a
mismatch gives `needs-review` with reason "source changed since translation". An entry with
`reviewed: null` also gives `needs-review` with reason "translation not yet reviewed by a person":
the engine skips it until a person signs it off. The per-field click/exit scripts these entries
supersede stay in the model as `unsupported` (they are still not executed); the review screen
lists them as before.

### 4.6 Coverage assertion (supports P2.1, R5.6, R7.2)

After translation, every source found in §4.3 must appear exactly once as a `Rule` or an
`InertSource`. `map` throws if any source is unaccounted for. This is the enforcement point for
"unsupported rules are shown, not hidden": nothing can be quietly left out.

### 4.7 Dependency graph — R2.8, R3.4

For each rule, collect every `field` referenced in `impl` (`Ref`, `Cond.field`, `targets`, `year`,
`month`). `dependencies[ref]` lists the `somPath` of every rule's owner and targets that must be
re-evaluated when `ref` changes. Unsupported rules contribute dependencies too, taken from resolved
SOM names in their source when resolution is unambiguous.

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
   asserts that each rule's `somPath` is in `fields` or `containers`. A failure throws
   `EngineError("unknown-rule")` and the app shows a blocking error screen (R9.5).
2. **Status gate:** `status !== "supported"` → do not execute; push to `skipped` (R5.6). A
   `needs-review` rule runs only if `model.overrides` has an entry with the same `ruleId` **and**
   `scriptHash`. Overrides are written by a developer in reviewed data, never by the applicant.
3. **Enable state:** apply `enabledIf` to a fixed point (at most `rules.length` passes; a cycle is
   a map error caught in verify). Values in disabled fields with `clearWhenDisabled` are excluded
   from validation and from export.
4. **Calculations:** `splitDate`, `clearIf` in dependency (topological) order; write only `derived`
   fields (R5.5).
5. **Validation:** `required` (static `field.required` plus `requiredIf`), `pattern`, `range`,
   `dayOfMonth`, `dateCompare`, `picture` (edit role), `notEqualFields` (R5.1–R5.4). Each produces
   at most one issue per rule. Required checks report `somPath` and `caption` (R5.1).

### 5.3 Picture clauses (`core/picture.ts`) — R2.6, R5.2

The compiler parses `category{pattern}` with `|` alternatives into a token list (`PictureClause`
data in the model). A runtime interpreter matches and formats; nothing is generated as code. It
covers exactly the clauses found in `packet_template.xml`, and anything else is `unsupported`:

| Clause | Pages | Match | Format |
|---|---|---|---|
| `num{99}` | Page 1 (DOB month/day) | `^\d{1,2}$` | left-pad to 2 (`3` → `03`) |
| `date{YYYY-MM-DD}` | Page 1 (format + bind of every date) | `^\d{4}-\d{2}-\d{2}$` + calendar check | identity, from ISO |
| `date{YYYY-MM-DD}\|date{YYYYMMDD}\|date{YYYY/MM/DD}` | Page 1 (ui/edit) | any alternative | normalise to bind picture |
| `text{99999-9999}\|text{99999}` | Page 2 (US ZIP) | per alternative | strip literal `-` for data |
| `text{999999999}\|text{99999}` | Page 2 (US ZIP bind) | per alternative | identity |
| `num{zzzzzzzzzzzz9}` | Page 2 (phone ext) | `^\d{1,13}$` | no padding |
| `null{}\|num{$zzz,zzz,zzz,zz9.zz}` | Page 3 (funds) | empty, or currency | en_CA symbol/grouping from `localeSet` |

The last four clauses are outside page-1 scope. They must be supported before any page-2+
demo but are `unsupported` in M1. A property test checks `parse(format(x)) = x` for every
supported clause over generated values.

Roles: **edit** validates what the user typed, **display** formats it for the review screen,
**data** produces what goes into datasets (what Adobe expects from the bind picture).

Changed 2026-11-30: a value that does not fit the **data** picture is not an error by itself. XFA
stores a value it cannot format with the bind picture unformatted, and IMM 5257 relies on that:
the DOB month and day carry `num{99}` but the form's scripts accept `**` (unknown). Such values are
written as entered; the translated script rules (e.g. DOB `range`) decide whether they are valid.
The same holds for the edit picture. The only picture *check* is XFA's `formatTest`: the
edit-normalised value must fit the **display** picture, with the severity of
`<validate formatTest>` (XFA default `warning`, so it is shown but does not block download).

### 5.4 Fail-closed semantics

- Unknown rule kind, unknown field, bad regex: **reject load** (no form shown).
- `unsupported` / `needs-review`: **not executed**, always listed in review (R7.2). Download needs
  explicit acknowledgement (§6.3).
- Supported rule with severity `error` failing: **blocks download**.
- Severity `warning` failing (`scriptTest="warning"`, which Adobe lets the user dismiss): shown
  inline and on review, does not block. This matches the original form.
- A value for a field with no `dataPath` or `role: derived`: `prepare` throws.

---

## 6. Browser flow (`apps/ircc-visa/`) — R6, R7, R8

### 6.1 Build and hosting

- Vite with no UI framework: plain TypeScript and DOM. `vite` is pinned to an exact version in
  `apps/ircc-visa/package.json` (dev dependency only).
- The app imports `core/*.ts` and `plugins/xfa/src/prepare.ts` through relative paths.
  `@xmldom/xmldom` is pure JS and bundles as is. pdf.js is **not** bundled (Node render checks only).
- **Getting the official PDF:** at dev/build time a small Vite plugin reads the SHA-256-verified
  `fixtures/imm5257/imm5257e.pdf` and exposes it as a virtual module (`virtual:official-pdf`, base64).
  The app decodes it in memory and checks `sha256 === model.form.sha256` before any personal data
  exists. On mismatch it refuses to start. Fallback: "Use my own copy" file picker (same hash
  check). Embedding avoids a runtime `fetch`, so `connect-src 'none'` holds without an exception
  (an earlier draft fetched the PDF from the app's own origin, which `connect-src 'none'` blocks).
- CSP meta: `default-src 'self'; connect-src 'none'; script-src 'self'`. No analytics, no CDN fonts.
  Note: `connect-src 'none'` (not `'self'`): the app makes no network calls at all, including to
  its own origin, once the initial page load completes.
- **Phone demo:** `npm run dev -w apps/ircc-visa -- --host` with `@vitejs/plugin-basic-ssl`
  (pinned) for LAN HTTPS; plain `localhost` works for desktop. `crypto.subtle` requires a secure
  context, so plain `http://192.168.x.x` does not work.

### 6.2 Step-by-step form (R6.1–R6.6)

- `buildSteps(model)` (pure, in `steps.ts`) returns `model.sections` in order. Sections come from
  the template's top-level subforms under the scope, titled from the form's own section headers.
  Page 1 becomes 7 steps: Application details · Name and other names · Sex, date and place of birth ·
  Citizenship and current residence · Previous residence · Country where applying · Marital status.
- One section per screen, a progress bar ("Step 3 of 7"), large Back/Next buttons fixed at the
  bottom. Single column, 16 px from edges at 360 px width.
- Control mapping (R6.4): `textEdit` → `<input type=text maxlength>`; `dateTimeEdit` → `<input type=date>`;
  `choiceList` → native `<select>`; `exclGroup` of checkButtons → radio group; `numericEdit` → `inputmode=decimal`.
- Required marker (R6.3): `*` plus visually hidden "required", driven by `fieldState.required` so
  dynamic `requiredIf` shows up too.
- Real-time validation (R6.2): `input` event debounced 150 ms → `evaluateField`. On `blur`, full
  `evaluate` so dependent fields update. Next is never blocked.
- Dependencies (R6.5): fields with `enabled=false` are hidden with a note ("Shown when you answer
  Yes to 'previous countries of residence'").
- Skip reasons (R6.6): a field with any skipped rule shows an ⓘ button opening a sheet with the
  reason and the provenance (SOM path, event, hash prefix, method).
- Derived fields (`role: derived`) appear as read-only rows so every field is reachable (P6.1).
- State lives in memory only. Nothing is written to `localStorage` (personal data on a shared phone
  is a real risk). The app warns once that a reload loses the draft.

### 6.3 Review screen with provenance (R7)

- **Your answers** (R7.1, P7.1): every field with a non-empty value, in step order, with caption
  and display-formatted value, each with an "Edit" link back to the step and field (R7.4).
- **Problems to fix:** `error` issues (block download), then `warning` issues.
- **Skipped validations** (R7.2, P7.2): every `unsupported`/`needs-review` rule. Fields the user
  filled come first under "Checks we could not run on your answers"; the rest follow under "Other
  checks on this page we did not run". Each row shows field caption, SOM path, event, reason. Tapping
  a row (R7.3) opens provenance: full `scriptHash`, `translationMethod`, reason, and a verbatim
  script excerpt (bundled at map time as `excerpt`, at most 400 chars).
- **Gate** (R7.5): "Download PDF" is enabled only when there are zero `error` issues **and** the
  applicant ticks the acknowledgement. The ticked state resets when any value changes.
- Footer on every screen: "Not affiliated with IRCC. Not legal advice."

### 6.4 Export via `fillXfa` in the browser (R8) — `plugins/xfa/src/prepare.ts`

```ts
export async function prepareXfa(
  original: Uint8Array, model: InteractionModel, values: ValueMap, opts: { now: Date }
): Promise<{ pdf: Uint8Array; filename: string; checks: Check[] }>
```

1. `sha256(original) === model.form.sha256`, else throw `PdfError("form-mismatch")`.
2. Re-run `evaluate`. If any `error` issue remains, throw (defence in depth behind the UI gate).
3. Map SOM → `dataPath`. Apply `data`-role pictures. Drop disabled fields with `clearWhenDisabled`.
   Include derived outputs (split date parts). Reject any key not in the model.
4. `fillXfa(original, dataValues)`: existing function, which XML-escapes through `XMLSerializer`
   (R8.3; covered by the `"NEFERTARI & <SONS>"` test) and rejects characters XML cannot store.
5. `verifyFill(original, pdf, dataValues)` in the browser. Any failed check → throw, do not offer
   a broken file (P8.2).
6. Filename `imm5257-filled-YYYY-MM-DD.pdf` from `opts.now` in local time (R8.4).

The app wraps the bytes in a `Blob`, creates an object URL and clicks `<a download>`. The phone
cannot finish the job: Adobe Acrobat on mobile does not render dynamic XFA. The UI says plainly
that opening the file on a desktop in Adobe Acrobat Reader is the next step.

No network during export (R8.5, P8.1): `prepare` uses only `Uint8Array`, `TextEncoder`,
`crypto.subtle`, `CompressionStream`/`DecompressionStream`. Tests stub `globalThis.fetch` and
`XMLHttpRequest` to throw while `prepare` runs.

---

## 7. Verify — R4, plus model integrity

`verifyFill` (exists) covers R4.1–R4.3. Additions:

- **R4.4 incremental revisions:** walk the `/Prev` chain and check that each revision's `startxref`
  ≥ the byte length of the revision before it. Needs a `PdfDocument.revisions()` helper.
- **`verifyModel(original, model)`** (`plugins/xfa/src/verify-model.ts`), run by `npm run verify -- --model`
  and by the test suite on load (R9.4):
  - P2.1: recompute every `scriptHash` from the template at `provenance.sourceSomPath`/`sourceEvent`.
    Also check every library `fnHash`.
  - P2.2: every `dataPath` resolves in the datasets packet.
  - P2.3 / P3.1: `parseModel(JSON.parse(JSON.stringify(model)))` succeeds.
  - P3.2: no two rules share (`somPath`, `eventOrElement`) with different `scriptHash`.
  - Coverage (§4.6) re-run against the template.
  - No dependency cycles in `enabledIf`/calculate.
  - `form.sha256` equals the fixture's pinned SHA-256 in `tools/fetch-fixtures.ts`.

---

## 8. Testing strategy — R9

All tests use `node:test` and run under `npm test`. No new test dependencies.

| Layer | What | Files |
|---|---|---|
| Unit | schema validator, each `RuleImpl` interpreter, picture parse/format, tokenizer, binding resolver, library-call matcher, SOM scoping, hashing | `tests/schema.test.ts`, `rule-engine.test.ts`, `picture.test.ts`, `map-*.test.ts` |
| Reviewed-data cases | every `cases[]` in `plugins/xfa/reviewed/**` runs through `evaluate` | `tests/reviewed.test.ts` |
| Differential (dev-only, Node) | runs original library functions (e.g. `util.validateFormat`) inside `node:vm` with stubs; compares accept/reject with our rule on generated inputs. Real evidence for rule preservation. | `tests/differential.test.ts` |
| Property-based | seeded generator in `core/test-harness.ts` (xorshift; seed printed on failure, `PBT_SEED=` to replay). Generates strings 1–100 chars from ASCII, Latin-1 accents, `&<>'"` and emoji; dates 1900–2100; choices from model options (R9.1). | `tests/properties.test.ts` |
| — P4.1 round-trip | 100 random value maps: `extract(fill(p, v)) = v` (R9.2) | |
| — P4.2 compose | 50 random pairs: `verify(p, fill(fill(p, v1), v2), v1 ∪ v2)` (R9.3) | |
| — P5.1 determinism, P5.2 cross-field, P7.1/P7.2 completeness, P6.1 reachability, P1.1/P1.2 inspect | generated value maps against the real model | |
| — P8.2 prefix, P8.1 offline | `prepare` under a throwing `fetch` | |
| — P2.1 integrity | `verifyModel` once per model load (R9.4) | |
| — R9.5 fail-closed | model with unknown rule kind → `parseModel` throws; engine with forged rule → `EngineError` | |
| Coverage (P9.1) | `npm run coverage` with 80% line + branch on `fill.ts`, `datasets.ts`, `rule-engine.ts` | |
| pdf.js render check | existing `renderCheck` on the output of `prepare` for synthetic page-1 values | `tests/fill.test.ts`, `tests/prepare.test.ts` |
| Browser smoke | `vite build` succeeds; Node test imports the built source set and asserts no `node:` imports (R8.1) | `tests/browser-safety.test.ts` |
| Manual Adobe check | checklist in `docs/adobe-check.md`: Reader version, OS, SHA-256 of file; UR3 intact; values visible; drop-downs show label for code; Validate result recorded (not claimed passing) | `docs/adobe-check.md` |

---

## 9. Hooks — R10, R11

**`.kiro/hooks/guardian.kiro.hook`**: `fileEdited` on `plugins/**/*.ts` and `core/**/*.ts` →
`npm test` (R10.1). Non-zero exit is reported as failure (R10.2, R10.4). A passing run stays quiet
(R10.3). The 2 s in P10.1 is about the hook starting; the full suite takes longer.

**`.kiro/hooks/summon-plugin.kiro.hook`**: `userTriggered`. Asks the agent to get a kebab-case name
and run `node tools/summon-plugin.ts <name>`. That script validates the name, refuses to overwrite
(exit 2, P11.1), creates stubs (R11.2, R11.3), a failing test (R11.4), and adds package scripts
(R11.5). The new plugin starts with a failing guardian run on purpose.

---

## 10. Necropolis MCP server (`tools/mcp-server/`) — R2.3, Workflow §6

The Necropolis MCP server is a local Node process that exposes the developer-time translation
workflow to Kiro. It is never deployed and never touches applicant data. It runs as an MCP server
registered in `.kiro/settings/mcp.json` and is started automatically by the IDE.

### 10.1 Purpose

Script translation requires reading the real template, calling the inspect pipeline, and proposing
a JSON entry for `reviewed/`. That loop benefits from tool-calling: rather than pasting script text
into chat, the agent calls tools that read from the live template and write validated entries. This
keeps the translation work inside Kiro's session context (Workflow §6) and produces the reviewed
data files the map pipeline relies on.

### 10.2 Tools

| Tool | Signature | Description |
|---|---|---|
| `inspect_form` | `(pdfPath: string) → InspectionReport` | Runs the existing `inspectXfa` pipeline and returns the report JSON. Reads from disk; no writes. |
| `get_script` | `(somPath: string, event: string) → { text: string; hash: string; context: string }` | Returns the source text, SHA-256, and surrounding XFA context (parent subform path, field caption) for a given SOM path + event. Reads from the last-loaded template. |
| `propose_rule` | `(entry: ReviewedEntry) → { valid: boolean; errors: string[] }` | Validates a proposed reviewed entry against the schema (hash matches template, citation is substring, cases non-empty, all RuleImpl kinds are known) and writes it to the appropriate `reviewed/` file on success. |
| `run_rule_tests` | `(file?: string) → TestResults` | Runs `npm test -- --test-name-pattern reviewed` (or the full suite when `file` is omitted) and returns pass/fail counts and any failure messages. |

**As built (2026-11-30).** The reviewed data that exists is file-shaped (`ReviewedFile`, §4.5),
and most translations cite script-object functions rather than field scripts, so the tools are:

| Tool | Input | Output |
|---|---|---|
| `inspect_form` | `{ pdfPath? }` (default `PDF_PATH`) | the `inspectXfa` report |
| `get_script` | `{ somPath, event }` (field/subform event, e.g. `event:click`, `validate`) | `{ text, sha256, caption }` |
| `get_function` | `{ script, fn }` (script object + function) | `{ text, sha256, objectSha256 }` |
| `propose_rule` | `{ file, data: ReviewedFile }` | `{ valid, errors, written? }` |
| `run_rule_tests` | `{}` | `{ pass, fail, failures }` from `tests/reviewed.test.ts` + `tests/differential.test.ts` |

`propose_rule` rejects: a path outside `plugins/xfa/reviewed/`; `reviewed` not `null` (only a
person signs off, by editing the file); any hash that does not match the current template; a
citation that is not verbatim in its function or script; an entry with fewer than two cases or
without both a positive and a negative case; any rule whose implementation `parseModel` rejects;
any case whose expectations fail in the real engine. It never overwrites an existing file. The
server speaks MCP (JSON-RPC 2.0, newline-delimited stdio) with no SDK dependency.

### 10.3 Workflow

1. Run `npm run map -- fixtures/imm5257/imm5257e.pdf out/model.json`. The map report lists
   unsupported sources with their SOM paths and hashes.
2. In a Kiro session, call `get_script(somPath, event)` to fetch the source text for one unsupported
   script.
3. Ask Kiro to propose a `ReviewedEntry` for it, citing the script text and implementing the
   appropriate `RuleImpl` kinds.
4. Call `propose_rule(entry)`: the server validates the entry, checks the hash and citation, and
   writes the file if valid.
5. Call `run_rule_tests()` to confirm the new cases pass.
6. Commit the reviewed file. The next `npm run map` run picks it up.

### 10.4 Configuration

```json
// .kiro/settings/mcp.json
{
  "mcpServers": {
    "necropolis": {
      "command": "node",
      "args": ["tools/mcp-server/index.ts"],
      "env": { "PDF_PATH": "fixtures/imm5257/imm5257e.pdf" }
    }
  }
}
```

### 10.5 Boundaries

- The MCP server reads only files in the workspace. It never calls any external API.
- It writes only to `plugins/xfa/reviewed/`. It does not write to `core/`, `apps/`, or test files.
- It does not handle applicant data. The `PDF_PATH` env var points to the blank official form only.
- Prompts and transcript are not persisted. Only the validated JSON output is committed.

---

## 11. Requirement traceability

Updated 2026-11-30 to the tests that exist. **Status:** ✓ covered by a passing test, ◐ partly
covered (gap named), ✗ open.

| Req | Design § | Task IDs | Verified by | Status |
|---|---|---|---|---|
| 1.1–1.5 | §2 (existing `inspect.ts`) | 1.3–1.7, 3.5 | `map-binding`, `map-fields`, `map-sources`, `properties` (P1.1, P1.2) | ✓ |
| 2.1 | §3.1, §4 | 1.6–1.8 | `map-sources` (hashes), `map-cli` (determinism), `verify-model` (P2.1) | ✓ |
| 2.2 | §4.3 | 2.1–2.3 | `map-tokens`, `map-extractor` | ✓ |
| 2.3 | §4.5, §10 | X.2, 2.5, 2.6, 2.11, 3.6 | `reviewed.test` (cases through the engine, citations, hash binding), `differential.test` (original util functions in node:vm vs the engine), `mcp-server` | ✓ |
| 2.4 | §4.4 | 2.1 | `map-tokens` blocklist with real snippets | ✓ |
| 2.5 | §4.3 formcalc | 2.8 | `map-formcalc` (the 5 real scripts; page-5 mapping fails closed) | ✓ |
| 2.6 | §5.3 | 2.2 | `picture` incl. round-trip property | ✓ |
| 2.7 | §3 `RuleStatus` | 1.6 | `schema`, `parseModel` | ✓ |
| 2.8 | §4.7 | 3.3 | `dependencies` (PCRIndicator → PreviousCOR rows, dates → hidden parts) | ◐ untranslated scripts add no edges |
| 3.1–3.5 | §3 | 1.2, 1.7, 1.8 | `schema`, `map-cli` (output passes `parseModel`), `verify-model` (P3.2) | ✓ |
| 4.1–4.3 | §7 (`verifyFill`) | — | `fill`, `prepare` | ✓ |
| 4.4 | §7 revisions | 3.7 | `verify` (`PdfDocument.revisions()`, double fill on both forms), `fill` | ✓ |
| 5.1–5.5 | §5.2 | 1.9, X.1, 2.6 | `rule-engine`, `rule-engine-xfield`, `reviewed` | ✓ |
| 5.6, 5.7 | §5.2, §5.4 | 1.9 | `rule-engine` (skipped, override hash) | ✓ |
| 6.1–6.6 | §6.2 | 1.13, 1.14, X.3 | `steps` (steps, `controlFor`), headless Chrome run, phone | ◐ renderer DOM has no unit test |
| 7.1–7.5 | §6.3 | 1.15, 3.4 | `steps` (review view-model), `review` (verbatim excerpts), `properties` (P7), phone | ✓ |
| 8.1–8.5 | §6.4 | 1.10–1.12, 1.16, 1.17 | `prepare`, `browser-safety`, `app-build`, render check, `docs/adobe-check.md` | ✓ |
| 9.1–9.5 | §8 | 3.5, 3.8 | `properties` (seeded harness, `PBT_SEED` replay), `picture` property, `npm run coverage` (80% lines + branches) | ✓ |
| 10.1–10.4 | §9 | 0.1 | hook file | ◐ manual check in Kiro (3.9) open |
| 11.1–11.5 | §9 | 0.2 | `summon-plugin` | ✓ |
| MCP server | §10 | M2.A–M2.D | `mcp-server` (stdio JSON-RPC: list, inspect, get_script hash = model hash, propose_rule rejections + one write, run_rule_tests) | ◐ not yet used from a Kiro session |

---

## 12. Risks and decisions

- **Hidden date-part fields.** Adobe's own Validate logic reads `CORDates.*`. If `splitDate` is not
  translated by the demo date, the page-1 date fields are disabled in the app and listed as skipped.
  *Decision:* translate `validateDateWithHiddenFields` early (task 2.7).
- **`Age` / `AdultFlag`.** Recomputed by `validateForm.updateAge` (large function). Stays
  `unsupported` at first: derived, not written. The manual Adobe check records whether Validate
  recomputes it.
- **Library hash drift.** IRCC republishes forms. A new version changes `sha256` and the fixture
  fetch fails loudly. After re-pinning, changed library hashes turn rules into `needs-review`
  automatically.
- **Scope.** Page 1 only until the phone demo works end to end. The second app (US court form) is
  decided on **2026-11-25**, and this plan assumes it is cut unless milestone M2 is done by then.
- **No claims.** The app and README say "revived for this form", never "any XFA form", "first" or
  "ready to submit".

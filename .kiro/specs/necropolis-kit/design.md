# Design: Necropolis Kit

## 1. Layers

```
 core/                    technology-agnostic, browser-safe
   schema.ts              InteractionModel, Rule, Check            (K1.2)
   plugin.ts              RevivalPlugin contract                   (K1.1)
   rule-engine.ts         evaluate()                               (unchanged)
   picture.ts             picture clauses (XFA-style, data only)   (unchanged)
   ui/                    steps, controls, review, renderer, export (K2)
 plugins/<tech>/src/      reader + inspect / map / verify / prepare for one technology
 plugins/<tech>/forms/<form>/steps.json   presentation data for one form (K2.3)
 apps/<form>/             configuration only (K2.4)
```

`core/` must not import `plugins/` or `apps/`; a test walks the import graph (K1.4).

## 2. Plugin contract (`core/plugin.ts`)

```ts
export interface RevivalPlugin<Inspection = unknown> {
  id: string;                       // "xfa", "xfdl"
  technology: string;               // human name, shown in the app footer
  inspect(original: Uint8Array): Promise<Inspection>;
  map(original: Uint8Array, opts: MapOptions): Promise<InteractionModel>;
  verify(original: Uint8Array, filled: Uint8Array, model: InteractionModel, values: ValueMap): Promise<Check[]>;
  prepare(original: Uint8Array, model: InteractionModel, values: ValueMap, opts: { now: Date }): Promise<Prepared>;
}
export interface Prepared { bytes: Uint8Array; filename: string; checks: Check[] }
```

`MapOptions` keeps today's fields (`scope`, `formName`, `version`, `now`) plus `steps` (§3) and
`reviewed`. Plugins may ignore options they do not use.

## 3. Steps as data

`steps.json`: `[{ "id": "names", "title": "Name and other names", "prefixes": ["form1.Page1.PersonalDetails.Name.", …], "fields": [exact SOM paths] }]`.
At map time each field goes to the first step whose `fields` lists it or whose `prefixes` match;
unmatched fields go to `{ id: "other", title: "Other fields" }`. `model.sections` stores the result;
`core/ui/steps.ts` returns `model.sections` resolved to `Field` objects, dropping empty sections.
For IMM 5257 the old regex table in `apps/ircc-visa/src/steps.ts` becomes
`plugins/xfa/forms/imm5257/steps.json` (same groups; prefixes instead of regexes).

## 4. XFDL plugin

**Reader.** XFDL 4.0 is plain XML (`<XFDL version>`, `<page sid>`, items with `sid`, options
as child elements, arrays as `content="array"` with `<ae>` or named children). Parsed with
`@xmldom/xmldom`, which records element positions (`lineNumber`/`columnNumber`); the writer does
not rely on them and instead locates `<value>` spans with its own scanner over the original text
(§4.3).

**Field ids.** `somPath` = `PAGE.ITEM` (page sid, item sid); `dataPath` = the same string. A
radio group becomes `PAGE.group:<group>` with the radio sids as option values.

**Map (deterministic).** Per item with a `format` option:

| XFDL | Rule |
|---|---|
| `<ae>mandatory</ae>` | `required` (severity error) |
| `<length><ae>min</ae><ae>max</ae></length>` | `pattern` `^[\s\S]{min,max}$` |
| `<range>` with integer/float/dollar | `range` (numeric) |
| `<template>` list | `pattern` alternation; `? * # % @ !` → `. .* \d \d* [A-Za-z] [A-Za-z]*` |
| data type integer / float / dollar | `pattern` for the number shape |
| `<ae content="compute">`, `<compute>` anywhere in the item, other data types (date, time, …) | `unsupported`, reason names the construct |
| `<message>` | becomes the rule message |
| `case_insensitive` | adds flag `i` |

Format flags (`upper_case`, `comma_delimit`, …) change the stored value; the app does not apply
them, so each one present yields an `unsupported` rule "format flag X not applied by the app".
`editstate readonly` or a `<value content="compute">` → field `role: "derived"`.

Provenance: `sourceSomPath` = item id, `sourceEvent` = `format` / `compute`, `sourceKind`
`attribute` (format) or `script` (compute), `scriptHash` = SHA-256 of the serialized option
element.

**Prepare (byte-preserving).** For each value, find the item element `<TYPE sid="ITEM">` inside
`<page sid="PAGE">` in the original text by a scanner that skips comments and CDATA; inside it,
the first direct child `<value>…</value>` (or `<value/>`) is replaced; if absent, `<value>…</value>`
is inserted right after the start tag. Values are XML-escaped. For a radio group the selected
radio gets `on` and the others `off`. Everything else is copied unchanged.

**Verify.** Re-parse the output; read back every value; compute the changed byte ranges by
diffing against the original and check each lies inside a `<value>` span of an item that was
written.

## 5. Apps

`apps/ircc-visa/src/main.ts`, `apps/imm5645/src/main.ts` and `apps/xfdl-demo/src/main.ts` all call
`startRevival({ root, model, original, plugin, labels })` from `core/ui/app.ts`.
The XFDL demo embeds its synthetic form through the same virtual-module pattern.

## 5a. Shared answers (K9)

```
plugins/xfa/shared/imm5257-to-imm5645.json   reviewed pairs file (source of truth, never bundled)
core/prefill.ts      checkShared(file, sourceModel, targetModel) → errors[]
                     compileShared(file, sourceModel, targetModel) → Prefill   (signed pairs only)
                     applyPrefill(prefill, read, targetModel) → { values, copied, notCopied }
plugins/xfa/src/read-answers.ts   readAnswers(pdf, prefill) → Record<dataPath, string>
                                  (template hash must equal prefill.sourceTemplateSha256)
```

`map --shared <file>` loads the source model named in the file, runs `checkShared` (any error stops
`map`) and, when `reviewed.by` is set, writes `model.prefill = [compileShared(...)]`. The runtime
`Prefill` holds only `{ id, target, from: dataPath[], transform }` per pair (no captions or
reasons; `optionLabel` is compiled to a `values` table), so the bundle carries no review data.
`RuntimePlugin` gains optional `readAnswers`. The welcome screen shows a second, optional file
picker when the model has a prefill and the plugin can read answers.

## 5b. Custom agent (K10)

`.kiro/agents/necropolis-translator.md` (Markdown with front matter, Kiro IDE 1.0 / CLI V3 format,
https://kiro.dev/docs/custom-agents/configuration-reference): `tools: ["read", "write",
"@necropolis"]`, `mcpServers.necropolis` = `node tools/mcp-server/index.ts`,
`permissions.rules`: allow `fs_write` on `plugins/xfa/reviewed/**` and `plugins/xfa/shared/**`,
deny `fs_write` on everything else, allow `mcp` on `necropolis/*`. Resources: the principles and
pdf-rules steering files. `propose_shared` is the MCP tool for K9 proposals.

## 6. Traceability

| Req | Design | Tasks | Test |
|---|---|---|---|
| K1 | §2 | K.1 | `tests/plugin-contract.test.ts` |
| K2 | §3, §5 | K.2, K.3 | `tests/steps.test.ts`, `tests/core-isolation.test.ts`, `tests/app-build.test.ts` |
| K3 | §4 | K.4–K.7 | `tests/xfdl.test.ts` |
| K4 | §5 | K.8 | `tests/app-build.test.ts` |
| K5 | xfa-revival-core M5 | K.9, K.10 | `tests/steps.test.ts`, `tests/reviewed.test.ts` |
| K8 | §5 | K.13 | `tests/imm5645.test.ts`, `tests/app-build.test.ts` |
| K6.3 | §5 | K.12 | `tests/ui-a11y.test.ts` |
| K6.6 | §5 | K.16 | `tests/site.test.ts` |
| K9 | §5a | K.14 | `tests/prefill.test.ts` |
| K12 | §5 | K.20 | `tests/demo.test.ts`, `tools/e2e.ts` |
| K11 | §5 | K.18 | `tests/forms.test.ts` |
| K10 | §5b | K.15 | `tests/agent.test.ts`, `tests/mcp-server.test.ts` |

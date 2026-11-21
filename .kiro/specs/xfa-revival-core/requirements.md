# Requirements: XFA Revival Core (Necropolis Kit)

## Introduction

This document specifies requirements for the core XFA revival workflow that transforms Adobe LiveCycle XFA forms (dead technology, removed from PDF 2.0) into mobile-friendly browser applications that write answers back into the original official PDF. The hero form is IRCC IMM 5257 (Visitor Visa Application), targeting a working phone demo of page 1 by feature freeze 2026-11-30.

The system implements four verbs: **inspect** (field/script inventory), **map** (translate scripts → declarative rules with provenance), **verify** (structural correctness), and **prepare** (runtime export in browser). The offline inspect/map phases may use LLMs; the applicant's browser makes zero AI or network calls with personal data.

## Glossary

- **XFA**: XML Forms Architecture, Adobe LiveCycle Designer technology removed from PDF 2.0
- **SOM**: Scripting Object Model, XFA's path syntax (e.g. `form1/Page1/PersonalDetails/Name/FamilyName`)
- **Interaction Model**: JSON artifact with fields, rules, provenance; produced by `map`, consumed by browser app
- **Provenance**: Citation trail for every rule: SOM path, event/element name, SHA-256 of script text
- **Rule Status**: `supported`, `unsupported`, `needs-review` — fail-closed design
- **Picture Clause**: XFA format mask (e.g. `num{z,zz9}` for zero-padded numbers)
- **EARS**: Easy Approach to Requirements Syntax (WHEN/WHILE/IF...THEN)
- **UR3**: Adobe Usage Rights signature; permits `Form: FillIn` for incremental updates
- **Incremental Update**: Append-only PDF write that preserves original bytes and UR3 signature

## User Stories and Acceptance Criteria

### Requirement 1: Offline Form Inspection

**User Story:** As a developer integrating a new XFA form, I need to extract all fields, validation scripts, calculate scripts, and picture clauses from the XFA template packet, so that I can understand what rules need translation.

#### Acceptance Criteria

1. **Field Inventory**: WHEN the CLI tool `npm run inspect -- <pdf> <outdir>` is invoked on an XFA PDF, THEN it SHALL write `<outdir>/report.json` with field counts by UI type (textEdit, checkButton, choiceList, picture, dateTimeEdit, button, barcode, numericEdit, signature).

2. **Script Inventory**: WHEN inspecting an XFA form, THEN the report SHALL include script counts by language (application/x-javascript, application/x-formcalc) and by event/element (<validate>, <calculate>, mouseEnter, exit, click, etc.).

3. **Template Export**: WHEN inspecting an XFA form, THEN it SHALL write `<outdir>/packet_template.xml` containing the full template packet for offline analysis.

4. **Picture Clause Count**: WHEN inspecting an XFA form, THEN the report SHALL include the count of `<picture>` elements for format-mask translation.

5. **Encryption Detection**: WHEN inspecting an encrypted PDF, THEN the report SHALL indicate the encryption type (aes, rc4, none) for strings and streams.

#### Correctness Properties (PBT)

- **P1.1 (Idempotence)**: For any XFA PDF `p`, `inspect(p) = inspect(p)` (deterministic output)
- **P1.2 (Field Count Consistency)**: The sum of field counts by UI type SHALL equal the total field count in `report.json`

---

### Requirement 2: Script-to-Rule Translation (Map Verb)

**User Story:** As a developer, I need to translate XFA validate/calculate scripts and picture clauses into a declarative interaction model with full provenance, so that the browser app can enforce rules without running untrusted JavaScript.

#### Acceptance Criteria

1. **Provenance Recording**: WHEN the map tool processes a validate/calculate script or picture clause, THEN the interaction model SHALL include for each rule: the SOM path, the event/element name (e.g. "validate", "calculate", "picture"), and the SHA-256 hash of the original script text.

2. **Deterministic Pattern Translation**: WHEN the map tool encounters a script with deterministic patterns (regex format checks, simple required checks, numeric range checks), THEN it SHALL translate them to declaristic rules without LLM calls.

3. **Agent-Assisted Translation**: WHEN the map tool encounters scripts that require semantic understanding (cross-field validation, date logic, conditional visibility), THEN it MAY use LLM assistance to propose a translation, which SHALL be stored as reviewed data with citations and tests.

4. **Unsupported Feature Detection**: WHEN the map tool encounters dynamic SOM expressions (`xfa.resolveNode("field[" + i + "]")`), layout manipulation, or network calls, THEN it SHALL mark the rule as `unsupported` with the reason.

5. **FormCalc Translation**: WHEN the map tool encounters a FormCalc script (<5 exist in IMM 5257), THEN it SHALL either translate to JS equivalent or mark `unsupported` with citation.

6. **Picture Clause Translation**: WHEN the map tool encounters an XFA picture clause (e.g. `num{z,zz9}`), THEN it SHALL produce a regex validator and a formatter function in the interaction model.

7. **Rule Status Field**: WHEN the map tool generates the interaction model, THEN every rule SHALL have a `status` field: `supported`, `unsupported`, or `needs-review`.

8. **Cross-Field Dependencies**: WHEN a validate or calculate script references other fields (e.g. enabling/disabling dependent fields), THEN the interaction model SHALL record the dependency graph.

#### Correctness Properties (PBT)

- **P2.1 (Provenance Integrity)**: For every rule in the interaction model, the SHA-256 hash SHALL match the corresponding script text in the template packet
- **P2.2 (SOM Path Validity)**: Every SOM path in the interaction model SHALL exist in the datasets packet structure
- **P2.3 (No Runtime Script Generation)**: The map output SHALL NOT contain any executable code that would be eval'd at runtime; only data

---

### Requirement 3: Interaction Model Schema

**User Story:** As a browser app developer, I need a well-defined TypeScript schema for the interaction model, so that I can safely load and apply validation rules.

#### Acceptance Criteria

1. **Field Schema**: WHEN the interaction model is loaded, THEN each field SHALL have: `somPath` (string), `uiType` (enum), `caption` (string), `required` (boolean), `maxChars` (number | null).

2. **Rule Schema**: WHEN the interaction model is loaded, THEN each rule SHALL have: `id` (string), `somPath` (string), `eventOrElement` (string), `scriptHash` (string SHA-256), `status` ("supported" | "unsupported" | "needs-review"), `ruleType` (enum: "required", "format", "range", "cross-field", "picture", "calculate"), `implementation` (JSON data for deterministic rules), `reason` (string, present if unsupported).

3. **Provenance Schema**: WHEN a rule is displayed in the UI, THEN its provenance SHALL include: `sourceEvent`, `sourceSomPath`, `scriptHash`, `translationMethod` ("deterministic" | "agent-assisted" | "manual").

4. **Dependency Graph**: WHEN the interaction model includes cross-field rules, THEN it SHALL have a `dependencies` section mapping each field to its dependents.

5. **Form Metadata**: WHEN the interaction model is loaded, THEN it SHALL include: `formName`, `version`, `sha256` (of original PDF), `inspectedAt` (ISO8601), `mappedAt` (ISO8601).

#### Correctness Properties (PBT)

- **P3.1 (Schema Conformance)**: Every generated interaction model SHALL pass TypeScript type checking against the schema in `core/schema.ts`
- **P3.2 (Hash Uniqueness)**: No two rules with the same `somPath` and `eventOrElement` SHALL have different `scriptHash` values

---

### Requirement 4: Structural Verification

**User Story:** As a developer, I need to verify that a filled PDF preserves the original bytes and UR3 signature range, so that I can confirm the write-back is structurally safe (the official Adobe Validate step still decides).

#### Acceptance Criteria

1. **Prefix Preservation**: WHEN the verify tool compares original and filled PDFs, THEN it SHALL confirm that the first N bytes of the filled PDF exactly match the original.

2. **UR3 Range Check**: WHEN the original PDF has a UR3 usage-rights signature with ByteRange `[a b c d]`, THEN the verify tool SHALL confirm that `c + d <= originalLength`.

3. **Value Round-Trip**: WHEN the verify tool is given a set of values that were filled, THEN it SHALL extract those values from the filled PDF's datasets packet and confirm they match.

4. **Incremental Revision**: WHEN the filled PDF has multiple fills, THEN the verify tool SHALL confirm that each fill's `startxref` is >= the previous revision's length.

#### Correctness Properties (PBT)

- **P4.1 (Write-Read Round-Trip)**: For any XFA PDF `p` and value map `v`, `extract(fill(p, v)) = v`
- **P4.2 (Incremental Compose)**: For any PDF `p` and values `v1`, `v2`: `verify(p, fill(fill(p, v1), v2), v1 ∪ v2)` SHALL pass

---

### Requirement 5: Client-Side Rule Engine

**User Story:** As a browser app, I need to apply validation and calculation rules from the interaction model as the user types, so that invalid input is blocked before export.

#### Acceptance Criteria

1. **Required Field Check**: WHEN a field is marked required and the user leaves it blank, THEN the rule engine SHALL report an error with the field's SOM path and caption.

2. **Format Validation**: WHEN a field has a format rule (regex or picture clause), THEN the rule engine SHALL validate input against it and report mismatches.

3. **Range Validation**: WHEN a field has a numeric range rule, THEN the rule engine SHALL reject values outside [min, max].

4. **Cross-Field Validation**: WHEN a field has a cross-field rule (e.g. "if A then B required"), THEN the rule engine SHALL evaluate dependencies and report errors.

5. **Calculate Execution**: WHEN a field has a calculate rule, THEN the rule engine SHALL compute its value from other fields and update it.

6. **Unsupported Rule Reporting**: WHEN the rule engine encounters an `unsupported` rule, THEN it SHALL NOT execute it, and SHALL record it for display in the review screen.

7. **Fail-Closed Default**: WHEN the rule engine encounters a rule with status `needs-review`, THEN it SHALL treat it as `unsupported` unless explicitly overridden.

#### Correctness Properties (PBT)

- **P5.1 (Determinism)**: For any interaction model `m` and value map `v`, `validate(m, v) = validate(m, v)` (no randomness)
- **P5.2 (Cross-Field Consistency)**: IF field A's rule requires field B, THEN the rule engine SHALL report an error if A is filled and B is not

---

### Requirement 6: Mobile-First Browser Form Renderer

**User Story:** As an applicant, I need to fill IMM 5257 page 1 on my phone step-by-step, so that I can complete the form without desktop Adobe Reader.

#### Acceptance Criteria

1. **Progressive Disclosure**: WHEN the app renders the form, THEN it SHALL show fields one at a time or grouped by logical section (e.g. "Personal Details").

2. **Real-Time Validation**: WHEN the user enters a value, THEN the app SHALL apply the rule engine and show inline errors.

3. **Required Field Indicators**: WHEN a field is required, THEN the app SHALL display an asterisk or "required" label.

4. **Mobile-Optimized Input**: WHEN rendering a dateTimeEdit field, THEN the app SHALL use native date pickers; for choiceList, native dropdowns.

5. **Dynamic Field Dependencies**: WHEN a cross-field rule disables or hides a field, THEN the app SHALL update the UI in response to user input.

6. **Skip Reason Display**: WHEN a field has an `unsupported` rule, THEN the app SHALL show an info icon with the citation and reason.

#### Correctness Properties (PBT)

- **P6.1 (Field Visibility)**: For any interaction model `m`, every field in `m` SHALL be reachable in the UI navigation flow

---

### Requirement 7: Review Screen with Provenance

**User Story:** As an applicant, I need to review all my answers and see which validation rules were skipped, so that I can assess risk before downloading the PDF.

#### Acceptance Criteria

1. **Value Summary**: WHEN the review screen is displayed, THEN it SHALL list all filled fields with their captions and values.

2. **Skipped Rules Section**: WHEN the review screen is displayed and there are `unsupported` rules, THEN it SHALL show a "Skipped Validations" section with each rule's SOM path, event, and reason.

3. **Provenance Citations**: WHEN the user taps a skipped rule, THEN the app SHALL show its provenance: script hash, translation method, and reason for unsupported status.

4. **Edit Links**: WHEN the review screen shows a field, THEN it SHALL provide a link to return to that field for editing.

5. **Proceed Gate**: WHEN the user reviews and confirms, THEN the app SHALL enable the "Download PDF" button.

#### Correctness Properties (PBT)

- **P7.1 (Completeness)**: The review screen SHALL display every field in the interaction model that has a non-null value
- **P7.2 (Skipped Rule Coverage)**: The review screen SHALL list every rule with status `unsupported` or `needs-review` for fields that were filled

---

### Requirement 8: Browser-Side PDF Export (Prepare Verb)

**User Story:** As an applicant, I need to download the filled IMM 5257 as an incremental update to the original official PDF, so that it opens correctly in Adobe Reader.

#### Acceptance Criteria

1. **Browser Compatibility**: WHEN the export runs, THEN it SHALL use only browser APIs: `crypto.subtle` (WebCrypto), `CompressionStream`, `Uint8Array`, `TextEncoder`.

2. **Incremental Update**: WHEN the export writes the filled PDF, THEN it SHALL call `fillXfa(original, values)` to produce an append-only update that preserves the original bytes.

3. **Value Encoding**: WHEN the export writes values to the datasets packet, THEN it SHALL XML-escape special characters (`&`, `<`, `>`).

4. **Download Trigger**: WHEN the user taps "Download PDF", THEN the browser SHALL trigger a download of the filled PDF with filename `imm5257-filled-<date>.pdf`.

5. **No Server Round-Trip**: WHEN the export runs, THEN it SHALL NOT upload the original PDF, the interaction model, or the user's values to any server.

#### Correctness Properties (PBT)

- **P8.1 (Offline Operation)**: The export SHALL complete without any network requests
- **P8.2 (Byte Prefix)**: For any original PDF `p` and filled PDF `f`, the first `len(p)` bytes of `f` SHALL equal `p`

---

### Requirement 9: Property-Based Test Harness

**User Story:** As a developer, I need a test harness that generates random value maps and verifies correctness properties, so that I can catch edge cases.

#### Acceptance Criteria

1. **Random Value Generation**: WHEN the test harness runs, THEN it SHALL generate random strings (1–100 chars), dates (1900–2100), and choices for each field type.

2. **Round-Trip Property**: WHEN the harness tests fill/extract, THEN it SHALL verify P4.1 (fill → extract = identity) for 100 random value maps.

3. **Incremental Compose Property**: WHEN the harness tests double-fill, THEN it SHALL verify P4.2 (fill twice → both revisions valid) for 50 random pairs.

4. **Rule Integrity Property**: WHEN the harness tests the interaction model, THEN it SHALL verify P2.1 (every script hash matches template) once per model load.

5. **Fail-Closed Test**: WHEN the harness tests the rule engine, THEN it SHALL confirm that an unknown rule id causes rejection (no silent pass).

#### Correctness Properties (PBT)

- **P9.1 (Test Coverage)**: The property tests SHALL exercise at least 80% of the code paths in `fill.ts`, `datasets.ts`, `rule-engine.ts`

---

### Requirement 10: Guardian Hook (Save → Test)

**User Story:** As a developer, I need tests to run automatically when I save a file in `plugins/` or `core/`, so that I catch regressions immediately.

#### Acceptance Criteria

1. **Hook Trigger**: WHEN a file matching `plugins/**/*.ts` or `core/**/*.ts` is saved, THEN the `guardian.kiro.hook` SHALL run `npm test`.

2. **Failure Reporting**: WHEN a test fails, THEN the hook SHALL display the failure message in the IDE.

3. **Success Silent**: WHEN all tests pass, THEN the hook SHALL complete without interrupting the user.

4. **Exit Code Semantics**: WHEN the hook's command exits with code 0, THEN it SHALL be treated as success; non-zero as failure.

#### Correctness Properties (PBT)

- **P10.1 (Hook Execution)**: After saving a file in `plugins/xfa/src/`, the hook SHALL trigger within 2 seconds

---

### Requirement 11: Summon-Plugin Hook (Scaffold New Plugin)

**User Story:** As a developer adding support for a new dead format (e.g. WordPerfect forms), I need a hook that scaffolds `plugins/<name>/` with inspect/map/verify/prepare stubs, so that I can follow the same pattern.

#### Acceptance Criteria

1. **Manual Trigger**: WHEN the user invokes the `summon-plugin` hook via command palette or UI, THEN it SHALL prompt for a plugin name (kebab-case).

2. **Directory Creation**: WHEN the hook runs, THEN it SHALL create `plugins/<name>/src/` and `plugins/<name>/cli/` with stub files.

3. **Stub Files**: WHEN the hook scaffolds a plugin, THEN it SHALL generate: `inspect.ts`, `map.ts`, `verify.ts`, `prepare.ts` with TODO comments.

4. **Test Scaffold**: WHEN the hook scaffolds a plugin, THEN it SHALL create `tests/<name>.test.ts` with a failing "not implemented" test.

5. **Package Script**: WHEN the hook scaffolds a plugin, THEN it SHALL add `"inspect:<name>"`, `"map:<name>"`, `"verify:<name>"` scripts to `package.json`.

#### Correctness Properties (PBT)

- **P11.1 (Idempotence Guard)**: IF `plugins/<name>/` already exists, THEN the hook SHALL refuse to overwrite and exit with code 2

---

## Summary

This spec covers 11 requirements with 60 acceptance criteria and 15 correctness properties. The hero form (IMM 5257 page 1) is the validation target. Feature freeze is 2026-11-30; submission deadline 2026-12-04. The cut decision for a second app (US court form) is 2026-11-25.


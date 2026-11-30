# PLEASE WAIT… Product Context

## The Problem

Many government forms are XFA PDFs (Adobe LiveCycle Designer), a technology removed from PDF 2.0. Outside desktop Adobe Reader, these forms show only:

> "Please wait… If this message is not eventually replaced by the proper contents of the document, your PDF viewer may not be able to display this type of document."

IRCC IMM 5257 (Application for Visitor Visa) explicitly warns it "may not open on tablets or mobile phones". Applicants who lack Adobe Reader on Windows/macOS cannot fill the form required for secure-account and paper applications.

## The Solution Architecture

**Necropolis Kit**: a shared core (interaction model schema with provenance, rule engine, mobile renderer, provenance UI, review gate, test harness) plus one plugin per dead technology. Each plugin implements four verbs:

1. **inspect** (offline, developer time): Extract the form's structure, fields, scripts, and validation rules from the binary format
2. **map** (offline, developer time, LLMs allowed): Translate validation/calculation scripts and format constraints into a declarative interaction model with full provenance
3. **verify** (offline, developer time): Check that the interaction model faithfully represents the original form's behavior
4. **prepare** (runtime, browser only, zero LLM calls): Given user input, render the form, apply rules, gate with human review, and export by writing values back into the original official file

The XFA plugin was the first plugin. Since 2026-11-30 (user decision) a second plugin, **XFDL** (PureEdge / IBM Lotus Forms), proves the core is generic. It is built from the W3C XFDL 4.0 Note and tested on a synthetic form only; say so wherever it is shown.

## User Flow

### Developer Time (Offline, Agents Allowed)
1. Download official blank form (SHA-256 pinned)
2. `npm run inspect` → extract fields, scripts, picture clauses
3. Agent-assisted mapping: translate XFA scripts → declarative rules with citations
4. Mark any unsupported/untranslatable features for user review
5. `npm test` to verify the interaction model against the original

### Applicant Time (Browser Only, Zero LLM Calls)
1. Load the interaction model (pre-translated, cited rules)
2. Mobile-first step-by-step form (one question at a time, or grouped sections)
3. Client-side rule engine validates input (fails closed: unknown rule = block)
4. Review screen shows all answers + any unsupported rules that were skipped
5. Browser writes answers into **original official PDF** as incremental update
6. Applicant downloads the revived PDF and validates/prints in Adobe Reader

## Hero Form: IRCC IMM 5257

- **Version**: English, IRCC version 01-11-2026 (SHA-256 pinned)
- **Stats**: 284 fields, 150 validate scripts, 816 total scripts (811 JS, 5 FormCalc)
- **Encryption**: AESV2 with empty user password
- **Usage Rights**: UR3 signature permits Form: FillIn
- **Test Status**: Fill and write-back working; values render correctly in pdf.js 4.10.38

The page-1 phone demo works end to end (Adobe check 3, 2026-11-30). The IMM 5257 model now covers pages 1–2; page-2 script translations wait for human review.

## Out of Scope for Hackathon

- Pages beyond page 1 before the page-1 demo works end to end
- Translating every script before the demo (page-1 rules first; the rest are listed as unsupported until mapped)
- Second app (US court form) — cut decision 2026-11-25. Replaced 2026-11-30 by the XFDL demo app (second technology, synthetic form).
- Barcode generation (Adobe Reader handles that on Validate)
- Server-side processing (everything runs in the browser)

## Success Criteria

- [ ] Developer can run `npm run map -- fixtures/imm5257/imm5257e.pdf out/model.json` to produce interaction model
- [ ] Interaction model includes provenance for every rule (SOM path, event, script hash)
- [ ] Browser app renders IMM 5257 page 1 fields on mobile
- [ ] Client-side rules validate as user types (fail-closed on unsupported rules)
- [ ] Review screen shows all answers + skipped rules with citations
- [ ] Export writes answers into original PDF; Adobe Reader shows correct values
- [ ] All tests pass; property-based tests verify round-trip correctness

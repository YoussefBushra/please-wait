# Kiro log

One dated line per meaningful event: what was asked, what was produced, what was changed or rejected, which hook fired. Honest, including mistakes.

- 2026-11-19: Spike (Python, by Claude in T3) proves an XFA fill that keeps the UR3 signature; confirmed in Adobe Reader.
- 2026-11-21: Spike ported to Node/TypeScript (by Claude in T3); confirmed in Adobe Reader.
- 2026-11-21: Kiro (spec mode, claude-sonnet-4.5) wrote the steering files (product, tech, structure, principles). Review corrected 5 factual errors: strings are AESV2 not RC4, Node 24 needs no flag, form version, file names, script descriptions not yet checked.
- 2026-11-21: Kiro (spec mode) wrote requirements.md. Review changed "legally safe" to "structurally safe".
- 2026-11-21: Kiro runs for design.md failed three times ("connection interrupted").
- 2026-11-21: design.md, tasks.md, both hooks and tools/summon-plugin.ts were then written by Claude Opus 5.5 in a T3 thread that was meant for Kiro but used its default model. Kept as a first draft; Kiro reviews and revises. Claude's further code (core/schema, core/provenance, map field table) is kept on branch `claude-draft` and is not on main; Kiro reimplements those tasks.
- 2026-11-21: Kiro (spec mode) added steering/workflow.md (11-point working agreement, inclusion: always), steering/pdf-rules.md (fileMatch plugins/xfa/**) and steering/privacy-rules.md (fileMatch apps/**).
- 2026-11-21: Kiro reviewed design.md and tasks.md against the real packet_template.xml. Corrections: (1) page-1 validate elements 34→41, scripts 34→33 (13 inert, 19 single library calls, 1 inline); (2) nullTest="error" on page 1 is 16, not 24; (3) date exit scripts calling validateDateWithHiddenFields: 7→9; (4) picture clauses on page 1: 3 distinct (not all 7, the other 4 are on pages 2–5). Added: §10 Necropolis MCP server (inspect_form, get_script, propose_rule, run_rule_tests), LOV structure §1.5, containers[] schema field, MCP tasks M2.A–M2.D, Kiro-Task trailers on all tasks.
- 2026-11-21: Kiro (hook mode) replaced the two Claude-written .kiro.hook files with four v2 hooks: guardian (PostFileSave, npm test), citation-guard (PostFileSave, checks provenance on interaction-model JSON), privacy-guard (PostFileSave, flags network/storage calls under apps/), summon-plugin (UserPromptSubmit, manual scaffold trigger).
- 2026-11-29: Commit 5f4986d said tasks 1.3-1.5 were done, but only 1.3 (binding.ts) exists; fields.ts and its tests are missing. Reopened 1.4 and 1.5 in tasks.md.
- 2026-11-29: Task 1.4 done: map/fields.ts, 77 page-1 entries (74 fields + 3 exclGroups); same-named siblings (ValidateButton) get SOM [n] indexes, duplicate bound names throw.
- 2026-11-29: Task 1.5 done: map/options.ts (LOV, static items, exclGroup). Spec changed first: exclGroup order is template order, bindItems plus non-blank static items stays unresolved.
- 2026-11-29: Task 1.6 done: map/scope.ts + map/sources.ts. Page 1: 16 nullTest=error rules (supported), 33 validate scripts (13 inert, 20 unsupported), coverage assertion enforced. Ancestor subforms of the scope (form1) are not scanned.
- 2026-11-30: Correction: the three log lines above dated 2026-11-29 (tasks 1.4, 1.5, 1.6 and the 1.3-1.5 mislabel) were written on 2026-11-30. Kiro assumed the date without checking the clock and told the user the freeze was "tomorrow"; the freeze is today.
- 2026-11-30: Task 1.7 done: `npm run map` (cli/map.ts, map/model.ts), fixtures/imm5257/interaction_model.json committed. formName and version are required flags, not read from the PDF: the template footer says "IMM 5257 (09-2023) E" while the pinned download URL says 01-11-2026.
- 2026-11-30: Task 1.9 done: core/rule-engine.ts v0 (load gate, status gate, required, fieldState). Rule kinds other than required throw unimplemented-rule (fail closed) until M2.
- 2026-11-30: Tasks 1.10 and 1.11 done: prepareXfa (hash gate, unknown/derived key rejection, issue gate, verifyFill) and import-walk browser-safety test. SOM-keyed fictional values went into a new synthetic_page1.json so fill.test.ts keeps working; tasks.md updated.
- 2026-11-30: Spec change first: the official PDF is embedded through a Vite virtual module instead of fetched, because the CSP `connect-src 'none'` would block the fetch.
- 2026-11-30: Tasks 1.12-1.16 done: apps/ircc-visa (Vite 8.4.0, plugin-basic-ssl 2.3.0), steps, controls, review view-model, form renderer, review screen, download. Headless Chrome loaded the built app and rendered step 1; the full fill → download flow has not been run in a real browser yet (task 1.17 is the phone check).
- 2026-11-30: Step titles come from a table in apps/ircc-visa/src/steps.ts (names from design §6.2), not read from the template; it only groups fields for display.

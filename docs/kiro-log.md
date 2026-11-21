# Kiro log

One dated line per meaningful event: what was asked, what was produced, what was changed or rejected, which hook fired. Honest, including mistakes.

- 2026-11-19: Spike (Python, by Claude in T3) proves an XFA fill that keeps the UR3 signature; confirmed in Adobe Reader.
- 2026-11-21: Spike ported to Node/TypeScript (by Claude in T3); confirmed in Adobe Reader.
- 2026-11-21: Kiro (spec mode, claude-sonnet-4.5) wrote the steering files (product, tech, structure, principles). Review corrected 5 factual errors: strings are AESV2 not RC4, Node 24 needs no flag, form version, file names, script descriptions not yet checked.
- 2026-11-21: Kiro (spec mode) wrote requirements.md. Review changed "legally safe" to "structurally safe".
- 2026-11-21: Kiro runs for design.md failed three times ("connection interrupted").
- 2026-11-21: design.md, tasks.md, both hooks and tools/summon-plugin.ts were then written by Claude Opus 5.5 in a T3 thread that was meant for Kiro but used its default model. Kept as a first draft; Kiro reviews and revises. Claude's further code (core/schema, core/provenance, map field table) is kept on branch `claude-draft` and is not on main; Kiro reimplements those tasks.

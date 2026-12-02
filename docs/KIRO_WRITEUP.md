# How Kiro was used

One section per Kiro feature named in the Kiroween rules. Every claim points to a file, a commit
or a dated line in [`kiro-log.md`](kiro-log.md). Where a feature was not used, this says
"not used". Where Kiro was not the author, the last section says so.

## Kiro IDE, CLI and Web

- **Used: Kiro agent sessions.** All the work in this repository after 2026-11-21 ran in Kiro
  agent sessions (model selection: Kiro Auto; the first spec session on 2026-11-21 used
  claude-sonnet-4.5, log). The sessions identify as the **Kiro IDE** client and were driven over
  ACP from the T3 Code desktop app. The `.kiro/` folder (steering, specs, hooks, MCP config,
  custom agent) is the configuration those sessions read.
- **Kiro CLI: not used. Kiro Web: not used. Kiro Crew: not used.** So there is no first-hand
  comparison between surfaces.
- **One documented difference changed a design choice.** Kiro's docs say a new Manual-trigger
  hook cannot be created in the IDE (CLI V3 lists them, Web can create them;
  https://kiro.dev/docs/hooks/types.md). The on-demand mobile end-to-end run therefore became a
  manually included steering file, [`.kiro/steering/e2e.md`](../.kiro/steering/e2e.md), run as
  `/e2e`, instead of a hook (task K.17, commit `e04ba63`).
- **One IDE action was the user's.** Writing `.kiro/settings/mcp.json` from the agent was blocked
  by a workspace permission rule; the user created it (log 2026-11-30, commits `a0a6756`,
  `daca8cc`).

## Custom agent: necropolis-translator

[`.kiro/agents/necropolis-translator.md`](../.kiro/agents/necropolis-translator.md) (task K.15,
commit `70c0a49`, spec `9376ed3`).

- **What it is limited to.** Tools: `read`, `write` and the `@necropolis` MCP server only; no
  shell, web or sub-agents. Writes are allowed under `plugins/xfa/reviewed/**` and
  `plugins/xfa/shared/**` and denied everywhere else. Its prompt carries the non-negotiables:
  blank forms only, cite verbatim, never guess, `reviewed: null`, never sign off.
  [`tests/agent.test.ts`](../tests/agent.test.ts) fails if any of these limits is loosened.
- **What it did.** Run once as a sub-agent of the main session (2026-12-02), it read both
  interaction models and proposed the IMM 5257 → IMM 5645 shared-answer pairs: 4 pairs (date of
  birth, country of birth, marital status, occupation) and 10 IMM 5645 fields it would not map,
  each with a reason (one name field against family and given names, one address line against
  address parts, spouse details IMM 5257 never asks). It left "Married" and "Unknown" out of the
  marital-status table on purpose, and flagged the occupation pair for a person to judge.
- **What it could not do.** It could not call its own `propose_shared` tool: the session's MCP
  server had started before that tool existed and was not restarted. It refused to write the file
  another way, as its prompt says. The main agent then wrote its proposal through the same
  `propose_shared` code run from Node (valid, no errors) and replaced one paraphrased reason with
  the form's own heading, "Will accompany you to Canada?" (log 2026-12-02). The file,
  [`plugins/xfa/shared/imm5257-to-imm5645.json`](../plugins/xfa/shared/imm5257-to-imm5645.json),
  is still unsigned.

## Hooks

Four hooks in `.kiro/hooks/`, written by Kiro in hook mode (commit `8346433`) to replace two
earlier hooks Claude had drafted (log 2026-11-21). The two the rules ask about:

- **guardian** ([`guardian.json`](../.kiro/hooks/guardian.json)): `PostFileSave` on
  `(plugins|core)/*.ts`, runs `npm test` and prints only the failures. **No catch is recorded.**
  The working agreement logs a hook only when it catches a real mistake, and the log has no such
  line; no guardian output is recorded as having reached the agent. Whether it fires for edits
  made by the agent in this client was not verified, so no example can be given.
- **summon-plugin** ([`summon-plugin.json`](../.kiro/hooks/summon-plugin.json)):
  `UserPromptSubmit` on "summon/new/scaffold … plugin", an agent action that asks for a name and
  runs `node tools/summon-plugin.ts <name>`. Real use: the XFDL plugin was scaffolded by that
  script, with its deliberately failing test (commit `a951330`, `Kiro-Mode: hook`); the test was
  then made to pass, not deleted (`b6fdcf6`). Real flaw: its matcher was too broad and its prompt
  reached early user messages that did not ask for a plugin; the agent followed the hook's own
  rule, asked nothing and changed nothing (log 2026-12-01).
- The other two, **citation-guard** (provenance fields on saved interaction-model JSON) and
  **privacy-guard** (network or storage calls under `apps/`), have no recorded catches either.

## Spec-driven development compared with vibe coding

Two specs: [`xfa-revival-core`](../.kiro/specs/xfa-revival-core/) (requirements with correctness
properties P1.1 … P9.1, design, test-first tasks) and
[`necropolis-kit`](../.kiro/specs/necropolis-kit/) (the generic kit, written when the user
changed the goal on 2026-11-30, commit `8f37d8d`). 19 commits are `spec:` commits that landed
before the code they describe. Traceability tables in each design link requirement → design →
task → test.

A concrete comparison from this repository:

- **Spec-driven: onboarding IMM 5645 (K8).** The plan went in first (`31fdf9f`). Two surprises
  found during the work, unnamed wrapper subforms that hid three signature dates from the binding
  resolver, and the form being static XFA, were written into the spec as K8.5 and K8.6
  (`f6b3594`) before the code that handled them (`c300f98`). The result: download to a working,
  verified app in about 13 minutes, 104 of 104 rules supported, and an app text that tells
  applicants other viewers show the fields empty (log 2026-12-01).
- **Vibe: the spike and the Claude draft.** The first fill that kept Adobe's signature was a
  Python spike, then a TypeScript port, written without a spec outside Kiro (log 2026-11-19,
  2026-11-21). A Claude thread then wrote core code without Kiro tasks; it was kept off main on
  branch `claude-draft` and the tasks were reimplemented from the spec. One commit on main is
  marked `Kiro-Mode: vibe` (`11b0eeb`, the workflow and scoped steering files), against the
  working agreement's own rule that nothing lands on main from vibe mode.
- **Where the spec process itself failed.** A spec only helps if its checkboxes are true. Commit
  `5f4986d` called tasks 1.3–1.5 done when only 1.3 existed (reopened, `195aeb9`). Task K.12 was
  marked done although its test, `tests/ui-a11y.test.ts`, did not exist; when the test was
  finally written (`5da1727`, `7803d13`) it found dark-on-dark text in the Kiroween theme and tap
  targets under 44 px.

## Steering

Eight files in `.kiro/steering/`: five always included (`principles`, `product`, `tech`,
`structure`, `workflow`), two scoped by `fileMatch` (`pdf-rules.md` for `plugins/xfa/**`,
`privacy-rules.md` for `apps/**`), and one manual (`e2e.md`, the `/e2e` command).

The strategy that mattered most: **non-negotiables written as rules a test can check**, not as
preferences. "Never guess, always cite" became a SHA-256 and a verbatim excerpt on every rule;
"unsupported rules are shown, not hidden" became the review screen's list of checks not run;
"official forms are never committed" became a pinned downloader and a test that the hosted
bundle contains no PDF. The scoped `pdf-rules.md` decided the static-XFA outcome: it allows
replacing only the encrypted datasets object, so the writer does not touch IMM 5645's AcroForm
copy of its fields, and the app tells applicants to use Adobe instead of silently rewriting more
of the official file (requirement K8.6). The always-included `workflow.md` made Kiro log its own
mistakes, which is why this write-up can cite them.

## MCP: the Necropolis server

[`tools/mcp-server/`](../tools/mcp-server/) (MCP over stdio JSON-RPC, no SDK; spec `9961884`,
code `4290bb6`) gives the agent six developer-time tools on the blank official form:
`inspect_form`, `get_script`, `get_function`, `propose_rule`, `propose_shared`, `run_rule_tests`.

- **`propose_rule`** writes a script translation only if: the path is under
  `plugins/xfa/reviewed/`; `reviewed` is null (an agent cannot approve itself); every hash
  matches the form; every citation is verbatim in its source; there are at least two cases, one
  positive and one negative; every case passes in the real rule engine; and the file is new.
  First used from Kiro on 2026-11-30: `get_script` returned a click script whose SHA-256 equalled
  the model's; `propose_rule` wrote `page2-format-checks.json`; `run_rule_tests` returned 59
  pass, 0 fail (log).
- **`propose_shared`** (K.15, `70c0a49`) does the same for shared answers between forms: both
  forms' template hashes must match, every field is cited by SOM path and verbatim caption, every
  choice value by verbatim option label, and only `copy`, `values`, `optionLabel` and `dateParts`
  transforms exist. `tests/mcp-server.test.ts` checks it refuses a wrong caption, a self-signed
  file and an overwrite.
- **What it made possible:** an agent can propose rules and cross-form mappings at scale while a
  machine checks every citation and a person signs off. Without it, translations would be pasted
  between chat and files with no proof that the cited text is in the form or that the cases run.
  Some page-2 and page-3 proposals were too large for one tool call and went through the same tool
  code from a script (log 2026-11-30, 2026-12-01).

## Property-based testing

[`core/test-harness.ts`](../core/test-harness.ts) is a seeded generator with `PBT_SEED` replay
(commit `7fbdcae`). [`tests/properties.test.ts`](../tests/properties.test.ts) covers fill/read
round trips (×100 on a synthetic PDF, ×3 on the encrypted IMM 5257), fills on top of fills
(×50), engine determinism, requiredness, step reachability and review completeness; the XFDL
writer has a ×60 property. [`tests/differential.test.ts`](../tests/differential.test.ts)
(`d516192`) runs the form's own `util` JavaScript in a `node:vm` sandbox and compares its
decisions with the engine on about 1,900 generated inputs.

**A real bug caught by a property test: none recorded.** The commits, the log and this
repository's history show no property or differential test that failed on shipped code. The one
recorded disagreement, on generated date-part input, was in the test: it compared the script
checks with XFA's picture `formatTest`, two different mechanisms, and the comparison was
corrected; the translation was not changed (log 2026-11-30, task 3.6). The real bugs came from
the Adobe checks (log 2026-11-30), an independent review (2026-12-01), the survey of ten forms
(2026-12-01), and the headless-Chrome accessibility and end-to-end runs (2026-12-02).

## Powers

Not used.

## Where Kiro was not the author

- The first five commits (2026-11-21, `b6fd5d5` to `8f0f7bf`) carry a `Co-Authored-By: Claude Opus 5.5` trailer: they were committed from the Claude thread that wrote the spike, and `docs/kiro-log.md` records what each contains. Every commit after them (`11b0eeb` on) was made in Kiro sessions, and none carries a co-author trailer.
- The Python spike and its TypeScript port: Claude in T3 Code, before Kiro (log 2026-11-19,
  2026-11-21).
- First drafts of `xfa-revival-core` design and tasks, the two original hooks and
  `tools/summon-plugin.ts`: Claude Opus in a thread meant for Kiro; Kiro reviewed and corrected
  them (log 2026-11-21).
- Independent read-only reviews on 2026-12-01: Claude (claude-opus-5-5), delegated; findings
  became spec K6.
- Phone fills, the Adobe Reader checks and every sign-off (`reviewed.by`): the user. Every Adobe check used a filled copy of the edition the app accepts today (IMM 5257 `0dc03b24…`, IMM 5645 `d6ba4cab…`); the files and their hashes are in [`adobe-check.md`](adobe-check.md).

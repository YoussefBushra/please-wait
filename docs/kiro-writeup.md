# How Kiro was used

Draft for the Kiroween 2026 submission. Every claim below points to a file or a log line in
[`kiro-log.md`](kiro-log.md); where something was not done with Kiro, it says so.

## Specs

- `.kiro/specs/xfa-revival-core/`: requirements (11 requirements with EARS criteria and
  correctness properties), design, tasks, and a traceability table linking each requirement to
  its design section, task and test (design §11, with a status column and named gaps).
- `.kiro/specs/necropolis-kit/`: the second spec, written when the goal changed from "revive one
  form" to "a kit that revives dead form technologies" (decision logged 2026-11-30).
- Spec before code: design changes went into their own `spec:` commits before the code that
  implemented them (for example: embedding the PDF because the CSP forbids fetch; cross-field
  rules pulled forward after the first Adobe check; XFA picture semantics corrected; DOB rules;
  steps as data). `git log --oneline | grep spec:` lists them.
- Tasks carry `Kiro-Task:` trailers; tasks that were superseded are closed with a note saying how.

## Steering

Seven files in `.kiro/steering/`: `principles.md` (revive don't replace, never guess, fail closed,
zero AI at runtime), `product.md`, `tech.md`, `structure.md`, `workflow.md` (the working
agreement), and two scoped files: `pdf-rules.md` for `plugins/xfa/**` and `privacy-rules.md` for
`apps/**`. They shaped concrete decisions: the browser code uses only WebCrypto and
CompressionStream; the app's CSP is `connect-src 'none'`; the XFDL writer keeps every byte outside
`<value>` elements; translated rules always carry `translatedBy`, a hash and a reason when
unsupported.

## Hooks

`.kiro/hooks/`: **guardian** (runs `npm test` on save under `core/` and `plugins/`),
**citation-guard** (checks provenance in interaction-model JSON), **privacy-guard** (flags
network calls, storage and third-party scripts under `apps/`), **summon-plugin** (scaffolds a new
plugin). The XFDL plugin was scaffolded by the summon-plugin tool (`chore(xfdl): scaffold …`,
`Kiro-Mode: hook`), and its generated failing test is the first XFDL test today. The working
agreement logs only hooks that caught a real mistake; none is logged yet, so this write-up claims
none.

## MCP: the Necropolis server

`tools/mcp-server/` (MCP over stdio JSON-RPC, no SDK) gives the agent five tools:
`inspect_form`, `get_script`, `get_function`, `propose_rule`, `run_rule_tests`. `propose_rule`
refuses to write a translation file if the path is outside `plugins/xfa/reviewed/`, if the file
marks itself reviewed, if any hash differs from the official form, if a citation is not verbatim,
if a rule kind is unknown, if there are fewer than two cases or no positive and negative case, if
any case fails in the real engine, or if the file already exists.

Used from Kiro on 2026-11-30: `get_script` returned the PCRIndicator click script with the same
SHA-256 as the model; `propose_rule` wrote `page2-format-checks.json`; `run_rule_tests` returned
59 pass, 0 fail. Larger page-2 proposals were run through the same tool code from a script
because they were too large to paste into one call (logged).

## Agent-assisted translation, human review

The form's JavaScript (for example `validateNames`, `validateCOR`, `util.validateFormat`,
`val.validateDOB*`) was translated by Kiro into declarative rules stored in
`plugins/xfa/reviewed/imm5257/*.json`. Each entry has a verbatim citation, the SHA-256 of the
function and of every function it depends on, a `translationNote` for deliberate differences,
an `ignored` list of what was not translated, and test cases run through the real engine. A
person signed off page 1 (`reviewed.by`), and only then did those rules run. Page-2 files are
waiting for that review. Differential tests run the original `util` functions in a sandbox and
compare them with the engine on about 1,900 generated inputs.

## Where Kiro was not the author

- The first spike (Python) and its port to TypeScript were written by Claude in another tool
  before Kiro started (log, 2026-11-19 and 11-21).
- The first drafts of `design.md` and `tasks.md`, both hooks and `tools/summon-plugin.ts` were
  written by Claude Opus in a thread meant for Kiro; Kiro then reviewed and corrected them (log,
  2026-11-21).
- The phone tests and the Adobe Reader checks were done by the user.

## Mistakes, recorded

The log keeps them, for example: a date assumed without checking the clock; a commit message
that claimed three tasks when one existed (reopened, logged); picture clauses first treated as
validations (corrected after reading the XFA semantics); the strict CSP blocking the dev server's
styles on the phone; old PDFs sent for testing that were identified by hash.

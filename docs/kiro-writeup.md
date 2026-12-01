# How Kiro was used

Every claim below points to a file or a dated line in [`kiro-log.md`](kiro-log.md). Where
something was not done with Kiro, or not done at all, this says so.

## Which Kiro, and the strategy

The build ran as a **Kiro agent session** (Kiro over ACP, driven from the T3 Code desktop client),
with the `.kiro/` configuration in the repository: steering, two specs, hooks and an MCP server.
Kiro CLI, Kiro Web and Kiro Crew were not used. Model selection was Kiro's Auto mode.

The strategy was to split AI work by **time**:

- **Developer time, agents allowed.** Kiro reads the official form, writes the plugin code, and
  translates the form's own JavaScript into declarative rules.
- **Applicant time, no AI and no network.** The browser runs only the pre-translated, cited,
  human-reviewed rules. `connect-src 'none'` and a test that walks the import graph keep it so.

Between the two sits a **human gate**: an agent's translation is stored with its citations and
test cases, and stays `needs-review` (not run) until a person signs it off. If the official form
changes, the hashes stop matching and the rules turn themselves off.

## Spec-driven development

- `.kiro/specs/xfa-revival-core/`: 11 requirements in EARS form with correctness properties
  (P1.1 … P9.1), a design with the interaction-model schema as TypeScript types, and small
  test-first tasks ordered so a phone demo of page 1 worked first.
- `.kiro/specs/necropolis-kit/`: written when the goal changed from "revive one form" to "a kit
  for dead form technologies" (log, 2026-11-30), then extended with requirement K6 from an
  independent review (log, 2026-12-01).
- **Spec before code.** Design changes landed in their own `spec:` commits before the code (13 of
  them): embedding the PDF because the CSP forbids fetch, cross-field rules pulled forward after
  the first Adobe check, XFA picture semantics corrected, steps as data, the hosted build.
- **Traceability.** Design §11 links each requirement to its design section, tasks and test, with
  a status column that names the gaps instead of hiding them.
- **Compared with vibe coding.** The spec caught things a prompt-by-prompt session would have
  missed. Reviewing `design.md` against the real template corrected four inventory numbers
  before any code existed (log, 2026-11-21). The first real Adobe check failed for a reason the
  spec then made explicit (the form's Validate scripts clear contradictory answers), and the fix
  went into requirements first. Tasks that turned out to be superseded were closed with a note,
  not deleted.

## Steering

Seven files in `.kiro/steering/`. Five are always included (`principles`, `product`, `tech`,
`structure`, `workflow`); two are scoped by `fileMatch`: `pdf-rules.md` for `plugins/xfa/**`
(incremental updates only, fail closed on unknown fields, never re-encrypt the whole file) and
`privacy-rules.md` for `apps/**` (no network, no storage, no third-party scripts).

What made the biggest difference was writing **non-negotiables as testable rules**, not
preferences: "never guess, always cite", "unsupported rules are shown, not hidden", "official
forms are never committed". Each became code and a test: provenance hashes on every rule, the
review screen listing every rule that does not run, the fixture downloader with a pinned
SHA-256, a hosted build that a test checks for the absence of the PDF. The working agreement
(`workflow.md`) also made Kiro log its own mistakes; the log has several.

## Agent hooks

`.kiro/hooks/`: **guardian** (run `npm test` on save under `core/` and `plugins/`),
**citation-guard** (provenance on interaction-model JSON), **privacy-guard** (network calls,
storage and third-party scripts under `apps/`), **summon-plugin** (scaffold a new plugin).

- The second plugin, XFDL, was scaffolded by `tools/summon-plugin.ts`, the script behind the
  summon-plugin hook (commit `chore(xfdl): scaffold …`, `Kiro-Mode: hook`). Its generated,
  deliberately failing test was made to pass, not deleted.
- The summon-plugin hook's prompt reached the agent on several early user messages that did not
  ask for a plugin, so its matcher was not as narrow as intended. The agent followed the hook's
  own rule (ask for a name, never guess one) and did nothing.
- The working agreement logs a hook only when it catches a real mistake. None is logged, so this
  write-up claims none. Whether the save hooks load in the IDE has not been verified.

## MCP: the Necropolis server

`tools/mcp-server/` (MCP over stdio JSON-RPC, no SDK) gives the agent five developer-time tools:
`inspect_form`, `get_script`, `get_function`, `propose_rule`, `run_rule_tests`.

`propose_rule` is the point. It refuses to write a translation unless: the path is under
`plugins/xfa/reviewed/`; the file is **not** marked reviewed (an agent cannot approve itself);
every hash matches the official form; every citation is verbatim in its source; there are at
least two cases with a positive and a negative one; every case passes in the real rule engine;
and the file does not already exist. That turns "the AI translated a script" into "the AI
proposed a translation that a machine checked and a person approved".

Used from Kiro on 2026-11-30: `get_script` returned a click script whose SHA-256 matched the
model; `propose_rule` wrote `page2-format-checks.json`; `run_rule_tests` returned 59 pass, 0
fail. Four larger page-2 proposals were too large to paste into one tool call and were run
through the same tool code from a script (log).

Without MCP, translations would have been pasted between chat and files, with no guarantee the
cited text was really in the form or that the cases ran.

## Property-based testing

`core/test-harness.ts` is a seeded generator with `PBT_SEED` replay. Properties
(`tests/properties.test.ts`) cover write-read round trips (×100 on a synthetic PDF, ×3 on the
real encrypted IMM 5257), fills on top of fills (×50), engine determinism, requiredness, step
reachability and review completeness. The XFDL writer has its own property (×60): random valid
answers always produce a file that verifies byte-for-byte outside `<value>` elements.

**Differential tests** (`tests/differential.test.ts`) were the most useful: they run the form's
own `util` JavaScript in a `node:vm` sandbox, test only, and compare its accept/reject decision
with the engine on about 1,900 generated inputs. On the first run they disagreed on the month
`****`, which exposed that the comparison mixed two XFA mechanisms (script checks and the
picture `formatTest`); the test was corrected, the translation was not wrong. The property tests
did not find a bug in the shipped code that unit tests had missed; the real bugs came from the
Adobe checks, an independent review, and a survey of other forms.

## Kiro powers, custom agents, Crew

Not used. The MCP server covers what a custom translation agent would have done; adding one
without real work for it would have been box-ticking.

## Where Kiro was not the author

- The first spike (Python) and its TypeScript port: Claude in another tool, before Kiro
  (log, 2026-11-19 and 11-21).
- The first drafts of `design.md` and `tasks.md`, two early hooks and `tools/summon-plugin.ts`:
  Claude Opus in a thread meant for Kiro; Kiro then reviewed and corrected them (log, 2026-11-21).
- An independent read-only review on 2026-12-01: Claude (claude-opus-5-5), delegated. Its
  findings became spec K6 and the fixes are marked `Reviewed-by` in the commits.
- Phone fills and the Adobe Reader checks: the user. Sign-off of each reviewed translation file:
  the user (`reviewed.by`).

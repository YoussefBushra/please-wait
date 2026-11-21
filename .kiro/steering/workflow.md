---
inclusion: always
---

# PLEASE WAIT… Working Agreement

## 1. Authorship

Kiro writes everything under `.kiro/`, `core/`, `plugins/`, and `apps/`. Other agents (Claude, GPT, Gemini, etc.) may review; their findings become Kiro tasks. If non-Kiro tooling generates any committed content, the commit states it. Kiro never claims credit for work it didn't produce.

## 2. Commit Trailers

Every commit that touches spec-tracked code includes:

- `Kiro-Task: <spec>#<task-id>` — the spec file and task being implemented
- `Kiro-Mode: spec | vibe | hook` — which mode was active
- `Reviewed-by: <tool>` — only when a review actually changed committed content

Do not add a `Reviewed-by` line if the review produced no change.

## 3. Spec Before Code

When a design decision changes, update `requirements.md`, `design.md`, and `tasks.md` in their own commit first. Code implementing the change comes in a subsequent commit. The spec commit message names what changed and why.

## 4. Steering by Scope

Three steering files apply at different scopes:

| File | Scope | Key constraint |
|------|-------|---------------|
| `principles.md` | always | Core non-negotiables (revive don't replace, never guess, fail closed, zero AI at runtime) |
| `pdf-rules.md` | `plugins/xfa/**` | Incremental updates only; never alter bytes before the existing xref; fail closed on unknown fields |
| `privacy-rules.md` | `apps/**` | No network calls, no analytics, no third-party scripts, no retention of applicant answers |

## 5. Hooks Must Earn Their Log Line

A hook that fires and prevents or catches a real mistake gets one dated line in `docs/kiro-log.md`. A hook that fires and finds nothing gets nothing. Never log a catch that did not happen.

## 6. Agent-Assisted Rule Translation

Script translation (XFA validate/calculate → declarative rules) happens inside Kiro through the project's MCP server, at developer time, on blank forms only. Each translated rule is stored as a reviewed data file containing `translatedBy`, the source script SHA-256, and at least one test case. These files are committed and treated as source of truth. The browser runtime never calls an LLM or any external service.

## 7. Spec Mode vs. Vibe Mode

New features use spec mode: requirements → design → tasks → code → tests. Exploratory work (prototypes, spikes) uses vibe mode on a `spike/*` branch. A spike that proves useful is converted to spec tasks before it merges to main. Nothing lands on main from vibe mode directly.

## 8. Traceability

`design.md` maintains a table linking each requirement to its design section, task ID, and test name. A task is complete only when its test exists and passes in CI. The table is updated in the same commit that closes the task.

## 9. Milestone Reviews

After each milestone (M1, M2, M3), an external review is requested. Every finding either becomes a Kiro task tagged `review-finding` or is explicitly rejected with a written reason. No finding is silently ignored.

## 10. Visible Reverts

If committed output turns out to be wrong (incorrect logic, bad data, misunderstood requirement), it is reverted in a new commit. The revert commit message states what was wrong. No history rewrites. The incident gets one line in `docs/kiro-log.md`.

## 11. The Log

`docs/kiro-log.md` is a running dated log. Add one line per meaningful event: a task completed, a decision made, a rule changed, a hook that fired and caught something, a revert, a milestone reached. Keep entries brief and factual.

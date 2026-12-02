# Tasks: Necropolis Kit

Trailers: `Kiro-Task: necropolis-kit#<id>`, `Kiro-Mode: spec`.

- [x] **K.1** `core/plugin.ts` (`RevivalPlugin`, `Prepared`); move `Check` to `core/schema.ts`;
  `plugins/xfa/src/plugin.ts` exports `xfaPlugin`
  - Test first: `tests/plugin-contract.test.ts` checks both plugins expose the verbs;
    `tests/core-isolation.test.ts`: no file in `core/` imports `plugins/` or `apps/`
  - _Requirements: K1_
- [x] **K.2** Steps as data: `plugins/xfa/forms/imm5257/steps.json`; map applies it to
  `model.sections`; `core/ui/steps.ts` reads `model.sections`
  - Test first: same 7 page-1 steps and field order as before; unmatched field → "Other fields"
  - _Requirements: K2.2, K2.3_
- [x] **K.3** Move controls, review, renderer, review screen, export, dom to `core/ui/`;
  `core/ui/app.ts` `startRevival`; `apps/ircc-visa/src/main.ts` becomes configuration
  - Test first: existing app tests pass from the new paths; app build test passes
  - _Requirements: K2.1, K2.4_
- [x] **K.4** Scaffold `plugins/xfdl` with `node tools/summon-plugin.ts xfdl`; synthetic fixture
  `fixtures/xfdl/leave-request.xfdl` written from the W3C XFDL 4.0 Note
  - _Requirements: K3.6_
- [x] **K.5** XFDL reader + inspect; the scaffolded failing test passes
  - _Requirements: K3.1_
- [x] **K.6** XFDL map (format → rules, cells → options, radio groups, computes → unsupported)
  - Test first: each row of design §4 table on the fixture
  - _Requirements: K3.2, K3.3_
- [x] **K.7** XFDL prepare + verify (byte-preserving `<value>` splice)
  - Test first: only `<value>` spans change; read-back; unknown field rejected; XML escaping;
    radio on/off; property test over random values
  - _Requirements: K3.4, K3.5_
- [x] **K.8** `apps/xfdl-demo` using `core/ui`; build test with CSP
  - _Requirements: K4_
- [x] **K.9** IMM 5257 model scope page 1 + page 2; page-2 steps in `steps.json`
  - _Requirements: K5.1_
- [x] **K.10** Page-2 `validateForm` translations via `propose_rule`, `needs-review`
  - _Requirements: K5.2_
- [x] **K.11** Hosted build: `EMBED_ORIGINAL=0` makes `embedFile` export an empty string; apps
  pass `null` and the welcome screen asks for the file; `npm run build:pages`; Pages workflow
  - Test first: hosted IMM bundle has no `%PDF` / base64 PDF header and is far smaller than the
    bundled build; welcome screen shown
  - _Requirements: K6.1, K6.5_
- [x] **K.12** Welcome screen + hash-mismatch message + design pass on `core/ui` (form-field
  styling, section banner, fieldset radios, aria attributes, technical details behind a toggle)
  - Test: `tests/ui-a11y.test.ts`, headless Chrome on the built apps (K6.3). Spec error found
    2026-12-01: this task was marked done although the test did not exist; the test was written
    2026-12-02 and found real failures (see docs/kiro-log.md), fixed in the same commit.
  - _Requirements: K6.2–K6.4_
- [x] **K.13** Pin IMM 5645; validation pictures (role `validate`); exclusive-checkbox translator;
  `forms/imm5645/steps.json`; `apps/imm5645` (configuration only); timed in the log
  - Test first: 5645 picture:validate rules supported; an exclusive-click script on the real
    template becomes a supported `forbidIf`; a look-alike with another statement stays unsupported
  - Also: unnamed wrapper subforms seen through by the binding resolver (K8.5); app copy for a
    static XFA form (K8.6); fictional values fixture; app in the build test and Pages workflow
  - _Requirements: K8_
- [x] **K.14** Shared answers IMM 5257 → IMM 5645: `core/prefill.ts`, `readAnswers` in the XFA
  runtime, `map --shared`, welcome-screen picker, "Copied from" marks; pairs file proposed with
  `reviewed: null` (user signs off)
  - Test first: checkShared rejects a changed caption, an unknown option label, a non-input
    target; compileShared returns nothing while unsigned; applyPrefill skips unmapped values and
    bad date parts; readAnswers reads a filled IMM 5257 and rejects IMM 5645 itself
  - _Requirements: K9_
- [x] **K.15** `.kiro/agents/necropolis-translator.md`; MCP `propose_shared`; the pairs file of
  K.14 proposed by the agent if it can be run here, otherwise logged as not run
  - Test first: the agent file's front matter has no shell tool and denies writes outside
    `plugins/xfa/reviewed/**` and `plugins/xfa/shared/**`; propose_shared refuses an invalid file
    and never overwrites
  - _Requirements: K10_
- [x] **K.16** `tools/build-pages.ts` + landing page (`tools/pages/`); workflow calls it
  - Test first: the site has the landing page and three apps, every asset referenced from an
    index.html exists relative to it, no JS bundle contains a PDF, and the build works with the
    official PDFs absent
  - _Requirements: K6.6_
- [x] **K.17** Mobile end-to-end run (`npm run e2e`, `tools/e2e.ts`): Pages build with a temporary
  signature on the pairs file (committed state restored and checked), IMM 5257 filled by touch at
  390×844, shared answers copied into IMM 5645, both downloaded and read back; per-screen tap
  targets and overflow; console errors; no cross-origin or post-start requests. On demand through
  `/e2e` (manual steering file: Kiro IDE cannot create manual-trigger hooks)
  - Check: the run itself (out/e2e/report.md); it found 44 px failures on hosted-only screens
  - _Requirements: K6.3, K6.6, K9_
- [x] **K.18** IRCC reuse terms: `scripts/fetch-forms.mjs` (replaces `tools/fetch-fixtures.ts`),
  `forms/SOURCES.md`, license carve-out in README and NOTICE, workflow gate, own wording on the
  IMM 5645 entrance, judges' steps in the Devpost text
  - Test first: no PDF is tracked by git; the script's pins equal both models' `form.sha256`;
    offline mode refuses a tampered copy with exit 1; SOURCES.md carries each title, URL, hash and
    the terms URL; README and NOTICE name `forms/` as not MIT
  - _Requirements: K11_
- [x] **K.19** K11 corrections: fetch script local only (out of the Pages workflow);
  `tests/site.test.ts` fails on a PDF in the site or the fetch in the workflow; `form.attribution`
  from `source.json` in both models; SOURCES.md and NOTICE per-form and per-excerpt attribution
  with the no-redistribution / no-symbols statement; judges' fictional answers in the Devpost text
  - Test first: site PDF and workflow checks; parseModel rejects a model without attribution
    fields when present but empty; committed models carry the attribution of their source.json
  - _Requirements: K11.1, K11.5–K11.7_
- [x] **K.20** Judge demo shortcut (K12): `demo` in the app config, button and note on the
  welcome screen, confirm before replacing existing answers, banner on form and review screens,
  review opened directly; Devpost line
  - Test first: headless Chrome on the bundled IMM 5257: button → review with 59 answers, 0 to
    fix, banner shown, download disabled until the acknowledgement, the downloaded file reads
    back the fictional answers; `npm run e2e`: after copied answers the button asks, and "keep"
    keeps them
  - _Requirements: K12_

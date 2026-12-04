## Judge this in 60 seconds

**What it is:** plz wait fills dead official PDF forms on a phone and refuses to guess an answer. Every rule it runs is the form's own rule, cited and tested, and anything it cannot translate is shown as not run rather than skipped.

**See the gate, no download:** open https://youssefbushra.github.io/please-wait/ and press **Fill with fictional answers (for judges)**. The desk opens on a fill that contains two deliberate mistakes and shows the fields that need you, the rules taken from the form itself, how many ran, how many did not, and which failed. Fix the first field to watch the gate close.

**Kiro usage:** `.kiro/` holds the specs, steering, hooks, MCP config and the `necropolis-translator` custom agent. `docs/KIRO_WRITEUP.md` maps each Kiroween feature to a file or commit, including the ones not used, and `docs/kiro-log.md` is the dated log of decisions and mistakes.

# plz wait

Forms built on dead form technologies still run governments and companies, but they only open in software that no longer ships. **plz wait** is a small kit for reviving them: it reads the original file, turns the form's own validation logic into cited, tested rules, gives people a mobile step-by-step form in the browser, and writes their answers back into **the original file**, changing nothing else.

The kit has one technology-agnostic core and one plugin per dead technology. Two plugins exist today:

| Plugin | Technology | Proof |
|---|---|---|
| `plugins/xfa` | **XFA** (Adobe LiveCycle), removed from PDF 2.0 | IRCC **IMM 5257** visitor-visa form, all pages, and **IMM 5645** family information, official files (SHA-256 pinned). IMM 5257 page 1 filled on a phone passed Adobe Reader's Validate; a fictional all-pages fill generated on a computer got "Validation completed successfully." from the form's own Validate in Adobe Acrobat Reader V2026.003.22110 on macOS (`docs/adobe-check.md`). |
| `plugins/xfdl` | **XFDL** (PureEdge / IBM Lotus Forms); the IBM Forms Viewer is discontinued | A **synthetic** form written from the W3C *XFDL 4.0* Note. Not tested on a real XFDL form. |

The three apps (`apps/ircc-visa`, `apps/imm5645`, `apps/xfdl-demo`) are configuration files of under 50 lines around the same `core/ui`.

**IMM 5645 is a static XFA form.** Open the downloaded PDF in Adobe Acrobat Reader on a computer. Other PDF viewers, such as macOS Preview, show this form's fields empty even though your answers are in the file. If the fields look empty, you are not in Adobe; do not fill the form again. In Adobe Acrobat Reader V2026.003.22110 on macOS, a fictional IMM 5645 fill showed the applicant, spouse and mother answers with no message that the document had been changed (check 4, partial).

Kiroween 2026, Resurrection category. Independent open-source project. Not affiliated with IRCC, IBM or any government. Not legal or immigration advice.

## How it works

```
 DEVELOPER TIME (Node, agents allowed)                         APPLICANT TIME (browser only, no AI, no network)
 original file ─► inspect ─► map ─────────► interaction_model.json ─► rule engine ─► step form ─► review gate ─► prepare ─► original file + answers
                              ▲   (data: fields, rules, provenance)   core/          core/ui      core/ui        plugin
                              └── reviewed/*.json  ◄── Necropolis MCP server (agent proposes, a person signs off)
                 verify ◄──────────── checks every hash and data path against the original file
```

- **inspect** lists fields, scripts and formats in the original file.
- **map** produces the interaction model. Deterministic translators cover what is declarative (XFA `nullTest` and picture clauses; XFDL's `format` option). The form's scripts are translated **once, at developer time**, with agent help through the Necropolis MCP server, and stored as reviewed data: each rule cites the script's SHA-256 and a verbatim excerpt, carries test cases, and stays `needs-review` (not run) until a person signs it off. If the official form changes, the hashes stop matching and the rules turn off by themselves.
- Anything that cannot be translated safely is **`unsupported`**: it never runs, and the review screen lists it with its citation, so nothing is skipped silently.
- **prepare** runs in the browser. XFA: an incremental PDF update that replaces only the datasets stream, keeping the original bytes and Adobe's usage-rights signature. XFDL: only the `<value>` elements of answered items change.

## Coverage

| Form | Fields | Rules run | Waiting for review | Unsupported (shown, not run) |
|---|---|---|---|---|
| IMM 5257 page 1 (Validate clean on a phone fill, checks 2–3) | 77 | 115 | 1 | 59 |
| IMM 5257 page 2 (Validate completed on a computer-generated fill, check 4) | 91 | 43 | 52 | 115 |
| IMM 5257 page 3 (Validate completed on a computer-generated fill, check 4) | 74 | 47 | 48 | 87 |
| IMM 5257 pages 4–5 (no applicant fields; page 5 is barcodes Adobe creates) | 6 | 0 | 0 | 6 |
| XFDL synthetic form | 13 | 12 | 0 | 4 |

Every page of IMM 5257 is in the app; translations for pages 2–3 wait for human review. Page 1 filled on a phone passed Adobe Reader's Validate with no page-1 message (checks 2–3). A fictional fill of all pages, generated on a computer with the same writer, got "Validation completed successfully." from the form's own Validate in Adobe Acrobat Reader V2026.003.22110 on macOS, and Reader showed no message that the document had been changed (check 4, partial: field values and editing not yet reported; a fill made through the app on a phone has not been validated beyond page 1). All Adobe checks used filled copies of the editions the app accepts today (IMM 5257 01-11-2026, SHA-256 `0dc03b24…`; IMM 5645 01-01-2021, `d6ba4cab…`); each checked file's own hash, and how it was made, is in [`docs/adobe-check.md`](docs/adobe-check.md). On pages 2–3, province/postal-code, phone-number and education/employment year-month scripts are not translated. The same plugin, unchanged, maps 5 of 10 official IRCC forms tried and stops with a stated reason on the other 5 (see [docs/form-survey.md](docs/form-survey.md)); only IMM 5257 and IMM 5645 have been filled and opened in Adobe Acrobat Reader. Differential tests run the form's original `util` JavaScript in a sandbox and compare it with the engine on about 1,900 generated inputs.

## Phone demo (IMM 5257)

```sh
npm install
node scripts/fetch-forms.mjs        # downloads the blank official forms from canada.ca into forms/, refuses any other SHA-256
npm run dev -w apps/ircc-visa       # prints a https://<your-LAN-address>:5173 URL
```

1. Open the network URL on a phone on the same Wi-Fi and accept the self-signed certificate warning (WebCrypto needs HTTPS). The footer shows the build and how many checks run.
2. Answer the steps. Answers stay in memory and are never sent: the app has no code that sends data, and its Content-Security-Policy sets `connect-src 'none'` (no fetch, XHR or WebSocket) and allows scripts, styles and images from its own origin only.
3. On the review screen, read the checks that were not run, tick the acknowledgement and press **Download PDF**.
4. On a desktop, open the file in **Adobe Acrobat Reader** and press **Validate** (Adobe creates the barcodes; this project never does).

XFDL demo: `npm run dev -w apps/xfdl-demo` (port 5174).

## Hosted site (GitHub Pages)

```sh
npm run build:site     # builds site/: landing page + imm5257/, imm5645/, xfdl/ (no official PDF inside)
```

`.github/workflows/pages.yml` runs the same script on every push to `main` and publishes `site/` to
https://youssefbushra.github.io/please-wait/ (for a fork: `https://<user>.github.io/<repo>/`). Asset paths are relative, so any repository name works. No
login is needed. The IRCC apps ask for the blank official form, which visitors download from
canada.ca: IMM 5257 (English, 01-11-2026) and IMM 5645 (English, 01-01-2021). The XFDL demo has
its synthetic form built in. To enable it once: repository Settings → Pages → Source: GitHub
Actions.

## Developer commands

Requires Node.js 24+ (TypeScript runs directly, no build step).

```sh
npm test                    # all tests: parsers, crypto, engine, reviewed translations, properties, both apps
npm run coverage            # fails below 80% lines/branches on fill, datasets, engine, pictures
npm run map -- fixtures/imm5257/imm5257e.pdf fixtures/imm5257/interaction_model.json --form-name "IMM 5257 E" --version 01-11-2026
npm run verify -- --model fixtures/imm5257/imm5257e.pdf fixtures/imm5257/interaction_model.json
npm run inspect:xfdl -- fixtures/xfdl/equipment-loan.xfdl
node tools/summon-plugin.ts <name>   # scaffold a new plugin (how plugins/xfdl started)
```

Official forms are downloaded, never committed. All test data is fictional.

## License and the official forms

The code is MIT licensed (see [LICENSE](LICENSE)). **`forms/` is not covered by the MIT license.**
The blank IRCC forms are Government of Canada works; `node scripts/fetch-forms.mjs` downloads
them from canada.ca into `forms/` (gitignored) and refuses a file whose SHA-256 is not the pinned
one. Each local copy is a copy of an official work that is published by the Government of
Canada, has not been produced in affiliation with, or with the endorsement of, the Government of
Canada, and is reproduced under the [canada.ca terms and conditions](https://www.canada.ca/en/transparency/terms.html).
Titles, author, source URLs, versions and hashes are in [forms/SOURCES.md](forms/SOURCES.md).
Verbatim quotations of the forms in the interaction models and reviewed files are not MIT
licensed either (see [NOTICE](NOTICE)). The project uses no Canada wordmark, Arms or flag.

## Adding a technology

1. `node tools/summon-plugin.ts <name>` scaffolds `inspect`, `map`, `verify`, `prepare` and a failing test.
2. Implement `RevivalPlugin` (`core/plugin.ts`). `src/` must stay browser-safe.
3. Write an app: a model, the original file, the plugin's runtime half, and labels (see `apps/xfdl-demo/src/main.ts`).

## How Kiro was used

See [`docs/KIRO_WRITEUP.md`](docs/KIRO_WRITEUP.md): specs (`.kiro/specs/`), steering, hooks, the Necropolis MCP server, the `necropolis-translator` custom agent, and the dated log of every decision and mistake (`docs/kiro-log.md`).

The first five commits (2026-11-21, `b6fd5d5` to `8f0f7bf`) carry a `Co-Authored-By: Claude Opus 5.5` trailer: they were committed from the Claude thread that wrote the spike, and `docs/kiro-log.md` records what each contains. Every commit after them (`11b0eeb` on) was made in Kiro sessions, and none carries a co-author trailer.

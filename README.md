# PLEASE WAIT…

> "Please wait… If this message is not eventually replaced by the proper contents of the document, your PDF viewer may not be able to display this type of document."

Government forms built on **XFA**, a dead Adobe PDF technology removed from PDF 2.0, show only that message on phones, in browsers and in most PDF apps. PLEASE WAIT… revives them: it reads the form's fields and embedded validation scripts, turns the scripts into cited rules, gives people a mobile-friendly form, and writes their answers back into the **original official PDF**, leaving its usage-rights signature intact.

**Status:** early build for Kiroween 2026 (Resurrection category). Scope is **IMM 5257, page 1 only** (English, IRCC version 01-11-2026). The phone app fills page 1 and downloads the original official PDF with the answers written in; the filled file has been opened in Adobe Reader with the values intact. Other pages and other forms are not mapped.

**Validation coverage on page 1:** 77 fields (74 plus 3 yes/no groups). Of 174 rules, **115 are translated and run**: 16 "required" checks, 33 format checks from the form's picture clauses, and 66 rules translated from the form's own scripts with agent help and reviewed by a person (42 cross-field rules from its Validate functions, 12 character checks from `util.validateFormat`, 12 date-of-birth and duplicate-name checks). **59 are `unsupported`** and do not run; the review screen lists them with their source path, event and script SHA-256. 71 further scripts are empty, comments only, or only move keyboard focus. In the phone test on 2026-11-30, Adobe Reader's Validate reported nothing on page 1 (see `docs/adobe-check.md`); pages 2–5 are not covered.

Not affiliated with IRCC or any government. Not legal or immigration advice.

## Phone demo (page 1)

```sh
npm install
npm run fixtures                    # downloads the official blank form, checks its pinned SHA-256
npm run dev -w apps/ircc-visa       # prints a https://<your-LAN-address>:5173 URL
```

1. Open the printed network URL on a phone on the same Wi-Fi and accept the self-signed certificate warning (WebCrypto needs HTTPS).
2. Answer the 7 steps. Nothing leaves the browser: the page's Content-Security-Policy forbids all network requests, and answers are kept in memory only.
3. On the review screen, read the list of checks that were not run, tick the acknowledgement and press **Download PDF**.
4. Move the file to a desktop, open it in **Adobe Acrobat Reader**, check your answers and press **Validate** (Adobe creates the barcodes; this project never does).

Regenerate the interaction model with `npm run map -- fixtures/imm5257/imm5257e.pdf fixtures/imm5257/interaction_model.json --form-name "IMM 5257 E" --version 01-11-2026`.

## Try it

Requires Node.js 24+ (runs the TypeScript sources directly, no build step).

```sh
npm install
npm test          # downloads the official blank IMM 5257 (SHA-256 pinned), fills it with synthetic data, verifies
npm run inspect -- fixtures/imm5257/imm5257e.pdf out/inspect
npm run fill -- fixtures/imm5257/imm5257e.pdf fixtures/imm5257/synthetic_values.json out/filled.pdf
npm run verify -- fixtures/imm5257/imm5257e.pdf out/filled.pdf fixtures/imm5257/synthetic_values.json
```

The PDF code uses only APIs browsers also have (WebCrypto, CompressionStream), so the same write-back can run on the applicant’s device. Official forms are downloaded, never committed. All test data is fictional.

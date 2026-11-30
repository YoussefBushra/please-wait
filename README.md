# PLEASE WAIT…

> "Please wait… If this message is not eventually replaced by the proper contents of the document, your PDF viewer may not be able to display this type of document."

Government forms built on **XFA**, a dead Adobe PDF technology removed from PDF 2.0, show only that message on phones, in browsers and in most PDF apps. PLEASE WAIT… revives them: it reads the form's fields and embedded validation scripts, turns the scripts into cited rules, gives people a mobile-friendly form, and writes their answers back into the **original official PDF**, leaving its usage-rights signature intact.

**Status:** early build for Kiroween 2026 (Resurrection category). Scope is **IMM 5257, page 1 only** (English, IRCC version 01-11-2026). The phone app fills page 1 and downloads the original official PDF with the answers written in; the filled file has been opened in Adobe Reader with the values intact. Other pages and other forms are not mapped.

**Validation coverage on page 1:** 77 fields (74 plus 3 yes/no groups). Of 150 rules, **91 are translated and run**: 16 "required" checks, 33 format checks from the form's picture clauses, and the 42 cross-field rules below. **42 cross-field rules** (which answers switch other questions on or off, date ranges, hidden date parts) are translated from the form's own Validate functions (agent-assisted, reviewed by a person on 2026-11-30) and run in the app. **59 are `unsupported`**. Rules that do not run are listed on the review screen with their source path, event and script SHA-256. 71 further scripts are empty, comments only, or only move keyboard focus. Adobe Reader runs the form's own validation when you press Validate, and it clears answers it finds contradictory, so review everything there.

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

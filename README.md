# PLEASE WAIT…

> "Please wait… If this message is not eventually replaced by the proper contents of the document, your PDF viewer may not be able to display this type of document."

Government forms built on **XFA**, a dead Adobe PDF technology removed from PDF 2.0, show only that message on phones, in browsers and in most PDF apps. PLEASE WAIT… revives them: it reads the form's fields and embedded validation scripts, turns the scripts into cited rules, gives people a mobile-friendly form, and writes their answers back into the **original official PDF**, leaving its usage-rights signature intact.

**Status:** early build for Kiroween 2026 (Resurrection category). The core write-back is proven on IRCC IMM 5257: the filled file opens in Adobe Reader with the values intact.

Not affiliated with IRCC or any government. Not legal or immigration advice.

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

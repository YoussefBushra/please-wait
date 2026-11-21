# PLEASE WAIT…

> "Please wait… If this message is not eventually replaced by the proper contents of the document, your PDF viewer may not be able to display this type of document."

Government forms built on **XFA**, a dead Adobe PDF technology removed from PDF 2.0, show only that message on phones, in browsers and in most PDF apps. PLEASE WAIT… revives them: it reads the form's fields and embedded validation scripts, turns the scripts into cited rules, gives people a mobile-friendly form, and writes their answers back into the **original official PDF**, leaving its usage-rights signature intact.

**Status:** early build for Kiroween 2026 (Resurrection category). The core write-back is proven on IRCC IMM 5257: the filled file opens in Adobe Reader with the values intact.

Not affiliated with IRCC or any government. Not legal or immigration advice.

## Try the round-trip test

```sh
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
npm install
npm run test:roundtrip   # downloads the official blank form, fills it with synthetic data, verifies three ways
```

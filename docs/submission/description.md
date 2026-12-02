# Devpost text (draft)

**Category:** Resurrection

**Tagline:** Fill dead government forms on your phone and get the original official file back.

## Inspiration

Open Canada's visitor visa form (IRCC IMM 5257) on a phone, in Chrome, Safari or most PDF apps,
and you get one sentence: *"Please wait… If this message is not eventually replaced by the
proper contents of the document, your PDF viewer may not be able to display this type of
document."* It never is. The form is built on XFA, a technology removed from PDF 2.0 that only
desktop Adobe Reader still runs. Immigration offices and consultants publish guides on how to get
these forms to open. People who apply through the IRCC secure account or on paper, and the
consultants and NGOs who fill forms for them, still need the official file.

## What it does

PLEASE WAIT… revives the form instead of replacing it.

1. The applicant chooses the official PDF they downloaded from canada.ca. The app checks it
   byte for byte against the version it was built for.
2. They answer one section at a time on their phone: every page of the form (248 fields), with the
   form's own checks running as they type (alias names hidden when you say you have none,
   passport expiry in the future, a date of birth that exists).
3. A review screen lists every answer and every check from the original form that the app does
   **not** run, with its source.
4. The answers are written into IRCC's own PDF as an incremental update that leaves the bytes
   covered by Adobe's usage-rights signature untouched. The applicant opens it in Adobe Acrobat
   Reader and presses Validate. In our phone test, Validate reported nothing on page 1. On a
   fictional fill of all pages generated on a computer, the form's own Validate in Adobe Acrobat Reader V2026.003.22110 on macOS
   reported "Validation completed successfully.", and Reader showed no message that the document
   had been changed.

Nothing leaves the phone: no account, no upload, no analytics, no AI at fill time.

## How we built it

The checks come from the form itself. IMM 5257 carries 816 scripts. A Kiro agent read them at
developer time and translated them into declarative rules through our MCP server, which refuses
any translation whose citation is not verbatim in the form, whose hash does not match, or whose
test cases fail. Each translation stays switched off until a person reviews it. Differential tests
run the form's original JavaScript in a sandbox and compare it with our rules on about 1,900
inputs. What cannot be translated safely is never run and is shown to the applicant.

The core is a kit: one technology-agnostic engine and UI, one plugin per dead technology. A
second plugin revives **XFDL**, the format of IBM Lotus Forms, whose viewer IBM no longer
develops, on a synthetic form built from the W3C specification. Run unchanged on ten official
IRCC forms, the XFA plugin maps five and stops with a stated reason on the other five.

Stack: TypeScript on Node 24 (no build step for libraries), a PDF reader and incremental writer
written from scratch (AES-128 decryption, xref streams, UR3-preserving updates), Vite for the
apps, pdf.js for independent render checks, `node:test` for 256 tests.

## Challenges

- The first real Adobe check failed: Adobe's Validate quietly erased answers our app had
  accepted, because the form's scripts reject contradictions. We translated those scripts and
  passed on the next try.
- XFA "picture clauses" looked like validations and are not; getting that wrong would have
  rejected answers the form accepts.
- Keeping every byte of the original file and its signature while changing the answers.

## What's next

Repeating sections (rows you can add), human review of the page 2–3 translations, and the other IRCC forms
the survey stopped on. Not affiliated with IRCC, IBM or Adobe. Not legal advice.

## Built with

TypeScript, Node.js, Vite, pdf.js, Web Crypto, XFA, XFDL, MCP, Kiro, GitHub Pages

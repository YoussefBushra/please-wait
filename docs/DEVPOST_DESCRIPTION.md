# Devpost text (draft)

**Category:** Resurrection

**Tagline:** Fill dead government forms on your phone and get the original official file back.

**Try it:** [hosted URL, after the GitHub Pages deploy] · no login, no account, nothing to pay.

## Testing instructions (for judges)

The hosted site does not contain IRCC's forms: you download the blank form yourself from
canada.ca, as an applicant would, and the app checks it is the exact version it was built for.

1. **XFDL demo, nothing to download.** Open the site, tap **XFDL demo**, then **Revive it** (or
   **Skip**) and **Start**. Answer a few questions, open the review, tick the box and download.
2. **IMM 5257 (visitor visa).** Download the blank English form from the
   [IMM 5257 page on canada.ca](https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/imm5257.html)
   (version 01-11-2026; direct file:
   https://www.canada.ca/content/dam/ircc/documents/pdf/english/kits/forms/imm5257/01-11-2026/imm5257e.pdf).
   On the site, tap the IMM 5257 app, then **Choose the file** and pick it. Use made-up answers
   only. Type `R2D2` as a family name to see a check from the form's own scripts; open
   "Technical details" to see where a rule comes from. On the review screen, tick the box and
   download. On a computer, open the PDF in **Adobe Acrobat Reader** and press **Validate**.
3. **IMM 5645 (family information).** Same steps with the
   [IMM 5645 page on canada.ca](https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/imm5645.html)
   (version 01-01-2021). Open the downloaded PDF in Adobe Acrobat Reader; macOS Preview and other
   viewers show its fields empty (see "A finding: static XFA").
4. **If the app says the file is not the version it was built for,** IRCC has published a newer
   form. The app refuses it on purpose rather than guess; the XFDL demo still works.
5. **Shared answers** (copying from a filled IMM 5257 into IMM 5645) are not offered on the hosted
   site until a person signs the pairs file; they were tested end to end with a temporary
   signature (`npm run e2e`).

To run it locally instead: `npm install`, `node scripts/fetch-forms.mjs` (downloads both blank
forms from canada.ca into `forms/` and refuses any other SHA-256), `npm test`, then
`npm run dev -w apps/ircc-visa`.

## Inspiration

Open Canada's visitor visa form (IRCC IMM 5257) on a phone, in Chrome, Safari or most PDF apps,
and you get one sentence: *"Please wait… If this message is not eventually replaced by the
proper contents of the document, your PDF viewer may not be able to display this type of
document."* It never is. The form is built on XFA, a technology removed from PDF 2.0. canada.ca
itself says the form "may not open on tablets or mobile phones". People who apply on paper or
through an IRCC secure account, and the consultants and NGOs who fill forms for them, still need
the official file.

## What it does

PLEASE WAIT… revives the form instead of replacing it.

1. The applicant chooses the official PDF they downloaded from canada.ca. The app checks its
   SHA-256 against the version it was built for.
2. They answer one section at a time on their phone, with the form's own checks running as they
   type.
3. A review screen lists every answer, and every check from the original form that the app does
   **not** run, with its source.
4. The answers are written into IRCC's own PDF as an incremental update that replaces only the
   form-data object and leaves the bytes covered by Adobe's usage-rights signature untouched.
   The applicant opens it in Adobe Acrobat Reader on a computer.

Nothing leaves the phone: no account, no upload, no storage, no analytics, no AI at fill time.

**Shared answers between forms.** A visitor-visa applicant often needs IMM 5257 and IMM 5645
(family information). The IMM 5645 app can read the applicant's own filled IMM 5257 in the
browser and copy the answers both forms ask the same way: date of birth, country of birth,
marital status and occupation. Which answers may be copied is decided by a reviewed pairs file,
never by matching field names: our custom Kiro agent proposed 4 pairs and listed 10 fields it
would not map, each with a reason (one name field against family and given names, "Married"
against two narrower options). Copying stays off until a person signs that file; it was tested
end to end with a temporary signature.

## The never-guess principle

Every rule the app runs cites its source: the field's path in the form, the script or element it
came from, and the SHA-256 of the original text. A Kiro agent translated the form's scripts at
developer time through our MCP server, which refuses any translation whose citation is not
verbatim in the form, whose hash does not match, or whose test cases fail; each translation then
stays switched off until a person reviews it. Anything we cannot translate safely is marked
`unsupported`: it never runs, and the applicant sees it listed with its citation instead of a
check that silently passes. If IRCC changes the form, the hashes stop matching and the rules
switch themselves off.

## A finding: static XFA

IMM 5645 turned out to be a *static* XFA form. It carries a second, ordinary copy of its fields,
so other viewers show its pages normally, and no "Please wait…". But they read that copy, which
our writer deliberately does not touch (it replaces only the XFA data). In Adobe Acrobat Reader
V2026.003.22110 on macOS, a fictional IMM 5645 filled by PLEASE WAIT… showed the applicant,
spouse and mother answers, with no message that the document had been changed. In macOS Preview
the same file shows every field empty. So the app tells applicants: "Open the downloaded PDF in
Adobe Acrobat Reader on a computer. Other PDF viewers, such as macOS Preview, show this form's
fields empty even though your answers are in the file. If the fields look empty, you are not in
Adobe; do not fill the form again." Of ten IRCC forms surveyed, three are static XFA.

## Adobe checks so far

- IMM 5257 page 1, filled on a phone, passed Adobe Reader's Validate with no page-1 message.
- On a fictional IMM 5257 filled by PLEASE WAIT… (all pages, generated on a computer), the
  form's own Validate button in Adobe Acrobat Reader V2026.003.22110 on macOS reported
  "Validation completed successfully.", and Reader showed no message that the document had been
  changed.

Not checked yet: every field value one by one, editing after the fill, the barcodes, answers
copied from IMM 5257 in Reader, Windows and other Reader versions.

## How we built it: the Necropolis Kit

A technology-agnostic core (interaction model with provenance, rule engine, mobile step form,
review gate) and one plugin per dead technology. Each plugin implements four verbs: **inspect**
the original file, **map** its fields and scripts into the model, **verify** the model against
the file, and **prepare** the filled file in the browser. Apps are configuration files of under
50 lines.

- **XFA plugin** (Adobe LiveCycle): IMM 5257, every page, and IMM 5645, onboarded in about 13
  minutes from download to a verified app with 104 of 104 rules running. Run unchanged on ten
  official IRCC forms, it maps five and stops with a stated reason on the other five.
- **XFDL plugin** (PureEdge / IBM Lotus Forms): a second dead technology, on a synthetic form
  written from the W3C XFDL 4.0 Note. No real XFDL form has been tested.

Stack: TypeScript on Node 24 (no build step for libraries); a PDF reader and incremental writer
written from scratch (AES-128 decryption, xref streams, signature-preserving updates); Vite for
the apps; pdf.js for independent render checks; `node:test` for 301 tests, including property
tests, differential tests that run the form's own JavaScript in a sandbox, and headless-Chrome
accessibility checks.

## Challenges

- The first real Adobe check failed: Adobe's Validate erased answers our app had accepted,
  because the form's scripts reject contradictions. We translated those scripts and page 1
  passed on the next try.
- XFA "picture clauses" look like validations and mostly are not; treating them as checks would
  have rejected answers the form accepts.
- Keeping every byte of the original file and its signature while changing the answers.

## What's next

Repeating sections (rows you can add), human review of the page 2–3 translations and of the
shared-answers file, and the IRCC forms the survey stopped on.

## Built with

TypeScript, Node.js, Vite, pdf.js, Web Crypto, XFA, XFDL, MCP, Kiro, GitHub Pages

---

PLEASE WAIT… is an independent open-source project. It is not affiliated with, endorsed by, or
sponsored by Immigration, Refugees and Citizenship Canada (IRCC), IBM, Adobe or any government
agency. It is not legal or immigration advice; applicants remain responsible for their answers.
The filled files are not claimed to be ready to submit. The blank forms are Government of Canada
works, downloaded from canada.ca by each user; the project does not host them and uses no Canada
wordmark (sources and terms: `forms/SOURCES.md`).

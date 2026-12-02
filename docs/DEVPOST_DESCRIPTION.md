# Devpost text (draft)

**Category:** Resurrection

**Tagline:** Fill dead government forms on your phone and get the original official file back.

**Try it:** https://youssefbushra.github.io/please-wait/ · no login, no account, nothing to pay.

**Code:** https://github.com/youssefbushra/please-wait (MIT; the official forms are not in it, see `forms/SOURCES.md`).

## Testing instructions (for judges)

No login, no account. The hosted site never contains or serves an IRCC form: for the two IRCC
apps you download the blank form yourself from canada.ca and choose it in the app, which checks
it is the exact version it was built for. Use only made-up answers; a fictional set is below.

**Fastest look (about a minute):** in either IRCC app, tap **Fill with fictional answers (for
judges)** on the welcome screen and choose the blank form you downloaded; the app fills in the
committed fictional answers (listed below) and opens the review screen. The answers are made up,
the review gate and its list of checks not run are the normal ones, and the download is the
normal export, so the PDF contains those fictional answers. What has and has not been checked in
Adobe Acrobat Reader is in "Adobe checks so far" below.

1. **XFDL demo: needs no file.** Open https://youssefbushra.github.io/please-wait/, tap **XFDL demo**, then **Revive it** (or
   **Skip**) and **Start**. Answer a few questions, open the review, tick the box and download.
2. **IMM 5257 (visitor visa): needs the blank form.** Download it from
   canada.ca: direct file https://www.canada.ca/content/dam/ircc/documents/pdf/english/kits/forms/imm5257/01-11-2026/imm5257e.pdf
   (English, version 01-11-2026; form page:
   https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/imm5257.html).
   Open https://youssefbushra.github.io/please-wait/imm5257/, tap **Revive it** (or **Skip**), then **Choose the file** and pick it. Type
   the answers below; try `R2D2` as a family name first to see one of the form's own checks, and
   open "Technical details" to see where a rule comes from. On the review screen, tick the box
   and download. On a computer, open the filled PDF in Adobe Acrobat Reader and press **Validate**.
3. **IMM 5645 (family information): needs the blank form.** Download it from
   canada.ca: direct file https://www.canada.ca/content/dam/ircc/documents/pdf/english/kits/forms/imm5645/01-01-2021/imm5645e.pdf
   (English, version 01-01-2021; form page:
   https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/imm5645.html).
   Open https://youssefbushra.github.io/please-wait/imm5645/ and choose it there. Fill, review and download, then open the filled PDF in
   Adobe Acrobat Reader; macOS Preview and other viewers show its fields empty (see "A finding:
   static XFA").
4. **If an app says the file is not the version it was built for,** the file is not the current
   unmodified blank: an older downloaded copy, a newer edition, or a file already filled or saved
   by another app. The app refuses it on purpose rather than guess; download the current blank
   form again from the canada.ca link in step 2 or 3. The XFDL demo still works.
5. **Shared answers** (copying from a filled IMM 5257 into IMM 5645) are not offered on the hosted
   site until a person signs the pairs file; they were tested end to end with a temporary
   signature (`npm run e2e`).

### Fictional answers for IMM 5257

The persona from `fixtures/imm5257/synthetic_values.json`: family name **SPIKETEST**, given name
**AMUNET**, born **1990-10-31** (YYYY 1990, MM 10, DD 31) in **LUXOR**. The review screen allows the
download only when every required question is answered, so here is the full fictional set
(`fixtures/imm5257/synthetic_page{1,2,3}.json`, 74 answers), by app section, with the captions the app shows
(some are the form's own repeated captions; "Yes" on a checkbox means tick it). Anything not listed: leave empty.
**Application details**
- I want service in: French
- Visa requested: Visitor Visa

**Name and other names**
- Family name (as shown on your passport or travel document): SPIKETEST
- Given name(s) (as shown on your passport or travel document): AMUNET
- Question 2 A Have you ever used any other name such as a nickname, maiden…: No

**Sex, date and place of birth**
- Sex: U Unknown
- YYYY: 1990
- MM: 10
- DD: 31
- City/Town: LUXOR
- Country or Territory: Albania

**Citizenship and current residence**
- Citizenship: Algeria
- Current country or territory of residence: Algeria
- Status in that country: Visitor
- Question 7 D The start date of your immigration status in your current…: 2024-01-15
- Question 7 E The end date of your immigration status in your current country…: 2030-01-14

**Previous residence**
- Question 8 A. During the past 5 years have you lived in any country other…: No

**Country where applying**
- Question 9 A. Is the country from where you are applying the same as your…: Yes

**Marital status**
- a) Your current marital status: Single

**Previous marriage or common-law relationship**
- Question 11 A. Have you previously been married or in a common law relationship?: No

**Languages**
- a) Native language/Mother Tongue: Ada
- b) Are you able to communicate in English and/or French?: English
- 1d. Have you taken a test form a designated testing agency to assess your…: No

**Passport**
- Passport number: FX1234567
- Country or territory of issue: ALB (Albania)
- Issue date: 2020-05-01
- Expiry date: 2030-04-30
- Question 1d. Have you taken a test form a designated testing agency to…: No
- Question 1d. Have you taken a test form a designated testing agency to…: No

**National identity document**
- National Identity Document Section Question 1. Do you have a national…: No

**US PR card**
- National Identity Document Section Question 1. Do you have a national…: No

**Mailing and residential address**
- Street name: FICTIONAL STREET
- City/Town: SPRINGFIELD
- Country or Territory: Canada
- Province/State: ON
- Postal code: A1A 1A1
- Question 2 Is your residential address the same as your mailing address?: Yes

**Telephone, fax and email**
- Type (telephone): Residence
- Canada/US (telephone): Yes
- Country Code (telephone): 1
- No. (telephone): 613
- Question 3 3 digit Exchange Number (telephone): 555
- Question 3 4 digit Subscriber Number (telephone): 0123
- Type (alternate telephone): Cellular
- Canada/US (alternate telephone): Yes
- Country Code (alternate telephone): 1
- No. (alternate telephone): 613
- Question 4 3 digit Exchange Number (alternate telephone): 555
- Question 4 3 digit Subscriber Number (alternate telephone): 0187
- E-mail address: amunet.spiketest@example.com

**Details of visit**
- a) Purpose of my visit: Business
- From: 2027-06-01
- To: 2027-06-20
- Funds available for my stay (CAD): 5000
- Name: FICTIONAL HOST
- Relationship to me: FRIEND
- Address in Canada: 1 FICTIONAL ST, OTTAWA

**Education**
- Education Section Question 1. Have you had any post secondary education…: No

**Employment**
- YYYY: 2019
- MM: 09
- Current Activity/Occupation: ENGINEER
- Company/Employer/Facility name: FICTIONAL LTD
- City/Town: SPRINGFIELD
- Country or Territory: Albania

**Background information**
- Background Information Section Question 1 A. Within the past two years, have…: No
- Question 1 B Do you have any physical or mental disorder that would require…: No
- Question 2 A. Have you ever remained beyond the validity of your status,…: No
- Question 2 B. Have you ever been refused any kind of visa, admission, or…: No
- Question 2 B. Have you ever been refused any kind of visa, admission, or…: No
- Question 3 A. Have you ever committed, been arrested for, been charged with…: No
- Question 4 A. Did you serve in any military, militia, or civil defence unit…: No
- Question 5. Are you, or have you ever been a member or associated with any…: No
- Question 6. Have you ever witnessed or participated in the ill treatment of…: No

**Consent and declaration**
- The consent question: Yes. The form gives this field the same caption as Question 6 (ill
  treatment of prisoners), so the app shows that caption here; the question on the form is "Do you
  consent to be contacted by CIC, or an organization at CIC's request, in the future?", and the
  fictional answer is Yes. Question 6 itself, in the section above, is No.

### Fictional answers for IMM 5645

None are required; for example (`fixtures/imm5645/synthetic_values.json`): Type of application:
Visitor. You: name **Fictional Aster Quill**, date of birth **1990-04-12**, country of birth
**Atlantis**, present address **12 Lantern Row, Hollowmere**, occupation **Lighthouse keeper**,
marital status **Married-physically present**. Spouse: **Fictional Brin Quill**, 1991-09-30,
Atlantis, Cartographer, will accompany you: No. Section A date: **2026-12-01**.

To run it locally instead: `npm install`, `node scripts/fetch-forms.mjs` (for local use only:
downloads both blank forms from canada.ca into `forms/` and refuses any other SHA-256),
`npm test`, then `npm run dev -w apps/ircc-visa`.

**Images for the Devpost gallery:** screenshots of the app's UI only (for example
`npm run e2e` writes them to `out/e2e/shots/`). No picture of a form's pages or header, of the
canada.ca page header, or of a filled PDF: the forms carry the Canada wordmark, flag and FIP
signatures, which may not be reproduced, and no filled sample is published.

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
never by matching field names.

**necropolis-translator**, a Kiro custom agent that reads dead forms, proposed that file at
developer time: it read both forms' interaction models and proposed 4 pairs (date of birth,
country of birth, marital status, occupation) and 10 IMM 5645 fields it would not map, each with
a reason, and flagged occupation for a person to judge. Its own `propose_shared` tool was not
loaded in that session, and it refused to write the file any other way; the proposal was written
through the same tool's checks from Node. The file is still unsigned (`"reviewed": null`), so the
hosted site copies nothing yet; copying was tested end to end with a temporary signature.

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

Every check used a filled copy of the edition the app accepts today: IMM 5257 01-11-2026
(blank SHA-256 `0dc03b24…`) and IMM 5645 01-01-2021 (`d6ba4cab…`). Each checked file's own hash is
in `docs/adobe-check.md`.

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

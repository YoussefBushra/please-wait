# Adobe Reader checks (task 1.17 / 4.1)

Manual checks of PDFs exported by the phone app and opened in desktop Adobe Acrobat Reader.
Applicant files are not kept in the repo; only their hash and the observed result are recorded.

## Which edition and which file each check used

Every check below was made on a **filled** copy of the blank edition the app accepts today. A
filled file has its own SHA-256 (the answers are an appended update), so the app refuses it as a
blank form, on purpose: the hashes in the "file checked" column are not older editions.

| Check | Form | Blank edition the file was filled into | File checked (SHA-256) | How the file was made |
|---|---|---|---|---|
| 1 (2026-11-30) | IMM 5257 | 01-11-2026, `0dc03b24e7914a178ad29e2cfae811045835a1d36d7a3c35f040251d0aca562e` | `24728c31…` | phone fill, page 1 |
| 2 (2026-11-30) | IMM 5257 | same | `e859a864…` | phone fill, page 1 |
| 3 (2026-11-30) | IMM 5257 | same | `5cfe57e5…` | phone fill, page 1 |
| 4 (2026-12-02) | IMM 5257 | same | `0f0287e6044275d9f3ab7d961285e94aa989faf4e5d8f7c273e34bfb8f8dee02` | generated on a computer, pages 1–3 |
| 4 (2026-12-02) | IMM 5645 | 01-01-2021, `d6ba4cab0363c22135d4a28e6f8d7bc08814827f3bfb3fdb25a4d944ffac7096` | `053fdfd8ac39a3bc3b3c80d00010afb91a25ed445baa8a5c61913d3e99ead0c6` (see the note under check 4) | generated on a computer |

How the edition is known: checks 1–3 were filled in the app, which starts only when the chosen
blank's SHA-256 equals the model's `form.sha256`; for IMM 5257 that has been `0dc03b24…` since the
model was first committed (`5bc848b`, 2026-11-30) and the pinned download since `b6fd5d5`
(2026-11-21). The check-4 IMM 5257 file was re-verified on 2026-12-02: the blank edition's
1,365,471 bytes are an untouched prefix of it, followed by an 87,829-byte update. The IMM 5645
file passed `verifyFill` against `d6ba4cab…` when it was generated (`out/adobe-check/README.md`).

## Check 1: 2026-11-30, app before the cross-field rules

- Flow: filled page 1 on an Android phone (Chrome, dev server over LAN HTTPS) → downloaded →
  opened on desktop in Adobe Acrobat Reader → Validate.
- File SHA-256: `24728c319fd9634126620272f70ed32554ce482b2e4dbe71cced2b741aec036b` (1,453,092 bytes)
- Structure (`verifyFill`): original bytes an untouched prefix, update appended, UR3 ByteRange
  covers only original bytes. All ok.
- Values: opened with the entered values visible.
- Validate: "You entered information that is not required, please review", then
  "The following field must contain a value: 2. Have you ever used any other name?". Status
  fields were reported empty.
- Cause: the form's `validateForm` functions clear answers they find contradictory (alias
  Yes/No = No with alias names filled; Status not "06" with "Other" text filled). The app did not
  yet apply those rules. Led to tasks X.1–X.3.

## Check 2: 2026-11-30, app at commit 81d7041 (cross-field rules reviewed and active)

- Flow: same as check 1, new fill.
- File SHA-256: `e859a86479a1584ede651de2c51238060228ed02e658436dcb0a0381e4e1a643` (1,453,044 bytes)
- Structure (`verifyFill`): all ok.
- Page-1 data written: the answered page-1 fields plus the hidden date parts (`CORDates`
  FromYr/MM/DD, ToYr/MM/DD) that the form's exit scripts would normally fill.
- Validate: no page-1 message. The first message is
  "The following field must contain a value: 11. Have you previously been married or in a
  common-law relationship?", which is `form1.Page2.MaritalStatus.SectionA.PrevMarriedIndicator`
  on page 2. Pages 2–5 are out of scope, so this is expected.
- Not recorded: Adobe Reader version and OS version (not reported), screenshot.

## Check 3: 2026-11-30, app at commit 1e7c6f3 (format and DOB checks active, 109 rules)

- Flow: same as check 1, new fill; footer version line used to confirm the current build.
- File SHA-256: `5cfe57e5bd9df1f4acba8d122bb69a3e1c13c30827a4179e2b997185689b95a4` (1,453,044 bytes)
- Structure (`verifyFill`): all ok.
- Page-1 data written: answered fields plus `CORDates` parts; alias names absent with
  "other name?" = No; previous-residence and country-where-applying rows empty.
- Validate: only "The following field must contain a value: 11. Have you previously been married
  or in a common-law relationship?" (page 2, out of scope). No page-1 message.
- Note: two files sent in between (`(1)`, `(3)`) were byte-identical to the check-1 file
  (`24728c31…`), i.e. old exports, not new results. The footer version line and the SHA-256 shown
  after download were added to tell exports apart.
- Not recorded: Adobe Reader version and OS version, screenshot.

## Check 4: partial, IMM 5257 Validate only (2026-12-02)

- Prepared by `node tools/adobe-check.ts` (`out/adobe-check/`, not committed): IMM 5257 with the
  fictional answers for pages 1–3 (59 answers then; the set now has 74, see the end of this file; pages 4–5 have no applicant fields), written on
  the computer by `prepareXfa`, `verifyFill` all ok. Also an IMM 5645 fill, not yet checked.
- File (confirmed by the user, 2026-12-02): `out/adobe-check/imm5257-fictional-filled.pdf`, the
  check-pack file generated on the computer, 1,453,300 bytes, SHA-256
  `0f0287e6044275d9f3ab7d961285e94aa989faf4e5d8f7c273e34bfb8f8dee02` (unchanged since it was
  written at 13:44, before the pack was handed over). The answers are the fictional
  `fixtures/imm5257/synthetic_page{1,2,3}.json`; it was not filled through the app or on a phone.
- Observed (user, Adobe Acrobat Reader V2026.003.22110 on macOS, the free Reader; confirmed 2026-12-02): pressing **Validate** showed
  "Validation completed successfully. Please print the entire application and sign and date the
  last page. This page contains bar codes that facilitates data entry of your application..."
  (quoted as reported; the rest of the message was not reported).
- What that message means in the form's own code: `form1.Page1.ButtonsHeader.ValidateButton`
  (click) shows its completion message and calls `BC.showBarcodes()` only when
  `validateForm.validateCompletedForm()` returns true; otherwise it hides the barcodes. So the
  form's own completeness check passed on this file. The check pack had expected messages about
  missing answers; there were none.
- Changed-document bar: not shown in Adobe Acrobat Reader V2026.003.22110 on macOS (reported with the IMM 5645 result below).
- Not reported yet: the 10-field table, whether fields can still be typed into, whether
  barcodes are visible on page 5, a screenshot.
- IMM 5645: not checked.

### Check 4, partial, continued (2026-12-02): IMM 5645 and the changed-document bar

- Viewer: **Adobe Acrobat Reader V2026.003.22110 on macOS**, the free Acrobat Reader, not Acrobat Pro or Standard (confirmed by the
  user, 2026-12-02). The IMM 5257 Validate result above was run in the same Reader and version.
- File (confirmed by the user, 2026-12-02: the applicant row showed "Atlantis" and "Lighthouse
  keeper"): `out/adobe-check/imm5645-fictional-filled.pdf`, the check-pack file generated on the
  computer, 1,496,790 bytes, SHA-256
  `053fdfd8ac39a3bc3b3c80d00010afb91a25ed445baa8a5c61913d3e99ead0c6`. Answers:
  `fixtures/imm5645/synthetic_values.json`; not filled through the app, and no answers copied
  from IMM 5257.
- Observed in Adobe Acrobat Reader: the page showed the applicant, spouse and mother rows with the
  fictional values (names, dates of birth, addresses, occupations, marital status, the
  "Will accompany you to Canada?" checkboxes) and the date 2026-12-01; the father row blank
  (expected: neither fill has father answers); the Save / Reset Form / Print Form buttons.
- Changed-document bar: **not shown** in Adobe Acrobat Reader V2026.003.22110 on macOS, for either the IMM 5257 or the IMM 5645 file.
- Same IMM 5645 file in a non-Acrobat viewer on the same Mac (looks like macOS Preview): every
  field empty and the "Type of application" checkbox unchecked; the buttons still drawn. This is
  the static-XFA behaviour of K8.6: other viewers read the form's AcroForm copy of the fields,
  which the writer does not change.
- Not reported yet: the 10-field tables (field by field), typing into another field, the
  IMM 5645 Section B/C rows and "Type of application" in Reader, page-5 barcodes on IMM 5257,
  a screenshot.
- File state (found 2026-12-02, 16:40): the copy of the IMM 5645 file in `out/adobe-check/` is no
  longer the one generated at 13:44. It was rewritten in full at 14:27:45 by another app on this
  Mac (its macOS quarantine attribute names Preview): now SHA-256
  `9be2ca9f…`, 1,621,069 bytes, a single revision, and the blank's bytes are no longer an
  untouched prefix (the answers still read back: 37 of 38 `verifyFill` checks pass, the prefix
  check fails). The record does not say whether Adobe Acrobat Reader showed the file before or
  after that rewrite. The IMM 5645 Reader result stands as observed, but which bytes it was
  observed on is unconfirmed; re-checking a fresh fill (`node tools/adobe-check.ts`, opened in
  Reader only) would settle it.

<!-- outcomes:start -->
### Wording allowed now (after check 4, partial, both forms)

Until the rest of check 4 is reported, these are the only Adobe claims. Name the viewer as
"Adobe Acrobat Reader V2026.003.22110 on macOS" (or "Adobe Acrobat Reader on a Mac" in speech).

- IMM 5257, page 1 (checks 2 and 3): "IMM 5257 page 1, filled on a phone, passed Adobe Reader's Validate with no page-1 message."
- IMM 5257, all pages (check 4): "On a fictional IMM 5257 filled by PLEASE WAIT… (all pages, generated on a computer), the form's own Validate button in Adobe Acrobat Reader V2026.003.22110 on macOS reported 'Validation completed successfully.', and Reader showed no message that the document had been changed."
- IMM 5645 (check 4): "Opened in Adobe Acrobat Reader V2026.003.22110 on macOS, a fictional IMM 5645 filled by PLEASE WAIT… showed the applicant, spouse and mother answers, with no message that the document had been changed. In macOS Preview the same file shows every field empty: IMM 5645 is a static XFA form, and viewers other than Adobe's read a second copy of its fields that the app does not fill."
- Video, spoken: "This is the official IMM 5257, filled with made-up answers. In Adobe Acrobat Reader, the form's own Validate button says 'Validation completed successfully'." / "Here is IMM 5645 in Adobe Acrobat Reader on a Mac: the answers are there. In Preview the same file looks empty, which is why the app tells you to use Adobe."

What the app and README tell applicants about IMM 5645 (in `apps/imm5645/src/main.ts`, `aboutFile`):
"Open the downloaded PDF in Adobe Acrobat Reader on a computer. Other PDF viewers, such as macOS
Preview, show this form's fields empty even though your answers are in the file. If the fields
look empty, you are not in Adobe; do not fill the form again."

Not yet:
- that every answer shows (only the IMM 5645 rows listed above were reported; the 10-field tables are not reported yet), or anything about IMM 5257 values in Reader;
- that answers copied from IMM 5257 show in Reader (the IMM 5645 file checked had no copied answers);
- that fields can still be edited in Reader after the fill (not reported yet);
- that page-5 barcodes appear, are correct or can be scanned;
- that a fill made through the app or on a phone validates beyond page 1 (the all-pages file was generated on a computer);
- other Reader versions, Windows, or phones; "usage rights valid" beyond "no changed-document message was shown";
- that IMM 5645 works in any viewer other than Adobe Acrobat Reader;
- in any state: ready to submit, accepted by IRCC, or "works in Adobe".

### Wording for each outcome

Pick one line per form and fill in the brackets from the results table. Use the same words in
the README, `docs/KIRO_WRITEUP.md`, `docs/DEVPOST_DESCRIPTION.md`, `docs/submission/` and the video. Until check 4 is recorded,
the only Adobe claim is the existing one: IMM 5257 page 1, filled on a phone, passed Validate
with no page-1 message (checks 2 and 3).

**IMM 5257: values**
- All 10 show: "In Adobe Acrobat Reader [version] on [OS], a fictional IMM 5257 filled by PLEASE WAIT… showed all 10 spot-checked answers across pages 1–3 (check 4, [date])."
- Some show: "In Adobe Acrobat Reader [version], [n] of 10 spot-checked answers in a fictional IMM 5257 showed; [list the ones that did not]. Pages [x] are not yet working in Reader."
- None show: "In Adobe Acrobat Reader [version], a fictional IMM 5257 filled by PLEASE WAIT… opened but did not show the answers. The fill does not work in Reader yet."

**IMM 5257: Validate** (add one, only after a values line above)
- Form complete: "Its Validate button reported the form complete and showed the barcodes."
- Messages: "Pressing Validate listed [count] missing answers, starting with '[first message]'; none concerned an answer that had been filled."
- Message about a filled answer: "Pressing Validate reported '[message]' about an answer that had been filled, so that answer does not reach the form's own checks yet."

**IMM 5645: values**
- All 10 show: "In Adobe Acrobat Reader [version] on [OS], a fictional IMM 5645 filled by PLEASE WAIT… showed all 10 spot-checked answers (check 4, [date]). Other PDF viewers show this form's fields empty."
- Some show: "In Adobe Acrobat Reader [version], [n] of 10 spot-checked answers in a fictional IMM 5645 showed; [list the ones that did not]."
- None show: "In Adobe Acrobat Reader [version], a fictional IMM 5645 filled by PLEASE WAIT… opened but did not show the answers. The IMM 5645 app does not work yet; it stays in the repo as an onboarding experiment and is not demonstrated."

**Usage rights, either form** (add one)
- No bar: "Reader showed no message about the document having been changed."
- Adobe warns: "Reader showed: '[exact text]'. The fill breaks the form's Adobe usage rights in Reader, so we do not claim the filled file can be used there."

**Video** (spoken, one sentence; only the outcome observed)
- Shows: "This is the official IMM 5257, filled with made-up answers, open in Adobe Reader: the answers are there, and there's no warning that the file was changed."
- Does not show: "In Adobe Reader the answers don't show yet, so for now this is a work in progress."
- Warns: "Adobe Reader warns that the file was changed, so the filled file isn't usable there yet."

Never say: that a filled file is ready to submit, accepted by IRCC, valid, or "works in Adobe"
in general; that IMM 5645 works on any page or viewer not checked; or anything about Adobe
Reader versions, operating systems or phones that were not used in a recorded check.
<!-- outcomes:end -->

## Note: a placeholder file that Adobe Reader rejected (2026-12-02, reported by the owner)

Adobe Reader rejected a file that was **not** the judge-demo export. An automation had made it by
typing placeholder values into fields it did not recognise: the word SAMPLE in the telephone
fields, "Canada" in the telephone Country Code field, a postal code that was not Canadian while
the address country was not Canada, and an alternate telephone number identical to the main one.
This is not a rejection of the demo set, and it does not contradict check 4: Validate's
"Validation completed successfully" there was on the earlier 59-answer set. The file is not kept
and its hash is not recorded.

Later the same day the 74-answer judge-path file was run through Validate; see the next section.

## Adobe Reader rejected the 74-answer judge-demo export (2026-12-02, reported by the owner)

- File: `out/judge-path/imm5257-filled-2026-12-02.pdf` as it was then (kept as
  `out/judge-path/rejected-74-answer-2c92bda1.pdf`), SHA-256
  `2c92bda1b78b88be4bfc99d22f3dac3830058e9ea8969c3afb1e3ac42327b5dc`, made through the hosted
  build's judge shortcut. Adobe Acrobat Reader, Validate:
  "You entered information that is not required, please review. The following field must contain
  a value: 3. Telephone no. (Canada/Us or Other)". The screenshot showed the mailing address's
  Country or Territory, Province/State, Postal code and District blank; telephone Type Residence,
  Country Code 1, "No." empty, and Canada/US and Other both unticked and flagged.
- Why, from the form's own code:
  - The telephone's North American number fields (`PhoneNumbers.Phone.NANumber`) are
    `presence="invisible"` in the template; only the Canada/US checkbox's **click** script makes
    them visible, and Reader keeps that as form state ("deltas", restored on open by
    `getDeltas()`), not as data. Our export writes the datasets only (the PDF rules forbid touching
    anything else), so Reader opens with Canada/US = 1 but the number fields invisible, and
    `validateTelephone`'s negative case sets Canada/US and Other to 0, shows the "not required"
    message and names the telephone. The visible "No." Reader showed is the international number
    field, which the template shows by default.
  - The Province/State list is rebuilt from a LOV dataset by `LOVUtils.setDDLFromLOV`, called from
    the Country field's initialize script. That dataset exists only after `form1`'s own
    initialize (`LOVUtils.initLOV`). If Country initializes first, the list is empty and the
    province value is cleared. Binding is not the cause: the exported datasets have the same shape
    as the blank's (`AddressRow2/Country/Country` etc.). The blank Country, Postal code and District
    in the screenshot are **not** reproduced by the simulation below and remain unexplained.
- What the earlier method missed: `tests/demo-values.test.ts` runs each value through its field's
  util format rule. Every value passed, yet the file failed, because Validate depends on form
  state (presence, lists) and on script order, not only on values.

## Local check: the form's own Validate, simulated (2026-12-02)

`tools/xfa-sim.ts` loads the form's own script objects (`validateForm`, `val`, `util`,
`utilDates`, `color`, `messages`, `LOVUtils`, `BC`) unchanged into `node:vm`, builds the form tree
from the template, merges the datasets read out of the filled PDF, runs the open-time scripts
(initialize, calculate, ready, docReady) and then `validateForm.validateCompletedForm()`, the
function the Validate button calls. It reports every message box, every value a script changes
and which function changed it, every field the form names as the first problem, and every visible
required field left empty. `node tools/xfa-validate.ts <file.pdf>` runs it under both initialize
orders (Reader's order is not known here); `tests/xfa-validate.test.ts` runs it in `npm test`.

Calibration against Reader: it reproduces both failures above (the telephone reset under one
order, the province cleared under the other), and it passes the check-4 file that Reader reported
as "Validation completed successfully".

The judge-demo set was changed until the simulation was clean under both orders: the telephone
uses the form's international path (Other ticked, country code 1, number 6135550123; alternate
6135550187, the fictional 555-01xx range), the mailing country is Albania (081, as in check 4) with
no province or postal code, and the email stays. 68 answers. The new judge-path export,
`out/judge-path/imm5257-filled-2026-12-02.pdf`, SHA-256
`6d9e7d20d839dea5fe4e7df8ea60d19d09b861ba890da3a922bd95b380ab062e` (hosted build, judge
shortcut, `verifyFill` 71/71), read back: Other = 1, Canada/US = 0, Type, country code and
international numbers present; `ActualNumber` (the composed number) is empty in the file: it is a
calculated field the app does not write, and the form's calculate builds it on open (the
simulation gets "+6135550123"). The simulation on that file:

```
=== out/judge-path/imm5257-filled-2026-12-02.pdf · initialize order pre
validateCompletedForm returned: true · globFirstField: (none)
messages (0):
values changed by the form's scripts (22):
  Page2.ContactInformation.contact.PhoneNumbers.Phone.ActualNumber: null -> "+6135550123"  by form1.Page2.ContactInformation.contact.PhoneNumbers.Phone.ActualNumber|calculate
  Page2.ContactInformation.contact.PhoneNumbers.AltPhone.ActualNumber: null -> "+6135550187"  by form1.Page2.ContactInformation.contact.PhoneNumbers.AltPhone.ActualNumber|calculate
  Page5.TextField1: null -> "form1.Barcodes.PaperFormsBarcode1"  by load
  Page5.TextField1[1]: null -> "form1.Barcodes.PaperFormsBarcode2"  by load
  Page5.TextField1[2]: null -> "form1.Barcodes.PaperFormsBarcode3"  by load
  Page5.TextField1[3]: null -> "form1.Barcodes.PaperFormsBarcode4"  by load
  Page5.TextField1[4]: null -> "form1.Barcodes.PaperFormsBarcode5"  by load
  Page1.ButtonsHeader.Age: null -> "36"  by validateForm.updateAge
  Page1.ButtonsHeader.AdultFlag: "false" -> "adult"  by validateForm.updateAge
  Page2.MaritalStatus.SectionA.Passport.IssueYYYY: null -> "2020"  by val.validateDateWithHiddenFields
  Page2.MaritalStatus.SectionA.Passport.IssueMM: null -> "05"  by val.validateDateWithHiddenFields
  Page2.MaritalStatus.SectionA.Passport.IssueDD: null -> "01"  by val.validateDateWithHiddenFields
  Page2.MaritalStatus.SectionA.Passport.expiryYYYY: null -> "2030"  by val.validateDateWithHiddenFields
  Page2.MaritalStatus.SectionA.Passport.expiryMM: null -> "04"  by val.validateDateWithHiddenFields
  Page2.MaritalStatus.SectionA.Passport.expiryDD: null -> "30"  by val.validateDateWithHiddenFields
  Page3.DetailsOfVisit.PurposeRow1.HowLongStay.StayDates.FromYr: null -> "2027"  by val.validateDateWithHiddenFields
  Page3.DetailsOfVisit.PurposeRow1.HowLongStay.StayDates.FromMM: null -> "06"  by val.validateDateWithHiddenFields
  Page3.DetailsOfVisit.PurposeRow1.HowLongStay.StayDates.FromDD: null -> "01"  by val.validateDateWithHiddenFields
  Page3.DetailsOfVisit.PurposeRow1.HowLongStay.StayDates.ToYr: null -> "2027"  by val.validateDateWithHiddenFields
  Page3.DetailsOfVisit.PurposeRow1.HowLongStay.StayDates.ToMM: null -> "06"  by val.validateDateWithHiddenFields
  Page3.DetailsOfVisit.PurposeRow1.HowLongStay.StayDates.ToDD: null -> "20"  by val.validateDateWithHiddenFields
  Page3.ButtonsFooter.ReaderInfo: null -> "undefined.sim.undefined.undefined.undefined.ENU-09-2023"  by validateForm.validateCompletedForm
fields named as a problem (0):
marked incorrect (0): 
required but empty, visible (0): 
script errors (0):
```

(The run under the other order is the same. "Values changed" are the hidden date parts, age and
reader-info fields the form's own scripts fill in on open and on Validate.)

### What was run locally and what only Adobe can confirm

Run locally, on this file: the form's own validation JavaScript, unchanged, in a simulation of
Reader's scripting model; the data written; the PDF structure (`verifyFill`). **Not** run locally,
and only Adobe Acrobat Reader can confirm: Reader's real event order, its handling of form state
(deltas), anything the simulation does not model (layout, rendering, the barcodes, script
properties it stubs), and therefore whether Reader's Validate accepts this file. Two rounds have
shown the difference matters: per-field format checks passed a file Reader rejected, and the
simulation was built and calibrated only after that. **This file has not been through Adobe
Reader's Validate.**

Found for real applicants (not fixed here): a North American telephone entered in the app with
"Canada/US" ticked will hit the same Validate reset in Reader, and a Canadian or US mailing
address may lose its province, because both depend on form state that a datasets-only export
cannot carry.

## The judge-demo answer set against the form's own util format rules

`tests/demo-values.test.ts` also runs every demo value through its field's `util.validateFormat`
rule (found by following the field's validate and exit scripts). This is a narrower check than
the simulation above: it caught no problem in the rejected file.

### Demo answers without a util format rule

These 39 demo values reach no `util.validateFormat` rule. Most are choices, which the form checks
only for being answered; the simulation above covers them as part of the whole Validate run.

- `form1.Page1.MaritalStatus.SectionA.MaritalStatus` (Marital status: a) Your current marital status): choice list; val.validateDropDown checks only that it is answered
- `form1.Page1.PersonalDetails.AliasName.AliasNameIndicator.AliasNameIndicator` (Name and other names: Question 2 A Have you ever used any other name such as a nic): yes/no choice; the form checks only that it is answered
- `form1.Page1.PersonalDetails.Citizenship.Citizenship` (Citizenship and current residence: Citizenship): choice list; val.validateDropDown checks only that it is answered
- `form1.Page1.PersonalDetails.CurrentCOR.Row2.Country` (Citizenship and current residence): choice list; val.validateDropDown checks only that it is answered
- `form1.Page1.PersonalDetails.CurrentCOR.Row2.Status` (Citizenship and current residence): choice list; no format script
- `form1.Page1.PersonalDetails.PCRIndicator` (Previous residence: Question 8 A. During the past 5 years have you lived in any ): yes/no choice; the form checks only that it is answered
- `form1.Page1.PersonalDetails.PlaceBirthCountry` (Sex, date and place of birth: Country or Territory): choice list; val.validateDropDown checks only that it is answered
- `form1.Page1.PersonalDetails.SameAsCORIndicator` (Country where applying: Question 9 A. Is the country from where you are applying the): yes/no choice; the form checks only that it is answered
- `form1.Page1.PersonalDetails.ServiceIn.ServiceIn` (Application details: I want service in): choice list; val.validateDropDown checks only that it is answered
- `form1.Page1.PersonalDetails.Sex.Sex` (Sex, date and place of birth: Sex): choice list; val.validateDropDown checks only that it is answered
- `form1.Page1.PersonalDetails.VisaType.VisaType` (Application details: Visa requested): choice list; no format script
- `form1.Page2.ContactInformation.contact.AddressRow2.Country.Country` (Mailing and residential address: Country or Territory): choice list; val.validateDropDown checks only that it is answered
- `form1.Page2.ContactInformation.contact.PhoneNumbers.AltPhone.Other` (Telephone, fax and email: Other): checkbox; no format script
- `form1.Page2.ContactInformation.contact.PhoneNumbers.AltPhone.Type` (Telephone, fax and email: Type): choice list; val.validateDropDown checks only that it is answered
- `form1.Page2.ContactInformation.contact.PhoneNumbers.Phone.Other` (Telephone, fax and email: Other): checkbox; no format script
- `form1.Page2.ContactInformation.contact.PhoneNumbers.Phone.Type` (Telephone, fax and email: Type): choice list; val.validateDropDown checks only that it is answered
- `form1.Page2.ContactInformation.contact.SameAsMailingIndicator` (Mailing and residential address: Question 2 Is your residential address the same as your mail): yes/no choice; the form checks only that it is answered
- `form1.Page2.MaritalStatus.SectionA.Languages.LanguageTest` (Languages: 1d. Have you taken a test form a designated testing agency t): yes/no choice; the form checks only that it is answered
- `form1.Page2.MaritalStatus.SectionA.Languages.languages.ableToCommunicate.ableToCommunicate` (Languages: b) Are you able to communicate in English and/or French?): choice list; val.validateDropDown checks only that it is answered
- `form1.Page2.MaritalStatus.SectionA.Languages.languages.nativeLang.nativeLang` (Languages: a) Native language/Mother Tongue): choice list; val.validateDropDown checks only that it is answered
- `form1.Page2.MaritalStatus.SectionA.Passport.CountryofIssue.CountryofIssue` (Passport: Country or territory of issue): choice list; val.validateDropDown checks only that it is answered
- `form1.Page2.MaritalStatus.SectionA.Passport.IsraelPassportIndicator` (Passport: Question 1d. Have you taken a test form a designated testing): yes/no choice; the form checks only that it is answered
- `form1.Page2.MaritalStatus.SectionA.Passport.TaiwanPIN` (Passport: Question 1d. Have you taken a test form a designated testing): yes/no choice; the form checks only that it is answered
- `form1.Page2.MaritalStatus.SectionA.PrevMarriedIndicator` (Previous marriage or common-law relationship: Question 11 A. Have you previously been married or in a comm): yes/no choice; the form checks only that it is answered
- `form1.Page2.USCard.q1.usCardIndicator` (US PR card: National Identity Document Section Question 1. Do you have a): yes/no choice; the form checks only that it is answered
- `form1.Page2.natID.q1.natIDIndicator` (National identity document: National Identity Document Section Question 1. Do you have a): yes/no choice; the form checks only that it is answered
- `form1.Page3.BackgroundInfo.Choice` (Background information: Background Information Section Question 1 A. Within the past): yes/no choice; the form checks only that it is answered
- `form1.Page3.BackgroundInfo.Choice[1]` (Background information: Question 1 B Do you have any physical or mental disorder tha): yes/no choice; the form checks only that it is answered
- `form1.Page3.BackgroundInfo2.Details.VisaChoice3` (Background information: Question 2 B. Have you ever been refused any kind of visa, a): yes/no choice; the form checks only that it is answered
- `form1.Page3.BackgroundInfo2.VisaChoice1` (Background information: Question 2 A. Have you ever remained beyond the validity of ): yes/no choice; the form checks only that it is answered
- `form1.Page3.BackgroundInfo2.VisaChoice2` (Background information: Question 2 B. Have you ever been refused any kind of visa, a): yes/no choice; the form checks only that it is answered
- `form1.Page3.Consent1.Signature.Consent0.Choice` (Consent and declaration: Question 6. Have you ever witnessed or participated in the i): yes/no choice; the form checks only that it is answered
- `form1.Page3.DetailsOfVisit.PurposeRow1.PurposeOfVisit.PurposeOfVisit` (Details of visit: a) Purpose of my visit): choice list; val.validateDropDown checks only that it is answered
- `form1.Page3.Education.EducationIndicator` (Education: Education Section Question 1. Have you had any post secondar): yes/no choice; the form checks only that it is answered
- `form1.Page3.Occupation.OccupationRow1.Country.Country` (Employment: Country or Territory): choice list; val.validateDropDown checks only that it is answered
- `form1.Page3.PageWrapper.BackgroundInfo3.Choice` (Background information: Question 3 A. Have you ever committed, been arrested for, be): yes/no choice; the form checks only that it is answered
- `form1.Page3.PageWrapper.GovPosition.Choice` (Background information: Question 6. Have you ever witnessed or participated in the i): yes/no choice; the form checks only that it is answered
- `form1.Page3.PageWrapper.Military.Choice` (Background information: Question 4 A. Did you serve in any military, militia, or civ): yes/no choice; the form checks only that it is answered
- `form1.Page3.PageWrapper.Occupation.Choice` (Background information: Question 5. Are you, or have you ever been a member or assoc): yes/no choice; the form checks only that it is answered

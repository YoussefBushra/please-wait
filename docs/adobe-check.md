# Adobe Reader checks (task 1.17 / 4.1)

Manual checks of PDFs exported by the phone app and opened in desktop Adobe Acrobat Reader.
Applicant files are not kept in the repo; only their hash and the observed result are recorded.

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

## Check 4: pending (prepared 2026-12-02)

- Files: built by `node tools/adobe-check.ts` into `out/adobe-check/` (not committed; they contain
  the official forms): IMM 5257 with the fictional answers for pages 1–3 (pages 4–5 have no
  applicant fields), and IMM 5645 with its fictional answers. Steps, the 10 fields to look at per
  form and the results table are in `out/adobe-check/README.md`.
- Difference from checks 1–3: generated on the computer, not filled on a phone; covers pages 2–3
  of IMM 5257 and IMM 5645 for the first time.
- Result: not done yet.

<!-- outcomes:start -->
### Wording for each outcome

Pick one line per form and fill in the brackets from the results table. Use the same words in
the README, `docs/kiro-writeup.md`, `docs/submission/` and the video. Until check 4 is recorded,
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

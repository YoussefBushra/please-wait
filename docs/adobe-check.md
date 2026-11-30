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

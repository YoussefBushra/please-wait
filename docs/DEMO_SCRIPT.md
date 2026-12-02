# Demo script (2:50)

Phone screen recording for the app, desktop screen recording for Reader, GitHub and Kiro.
English narration, about 2.3 words a second. No music. Fictional answers only. Nothing in frame
that carries a logo or trademark other than the app's own: crop browser toolbars, the Reader and
Preview toolbars, the GitHub header, and **every form page header** (the IMM 5257 template draws
the Canada wordmark and flag, IMM 5645 the IRCC and Canada FIP signatures; none may be reproduced).
The app's own screens may be shown in full. Narration may name products in words where the claim
needs it (Adobe Acrobat Reader, macOS Preview); no logos.

Each beat lists what is shown, what is said, and the test or file that proves each claim. If a
claim's proof changes before recording, change the words to match `docs/adobe-check.md`.

## Before recording

1. `npm test` green; `npm run e2e` PASS (it also writes app-only screenshots to `out/e2e/shots/`).
2. Phone and computer on the same Wi-Fi. Delete old downloads on the phone.
3. **Shared answers need a signed pairs file.** The committed file is unsigned, so the public site
   copies nothing. Either (a) sign it for real (you are the reviewer: set `"reviewed"` in
   `plugins/xfa/shared/imm5257-to-imm5645.json`, regenerate the IMM 5645 model with `--shared`,
   commit), or (b) record from a local build with a temporary signature and say so on screen:
   ```sh
   node -e 'const f=require("./plugins/xfa/shared/imm5257-to-imm5645.json");f.reviewed={by:"recording-only",at:"2026-12-02"};require("fs").writeFileSync("/tmp/signed.json",JSON.stringify(f))'
   node plugins/xfa/cli/map.ts fixtures/imm5645/imm5645e.pdf fixtures/imm5645/interaction_model.json --form-name "IMM 5645 E" --version 01-01-2021 --scope IMM_5645.page1 --reviewed none --steps plugins/xfa/forms/imm5645/steps.json --shared /tmp/signed.json --now 2026-12-01T00:00:00.000Z
   # EMBED_ORIGINAL=0: the apps ask for the file, exactly as on the hosted site
   EMBED_ORIGINAL=0 npm run dev -w apps/ircc-visa   # https://<LAN address>:5173 on the phone
   EMBED_ORIGINAL=0 npm run dev -w apps/imm5645     # https://<LAN address>:5175 on the phone
   # after recording:
   git checkout fixtures/imm5645/interaction_model.json
   ```
4. On the phone, have the blank IMM 5257 and IMM 5645 downloaded from canada.ca (links in
   `forms/SOURCES.md`).
5. On the computer: `out/adobe-check/imm5257-fictional-filled.pdf` and
   `out/adobe-check/imm5645-fictional-filled.pdf` (rebuild with `node tools/adobe-check.ts`; the
   check-4 results are for these files).

## Shot list and narration

### 0:00–0:20 The problem

| Shot | Narration |
|---|---|
| Phone: the blank IMM 5257 opened in the phone's browser shows only the "Please wait…" sentence (crop any header). | "This is Canada's visitor visa form, opened on a phone. This sentence is all you get. The form is built on XFA, a technology removed from PDF 2.0, and the government's own page says it may not open on phones." (≈45 words) |

Proof: the sentence is the form's own fallback text (quoted in `apps/ircc-visa/src/main.ts`);
"may not open on tablets or mobile phones" is on the canada.ca form pages linked in
`forms/SOURCES.md`; XFA removed from PDF 2.0: `.kiro/steering/product.md`.

### 0:20–1:10 Fill on the phone, share answers, download the original

| Time | Shot | Narration |
|---|---|---|
| 0:20 | Phone: IMM 5257 app, headstone, tap **Revive it**, **Choose the file**, pick the blank form. | "We revive it instead. You bring IRCC's own file; the app checks it's the exact version it was built for." |
| 0:30 | Type `R2D2` as family name: the error appears. Answer "No" to other names: the alias fields disappear. | "The checks are the form's own scripts, translated and reviewed by a person. Say you've never used another name, and the form's own rule hides those fields." |
| 0:45 | Reload, **Skip**, tap **Fill with fictional answers (for judges)**, choose the blank form: the review opens with 59 answers, 0 to fix, and the fictional-answers banner. Tick, **Download PDF**. | "For the rest we load a fictional set. Same review, same checks, and the answers go into the original PDF. Nothing is uploaded." |
| 0:58 | IMM 5645 app: **Choose my filled IMM 5257**, pick the download: "Copied 4 answers". Choose the blank IMM 5645, open **You**: four fields marked "Copied from your IMM 5257". Caption if option (b): "pairs file signed for this recording only". | "The family form asks some of the same questions. It reads your filled visa form, in the phone, and copies four answers a person approved. Then the same download." |

Proof: hash check (`core/ui/app.ts`, `tests/app-build.test.ts`); R2D2 and alias rules
(`plugins/xfa/reviewed/imm5257/format-checks.json`, `validate-form.json`, `tests/reviewed.test.ts`,
`tests/rule-engine-xfield.test.ts`); judge shortcut uses the normal gate and export
(`tests/demo.test.ts`); written into the original, original bytes untouched (`tests/prepare.test.ts`,
`tests/fill.test.ts`, `tools/e2e.ts` read-back 62/62); nothing sent (CSP `connect-src 'none'`,
`tests/app-build.test.ts`; `tools/e2e.ts` "no request after the form started"); shared answers
(`tests/prefill.test.ts`, `tools/e2e.ts` "copy from IMM 5257", 4 of 4). "A person approved" is
only true under option (a); under option (b) say "four answers from a reviewed list, signed here
for the recording".

### 1:10–1:40 What Adobe Acrobat Reader showed (verified only)

| Shot | Narration |
|---|---|
| Desktop: Adobe Acrobat Reader with `imm5257-fictional-filled.pdf`, framed on the Validate button and the "Validation completed successfully" box only. Caption: "fictional answers, file generated on a computer". | "In Adobe Acrobat Reader on a Mac, the form's own Validate button, on a fictional fill of the whole form, reported 'Validation completed successfully.' Reader showed no message that the file was changed." |
| Desktop: `imm5645-fictional-filled.pdf` in Reader, cropped to the applicant, spouse and mother rows; then the same file in macOS Preview, cropped to the same rows, empty. | "The family form showed the applicant, spouse and mother answers in Reader, and nothing in Preview. We haven't yet checked every value one by one, or editing after the fill." |

Proof: `docs/adobe-check.md` check 4 (Adobe Acrobat Reader V2026.003.22110 on macOS, files and
hashes recorded) and checks 2–3 (page 1 filled on a phone). Do not say the barcodes work, that the
file is ready to submit, or that a phone fill of every page validated: none is recorded.

### 1:40–2:05 Never guess

| Shot | Narration |
|---|---|
| Phone: IMM 5257 section 1, open "2 checks from the original form are not run here" under the UCI field, then **Technical details**: reason "no translator yet", the SOM path, the SHA-256, the excerpt `val.validateUCI(this);`. | "What we can't translate safely, we don't run, and we show it, with the exact script and its fingerprint." |
| Phone: the IMM 5645 review screen's note: "Other PDF viewers, such as macOS Preview, show this form's fields empty even though your answers are in the file." | "And one finding: this family form is static XFA. Other viewers draw its pages from a second copy of the fields, so they look empty. We only change the form's own data, so the app tells you to use Adobe." |

Proof: unsupported rules shown with citation (`fixtures/imm5257/interaction_model.json`, rule
`form1.Page1.PersonalDetails.UCIClientID|validate`; `tests/map-sources.test.ts`,
`tests/review.test.ts`); static XFA (`tests/imm5645.test.ts` "IMM 5645 is static XFA",
`docs/adobe-check.md` check 4, Preview result); only the datasets object changes
(`.kiro/steering/pdf-rules.md`, `tests/fill.test.ts`).

### 2:05–2:30 Built with Kiro

| Time | Shot | Narration |
|---|---|---|
| 2:05 | Desktop: `.kiro/specs/necropolis-kit/tasks.md`, then `.kiro/steering/principles.md` ("Never Guess, Always Cite"), then `tests/mcp-server.test.ts` passing in a terminal. | "Kiro built it from specs and steering written as rules a test can check. Our MCP server refuses any translation that isn't cited word for word and tested." |
| 2:15 | Desktop, public repo (header cropped): `.kiro/agents/necropolis-translator.md` scrolled to `tools: ["read", "write", "@necropolis"]` and the `fs_write` rules (allow only `plugins/xfa/reviewed/**` and `plugins/xfa/shared/**`, deny everything else), then its non-negotiables; then `plugins/xfa/shared/imm5257-to-imm5645.json` showing `"reviewed": null`. | "At developer time, necropolis-translator, a Kiro custom agent that reads dead forms, proposed four answer pairs and ten fields to leave alone, each with a reason. Its own tool wasn't loaded, so it refused to write the file. It's still unsigned." |

Facts behind the agent beat (`docs/kiro-log.md` 2026-12-02, `docs/KIRO_WRITEUP.md`): it read both
interaction models; proposed 4 pairs (date of birth, country of birth, marital status, occupation)
and 10 IMM 5645 fields not mapped, each with a reason; flagged occupation for a person to judge;
could not call `propose_shared` because the session's MCP server predated the tool, and refused to
write the file any other way; the main agent wrote its proposal through the same `propose_shared`
code from Node and replaced one paraphrased reason with the form's heading "Will accompany you to
Canada?"; the file is unsigned. This beat runs on the repository, not the live site: the agent
never touches applicant data. Do not imply the pairs were applied, or that a property test caught
a bug (none is recorded).

### 2:30–2:50 One kit, many dead formats

| Shot | Narration |
|---|---|
| Phone: XFDL demo app, Revive, fill two fields, review, download. Then desktop: README plugin table. | "It's a kit: one core, one plugin per dead technology. The same core revives XFDL, a discontinued forms format, on a sample form. Two real IRCC forms today; of ten we tried, five map and five stop with a reason." (≈45 words) |

Proof: plugin contract (`core/plugin.ts`, `tests/plugin-contract.test.ts`); XFDL plugin and
synthetic form (`plugins/xfdl/`, `tests/xfdl.test.ts`, `fixtures/xfdl/equipment-loan.xfdl`); survey
(`docs/form-survey.md`).

## After recording

Check the final cut against this list: under 3:00; app on a phone; no music; no logo, wordmark,
flag or form header in any frame; only fictional data; every sentence above still matches
`docs/adobe-check.md`. Thumbnail: the PLEASE WAIT… title card or the headstone entrance.

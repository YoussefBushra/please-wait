# PLEASE WAIT… Non-Negotiables

## Revive, Don't Replace

We resurrect the **original official PDF**, not a substitute. The applicant downloads the actual form their government published. We write values back as an incremental update that replaces only the encrypted XFA datasets object, leaving the Adobe UR3 usage-rights signature valid. The final Validate/barcode step still happens in Adobe Reader; we never generate IRCC barcodes or any official validation artifacts.

## Never Guess, Always Cite

Every translated rule (from XFA validate/calculate scripts or picture clauses) cites its source: the template SOM path, event/element name, and SHA-256 hash of the original script text. Anything that cannot be safely translated is marked `unsupported` or `needs-review` and shown to the user. We never infer behavior from field names or captions, never fill in assumed defaults.

## Unsupported Rules Are Shown, Not Hidden

If a validation script uses features we cannot translate (dynamic SOM expressions, layout manipulation, network calls), we mark it `unsupported` and surface it in the UI with its citation. The user sees what we skipped. The fail-closed design means an untranslated rule cannot silently pass invalid data.

## Zero AI Calls on Applicant Data

The offline analysis phase (inspect → map) may use LLMs to translate scripts into declarative rules, but that happens once per blank form at developer time with agent assistance explicitly allowed. The applicant's browser runtime makes **zero LLM or network calls** with personal information. All validation runs locally in the browser using the pre-translated interaction model.

## Synthetic Data Only in Fixtures and Tests

Test fixtures like `fixtures/imm5257/synthetic_values.json` contain only fictional data. Official blank forms are downloaded (SHA-256 pinned in `tools/fetch-fixtures.ts`) and never committed to the repo. No real applicant information appears in code, tests, or documentation.

## No Claims of "First", "Any XFA Form", or "Ready to Submit"

This is a hackathon resurrection demo, not a production service. We do not claim to be the first XFA revival tool, to support every XFA form in existence, or to produce PDFs that are guaranteed ready for submission. The hero form (IMM 5257) is the validated use case. Other forms require their own inspection, mapping, and verification.

## Not Affiliated with IRCC; Not Legal Advice

PLEASE WAIT… is an independent open-source project. It is not affiliated with, endorsed by, or sponsored by Immigration, Refugees and Citizenship Canada (IRCC) or any government agency. It does not provide legal or immigration advice. Applicants use it at their own risk and remain responsible for the accuracy and completeness of their submissions.

## Official Forms Are Downloaded, Never Committed

The `tools/fetch-fixtures.ts` script fetches official PDFs from their published URLs and verifies them against pinned SHA-256 hashes. The PDFs themselves are `.gitignore`d. This keeps the repo license-clean and ensures every test run uses the authentic, unmodified official form.

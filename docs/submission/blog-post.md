# Reviving a form that only says "Please wait…" (Kiroween 2026)

*Written as part of the Kiroween 2026 hackathon.* Draft for a third-party blog; edit freely.

Canada's visitor visa form opens on phones as a single grey sentence: "Please wait… If this
message is not eventually replaced by the proper contents of the document…". It is an XFA form,
a format removed from PDF 2.0. Only desktop Adobe Reader runs it.

We built PLEASE WAIT…, which lets you fill that form on a phone and gives you back **IRCC's own
PDF** with your answers in it. Three ideas made it work, and Kiro shaped each of them.

## 1. Revive the file, not a copy

Rebuilding the form as a web page would have been easy and wrong: the application needs the
official file. So the app writes the answers into the original PDF as an incremental update. The
original bytes stay untouched, and so does Adobe's usage-rights signature. A Kiro steering file
scoped to the PDF plugin made that a rule the agent could not drift from: incremental updates
only, never re-encrypt the whole file, fail closed on unknown fields.

## 2. Let the form's own scripts decide, and never guess

The form has 816 JavaScript snippets. Our first phone test passed in our app and failed in Adobe:
Adobe's Validate quietly erased answers that the form's scripts considered contradictory. The
fix was not to invent rules but to translate the form's own.

A Kiro agent translated them at developer time through an MCP server we wrote. The server's
`propose_rule` tool refuses a translation if a citation isn't word for word in the form, a hash
doesn't match, or a test case fails in the real engine. It also refuses any file that marks
itself as reviewed: only a person can do that. Each translation stays switched off until then.
Differential tests run the form's original code in a sandbox and compare it with our rules on
about 1,900 inputs. Whatever can't be translated is listed on the review screen instead of being
skipped.

## 3. Make it a kit

Once the core knew nothing about PDFs, a second dead format was a plugin. XFDL, the format of
IBM Lotus Forms, needed IBM's discontinued viewer. We built a plugin from the W3C XFDL 4.0 Note
and tested it on a synthetic form. We also ran the XFA plugin, unchanged, on ten other official
IRCC forms: it maps five and stops with a clear reason on the rest.

## What Kiro changed

Specs first, then code; steering written as testable non-negotiables; a log where the agent
records its own mistakes; an MCP server that turns "the AI translated it" into "the AI proposed
it, a machine checked it, a person approved it". The result is honest about its scope. In Adobe
Acrobat Reader V2026.003.22110 on macOS, a fictional IMM 5257 filled by PLEASE WAIT… (all pages,
generated on a computer) got "Validation completed successfully." from the form's own Validate
button, and Reader showed no message that the document had been changed; a fictional IMM 5645
showed the applicant, spouse and mother answers. Checking every value one by one, and editing
after the fill, is still to do. Everything else is on the table.

Repository: https://github.com/youssefbushra/please-wait · Demo: https://youssefbushra.github.io/please-wait/ · #KiroweenHackathon26

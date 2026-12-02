# Sources of the official forms

**This project does not redistribute IRCC forms and uses no Government of Canada symbols.** The
blank forms are not stored in this repository, not bundled into the apps and not served by the
hosted site, which only asks each visitor to bring their own copy from canada.ca. No filled
sample PDF is published either.

The blank forms are **not stored in this repository**. For local development and tests only,
`node scripts/fetch-forms.mjs` downloads each one from its canada.ca URL into this folder and
checks its SHA-256 (it is never run by the Pages workflow or any deployed build); a file with any other
hash is refused (IRCC may have published a newer version, which this project has not been
checked against). The PDFs in this folder are gitignored. This folder is not covered by the MIT
license of the rest of the project.

Each local copy is reproduced for non-commercial purposes under the Government of Canada terms
and conditions, https://www.canada.ca/en/transparency/terms.html, which ask for accuracy, the
complete title and author, and the URL of the version copied:

> This is a copy of an official work that is published by the Government of Canada.
>
> This copy has not been produced in affiliation with, or with the endorsement of, the Government of Canada.

The project does not change these files. The apps write answers into a copy chosen by the user,
as an appended update; the original bytes stay unchanged.

## IMM 5257

- **Title:** Application for visitor visa (temporary resident visa) (IMM 5257), English
- **Author:** Immigration, Refugees and Citizenship Canada (IRCC), Government of Canada
- **Form page:** https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/imm5257.html
- **Copy of the version at:** https://www.canada.ca/content/dam/ircc/documents/pdf/english/kits/forms/imm5257/01-11-2026/imm5257e.pdf
- **Version:** published in the canada.ca folder `01-11-2026`; the form's own footer reads "IMM 5257 (09-2023) E"
- **SHA-256:** `0dc03b24e7914a178ad29e2cfae811045835a1d36d7a3c35f040251d0aca562e` (1,365,471 bytes)
- **Local copy:** `forms/imm5257e.pdf`, a copy of the version available at https://www.canada.ca/content/dam/ircc/documents/pdf/english/kits/forms/imm5257/01-11-2026/imm5257e.pdf
- **Excerpts we reproduce:** 573 verbatim script excerpts (`provenance.excerpt`, at most 400 characters each) with the field captions, option labels and messages in `fixtures/imm5257/interaction_model.json`, and 110 verbatim citations in `plugins/xfa/reviewed/imm5257/` (11 files). Each is from *Application for visitor visa (temporary resident visa) (IMM 5257)*, author Immigration, Refugees and Citizenship Canada, a copy of the version available at https://www.canada.ca/content/dam/ircc/documents/pdf/english/kits/forms/imm5257/01-11-2026/imm5257e.pdf. The model carries the same in `form.attribution`.

## IMM 5645

- **Title:** Family Information Form – Visitors, Students and Workers (IMM 5645), English
- **Author:** Immigration, Refugees and Citizenship Canada (IRCC), Government of Canada
- **Form page:** https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/imm5645.html
- **Copy of the version at:** https://www.canada.ca/content/dam/ircc/documents/pdf/english/kits/forms/imm5645/01-01-2021/imm5645e.pdf
- **Version:** published in the canada.ca folder `01-01-2021`; the form's own version field reads "01-2021"
- **SHA-256:** `d6ba4cab0363c22135d4a28e6f8d7bc08814827f3bfb3fdb25a4d944ffac7096` (1,495,618 bytes)
- **Local copy:** `forms/imm5645e.pdf`, a copy of the version available at https://www.canada.ca/content/dam/ircc/documents/pdf/english/kits/forms/imm5645/01-01-2021/imm5645e.pdf
- **Excerpts we reproduce:** 104 verbatim script and picture excerpts with the field captions, option labels and messages in `fixtures/imm5645/interaction_model.json`, and the captions and option labels cited in `plugins/xfa/shared/imm5257-to-imm5645.json`. Each is from *Family Information Form – Visitors, Students and Workers (IMM 5645)*, author Immigration, Refugees and Citizenship Canada, a copy of the version available at https://www.canada.ca/content/dam/ircc/documents/pdf/english/kits/forms/imm5645/01-01-2021/imm5645e.pdf. The model carries the same in `form.attribution`.

Last verified against canada.ca: 2026-12-02 (both URLs served the pinned bytes).

## What is not reproduced

No Canada wordmark, Arms of Canada or flag symbol is used anywhere in this project. The
interaction models (`fixtures/*/interaction_model.json`) and reviewed files quote the forms'
field captions, option labels, messages and short script excerpts verbatim, as citations; those
quotations belong to the Government of Canada and are not covered by the MIT license (see
`NOTICE`).

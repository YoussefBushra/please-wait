# Survey: the XFA plugin on other official IRCC forms

Run on 2026-12-01 with `node tools/survey-forms.ts`, which downloads each form's current English
PDF from its canada.ca page into `out/forms/` (never committed), then runs `inspect` and `map`
**unchanged**, over every page, with no reviewed translations and no form-specific code.

"Maps" means the plugin produced a model that passes `parseModel` and whose every data path
exists in the form's own datasets. "Rules run" are deterministic only (required fields and
picture clauses); script translations for these forms do not exist, so their scripts are all
`unsupported`. None of these forms has been filled, written back, or checked in Adobe Reader,
except IMM 5257.

| Form | XFA fields | Scripts | Usage rights | Result |
|---|---|---|---|---|
| IMM 5257 (visitor visa; the hero form) | 284 | 816 | DocMDP, UR3 | maps: 253 fields, 139 rules run, 267 unsupported |
| IMM 5645 (family information) | 151 | 45 | UR3 | maps: 139 fields, 54 rules run, 50 unsupported |
| IMM 1294 (study permit) | 287 | 1228 | DocMDP, UR3 | maps: 256 fields, 146 rules run, 285 unsupported |
| IMM 1344 (sponsorship) | 300 | 361 | DocMDP, UR3 | maps: 244 fields, 106 rules run, 331 unsupported |
| IMM 5409 (common-law union) | 58 | 20 | UR3 | maps: 38 fields, 4 rules run, 8 unsupported |
| IMM 1295 (work permit) | 284 | 835 | DocMDP, UR3 | stopped: 2 data paths on page 4 are not in the datasets |
| IMM 5476 (use of a representative) | 76 | 22 | UR3 | stopped: data paths not in the datasets (binding differs) |
| IMM 5406 (additional family information) | 74 | 30 | UR3 | stopped: repeating subform (`occur max=-1`) |
| IMM 5532 (relationship information) | 347 | 57 | UR3 | stopped: repeating subform (`occur max=-1`) |
| IMM 5669 (schedule A, background) | 320 | 14 | UR3 | stopped: no XFA datasets packet |

All ten are encrypted (AESV2 with an empty user password) and carry Adobe's UR3 usage-rights
signature; the PDF reader opened every one.

## What the stops say

Each "stopped" is the fail-closed design working: the mapper refused to produce a model it
could not stand behind, at developer time, rather than letting the applicant's export fail.

- **Repeating subforms** (rows a user can add, like children or past addresses) exist only at run
  time. Supporting them means modelling instances in the engine and the writer: the next piece of
  real work for the XFA plugin.
- **Data paths not in the datasets** mean the binding resolver's model of XFA "normal" binding
  does not match how these forms bind some fields. Not investigated yet.
- **No datasets packet** (IMM 5669): the writer replaces the datasets packet, so a form without
  one needs the packet created, which `fillXfa` does not do.

Changes made because of this survey: same-named static subforms are now addressed by SOM index
(IMM 5645 and IMM 5409 depended on it); a repeating subform now stops `map` with a clear
reason; `map` now checks every data path against the datasets packet.

Update, later on 2026-12-01 (task K.13): IMM 5645 was onboarded as a second app. With two
deterministic translators added (validation pictures, exclusive checkboxes) and unnamed
subforms seen through by the binding resolver, its model has 139 fields and 104 rules, all
supported. IMM 5645, IMM 5409 and IMM 5476 turned out to be **static** XFA forms (pdf.js
`isPureXfa` false): other viewers show their pages from an AcroForm copy of the fields, so they
do not show "Please wait…", and they do not show values written into the XFA data. The other
seven are dynamic XFA, like IMM 5257.

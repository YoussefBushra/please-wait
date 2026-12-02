# PLEASE WAIT… Technical Context

## Stack Constraints

### Node.js Only (No Python)
- Node.js 24+ required
- TypeScript run directly by Node 24 type stripping (on by default, no flag)
- Erasable syntax only: no enums, no parameter properties, `.ts` import extensions, `import type`
- `tsc` for typechecking only (no build step for libraries/CLIs)
- `node:test` for tests (no Jest, Vitest, or Mocha)

### Browser-Compatible Core
Library code in `plugins/*/src/` and `core/` must use **only APIs browsers also have**:
- `Uint8Array`, `TextEncoder`, `TextDecoder`
- `crypto.subtle` (WebCrypto), not `node:crypto`
- `CompressionStream` / `DecompressionStream`, not `node:zlib`
- No `node:fs`, `node:path`, `node:buffer` in src files

CLI tools (in `plugins/*/cli/`) and tests may use Node.js APIs. The browser app may use Vite for bundling.

### Minimal, Pinned Dependencies
- Prefer standard library over npm packages
- Pin exact versions in `package.json` (no `^` or `~`)
- Current deps: `@xmldom/xmldom@0.9.12`, `pdfjs-dist@4.10.38`
- Avoid adding dependencies unless strictly necessary

## What Already Works

### PDF Infrastructure (`plugins/xfa/src/pdf/`)
- Pure TypeScript PDF reader: xref tables/streams, object streams, PNG predictors
- Standard security handler R2–R4: RC4 and AESV2 decryption
- Incremental writer (`writer.ts`): append-only updates that preserve signatures

### XFA Core (`plugins/xfa/src/`)
- `xfa.ts`: Packet enumeration, name lookup
- `datasets.ts`: Read/write XFA data by slash path (e.g. `form1/Page1/PersonalDetails/Name/FamilyName`)
- `fill.ts`: `fillXfa(original, values)` → incremental update replacing only datasets packet
- `inspect.ts`: Inventory of fields, scripts, picture clauses → `report.json`
- `verify.ts`: Structural checks (prefix preservation, UR3 range, value round-trip)
- `render-check.ts`: Independent verification using pdf.js 4.10.38 XFA renderer

### Tests (`tests/*.test.ts`)
- 13 passing tests covering minimal forms, IMM 5257 fill/verify/refill, render checks
- Negative controls (blank form should fail render check)
- Property: incremental fills compose (fill → fill again → both revisions valid)

## Key Technical Facts

### IMM 5257 Structure
- **Fields**: 284 (154 textEdit, 48 checkButton, 35 choiceList, 21 picture, 10 dateTimeEdit, 6 button, 5 barcode, 4 numericEdit, 1 signature)
- **Scripts**: 816 total (811 JS, 5 FormCalc)
  - 150 validate scripts (content not yet catalogued; `map` must classify them)
  - 15 calculate scripts
  - 126 mouseEnter/Exit, 125 enter, 102 exit
  - 60 click
- **Encryption**: AESV2 (AES-128-CBC) for both strings and streams, empty user password; signature /Contents strings are not encrypted
- **XFA Packets**: xdp:xdp, config, template (1.67MB), localeSet, datasets (500KB), xmpmeta, xfdf, PDFSecurity, form
- **UR3 Signature**: Permits `Form: FillIn`; must preserve ByteRange covering original bytes

### Script Translation Challenges
- **Dynamic SOM**: Scripts like `xfa.resolveNode("field[" + i + "]")` require runtime eval; mark unsupported
- **FormCalc**: Domain-specific language (5 scripts in IMM 5257); translate to JS equivalents or mark unsupported
- **Picture Clauses**: XFA format masks (e.g. `num{z,zz9}` for "001"); translate to regex + formatter
- **Validation vs Calculation**: Validate blocks invalid input; calculate derives values from other fields
- **this context**: XFA scripts run with `this` bound to the field; translate to explicit field references

## Testing Strategy

### Unit Tests (Existing)
- PDF parser, crypto, filters on minimal synthetic PDFs
- XFA fill/verify/refill round-trips
- Negative controls (should reject invalid paths, non-XML-safe chars)

### Integration Tests (To Add)
- Interaction model generation from IMM 5257
- Rule engine applies validate/calculate correctly
- Browser export writes correct incremental update

### Property-Based Tests (To Add)
- **Round-trip**: `fill(pdf, values) → extract → values' = values`
- **Incremental compose**: `fill(fill(pdf, v1), v2)` preserves both revisions
- **Rule preservation**: Translated rules accept/reject same inputs as original scripts (on synthetic test cases)
- **Citation integrity**: Every rule's script hash matches its source in template packet

## Error Handling Philosophy

**Fail closed**: Unknown field paths, unsupported script features, invalid XML characters → reject the operation. Never silently pass bad data. The review screen must show what was skipped so the applicant can assess risk.

## File Organization

```
please-wait/
├── core/                   # Necropolis Kit shared infrastructure (interaction model, rule engine)
├── plugins/
│   └── xfa/
│       ├── src/            # Browser-compatible library code
│       │   ├── pdf/        # PDF reader/writer
│       │   ├── xfa.ts      # Packet access
│       │   ├── datasets.ts # Data read/write
│       │   ├── fill.ts     # Incremental update
│       │   ├── inspect.ts  # Field/script inventory
│       │   └── verify.ts   # Structural checks
│       └── cli/            # Node.js CLI tools (may use node:fs, etc)
├── apps/
│   └── ircc-visa/          # Browser app (Vite, mobile-first)
├── tests/                  # node:test test files
├── fixtures/               # Downloaded forms (gitignored), synthetic test data
├── tools/                  # build, survey and check tools
├── scripts/fetch-forms.mjs # downloads + SHA-256 pins the official forms into forms/
└── forms/SOURCES.md        # attribution of the official forms (PDFs gitignored)
```

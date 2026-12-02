# PLEASE WAIT… Project Structure

## High-Level Organization

```
please-wait/
├── core/                       # Necropolis Kit: plugin-agnostic infrastructure
│   ├── plugin.ts               # RevivalPlugin contract, assignSteps
│   ├── ui/                     # step form, controls, review gate, download (shared by all apps)
│   ├── schema.ts               # Interaction model TypeScript types
│   ├── rule-engine.ts          # Client-side validation/calculation engine
│   ├── provenance.ts           # Citation and source-hash utilities
│   └── test-harness.ts         # Property-based test runner
│
├── plugins/
│   ├── xfdl/                   # XFDL (IBM Lotus Forms) plugin: reader, inspect, map, prepare, verify
│   └── xfa/                    # XFA (Adobe LiveCycle) plugin
│       ├── src/                # Browser-compatible library code
│       │   ├── crypto/         # md5.ts, rc4.ts (WebCrypto lacks both)
│       │   ├── pdf/            # PDF infrastructure
│       │   │   ├── document.ts     # PDF reader (xref, objects, streams)
│       │   │   ├── security.ts     # Standard security R2-R4 (RC4, AESV2)
│       │   │   ├── filters.ts      # Flate, PNG predictors
│       │   │   ├── objects.ts      # PdfDict, PdfArray, PdfStream, etc
│       │   │   ├── parser.ts       # Low-level PDF syntax
│       │   │   └── writer.ts       # Incremental update writer
│       │   ├── xfa.ts              # Packet access
│       │   ├── datasets.ts         # XFA data read/write by slash path
│       │   ├── fill.ts             # fillXfa(pdf, values) → incremental update
│       │   ├── inspect.ts          # inspect verb: field/script inventory
│       │   ├── map.ts              # map verb: translate scripts → rules (TO ADD)
│       │   ├── verify.ts           # verify verb: structural checks
│       │   ├── render-check.ts     # Independent pdf.js render verification
│       │   └── prepare.ts          # prepare verb: runtime export (TO ADD)
│       │
│       └── cli/                # Node.js CLI tools (may use node:fs)
│           ├── inspect.ts      # npm run inspect
│           ├── fill.ts         # npm run fill
│           ├── verify.ts       # npm run verify
│           └── map.ts          # npm run map (TO ADD)
│
├── apps/
│   ├── xfdl-demo/              # XFDL app on the same core/ui (configuration only)
│   └── ircc-visa/              # Browser app for IMM 5257 (configuration only)
│       ├── src/
│       │   ├── main.ts         # Vite entry point
│       │   ├── form-renderer.ts    # Mobile-first step-by-step UI
│       │   ├── review-screen.ts    # Pre-export review with provenance
│       │   └── export.ts           # Browser-side prepare() call
│       ├── index.html
│       ├── package.json        # Vite dev dependencies
│       └── vite.config.ts
│
├── tests/                      # node:test files
│   ├── crypto.test.ts
│   ├── fill.test.ts
│   ├── parser.test.ts
│   ├── map.test.ts             # Rule translation tests (TO ADD)
│   ├── rule-engine.test.ts     # Client-side validation tests (TO ADD)
│   └── helpers/
│       └── minimal-xfa.ts      # Synthetic PDF generator
│
├── fixtures/
│   └── imm5257/
│       ├── imm5257e.pdf        # Downloaded from IRCC (gitignored)
│       ├── synthetic_values.json   # Fictional test data
│       └── interaction_model.json  # Pre-translated rules (TO ADD)
│
├── tools/
│   └── survey-forms.ts         # Developer survey of other IRCC forms (out/, not committed)
│
├── .kiro/                      # Kiro IDE configuration
│   ├── steering/               # Always-included context for agents
│   │   ├── principles.md
│   │   ├── product.md
│   │   ├── tech.md
│   │   └── structure.md
│   ├── specs/
│   │   └── xfa-revival-core/
│   │       ├── requirements.md
│   │       ├── design.md
│   │       └── tasks.md
│   └── hooks/
│       ├── guardian.kiro.hook       # Runs npm test on core/plugins save
│       └── summon-plugin.kiro.hook  # Scaffolds new plugin from sample file
│
├── package.json                # Root workspace
├── tsconfig.json               # Strict, Node 24 target
└── README.md
```

## Import Conventions

### Browser-Compatible Code (`core/`, `plugins/*/src/`)
- Use relative imports with `.ts` extensions: `import { fillXfa } from "./fill.ts";`
- Use `import type` for type-only imports: `import type { PdfDocument } from "./pdf/document.ts";`
- No `node:` imports

### Node.js-Only Code (`plugins/*/cli/`, `tests/`, `tools/`)
- Use relative imports with `.ts` extensions for local files
- Use `node:` protocol for built-ins: `import { readFileSync } from "node:fs";`
- Use bare imports for dependencies: `import { DOMParser } from "@xmldom/xmldom";`

## Naming Conventions

### Files
- Kebab-case: `rule-engine.ts`, `render-check.ts`, `fetch-forms.mjs`
- Test files: `*.test.ts` (matched by `node --test "tests/**/*.test.ts"`)

### Functions and Variables
- camelCase: `fillXfa`, `getDatasetValue`, `scriptHash`
- Constants: SCREAMING_SNAKE_CASE for true constants: `XFA_DATA_NS`, `DROPPED_KEYS`

### Types
- PascalCase: `PdfDocument`, `XfaPacket`, `InteractionModel`, `RuleProvenance`

## Adding New Plugins (Future)

To support a new legacy format (e.g. WordPerfect forms, Lotus Forms):

1. Create `plugins/<name>/` with `src/` and `cli/` subdirectories
2. Implement the four verbs: `inspect.ts`, `map.ts`, `verify.ts`, `prepare.ts`
3. Keep `src/` browser-compatible (no node: imports)
4. Add a failing test in `tests/<name>.test.ts`
5. Use the `summon-plugin` hook to scaffold the structure (see hooks section)

The core/ directory should remain plugin-agnostic. Plugin-specific logic stays in `plugins/`.

---
inclusion: fileMatch
fileMatchPattern: "plugins/xfa/**"
---

# PDF / XFA Plugin Rules

These rules apply to all code under `plugins/xfa/`.

## Incremental Updates Only

The writer appends a new revision to the PDF; it never rewrites, re-orders, or truncates bytes that already exist. The `startxref` for the update points past the original EOF. The original `%%EOF` marker and all bytes before it are untouched.

## Preserve the UR3 Signature

The Adobe UR3 usage-rights signature covers a ByteRange of the original file. Any incremental update must leave those byte ranges byte-for-byte identical. The only object the update replaces is the encrypted XFA datasets object. Do not touch the signature object, the encryption dictionary, or any other original object.

## Fail Closed on Unknown Fields

If `fillXfa` receives a value whose slash path does not resolve to a known node in the datasets XML, it throws rather than silently skipping. Unknown paths indicate a mismatch between the interaction model and the form; they must surface as errors, not warnings.

## Never Decrypt–Re-encrypt the Whole File

Decryption is in-memory and read-only for all objects except the datasets stream being replaced. The replacement stream is encrypted with the same algorithm and key as the original. No other objects are decrypted to disk or re-encrypted.

## No External Calls from src/

Code under `plugins/xfa/src/` is browser-compatible. It must not import `node:fs`, `node:path`, `node:zlib`, or any Node-only module. Use `CompressionStream`/`DecompressionStream` for deflate, `crypto.subtle` for AES, and `TextEncoder`/`TextDecoder` for strings.

## Script Translation Provenance

Every translated validate or calculate rule stored under `plugins/xfa/` must include:

- `somPath` — the XFA SOM path of the field or subform the script was attached to
- `eventOrElement` — the event name (`validate`, `calculate`, `initialize`, etc.)
- `scriptHash` — SHA-256 hex of the original script text, before translation
- `translatedBy` — the tool or model that produced the translation
- `status` — `supported`, `unsupported`, or `needs-review`

A rule with `status: unsupported` or `needs-review` must carry a `reason` string.

## Encryption Parameters Are Read from the File

Key length, cipher, and revision are read from the PDF's encryption dictionary at runtime. They are never hardcoded. If the security handler is not Standard (R2–R4), the fill operation fails with a clear error rather than attempting an unsupported decryption.

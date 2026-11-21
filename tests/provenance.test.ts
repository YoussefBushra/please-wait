import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { sha256Hex } from "../core/provenance.ts";

// SHA-256 known vectors
test("sha256Hex: empty string", async () => {
  assert.equal(
    await sha256Hex(""),
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  );
});

test("sha256Hex: 'abc'", async () => {
  // Standard SHA-256("abc") — verified with `echo -n "abc" | shasum -a 256`
  const expected = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
  assert.equal(await sha256Hex("abc"), expected);
  // string and Uint8Array must agree
  assert.equal(await sha256Hex(new TextEncoder().encode("abc")), expected);
});

test("sha256Hex: IMM 5257 PDF matches pinned SHA-256", async () => {
  const bytes = new Uint8Array(readFileSync("fixtures/imm5257/imm5257e.pdf"));
  assert.equal(
    await sha256Hex(bytes),
    "0dc03b24e7914a178ad29e2cfae811045835a1d36d7a3c35f040251d0aca562e",
  );
});

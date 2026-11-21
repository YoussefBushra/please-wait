import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";
import { md5 } from "../plugins/xfa/src/crypto/md5.ts";
import { rc4 } from "../plugins/xfa/src/crypto/rc4.ts";
import { StandardSecurity } from "../plugins/xfa/src/pdf/security.ts";

test("md5 matches node:crypto for lengths 0..300 and 1 MB", () => {
  for (const n of [...Array(301).keys(), 1 << 20]) {
    const data = new Uint8Array(randomBytes(n));
    assert.equal(Buffer.from(md5(data)).toString("hex"), createHash("md5").update(data).digest("hex"), `length ${n}`);
  }
});

test("rc4 known-answer vector", () => {
  const out = rc4(new TextEncoder().encode("Key"), new TextEncoder().encode("Plaintext"));
  assert.equal(Buffer.from(out).toString("hex"), "bbf316e8d940af0ad3");
});

test("AESV2 and RC4 object encryption round-trip", async () => {
  const sec = new StandardSecurity(new Uint8Array(randomBytes(16)), "aes", "aes", true);
  for (const n of [0, 1, 15, 16, 17, 1000]) {
    const data = new Uint8Array(randomBytes(n));
    for (const method of ["aes", "rc4"] as const) {
      const ct = await sec.encrypt(data, 117, 0, method);
      assert.deepEqual(await sec.decrypt(ct, 117, 0, method), data, `${method} length ${n}`);
    }
  }
});

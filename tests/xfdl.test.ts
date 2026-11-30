import assert from "node:assert/strict";
import { test } from "node:test";
import { inspect } from "../plugins/xfdl/src/inspect.ts";

// Fails on purpose until the xfdl plugin's inspect verb is implemented.
test("xfdl: inspect returns an inventory", async () => {
  const report = await inspect(new Uint8Array());
  assert.equal(typeof report, "object");
});

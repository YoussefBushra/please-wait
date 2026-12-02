// Tasks M2.A–M2.D: the Necropolis MCP server over real stdio JSON-RPC.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { createInterface } from "node:readline";
import { after, test } from "node:test";

const server = spawn(process.execPath, ["tools/mcp-server/index.ts"], { env: { ...process.env, PDF_PATH: "fixtures/imm5257/imm5257e.pdf" }, stdio: ["pipe", "pipe", "inherit"] });
const pending = new Map<number, (m: any) => void>();
createInterface({ input: server.stdout! }).on("line", (l) => { const m = JSON.parse(l); pending.get(m.id)?.(m); });
let next = 0;
const rpc = (method: string, params?: object) => new Promise<any>((res) => { const id = ++next; pending.set(id, res); server.stdin!.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); });
const call = async (name: string, args: object) => {
  const r = await rpc("tools/call", { name, arguments: args });
  return { isError: r.result.isError as boolean, value: r.result.isError ? r.result.content[0].text : JSON.parse(r.result.content[0].text) };
};
after(() => server.kill());

// A separate folder, so map and reviewed tests running in parallel never see this file.
const TMP = "plugins/xfa/reviewed/mcp-test-tmp/proposal.json";
after(() => rmSync("plugins/xfa/reviewed/mcp-test-tmp", { recursive: true, force: true }));

test("M2.A initialize, tools/list, inspect_form with the field count", async () => {
  const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } });
  assert.equal(init.result.serverInfo.name, "necropolis");
  const list = await rpc("tools/list");
  assert.deepEqual(list.result.tools.map((t: any) => t.name).sort(), ["get_function", "get_script", "inspect_form", "propose_rule", "propose_shared", "run_rule_tests"]);
  const r = await call("inspect_form", {});
  assert.equal(r.isError, false);
  assert.equal(r.value.template.fields, 284);
});

test("M2.B get_script returns text and the hash the committed model has", async () => {
  const model = JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8"));
  const r = await call("get_script", { somPath: "form1.Page1.PersonalDetails.PCRIndicator.Yes", event: "event:click" });
  assert.match(r.value.text, /util\.enableField\(Fragment1\.PreviousCOR\.Row2\.Country\.somExpression, true\)/);
  const rule = model.rules.find((x: any) => x.somPath === "form1.Page1.PersonalDetails.PCRIndicator.Yes" && x.eventOrElement === "event:click");
  assert.equal(r.value.sha256, rule.scriptHash);
  const fn = await call("get_function", { script: "val", fn: "validateName" });
  assert.match(fn.value.text, /^function validateName/);
  assert.equal((await call("get_script", { somPath: "form1.Nope", event: "event:click" })).isError, true);
});

const valid = () => JSON.parse(readFileSync("plugins/xfa/reviewed/imm5257/dob-whole-and-duplicate-name.json", "utf8"));

test("M2.C propose_rule rejects bad entries and writes a valid one once", async () => {
  const reject = async (file: string, data: object, re: RegExp) => {
    const r = await call("propose_rule", { file, data });
    assert.equal(r.value.valid, false);
    assert.ok(r.value.errors.some((e: string) => re.test(e)), r.value.errors.join("\n"));
  };
  const v = () => ({ ...valid(), reviewed: null });
  await reject("core/evil.json", v(), /plugins\/xfa\/reviewed/);
  await reject(TMP, { ...v(), reviewed: { by: "me", at: "now" } }, /only a person signs off/);
  const badHash = v(); badHash.entries[0].fnHash = "0".repeat(64);
  await reject(TMP, badHash, /fnHash does not match/);
  const badCite = v(); badCite.entries[0].citation = "not in the source";
  await reject(TMP, badCite, /citation is not verbatim/);
  const noCases = v(); noCases.entries[0].cases = [];
  await reject(TMP, noCases, /at least two cases/);
  const wrongCase = v(); wrongCase.entries[1].cases[0].expect = { noIssues: ["alias-not-same-as-name"] };
  wrongCase.entries[1].cases[1].expect = { issues: ["alias-not-same-as-name"] };
  await reject(TMP, wrongCase, /expected issue alias-not-same-as-name/);
  const badKind = v(); badKind.entries[0].rules[0].impl = { kind: "eval", code: "1" };
  await reject(TMP, badKind, /implementation rejected|unknown/);

  assert.equal(existsSync(TMP), false);
  const ok = await call("propose_rule", { file: TMP, data: v() });
  assert.equal(ok.value.valid, true, JSON.stringify(ok.value.errors));
  assert.equal(existsSync(TMP), true);
  await reject(TMP, v(), /already exists/);
  rmSync(TMP);
});

test("M2.D run_rule_tests returns pass/fail counts", async () => {
  const r = await call("run_rule_tests", {});
  assert.ok(r.value.pass > 0);
  assert.equal(r.value.fail, 0, r.value.failures.join("\n"));
});

// Task K.15: propose_shared checks citations against both models and never overwrites.
const SHARED_TMP = "plugins/xfa/shared/mcp-test-tmp.json";
after(() => rmSync(SHARED_TMP, { force: true }));

test("K.15 propose_shared refuses an invalid file and never overwrites", async () => {
  const good = () => ({ ...JSON.parse(readFileSync("plugins/xfa/shared/imm5257-to-imm5645.json", "utf8")), reviewed: null });
  const reject = async (file: string, data: object, re: RegExp) => {
    const r = await call("propose_shared", { file, data });
    assert.equal(r.value.valid, false);
    assert.ok(r.value.errors.some((e: string) => re.test(e)), r.value.errors.join("\n"));
  };
  await reject("core/evil.json", good(), /plugins\/xfa\/shared/);
  await reject(SHARED_TMP, { ...good(), reviewed: { by: "agent", at: "now" } }, /only a person signs off/);
  const badCaption = good(); badCaption.pairs[0].target.caption = "Birthday";
  await reject(SHARED_TMP, badCaption, /caption of/);
  await reject("plugins/xfa/shared/imm5257-to-imm5645.json", good(), /already exists/);
  assert.equal(existsSync(SHARED_TMP), false);
  const ok = await call("propose_shared", { file: SHARED_TMP, data: good() });
  assert.equal(ok.value.valid, true, JSON.stringify(ok.value.errors));
  await reject(SHARED_TMP, good(), /already exists/);
});

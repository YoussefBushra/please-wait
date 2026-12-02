// Task K.15: the necropolis-translator custom agent is limited to reading, the Necropolis MCP
// tools, and writes under plugins/xfa/reviewed/ and plugins/xfa/shared/ (necropolis-kit K10).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const text = readFileSync(".kiro/agents/necropolis-translator.md", "utf8");
const front = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? "";
const body = text.slice(front.length + 8);
const ALLOWED = ["plugins/xfa/reviewed/**", "plugins/xfa/shared/**"];

test("agent file has front matter with a name and description", () => {
  assert.match(front, /^name: necropolis-translator$/m);
  assert.match(front, /^description: .+/m);
});

test("tools: read, write and the necropolis server only; no shell, web or sub-agents", () => {
  const tools = JSON.parse(/^tools: (\[.*\])$/m.exec(front)![1]) as string[];
  assert.deepEqual(tools.sort(), ["@necropolis", "read", "write"]);
  const config = front.replace(/^description: .*$/m, ""); // the description says what it never does
  assert.doesNotMatch(config, /\bshell\b|\bweb\b|subagent|"\*"|@builtin|@mcp/);
  assert.match(front, /^includeMcpJson: false$/m);
});

test("writes are allowed only under reviewed/ and shared/, everything else denied", () => {
  const rules = front.slice(front.indexOf("permissions:"));
  const fsAllow = /capability: fs_write\n\s+match: (\[.*\])\n\s+effect: allow/.exec(rules);
  assert.deepEqual(JSON.parse(fsAllow![1]), ALLOWED);
  const fsDeny = /capability: fs_write\n\s+match: \["\*\*"\]\n\s+exclude: (\[.*\])\n\s+effect: deny/.exec(rules);
  assert.deepEqual(JSON.parse(fsDeny![1]), ALLOWED);
  assert.doesNotMatch(rules, /capability: (shell|web_fetch|web_search|all)/);
});

test("prompt carries the non-negotiables", () => {
  for (const re of [/never guess/i, /verbatim/i, /`reviewed` is always `null`/, /only a person signs off/i, /blank official forms only/i, /never copied or committed/i]) {
    assert.match(body, re);
  }
});

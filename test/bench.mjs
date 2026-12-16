// Same production dependency implementation and assertions in both arms.
// The only variable is the three MCP interactions.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import assert from "node:assert/strict";
import { once } from "node:events";
const home = mkdtempSync(join(tmpdir(), "ag-bench-"));
const samples = [[], []];
const cases = ["hierarchy", "DAG", "processes", "worktree"];
const start = performance.now();
let next = 0,
  chars = 0,
  onChars = 0;
const mcp = spawn(process.execPath, ["mcp.mjs"], {
  env: { ...process.env, AGENTGRAPH_HOME: home },
  windowsHide: true,
});
const lines = createInterface({ input: mcp.stdout })[Symbol.asyncIterator]();
async function call(method, params) {
  const body = JSON.stringify({ id: ++next, jsonrpc: "2.0", method, params });
  mcp.stdin.write(body + "\n");
  const line = (await lines.next()).value;
  const { result } = JSON.parse(line);
  assert.ok(result && !result.isError, line);
  if (method === "tools/call")
    chars +=
      JSON.stringify(params.arguments).length + result.content[0].text.length;
  return result;
}
await call("initialize", { protocolVersion: "2025-06-18" });
console.log("MCP cold start ms", performance.now() - start);
async function run(on) {
  const path = mkdtempSync(join(tmpdir(), "ag-project-"));
  const tool = (name, args) =>
    call("tools/call", { name, arguments: { path, ...args } });
  chars = 0;
  const then = performance.now();
  if (on) {
    await tool("graph_read", {});
    await tool("graph_update", {
      goal: "验证依赖和并发",
      changes: [
        { id: "suite", title: "集成测试" },
        ...cases.map((id) => ({
          id,
          parent: "suite",
          title: id,
          state: "active",
        })),
      ],
    });
  }
  const proc = spawn(
    process.execPath,
    ["--test", "--test-name-pattern=" + cases.join("|"), "test/graph.test.mjs"],
    { windowsHide: true },
  );
  let out = "";
  proc.stdout.on("data", (x) => (out += x));
  assert.equal((await once(proc, "exit"))[0], 0);
  assert.match(out, /pass 4/);
  if (on)
    await tool("graph_update", {
      changes: cases.map((id) => ({
        id,
        version: 1,
        state: "done",
        evidence: "node --test pass 4, exit 0",
      })),
    });
  if (on) onChars = chars;
  samples[+on].push(Math.round(performance.now() - then));
}
try {
  for (let i = 0; i < 6; i++) {
    await run(!!(i % 2));
    await run(!(i % 2));
  }
  console.log({ off: samples[0], on: samples[1], chars: onChars });
} finally {
  mcp.stdin.end();
}

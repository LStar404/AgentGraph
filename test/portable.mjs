// Requires Codex CLI. Never change a real profile or call a model.
import { mkdtempSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const root = resolve(import.meta.dirname, "..");
const temp = mkdtempSync(join(root, "output", "ag portable-"));
const cwd = join(temp, "插件 catalog");
const env = {
  ...process.env,
  CODEX_HOME: join(temp, "codex"),
  AGENTGRAPH_HOME: join(temp, ".agentgraph"),
  HOME: temp,
  USERPROFILE: temp,
};
for (const d of [cwd, env.CODEX_HOME]) mkdirSync(d, { recursive: true });
const run = (cmd, ...args) =>
  execFileSync(cmd, args, {
    cwd,
    env,
    windowsHide: true,
    timeout: 45000,
    encoding: "utf8",
  });
run("tar", "-xzf", join(root, "output/AgentGraph-Codex.tar.gz"));
const plugin = join(cwd, "plugins/agentgraph");
const config = JSON.parse(readFileSync(join(plugin, "mcp.json")));
assert.deepEqual(config.mcpServers.agentgraph.args, ["./mcp.mjs"]);
assert.equal(config.mcpServers.agentgraph.cwd, "./");
assert.equal(config.mcpServers.agentgraph.command, "node");
const control = join(root, "codex-control.mjs");
console.log(run(process.execPath, "install.mjs"));
const verify = (off = false) =>
  console.log(run(process.execPath, control, off ? "verify-off" : "verify"));
const version = JSON.parse(readFileSync(join(plugin, "plugin.json"))).version;
const installed = join(
  env.CODEX_HOME,
  "plugins",
  "cache",
  "agentgraph-local",
  "agentgraph",
  version,
);
// Exercise the installed copy with explicit test data and a different cwd.
function write(change) {
  const line = JSON.stringify({
    id: 1,
    jsonrpc: "2.0",
    method: "tools/call",
    params: {
      name: "graph_update",
      arguments: { path: cwd, agent: "fixture", changes: [change] },
    },
  });
  const output = execFileSync(process.execPath, [join(installed, "mcp.mjs")], {
    cwd,
    env: { ...env, CODEX_HOME: "", AGENTGRAPH_PREVIEW: "0" },
    input: line + "\n",
    encoding: "utf8",
    windowsHide: true,
    timeout: 5000,
  });
  return JSON.parse(output).result;
}
verify();
assert.equal(
  JSON.parse(write({ id: "fixture", title: "initial" }).content[0].text)
    .versions[0],
  1,
);
console.log(run(process.execPath, control, "verify-cli"));
run(process.execPath, control, "off");
verify(true);
assert.equal(
  write({ id: "fixture", version: 1, title: "disabled" }).isError,
  true,
);
run(process.execPath, control, "on");
verify();
assert.equal(
  JSON.parse(
    write({ id: "fixture", version: 1, title: "resumed" }).content[0].text,
  ).versions[0],
  2,
);
assert.ok(!existsSync(join(env.CODEX_HOME, "AGENTS.md")));
assert.ok(!existsSync(join(temp, "agp.cmd")));
const cached = JSON.parse(
  run("codex", "plugin", "list", "-m", "agentgraph-local", "--json"),
).installed[0];
assert.ok(cached.enabled);
run("codex", "plugin", "remove", "agentgraph@agentgraph-local", "--json");
run("codex", "plugin", "marketplace", "remove", "agentgraph-local", "--json");
console.log("PASS portable", process.platform);

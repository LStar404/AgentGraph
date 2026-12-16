// Offline clone via Codex's actual Git marketplace flow. The HTTPS-looking
// fixture is mapped only in the child environment to a local repository.
import { execFileSync, spawn } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  existsSync,
} from "node:fs";
import { createServer } from "node:net";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { join, resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const root = resolve(import.meta.dirname, "..");
mkdirSync(join(root, "output"), { recursive: true });
const temp = mkdtempSync(join(root, "output", "git-market-"));
const source = join(temp, "source");
const work = join(temp, "独立项目 A");
const env = {
  ...process.env,
  HOME: temp,
  USERPROFILE: temp,
  CODEX_HOME: join(temp, "new-codex"),
  AGENTGRAPH_HOME: join(temp, "new-store"),
  GIT_ALLOW_PROTOCOL: "file",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: join(temp, "test.gitconfig"),
};
for (const d of [work, source, env.CODEX_HOME])
  mkdirSync(d, { recursive: true });
const run = (cwd, cmd, ...args) =>
  execFileSync(cmd, args, {
    cwd,
    env,
    encoding: "utf8",
    windowsHide: true,
    timeout: 40000,
  });
const git = (...args) => run(source, "git", ...args);
const codex = (...args) =>
  JSON.parse(run(work, "codex", "plugin", ...args, "--json"));
const files = run(
  root,
  "git",
  "ls-files",
  "--cached",
  "--others",
  "--exclude-standard",
  "-z",
  "--",
  ".agents/plugins/marketplace.json",
  "plugins/agentgraph",
)
  .split("\0")
  .filter(Boolean);
for (const f of files) {
  assert.ok(!/\.(sqlite.*|exe|cmd|ps1|lnk|log|env)$/i.test(f), f);
  const content = readFileSync(join(root, f), "utf8");
  assert.ok(
    !content.includes(root) &&
      !content.includes(root.replaceAll("\\", "/")) &&
      !/\b[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\b|[?&]id=[0-9a-f]{16}\b/i.test(
        content,
      ),
    "Local identifier: " + f,
  );
  mkdirSync(dirname(join(source, f)), { recursive: true });
  copyFileSync(join(root, f), join(source, f));
}
for (const expected of [
  ".agents/plugins/marketplace.json",
  "plugins/agentgraph/plugin.json",
  "plugins/agentgraph/skills/setup/SKILL.md",
  "plugins/agentgraph/skills/progress/SKILL.md",
  "plugins/agentgraph/terminal.mjs",
  "plugins/agentgraph/dist/app.js",
  "plugins/agentgraph/dist/app.css",
])
  assert.ok(files.includes(expected), expected);
git("init", "-q", "-b", "main");
git("add", "--all");
git(
  "-c",
  "user.name=AgentGraph Fixture",
  "-c",
  "user.email=noreply@example.invalid",
  "commit",
  "-qm",
  "Catalog fixture",
);
run(work, "git", "init", "-q");
const alias = "agentgraph-test/portable-fixture";
git(
  "config",
  "--file",
  env.GIT_CONFIG_GLOBAL,
  "url." + pathToFileURL(source).href + ".insteadOf",
  "https://github.com/" + alias + ".git",
);
codex("marketplace", "add", alias, "--ref", "main");
const installed = codex("add", "agentgraph@agentgraph-local");
assert.ok(installed.installedPath);
const path = installed.installedPath;
const manifest = JSON.parse(readFileSync(join(path, "plugin.json")));
const ext = manifest.extensions["com.openai"];
assert.ok(existsSync(join(path, ext.onboardingSkill)));
assert.match(ext.interface.defaultPrompt[0], /置顶/);
console.log(
  "Codex Git installation",
  installed.version,
  "from",
  files.length,
  "files",
);
console.log(run(work, process.execPath, join(root, "codex-control.mjs")));
const portCheck = createServer();
portCheck.listen(0, "127.0.0.1");
await once(portCheck, "listening");
const port = portCheck.address().port;
portCheck.close();
await once(portCheck, "close");
const host = "http://127.0.0.1:" + port;
const child = spawn(process.execPath, ["./mcp.mjs"], {
  cwd: path,
  env: {
    ...env,
    CODEX_HOME: "",
    AGENTGRAPH_PREVIEW: "1",
    AGENTGRAPH_PORT: String(port),
  },
  windowsHide: true,
});
const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
let seq = 0;
async function rpc(method, params) {
  child.stdin.write(
    JSON.stringify({ jsonrpc: "2.0", id: ++seq, method, params }) + "\n",
  );
  const reply = JSON.parse((await lines.next()).value);
  assert.ok(reply.result && !reply.result.isError, JSON.stringify(reply));
  return reply.result;
}
try {
  await rpc("initialize", { protocolVersion: "2025-06-18" });
  child.stdin.write(
    JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) +
      "\n",
  );
  const link = await rpc("tools/call", {
    name: "graph_read",
    arguments: { view: "overview" },
  });
  assert.equal(JSON.parse(link.content[0].text), host + "/?overview=1");
  const directory = async () => (await fetch(host + "/api/overview")).json();
  assert.deepEqual(await directory(), []);
  await rpc("tools/call", {
    name: "graph_update",
    arguments: {
      path: work,
      changes: [{ id: "first", title: "Independent task" }],
    },
  });
  const projects = await directory();
  assert.equal(projects.length, 1);
  assert.equal(projects[0].name, "独立项目 A");
  assert.equal(projects[0].focus, "Independent task");
  const inline = await rpc("tools/call", {
    name: "graph_read",
    arguments: { path: work, view: "terminal" },
  });
  assert.match(
    inline.content[0].text,
    /交付 0\/1.*\n可执行 1 .*Independent task/,
  );
  assert.equal((await fetch(host + "/app.js")).status, 200);
  assert.equal((await fetch(host + "/app.css")).status, 200);
  assert.ok(!existsSync(join(env.CODEX_HOME, "AGENTS.md")));
  console.log(
    "PASS fresh profile, different port, onboarding, empty -> one local project, bundled UI",
  );
} finally {
  child.stdin.end();
  await once(child, "exit");
}

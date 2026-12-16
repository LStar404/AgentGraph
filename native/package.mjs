import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";

const root = resolve(import.meta.dirname, "..");
const files = [
  ".agents/plugins/marketplace.json",
  "install.mjs",
  "README.md",
  "VALIDATION.md",
  "docs/english.md",
  "docs/reference.md",
  "docs/images/coast.png",
  "docs/images/card.png",
  "antigravity/README.md",
  ...[
    "plugin.json",
    "mcp.json",
    "assets/icon.svg",
    "hooks/hooks.json",
    "skills/agentgraph/SKILL.md",
    "skills/setup/SKILL.md",
    "context.mjs",
    "graph.mjs",
    "hook.mjs",
    "launch.mjs",
    "mcp.mjs",
    "tools.mjs",
    "progress.mjs",
    "server.mjs",
    "example.json",
    "dist/app.js",
    "dist/app.css",
    "licenses/react.txt",
    "licenses/react-dom.txt",
    "licenses/scheduler.txt",
    "licenses/lucide-react.txt",
  ].map((f) => "plugins/agentgraph/" + f),
];
// Enforce an explicit release inventory, including the files checked out by Git.
const dir = join(root, "plugins", "agentgraph");
const tree = readdirSync(dir, { recursive: true, withFileTypes: true }).filter(
  (e) => !e.isDirectory() && e.name !== ".DS_Store",
);
for (const entry of tree) {
  const path = join(entry.parentPath, entry.name);
  assert.ok(
    entry.isFile() && files.some((f) => join(root, f) === path),
    "Unexpected portable file: " + path,
  );
}
const out = join(root, "output");
mkdirSync(out, { recursive: true });
const name = "AgentGraph-Codex.tar.gz",
  archive = join(out, name);
execFileSync("tar", ["-czf", archive, ...files], {
  cwd: root,
  windowsHide: true,
});
const data = readFileSync(archive);
const checksum = createHash("sha256").update(data).digest("hex");
writeFileSync(archive + ".sha256", checksum + "  " + name + "\n");
console.log(name, data.length, "bytes", checksum);

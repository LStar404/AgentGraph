import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  writeFileSync,
  lstatSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

if (Number(process.versions.node.split(".")[0]) < 24)
  throw Error("请使用 Node.js 24 或更高版本");
const src = import.meta.dirname;
const repo = dirname(src);
const packed = existsSync(join(src, "graph.mjs"));
const core = packed ? src : join(repo, "plugins/agentgraph");
const dist = process.argv[2] === "--package";
if (process.argv.length > 2 && !dist) throw Error("不支持此参数");
const base = dist
  ? join(repo, "output")
  : join(homedir(), ".gemini", "config", "plugins");
mkdirSync(base, { recursive: true });
const stage = mkdtempSync(join(dist ? base : dirname(base), ".agentgraph-"));
async function relocate(from, to) {
  for (let attempt = 0; ; attempt++) {
    try {
      return renameSync(from, to);
    } catch (error) {
      if (!["EPERM", "EBUSY", "EACCES"].includes(error.code) || attempt >= 6)
        throw error;
      await new Promise((resolve) => setTimeout(resolve, 80 * 2 ** attempt));
    }
  }
}
const plugin = join(stage, "agentgraph");
const inventory = [];
function copy(dir, items) {
  for (const f of items) {
    inventory.push(f);
    const dest = join(plugin, f);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(join(dir, f), dest);
  }
}
copy(src, [
  "plugin.json",
  "mcp_config.json",
  "app.mjs",
  "projects.mjs",
  "bridge.js",
  "skills/agentgraph/SKILL.md",
  "install.mjs",
  "README.md",
]);
copy(core, [
  "LICENSE",
  "graph.mjs",
  "context.mjs",
  "tools.mjs",
  "activity.mjs",
  "server.mjs",
  "example.json",
  "dist/app.js",
  "dist/app.css",
  "assets/icon.svg",
  ...["react", "react-dom", "scheduler", "lucide-react"].map(
    (n) => "licenses/" + n + ".txt",
  ),
]);
writeFileSync(join(plugin, ".agentgraph-install"), "agentgraph-v1\n");
execFileSync(process.execPath, ["--check", "app.mjs"], {
  cwd: plugin,
  windowsHide: true,
});
if (dist) {
  const name = "AgentGraph-Antigravity.tar.gz";
  const target = join(base, name);
  execFileSync("tar", ["-czf", target, "agentgraph"], {
    cwd: stage,
    windowsHide: true,
  });
  const hash = createHash("sha256").update(readFileSync(target)).digest("hex");
  writeFileSync(target + ".sha256", hash + "  " + name + "\n");
  console.log(name, hash);
} else {
  const dest = join(base, "agentgraph");
  const prev = join(stage, "previous");
  if (existsSync(dest)) {
    if (
      lstatSync(dest).isSymbolicLink() ||
      !existsSync(join(dest, ".agentgraph-install")) ||
      readFileSync(join(dest, ".agentgraph-install"), "utf8").trim() !==
        "agentgraph-v1"
    )
      throw Error("目标目录已存在，未修改原插件。请检查 " + dest);
    // Windows may lock the directory while the app watches it. Replace
    // only this package's own files and keep a rollback copy of each.
    const changed = [];
    try {
      for (const f of inventory
        .filter((x) => x !== "plugin.json")
        .concat("plugin.json")) {
        const target = join(dest, f),
          backup = join(prev, f);
        for (let check = target; check !== dest; check = dirname(check)) {
          if (lstatSync(check, { throwIfNoEntry: false })?.isSymbolicLink())
            throw Error("请先移除链接 " + check);
        }
        mkdirSync(dirname(target), { recursive: true });
        if (existsSync(target)) {
          mkdirSync(dirname(backup), { recursive: true });
          copyFileSync(target, backup);
        }
        await relocate(join(plugin, f), target);
        changed.push(f);
      }
    } catch (e) {
      for (const f of changed.reverse()) {
        await relocate(join(dest, f), join(plugin, f));
        if (existsSync(join(prev, f)))
          await relocate(join(prev, f), join(dest, f));
      }
      throw e;
    }
  } else {
    await relocate(plugin, dest);
  }
  console.log("已安装到", dest);
  if (existsSync(prev)) console.log("旧版已保留在", prev);
  console.log(
    "在 Antigravity App 中打开「插件 → AgentGraph · 项目进度」。若尚未出现，重新加载应用并检查插件启用状态。",
  );
}

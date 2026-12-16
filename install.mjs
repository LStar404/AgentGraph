// Register this marketplace in place. No shell, global instructions, or OS shortcuts.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const root = import.meta.dirname;
const id = "agentgraph@agentgraph-local";
function run(...args) {
  return JSON.parse(
    execFileSync("codex", ["plugin", ...args, "--json"], {
      cwd: root,
      encoding: "utf8",
      windowsHide: true,
      timeout: 35000,
    }),
  );
}
if (Number(process.versions.node.split(".")[0]) < 24)
  throw Error("需要 Node.js 24 或更高版本");
if (!existsSync(join(root, "plugins/agentgraph/dist/app.js")))
  throw Error("缺少界面文件，请下载完整插件包。");
const source = run("marketplace", "list").marketplaces.find(
  (m) => m.name === "agentgraph-local",
);
if (source && realpathSync.native(source.root) !== realpathSync.native(root))
  throw Error(
    "已有其他目录的 AgentGraph 插件源。请在原目录更新，避免重复安装。",
  );
const config = join(
  process.env.CODEX_HOME || join(homedir(), ".codex"),
  "config.toml",
);
if (existsSync(config)) {
  const dir = join(
    process.env.AGENTGRAPH_HOME || join(homedir(), ".agentgraph"),
    "backups",
    new Date().toISOString().replace(/[:.]/g, "-"),
  );
  mkdirSync(dir, { recursive: true });
  copyFileSync(config, join(dir, "config.toml"));
}
if (!source) run("marketplace", "add", root);
const prior = run("list", "-m", "agentgraph-local").installed.find(
  (p) => p.pluginId === id,
);
if (prior?.enabled === false)
  console.log("保留停用状态，请在 Codex 插件管理中启用 AgentGraph。");
else {
  const installed = run("add", id);
  if (installed.pluginId !== id) throw Error("未找到安装结果");
  console.log(
    "AgentGraph " +
      installed.version +
      " 已接入。请保留当前插件源目录。在 Codex 中首次发送「创建并置顶 AgentGraph 项目进度看板」，以后点击左栏入口即可。",
  );
}

import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  mkdirSync,
  copyFileSync,
  writeFileSync,
  existsSync,
  readFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { home, disabled } from "./graph.mjs";
import { setTracking, removeLegacyGuide } from "./switch.mjs";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const codexHome = process.env.CODEX_HOME || join(homedir(), ".codex");
const root = resolve(home, "marketplace"),
  dir = join(root, "plugins", "agentgraph");
const name = "agentgraph-local",
  selector = "agentgraph@" + name;
const windows =
  process.platform === "win32" && existsSync("windows/integration.mjs")
    ? await import("./windows/integration.mjs")
    : null;
const source = existsSync("plugins/agentgraph/plugin.json")
  ? "plugins/agentgraph"
  : ".";
const controller = join(dir, "plugin.mjs");
function codex(...args) {
  return execFileSync("codex", ["plugin", ...args, "--json"], {
    encoding: "utf8",
    windowsHide: true,
    timeout: 35000,
  });
}
function pack() {
  const runtime = windows ? windows.installRuntime() : process.execPath;
  const json = (f, obj) =>
    writeFileSync(f, JSON.stringify(obj, null, 2) + "\n");
  for (const sub of [
    ".codex-plugin",
    "skills/agentgraph",
    "skills/setup",
    "skills/progress/agents",
    "hooks",
    "dist",
    "assets",
  ])
    mkdirSync(join(dir, sub), { recursive: true });
  mkdirSync(join(root, ".agents/plugins"), { recursive: true });
  for (const f of ["switch.mjs", "codex-control.mjs", "plugin.mjs"])
    copyFileSync(f, join(dir, f));
  for (const f of [
    "progress.mjs",
    "terminal.mjs",
    "hook.mjs",
    "graph.mjs",
    "activity.mjs",
    "server.mjs",
    "launch.mjs",
    "context.mjs",
    "session.mjs",
    "mcp.mjs",
    "tools.mjs",
    "dist/app.js",
    "dist/app.css",
    "example.json",
  ])
    copyFileSync(join(source, f), join(dir, f));
  for (const f of [
    "skills/agentgraph/SKILL.md",
    "skills/setup/SKILL.md",
    "skills/progress/SKILL.md",
    "skills/progress/agents/openai.yaml",
    "assets/icon.svg",
  ])
    copyFileSync(join(source, f), join(dir, f));
  const metadata = JSON.parse(
    readFileSync(join(source, "plugin.json"), "utf8"),
  );
  copyFileSync(
    ".agents/plugins/marketplace.json",
    join(root, ".agents/plugins/marketplace.json"),
  );
  json(join(dir, ".codex-plugin/plugin.json"), {
    name: metadata.name,
    version: metadata.version,
    description: metadata.description,
    skills: "./skills/",
    mcpServers: "./.mcp.json",
    ...metadata.extensions["com.openai"],
  });
  json(join(dir, ".mcp.json"), {
    mcpServers: {
      agentgraph: {
        command: runtime,
        // Live Codex turns can reconnect with the old launch descriptor
        // after an upgrade removes its versioned plugin cache.
        args: [join(dir, "mcp.mjs")],
        cwd: dir,
        env: {
          AGENTGRAPH_PREVIEW: "1",
          CODEX_HOME: codexHome,
          AGENTGRAPH_HOME: home,
          ...(process.env.AGENTGRAPH_PORT
            ? { AGENTGRAPH_PORT: process.env.AGENTGRAPH_PORT }
            : {}),
        },
        required: false,
        startup_timeout_sec: 4,
        tool_timeout_sec: 10,
      },
    },
  });
  const { hooks } = JSON.parse(
    readFileSync(join(source, "hooks/hooks.json"), "utf8"),
  );
  for (const group of Object.values(hooks))
    group[0].hooks[0].command =
      '"' + runtime + '" "' + join(dir, "hook.mjs") + '"';
  json(join(dir, "hooks/hooks.json"), { hooks });
}
const op = process.argv[2];
if (!["install", "uninstall", "on", "off"].includes(op))
  throw Error("install | uninstall | on | off");
function control(...args) {
  execFileSync(process.execPath, ["codex-control.mjs", ...args], {
    stdio: "inherit",
    windowsHide: true,
    timeout: 32000,
  });
}
function start() {
  const runtime = JSON.parse(readFileSync(join(dir, ".mcp.json"), "utf8"))
    .mcpServers.agentgraph.command;
  try {
    const url = execFileSync(runtime, [join(dir, "launch.mjs")], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 9000,
    }).trim();
    console.log("Codex 内置浏览器  " + url + "/?widget=1");
  } catch {
    console.warn("已接入，但预览暂不可用，请检查本机端口后重试。");
  }
}
if (op === "off" || op === "on") {
  if (!existsSync(controller)) throw Error("请先安装 AgentGraph");
}
const configured = JSON.parse(codex("marketplace", "list")).marketplaces.find(
  (x) => x.name === name,
);
if (configured && configured.root !== root)
  throw Error("存在同名的其他插件目录");
const backup = join(
  home,
  "backups",
  new Date().toISOString().replace(/[:.]/g, "-"),
);
mkdirSync(backup, { recursive: true });
for (const f of [
  "config.toml",
  "AGENTS.md",
  "hooks.json",
  "skills/agentgraph/SKILL.md",
]) {
  const src = join(codexHome, f);
  if (existsSync(src)) copyFileSync(src, join(backup, f.split("/").at(-1)));
}
console.log("备份", backup);
if (op === "on" || op === "off") {
  if (!configured) throw Error("请先安装 AgentGraph");
  control(op);
  removeLegacyGuide(codexHome);
  if (op === "on") {
    start();
  }
  console.log(
    op === "on"
      ? "已开启 AgentGraph"
      : "已关闭 AgentGraph，已停止记录，保留原进度。",
  );
} else if (op === "install") {
  const previous =
    configured &&
    JSON.parse(codex("list", "-m", name)).installed.find(
      (p) => p.pluginId === selector,
    );
  const paused = previous && (previous.enabled === false || disabled());
  pack();
  if (
    existsSync(join(codexHome, "config.toml")) &&
    readFileSync(join(codexHome, "config.toml"), "utf8").includes(
      "# >>> AgentGraph managed",
    )
  ) {
    execFileSync(process.execPath, ["setup.mjs", "migrate"], {
      stdio: "inherit",
      windowsHide: true,
    });
  }
  if (!configured) codex("marketplace", "add", root);
  codex("add", selector);
  windows?.controls(true);
  if (paused) control("off");
  else if (disabled()) control("on");
  // Migrate any 1.2 marker and persistent triggers, including paused upgrades.
  setTracking(true);
  removeLegacyGuide(codexHome);
  if (paused) {
    console.log(
      "已更新，保留停用状态。在 Codex 插件管理中启用 AgentGraph 即可恢复。",
    );
    process.exit(0);
  }
  control();
  start();
  console.log(
    "已接入。在 Codex 中首次发送「创建并置顶 AgentGraph 项目进度看板」，以后点击左栏入口即可。可在插件管理中停用。",
  );
} else if (configured) {
  setTracking(false);
  removeLegacyGuide(codexHome);
  if (
    JSON.parse(codex("list", "-m", name)).installed.some(
      (x) => x.pluginId === selector,
    )
  )
    console.log(codex("remove", selector));
  codex("marketplace", "remove", name);
  windows?.controls(false);
  console.log("已移除插件，保留本机项目与备份。");
}

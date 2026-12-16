import { join } from "node:path";
import { homedir } from "node:os";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  copyFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { home } from "../graph.mjs";
const dir = join(home, "marketplace", "plugins", "agentgraph");
const alias = join(
  process.env.AGENTGRAPH_HOME || process.env.CODEX_HOME ? home : homedir(),
  "agp.cmd",
);
const cmdHeader =
  "@echo off\r\n@rem AgentGraph 1 managed\r\nsetlocal DisableDelayedExpansion\r\nchcp 65001 >nul\r\n";
const escapeCmd = (s) => s.replaceAll("%", "%%");
function managedCmd(file, body) {
  if (existsSync(file) && !readFileSync(file, "utf8").startsWith(cmdHeader)) {
    console.warn("保留已有命令", file);
    return;
  }
  if (body) writeFileSync(file, cmdHeader + body + "\r\n");
  else rmSync(file, { force: true });
}
const desktopCLI = join(
  process.env.LOCALAPPDATA || homedir(),
  "Programs",
  "OpenAI",
  "Codex",
  "bin",
);
if (process.platform === "win32" && existsSync(join(desktopCLI, "codex.exe")))
  process.env.PATH = desktopCLI + ";" + process.env.PATH;

export function installRuntime() {
  let runtime = process.execPath;
  if (existsSync("node.exe") && existsSync("licenses/node.txt")) {
    const runtimeDir = join(home, "runtime", process.version);
    mkdirSync(runtimeDir, { recursive: true });
    runtime = join(runtimeDir, "node.exe");
    if (!existsSync(runtime)) copyFileSync(process.execPath, runtime);
    copyFileSync("licenses/node.txt", join(runtimeDir, "LICENSE"));
  }

  mkdirSync(join(dir, "windows"), { recursive: true });
  for (const file of ["controls.ps1", "integration.mjs"])
    copyFileSync(join("windows", file), join(dir, "windows", file));
  copyFileSync("windows/viewer.mjs", join(dir, "viewer.mjs"));
  writeFileSync(
    join(dir, "progress.cmd"),
    '@echo off\r\nchcp 65001 >nul\r\n"' +
      runtime.replaceAll("%", "%%") +
      '" "%~dp0progress.mjs"\r\n',
  );

  return runtime;
}
const commandFiles = [
  ["开启 AgentGraph.cmd", "on"],
  ["关闭 AgentGraph.cmd", "off"],
  ["移除 AgentGraph.cmd", "uninstall"],
];
const controller = join(dir, "plugin.mjs");
export function controls(enable) {
  const runtime = JSON.parse(readFileSync(join(dir, ".mcp.json"), "utf8"))
    .mcpServers.agentgraph.command;
  const cmd = '"' + escapeCmd(runtime) + '" "' + escapeCmd(controller) + '" ';
  for (const [file, action] of commandFiles)
    managedCmd(
      join(home, file),
      enable ? cmd + action + "\r\nif errorlevel 1 pause" : null,
    );
  managedCmd(
    alias,
    enable
      ? [
          'if /I "%~1"=="off" (',
          "  " + cmd + "off",
          "  exit /b",
          ")",
          'if /I "%~1"=="on" (',
          "  " + cmd + "on",
          "  exit /b",
          ")",
          '"' + escapeCmd(join(dir, "progress.cmd")) + '"',
        ].join("\r\n")
      : null,
  );
  if (process.platform === "win32" && alias === join(homedir(), "agp.cmd")) {
    try {
      execFileSync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-File",
          join(dir, "windows", "controls.ps1"),
          enable ? "add" : "remove",
          home,
          runtime,
        ],
        { windowsHide: true, timeout: 12000 },
      );
    } catch {
      console.warn(
        "开始菜单快捷方式不可用，可使用用户目录 .agentgraph 下的开关。",
      );
    }
  }
}

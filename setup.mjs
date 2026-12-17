import {
  existsSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  mkdirSync,
  renameSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { home, check } from "./graph.mjs";
const root = process.env.CODEX_HOME || join(homedir(), ".codex");
const app = join(home, "app"),
  skillDir = join(root, "skills", "agentgraph");
const config = join(root, "config.toml"),
  hooks = join(root, "hooks.json"),
  skill = join(skillDir, "SKILL.md");
const guide = join(root, "AGENTS.md");
const read = (f) => (existsSync(f) ? readFileSync(f, "utf8") : "");
const source = existsSync("plugins/agentgraph/plugin.json")
  ? "plugins/agentgraph"
  : ".";
const guideSkill = join(source, "skills/agentgraph/SKILL.md");
const arg = process.argv[2];
check(
  ["install", "uninstall", "migrate"].includes(arg),
  "install | uninstall | migrate",
);
const install = arg === "install";
const begin = "# >>> AgentGraph managed",
  end = "# <<< AgentGraph managed";
let base = read(config),
  cfg = base.replace(
    /\r?\n?# >>> AgentGraph managed\r?\n\[mcp_servers\.agentgraph\]\r?\n(?:(?:command|args|required|startup_timeout_sec|tool_timeout_sec) = [^\r\n]*\r?\n)+# <<< AgentGraph managed\r?\n?/,
    "",
  );
check(!/^\s*\[mcp_servers\.agentgraph[.\]]/m.test(cfg), "存在同名配置，未修改");
check(
  !existsSync(skill) ||
    read(skill) === read(guideSkill) ||
    read(skill) === read(join(app, "SKILL.md")),
  "存在自定义同名技能，未修改",
);
const beforeHooks = read(hooks),
  beforeGuide = read(guide);
const parsed = JSON.parse(beforeHooks.replace(/^\uFEFF/, "") || '{"hooks":{}}');
const marker = "<!-- AgentGraph managed -->";
let instructions = beforeGuide.replace(
  /\r?\n<!-- AgentGraph managed -->[\s\S]*?<!-- end AgentGraph -->\r?\n?/,
  "",
);
if (install)
  instructions +=
    "\n" +
    marker +
    "\nFor multi-stage projects or long research, use the agentgraph skill to resume or initialize local tasks and batch meaningful updates. Skip small jobs. If unavailable or denied, continue without it.\n<!-- end AgentGraph -->\n";
const command = 'node "' + join(app, "hook.mjs") + '"';
for (const event of [
  "SessionStart",
  "PreCompact",
  "SubagentStart",
  "SubagentStop",
  "Stop",
  "SessionEnd",
]) {
  let groups = parsed.hooks[event] || [];
  groups = groups.filter(
    (g) => !(g.hooks?.length === 1 && g.hooks[0].command === command),
  );
  if (install)
    groups.push({
      hooks: [
        {
          type: "command",
          command,
          timeout: 3,
          ...(!["SessionStart", "SessionEnd"].includes(event)
            ? { async: true }
            : {}),
        },
      ],
    });
  if (groups.length) parsed.hooks[event] = groups;
  else delete parsed.hooks[event];
}
const dir = join(
  home,
  "backups",
  new Date().toISOString().replace(/[:.]/g, "-"),
);
mkdirSync(dir, { recursive: true });
const files = [config, hooks, skill, guide];
files.forEach((f, i) => {
  if (existsSync(f))
    copyFileSync(
      f,
      join(dir, ["config.toml", "hooks.json", "SKILL.md", "AGENTS.md"][i]),
    );
});
console.log("Backup", dir);
function save(file, s) {
  if (read(file) === s) return;
  const temp = file + ".agentgraph-" + process.pid;
  writeFileSync(temp, s, { flag: "wx" });
  renameSync(temp, file);
}
if (install) {
  mkdirSync(join(app, "dist"), { recursive: true });
  mkdirSync(skillDir, { recursive: true });
  for (const f of [
    "graph.mjs",
    "hook.mjs",
    "context.mjs",
    "session.mjs",
    "launch.mjs",
    "progress.mjs",
    "terminal.mjs",
    "tools.mjs",
    "activity.mjs",
    "server.mjs",
    "mcp.mjs",
    "cli.mjs",
    "example.json",
    "start.cmd",
    "dist/app.js",
    "dist/app.css",
  ])
    copyFileSync(
      ["cli.mjs", "start.cmd"].includes(f) ? f : join(source, f),
      join(app, f),
    );
  copyFileSync(guideSkill, join(app, "SKILL.md"));
  cfg +=
    (cfg.endsWith("\n") ? "" : "\n") +
    "\n" +
    begin +
    "\n[mcp_servers.agentgraph]\ncommand = " +
    JSON.stringify(process.execPath) +
    "\nargs = " +
    JSON.stringify([join(app, "mcp.mjs")]) +
    "\nrequired = false\nstartup_timeout_sec = 4\ntool_timeout_sec = 10\n" +
    end +
    "\n";
}
check(
  read(config) === base &&
    read(guide) === beforeGuide &&
    read(hooks) === beforeHooks,
  "配置发生变化，请重试",
);
save(config, cfg);
if (install || existsSync(hooks))
  save(hooks, JSON.stringify(parsed, null, 2) + "\n");
if (arg !== "migrate") save(guide, instructions);
if (install) save(skill, read(guideSkill));
else if (existsSync(skill)) unlinkSync(skill);
console.log(arg, app);

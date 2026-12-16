// Opt in one Windows project. Never replace its existing environment or setup.
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  realpathSync,
  unlinkSync,
} from "node:fs";
import { basename, join } from "node:path";
const [op, folder] = process.argv.slice(2);
if (!folder || !["add", "remove"].includes(op))
  throw Error("node action.mjs add|remove <项目目录>");
const root = realpathSync(folder);
const dir = join(root, ".codex", "environments"),
  file = join(dir, "environment.toml");
const header =
  "version = 1\nname = " +
  JSON.stringify(basename(root)) +
  '\n\n[setup]\nscript = ""\n';
const block = [
  "",
  "# AgentGraph action",
  "[[actions]]",
  'name = "项目进度"',
  'icon = "run"',
  "command = '& \"$HOME\\.agentgraph\\marketplace\\plugins\\agentgraph\\progress.cmd\"'",
  "# End AgentGraph action",
  "",
].join("\n");
const previous = existsSync(file) ? readFileSync(file, "utf8") : "";
if (op === "add") {
  if (!previous.includes(block)) {
    if (
      previous.includes("progress.cmd") ||
      previous.includes("# AgentGraph action")
    )
      throw Error("已有自定义进度操作，请核对");
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, (previous || header) + block, {
      flag: existsSync(file) ? "w" : "wx",
    });
  }
} else if (previous.includes(block)) {
  if (previous === header + block) unlinkSync(file);
  else writeFileSync(file, previous.replace(block, ""));
}
console.log(file);

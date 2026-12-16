import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { origin, storeId } from "./server.mjs";
import { open, init, requireEnabled } from "./graph.mjs";
import { existsSync, statSync } from "node:fs";
export const healthy = async () => {
  try {
    const r = await fetch(origin + "/health", {
      signal: AbortSignal.timeout(500),
      redirect: "error",
    });
    const meta = await r.json();
    if (meta.name !== "AgentGraph" || meta.storeId !== storeId) return false;
    if (meta.upgrading) {
      await new Promise((r) => setTimeout(r, 850));
      return false;
    }
    return true;
  } catch {
    return false;
  }
};
export async function launch() {
  requireEnabled();
  if (!(await healthy())) {
    const run = spawn(
      process.execPath,
      [fileURLToPath(new URL("./server.mjs", import.meta.url)), "--on-demand"],
      { detached: true, windowsHide: true, stdio: "ignore" },
    );
    run.unref();
    run.on("error", () => {});
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 100));
      if (await healthy()) return origin;
    }
    throw Error("无法启动看板，请检查端口和用户目录的写入权限。");
  }
  return origin;
}
export function projectURL(id, compact = true) {
  return (
    origin + "/?id=" + encodeURIComponent(id) + (compact ? "&widget=1" : "")
  );
}
export async function dashboard(path, show = false, compact = false) {
  requireEnabled();
  let url = origin;
  if (path) {
    const db = open();
    try {
      const { id } = init(db, path);
      url = projectURL(id, compact);
    } finally {
      db.close();
    }
  }
  await launch();
  if (show) {
    const adapter = new URL("./viewer.mjs", import.meta.url);
    if (existsSync(adapter)) await (await import(adapter.href)).openWindow(url);
  }
  return url;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const folderIndex = process.argv.indexOf("--folder");
  const cwd =
    folderIndex >= 0
      ? process.argv[folderIndex + 1]
      : process.argv.includes("--current")
        ? process.cwd()
        : undefined;
  if (folderIndex >= 0 && (!cwd || !statSync(cwd).isDirectory()))
    throw Error("请传入一个项目文件夹");
  console.log(await dashboard(cwd, process.argv.includes("--open")));
}

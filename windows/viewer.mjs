import { spawn } from "node:child_process";
import { join } from "node:path";
import { existsSync } from "node:fs";
export async function openWindow(url) {
  const edge = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles]
    .filter(Boolean)
    .map((x) => join(x, "Microsoft", "Edge", "Application", "msedge.exe"))
    .find(existsSync);
  function showWindow(binary, args) {
    const viewer = spawn(binary, args, {
      windowsHide: false,
      stdio: "ignore",
      detached: true,
    });
    return new Promise((resolve) => {
      viewer.once("spawn", () => {
        viewer.unref();
        resolve(true);
      });
      viewer.once("error", () => resolve(false));
    });
  }
  if (!edge || !(await showWindow(edge, ["--app=" + url])))
    await showWindow(join(process.env.SystemRoot, "System32", "rundll32.exe"), [
      "url.dll,FileProtocolHandler",
      url,
    ]);
}

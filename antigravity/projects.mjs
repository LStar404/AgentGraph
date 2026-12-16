// Only the local project catalog. Ignore conversation data and remote workspaces.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { init, identify, project, requireEnabled } from "./graph.mjs";
let last = 0;
export function registerProjects(db) {
  requireEnabled();
  if (Date.now() - last < 15000) return;
  last = Date.now();
  const dir = join(homedir(), ".gemini", "config", "projects");
  let files;
  try {
    files = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const file of files) {
    if (!file.isFile() || !file.name.endsWith(".json")) continue;
    try {
      const path = join(dir, file.name);
      if (statSync(path).size > 2e6) continue;
      const { name, projectResources } = JSON.parse(readFileSync(path, "utf8"));
      const resources = projectResources?.resources;
      if (!Array.isArray(resources)) continue;
      for (const item of resources) {
        try {
          const uri = new URL(item?.folderUri || item?.gitFolder?.folderUri);
          if (uri.protocol !== "file:" || uri.hostname) continue;
          const folder = fileURLToPath(uri);
          if (!statSync(folder).isDirectory()) continue;
          const p = identify(folder);
          if (!project(db, p.id))
            init(
              db,
              folder,
              typeof name === "string" && name.trim()
                ? name.trim().slice(0, 100) +
                    (resources.length > 1 ? " · " + basename(folder) : "")
                : p.name,
            );
        } catch {
          /* A disconnected directory should not hide the remaining projects. */
        }
      }
    } catch {
      /* Skip catalogs being rewritten. */
    }
  }
}

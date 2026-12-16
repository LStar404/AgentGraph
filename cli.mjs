import { readFileSync, writeFileSync } from "node:fs";
import { backup } from "node:sqlite";
import {
  open,
  init,
  identify,
  snapshot,
  update,
  project,
  projects,
  rows,
  tx,
  check,
  fields,
  derive,
} from "./graph.mjs";
import { dump } from "./server.mjs";
import { query } from "./context.mjs";
const [cmd, path = ".", file] = process.argv.slice(2);
const db = open();
function run() {
  if (cmd === "list") return projects(db);
  if (cmd === "backup") return backup(db, path);
  if (cmd === "init") return init(db, path, file);
  const id = identify(path).id;
  if (cmd === "apply" || cmd === "import") {
    let data = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    if (cmd === "apply") {
      init(db, path);
      return update(db, id, data);
    }
    check(
      data.format === 1 && data.project && Array.isArray(data.tasks),
      "导出格式错误",
    );
    derive(structuredClone(data.tasks));
    return tx(db, () => {
      check(!project(db, id), "仅可恢复到未注册的项目目录，防止覆盖现有数据");
      const p = init(db, path, data.project.name, data.project.goal);
      for (let t of data.tasks)
        db.prepare("INSERT INTO tasks VALUES(?,?,?)").run(
          id,
          t.id,
          JSON.stringify(t),
        );
      for (let a of data.agents)
        db.prepare("INSERT INTO agents VALUES(?,?,?)").run(
          id,
          a.id,
          JSON.stringify(a),
        );
      for (let e of data.events)
        db.prepare("INSERT INTO events(p,task,data) VALUES(?,?,?)").run(
          id,
          e.task,
          JSON.stringify(e),
        );
      db.prepare("UPDATE projects SET revision=? WHERE id=?").run(
        data.project.revision,
        id,
      );
      return p;
    });
  }
  if (cmd === "export") {
    check(project(db, id), "项目不存在");
    writeFileSync(file, JSON.stringify(dump(db, id), null, 2), { flag: "wx" });
    return file;
  }
  if (cmd === "summary")
    return query(db, id, { id: file }, process.env.CODEX_THREAD_ID);
  throw Error(
    "list | init path [name] | apply path changes.json | summary path [id] | export/import path file | backup file",
  );
}
console.log(JSON.stringify(await run(), null, 2));

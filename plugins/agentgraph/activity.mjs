import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  check,
  project,
  projects,
  rows,
  derive,
  requireEnabled,
  tx,
} from "./graph.mjs";

// Scan metadata only. Names never leave this process. NUL framing keeps
// whitespace, non-ASCII paths and commit boundaries unambiguous.
const caches = new WeakMap();
const iso = (time) => new Date(time).toISOString();
const digest = (s) => createHash("sha256").update(s).digest("hex");
function git(path, args) {
  return new Promise((done) =>
    execFile(
      "git",
      ["--no-optional-locks", "-C", path, ...args],
      { windowsHide: true, timeout: 2500, maxBuffer: 2048 * 1024 },
      (err, out) => done(err ? null : out),
    ),
  );
}
const docs = [
  "PROGRESS.md",
  "docs/PROGRESS.md",
  "docs/development/PROGRESS.md",
];
async function scan(path, prev) {
  const entry = {
    at: Date.now(),
    items: [],
    refs: prev?.refs,
    revision: prev?.revision,
  };
  if (!isAbsolute(path) || /^[/\\]{2}/.test(path)) return entry;
  const info = (file) => lstat(join(path, file)).catch(() => null);
  const [repo, head, log, ...progress] = await Promise.all(
    [".git", ".git/HEAD", ".git/logs/HEAD", ...docs].map(info),
  );
  const key = [repo, head, log].map((s) => s?.mtimeMs).join(":");
  const dirty = new Set();
  if (repo) {
    const same = prev?.key === key;
    entry.key = key;
    const cachedLog = same && entry.at - prev.checked < 30000;
    const cachedFiles = same && entry.at - prev.scanned < 10000;
    const flags = [
      "--no-ext-diff",
      "--no-textconv",
      "--no-renames",
      "--ignore-submodules",
      "--name-only",
      "-z",
    ];
    let [raw, names] = await Promise.all([
      cachedLog
        ? null
        : git(path, [
            "log",
            "-100",
            "--no-show-signature",
            "--format=%x00%x00%H %ct",
            ...flags,
            "HEAD",
            "--",
          ]),
      cachedFiles ? null : git(path, ["diff", ...flags, "HEAD", "--"]),
    ]);
    if (!cachedLog && raw === null) {
      // Preserve project-level cues even when a massive diff exceeds the path budget.
      entry.truncated = true;
      raw = await git(path, [
        "log",
        "-100",
        "--no-show-signature",
        "--format=%x00%x00%H %ct",
        "-z",
        "HEAD",
        "--",
      ]);
    }
    let commits = [];
    if (cachedLog) {
      entry.truncated = prev.truncated;
      commits = prev.commits;
      entry.checked = prev.checked;
    } else if (raw !== null) {
      entry.checked = entry.at;
      for (const part of raw.split(/\0\0(?=[a-f0-9]{40,64} \d+\0)/)) {
        const m = /^\0?([a-f0-9]{40,64}) (\d{1,11})\0\n?/.exec(part);
        if (!m) continue;
        const files = part.slice(m[0].length).split("\0").filter(Boolean);
        commits.push({
          key: "git:" + m[1],
          kind: "commit",
          commit: m[1].slice(0, 8),
          at: iso(+m[2] * 1000),
          files,
        });
      }
    } else {
      entry.truncated = true;
      commits = prev?.commits || [];
    }
    entry.commits = commits;
    entry.items.push(...commits);
    entry.truncated ||= commits.length === 100;
    entry.commit = commits[0]?.commit;
    entry.committed = commits[0]?.at;
    if (cachedFiles) {
      entry.paths = prev.paths;
      entry.scanned = prev.scanned;
    } else {
      entry.paths = names?.split("\0").filter(Boolean) ?? [];
      entry.scanned = entry.at;
    }
    entry.changed = entry.paths.length;
    entry.truncated ||= entry.changed > 80;
    await Promise.all(
      entry.paths.slice(0, 80).map(async (file) => {
        const rel = relative(path, resolve(path, file));
        if (isAbsolute(rel) || rel === ".." || rel.startsWith(".." + sep))
          return;
        const s = await info(file);
        if (!s) return;
        dirty.add(file);
        const at = iso(s.mtimeMs);
        if (!entry.edited || entry.edited < at) entry.edited = at;
        entry.items.push(fileItem("file", file, s));
      }),
    );
  }
  progress.forEach((s, i) => {
    if (!s?.isFile()) return;
    const at = iso(s.mtimeMs);
    if (!entry.progressAt || entry.progressAt < at) entry.progressAt = at;
    // Avoid double-counting a tracked progress file already in the diff or log.
    if (
      !dirty.has(docs[i]) &&
      !entry.commits?.some((c) => c.files.includes(docs[i]))
    )
      entry.items.push(fileItem("progress", docs[i], s));
  });
  return entry;
}
function fileItem(kind, file, s) {
  return {
    key:
      kind + ":" + digest(JSON.stringify([file, s.mtimeMs, s.ctimeMs, s.size])),
    kind,
    at: iso(s.mtimeMs),
    files: [file],
  };
}
export async function repositorySignals(db, only) {
  requireEnabled();
  if (!caches.has(db)) caches.set(db, new Map());
  const cache = caches.get(db);
  const work = only ? [project(db, only)].filter(Boolean) : projects(db);
  async function worker() {
    while (work.length) {
      requireEnabled();
      const { id, path } = work.pop();
      const prev = cache.get(id);
      if (prev?.reading) {
        await prev.reading;
        continue;
      }
      if (prev && Date.now() - prev.at < 3500) continue;
      const reading = scan(path, prev);
      cache.set(id, { reading });
      try {
        cache.set(id, await reading);
      } catch (err) {
        cache.delete(id);
        throw err;
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  requireEnabled();
  return cache;
}
function normalize(s) {
  const value = s.replaceAll("\\", "/").replace(/^\.\//, "").normalize("NFC");
  return process.platform === "win32" ? value.toLowerCase() : value;
}
// Only explicit task references count. Never infer from an extension,
// directory name or the most recently active agent.
function references(db, id) {
  const index = new Map();
  const tasks = rows(db, id, "tasks");
  derive(tasks);
  for (const t of tasks) {
    if (t.status === "cancelled" || t.module === "规划档案") continue;
    for (const field of [
      "files",
      "acceptance",
      "constraints",
      "tests",
      "evidence",
      "notes",
      "description",
      "input",
      "output",
      "handoff",
    ]) {
      const value = t[field];
      if (typeof value !== "string" || !value) continue;
      const parts = value.split(/[\s,;，；。：、“”‘’"'()\x60<>\[\]{}]+/u);
      if (field === "files") parts.push(...value.split(/[\n,;，；]+/));
      for (const m of value.matchAll(/[\x60"']([^\x60"'\n]+)[\x60"']/gu))
        parts.push(m[1]);
      for (const raw of parts) {
        const file = normalize(
          raw.trim().replace(/(?:#L\d+(?:-L?\d+)?|:\d+(?::\d+)?|[.:])$/, ""),
        );
        if (!file || (field !== "files" && !/[./]/.test(file))) continue;
        if (!index.has(file)) index.set(file, new Set());
        index.get(file).add(t);
      }
    }
  }
  return index;
}
export function signalsFor(db, p, signals, details = false) {
  const entry = signals.get(p.id) || {};
  const { committed, commit, progressAt, changed, edited, truncated } = entry;
  const summary = {
    committed,
    commit,
    progressAt,
    changed,
    edited,
    truncated,
    newer: 0,
    pending: false,
  };
  if (details) summary.items = [];
  if (!entry.items?.length || !p.updated) return summary;
  const revision = project(db, p.id)?.revision;
  if (!entry.refs || entry.revision !== revision) {
    entry.refs = references(db, p.id);
    entry.revision = revision;
  }
  const seen = new Set(
    db
      .prepare("SELECT k FROM reviews WHERE p=?")
      .all(p.id)
      .map((r) => r.k),
  );
  for (const { files, ...item } of entry.items) {
    const matched = new Set();
    for (const file of files)
      for (const t of entry.refs.get(normalize(file)) || []) matched.add(t);
    const time = Date.parse(item.at);
    const due = [...matched].filter((t) => time > Date.parse(t.updated));
    const reviewed = seen.has(item.key);
    if (!due.length && (matched.size || time <= (Date.parse(p.updated) || 0)))
      continue;
    if (!reviewed) {
      summary.pending = true;
      if (item.kind === "commit") summary.newer++;
    }
    if (details)
      summary.items.push({
        ...item,
        count: files.length,
        reviewed,
        tasks: due.map(({ id, title, status }) => ({ id, title, status })),
      });
  }
  if (details) summary.items.sort((a, b) => b.at.localeCompare(a.at));
  return summary;
}
export async function reviewActivity(db, { id, key, reviewed }) {
  check(
    typeof id === "string" &&
      id &&
      typeof key === "string" &&
      typeof reviewed === "boolean",
    "无效核对请求",
  );
  const signals = await repositorySignals(db, id);
  check(
    signals.get(id)?.items?.some((item) => item.key === key),
    "未找到此活动，请刷新",
  );
  return tx(db, () => {
    if (reviewed)
      db.prepare("INSERT OR IGNORE INTO reviews(p,k) VALUES(?,?)").run(id, key);
    else db.prepare("DELETE FROM reviews WHERE p=? AND k=?").run(id, key);
    return { ok: true };
  });
}

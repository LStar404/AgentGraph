// Optional public input download. Hashes are verified before parsing by psplib.mjs.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { load } from "./psplib.mjs";
const dir = resolve(process.argv[2] || "output/workflows");
mkdirSync(dir, { recursive: true });
async function download(url, name) {
  const response = await fetch(url, { signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw Error(name + " HTTP " + response.status);
  writeFileSync(
    resolve(dir, name),
    new Uint8Array(await response.arrayBuffer()),
    { flag: "wx" },
  );
  console.log(name);
}
for (const n of [30, 60, 120]) {
  await download(
    "https://www.om-db.wi.tum.de/psplib/download_dataset.php?set=j" +
      n +
      "&mode=sm&format=tgz",
    "j" + n + ".tgz",
  );
  load(dir, n, 1);
}
const source =
  "https://raw.githubusercontent.com/wfcommons/WfInstances/2ad063fa93db9e6803c34b5644ca91d175d061a4/pegasus/montage/";
for (const [n, id, name] of [
  [58, "005d", "montage.json"],
  [103, "01d", "montage-01d.json"],
  [310, "015d", "montage-015d.json"],
]) {
  await download(source + "montage-chameleon-2mass-" + id + "-001.json", name);
  load(dir, n, 0);
}

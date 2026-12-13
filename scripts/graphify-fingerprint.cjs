#!/usr/bin/env node
/* Reproducible source fingerprint for the Graphify index.

   The recipe: every path indexed by the current graph (the keys of graphify-out/manifest.json), sorted and
   normalised to forward slashes, with the SHA-256 of its current working-tree content. The fingerprint is the
   SHA-256 of "path\0content-hash\n" lines. The same tree always gives the same value; a changed byte, an added
   or a removed indexed file changes it. Generated bundles and *.gz are not indexed, so they do not take part. */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "graphify-out");
const manifestPath = path.join(outDir, "manifest.json");

function read(rel) {
  return fs.readFileSync(path.join(root, rel));
}
function version() {
  return JSON.parse(fs.readFileSync(path.join(root, "custom_components/deepal_companion/manifest.json"), "utf8")).version;
}
function revision() {
  const text = fs.readFileSync(path.join(root, "custom_components/deepal_companion/const.py"), "utf8");
  const match = text.match(/FRONTEND_REVISION = "([^"]+)"/);
  return match ? match[1] : "";
}
function commit() {
  try {
    return require("child_process").execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  } catch (_) {
    return "";
  }
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const files = Object.keys(manifest)
  .map(name => name.replace(/\\/g, "/"))
  .filter(name => !name.endsWith(".gz") && fs.existsSync(path.join(root, name)))
  .sort();
const missing = Object.keys(manifest)
  .map(name => name.replace(/\\/g, "/"))
  .filter(name => !fs.existsSync(path.join(root, name)))
  .sort();

const lines = files.map(name => name + "\0" + crypto.createHash("sha256").update(read(name)).digest("hex") + "\n");
const fingerprint = crypto.createHash("sha256").update(lines.join("")).digest("hex");

const record = {
  algorithm: "sha256(path\\0sha256(content)) over sorted indexed paths",
  application_version: version(),
  frontend_revision: revision(),
  git_commit: commit(),
  indexed_files: files.length,
  fingerprint,
  generated: new Date().toISOString().slice(0, 10),
  missing_from_worktree: missing,
};
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "fingerprint.json"), JSON.stringify(record, null, 2) + "\n");
console.log("Graphify source fingerprint: " + fingerprint);
console.log(files.length + " indexed files | version " + record.application_version + " | revision " + record.frontend_revision + " | commit " + (record.git_commit || "(none)"));
if (missing.length) console.log("Indexed paths missing from the working tree: " + missing.length + " (run graphify update .)");

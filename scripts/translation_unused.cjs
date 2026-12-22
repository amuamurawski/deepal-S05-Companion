/* Report-only reverse translation scan: keys that no literal in the product source mentions.
   A candidate is not proof: a key can be built at run time (T(variable), a server label, a template).
   Usage: node scripts/translation_unused.cjs [--json path]
*/
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const COMP = path.join(ROOT, "custom_components", "deepal_companion");
const LANG = path.join(COMP, "frontend", "lang");
const CODES = ["de", "el", "es", "it", "pl"];

function dict(code) {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(LANG, code + ".js"), "utf8"), ctx, { filename: code + ".js" });
  return ctx.window.__DEEPAL_COMPANION_LANGS[code].dict;
}

function walk(folder, out = []) {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      if (!/node_modules|__pycache__|\.git/.test(entry.name)) walk(file, out);
    } else if (/\.(js|css|html|py|json)$/.test(entry.name) && !file.endsWith(".js.gz")) out.push(file);
  }
  return out;
}

const dicts = Object.fromEntries(CODES.map(code => [code, dict(code)]));
const keys = [...new Set(Object.values(dicts).flatMap(item => Object.keys(item)))].sort();
const files = [
  ...walk(path.join(ROOT, "source")),
  ...walk(COMP).filter(file => !file.includes(`${path.sep}lang${path.sep}`) && !file.includes(`${path.sep}translations${path.sep}`)),
];
const normalize = text => text.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-");
const haystack = normalize(files.map(file => fs.readFileSync(file, "utf8").replace(/\\r\\n/g, "\n")).join("\n"));
const missing = keys.filter(key => {
  const plain = normalize(key);
  return !haystack.includes(plain) && !haystack.includes(JSON.stringify(plain).slice(1, -1));
});

const dynamic = [];
for (const file of files.filter(file => file.endsWith(".js"))) {
  const text = fs.readFileSync(file, "utf8");
  for (const match of text.matchAll(/(?<![\w$.])(?:T|this\.t|panel\.t)\(\s*(?!["'])/g)) {
    dynamic.push(path.relative(ROOT, file).replace(/\\/g, "/") + ":" + text.slice(0, match.index).split("\n").length);
  }
}

const report = { keys: keys.length, candidates: missing.length, dynamic_calls: dynamic.length,
                 languages: Object.fromEntries(CODES.map(code => [code, Object.keys(dicts[code]).length])), missing };
const at = process.argv.indexOf("--json");
const out = at >= 0 ? process.argv[at + 1] : path.join(ROOT, ".claude", "audit", "20261211", "translation_unused.json");
fs.writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
console.log(`dictionary keys: ${keys.length}; no literal reference: ${missing.length}; dynamic t(variable) calls: ${dynamic.length}`);
console.log(`report: ${path.relative(ROOT, out)}`);
console.log("A candidate can still be reached dynamically; remove a key only after a runtime check.");

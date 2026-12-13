#!/usr/bin/env node
/* Deterministic frontend/backend operation map for Graphify.

   Graphify has no native link between a browser WebSocket request and the Python handler that answers it. This
   script reads the operation identifiers from the code itself, so the map cannot drift from the implementation:

   - backend: string literals compared with `op ==`, listed in an `op in {...}` / `op in (...)` set, handled by
     `op.startswith("prefix")`, and the service names Home Assistant registers; from api.py and runtime.py.
   - frontend: the first argument of companionRequest()/req()/request() and `op:`/`op =` literals in JS modules.

   The output is sorted and timestamp-free, so two runs on the same tree are byte-identical. */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const backendDir = path.join(root, "custom_components/deepal_companion");
const frontendDirs = [
  path.join(backendDir, "frontend"),
  path.join(root, "source"),
];

const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return walk(full);
  return entry.isFile() ? [full] : [];
});

const backendOps = new Set();
const backendPrefixes = new Set();
for (const file of ["api.py", "runtime.py"]) {
  const text = fs.readFileSync(path.join(backendDir, file), "utf8");
  for (const match of text.matchAll(/op\s*==\s*"([a-z0-9_]+)"/g)) backendOps.add(match[1]);
  for (const match of text.matchAll(/op\s*==\s*'([a-z0-9_]+)'/g)) backendOps.add(match[1]);
  for (const match of text.matchAll(/op\s+in\s+[{(]([\s\S]*?)[})]/g)) {
    for (const item of match[1].matchAll(/"([a-z0-9_]+)"/g)) backendOps.add(item[1]);
  }
  for (const match of text.matchAll(/op\.startswith\(\s*"([a-z0-9_]+)"\s*\)/g)) backendPrefixes.add(match[1]);
}

const callOps = new Map();
const namedOps = new Map();
for (const dir of frontendDirs) {
  for (const file of walk(dir).filter(name => /\.(js|cjs|mjs)$/.test(name))) {
    const rel = path.relative(root, file).replace(/\\/g, "/");
    if (rel.endsWith("sortable.min.js") || /\/lang\//.test(rel)) continue;
    const text = fs.readFileSync(file, "utf8");
    /* A browser caller may pass the operation as any argument or in a ternary:
       companionRequest(hass, owner, "costs_set", ...), FUEL.request(card, "refuel_save", ...),
       req(stop ? "precondition_stop" : "precondition_start", ...). Read every quoted literal in the call,
       not only a first-argument literal. */
    const ops = new Set();
    /* Read a fixed window after the opening parenthesis: a nested call such as rawHass() must not end the capture. */
    for (const call of text.matchAll(/\b(?:companionRequest|companionQueueWrite|req|request)(?:\s*\.\s*\w+)?\s*\(([\s\S]{0,600})/g)) {
      const window = call[1];
      /* Every literal names a candidate operation for the link table (a known backend name is then kept). */
      for (const literal of window.matchAll(/["'`]([a-z][a-z0-9_]+)["'`]/g)) {
        if (!namedOps.has(literal[1])) namedOps.set(literal[1], []);
        if (!namedOps.get(literal[1]).includes(rel)) namedOps.get(literal[1]).push(rel);
      }
      /* Before the payload object only: used to spot a browser name that has no backend branch. */
      for (const literal of window.split("{")[0].matchAll(/["'`]([a-z][a-z0-9_]+)["'`]/g)) ops.add(literal[1]);
    }
    /* callWS({type: "deepal_companion/request", op: "list"}) does not use a request helper. */
    for (const match of text.matchAll(/\bop\s*:\s*["'`]([a-z][a-z0-9_]+)["'`]/g)) {
      ops.add(match[1]);
      if (!namedOps.has(match[1])) namedOps.set(match[1], []);
      if (!namedOps.get(match[1]).includes(rel)) namedOps.get(match[1]).push(rel);
    }
    for (const op of ops) {
      if (!callOps.has(op)) callOps.set(op, []);
      callOps.get(op).push(rel);
    }
  }
}

const backend = [...backendOps].sort();
const handled = op => backendOps.has(op) || [...backendPrefixes].some(prefix => op.startsWith(prefix));
const links = backend.map(op => ({
  op,
  backend: "custom_components/deepal_companion/api.py",
  frontend: [...(namedOps.get(op) || [])].sort(),
}));
/* A browser-only name must look like an operation (snake_case). Generic request() arguments such as a
   view action ("create"), a language ("en") or a workspace name are not WebSocket operations. */
const looksLikeOp = op => /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/.test(op);
const frontendOnly = [...callOps.keys()].filter(op => !handled(op) && looksLikeOp(op)).sort()
  .map(op => ({ op, frontend: [...callOps.get(op)].sort() }));
const backendOnly = links.filter(link => !link.frontend.length).map(link => ({
  op: link.op,
  backend: link.backend,
  reason: handled(link.op) ? "handled by a prefix branch; no quoted caller in the scanned frontend" : "no quoted caller in the scanned frontend (engine, service or external caller)",
}));

const record = {
  description: "Deterministic operation links: browser request operations to the Python dispatcher that answers them.",
  backend_prefixes: [...backendPrefixes].sort(),
  summary: {
    backend_operations: links.length,
    backend_with_a_frontend_caller: links.filter(link => link.frontend.length).length,
    backend_only: backendOnly.length,
    frontend_only_names: frontendOnly.length,
  },
  links,
  backend_ops_without_a_browser_caller: backendOnly,
  frontend_ops_without_a_static_backend_branch: frontendOnly,
};
const out = path.join(root, "graphify-out", "operation-links.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(record, null, 2) + "\n");
console.log("Operation links: " + links.length + " backend operations, " +
  links.filter(link => link.frontend.length).length + " with a known browser caller, " + backendOnly.length +
  " backend-only, " + frontendOnly.length + " frontend-only names.");

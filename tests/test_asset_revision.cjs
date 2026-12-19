// Bundled vehicle photos use the same ?v=&rev= query as the scripts; a user image_path is never changed.
// Reads the built card, evaluates its real helper and checks the two call sites that use it.
const fs = require("fs"), assert = require("assert"), path = require("path");
const root = path.resolve(__dirname, "..");
const card = fs.readFileSync(path.join(root, "custom_components/deepal_companion/frontend/companion-card.js"), "utf8");
const version = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
const constPy = fs.readFileSync(path.join(root, "custom_components/deepal_companion/const.py"), "utf8");
/* The one source of the revision. Spacing and quote style around the value do not matter. */
const revision = constPy.match(/^FRONTEND_REVISION\s*=\s*["']([^"']+)["']/m)[1];
const line = card.match(/^const assetUrl = .*;$/m);
assert.ok(line, "the built card defines assetUrl");
const expr = line[0].replace(/^const assetUrl = /, "").replace(/;$/, "");
const assetUrl = new Function("CARD_VERSION", "return (" + expr + ");")(version);
const url = assetUrl("/deepal_companion/frontend/images/car/hero_off.jpg");
assert.strictEqual(url, `/deepal_companion/frontend/images/car/hero_off.jpg?v=${version}&rev=${revision}`, "a built-in photo gets the version and revision");
assert.strictEqual(assetUrl(url), url, "the helper is idempotent");
assert.strictEqual(assetUrl("/x/a.jpg?old=1"), `/x/a.jpg?v=${version}&rev=${revision}`, "an old query is replaced");
assert.ok(card.includes("c.image_path ? base + file : assetUrl(base + file)"), "a user image_path is used exactly as configured");
assert.ok(card.includes("hb.map((b) => c.image_path ? b + f : assetUrl(b + f))"), "the settings probe uses the resolver only for bundled photos");
assert.ok(!/images\/car\/[^"']*\.(jpg|webp|png)`/.test(card), "no bundled photo URL is built without the resolver");

/* General guard: every URL in the served frontend that names a bundled file carries the revision query. The path is
   registered with cache_headers, so a URL without the revision can stay cached for 31 days after a change. Two other
   forms are accepted: the assetUrl() helper (checked above) and `"..." + new URL(import.meta.url).search`, which copies
   the module's own query at run time. A ${...} segment matches the files that exist. */
const front = path.join(root, "custom_components/deepal_companion/frontend");
const walk = (dir) => fs.readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  return entry.isDirectory() ? walk(full) : entry.isFile() ? [full] : [];
});
const served = new Set(walk(front).filter((file) => !file.endsWith(".gz"))
  .map((file) => path.relative(front, file).split(path.sep).join("/")));
const reference = /["'`]((?:\.{1,2}\/|\/deepal_companion\/frontend\/|\$\{SCRIPT_BASE\})(?:[\w./${}-])*\.(?:js|css|json|png|jpe?g|webp|svg|woff2?))(\?[^"'`]*)?["'`]/g;
const escapePart = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isServed = (key) => key.includes("${")
  ? [...served].some((name) => new RegExp("^" + key.split(/\$\{[^}]*\}/).map(escapePart).join("[^/\\\\]+") + "$").test(name))
  : served.has(key);
const unversioned = [];
for (const file of walk(front).filter((entry) => /\.(js|css)$/.test(entry))) {
  const rel = path.relative(front, file).split(path.sep).join("/");
  const text = fs.readFileSync(file, "utf8");
  for (const found of text.matchAll(reference)) {
    const [whole, target, query = ""] = found;
    const key = target.startsWith("${SCRIPT_BASE}") ? target.slice("${SCRIPT_BASE}".length)
      : target.startsWith("/deepal_companion/frontend/") ? target.slice("/deepal_companion/frontend/".length)
      : path.posix.normalize(path.posix.join(path.posix.dirname(rel), target));
    if (!isServed(key)) continue;
    if (query.includes("rev=")) {
      if (!query.includes("rev=" + revision)) unversioned.push(`${rel}: ${whole} (not revision ${revision})`);
      continue;
    }
    const before = text.slice(Math.max(0, found.index - 200), found.index);
    const after = text.slice(found.index + whole.length, found.index + whole.length + 200);
    if (/\bassetUrl\([^)]*$/.test(before) || after.includes("new URL(import.meta.url).search")) continue;
    unversioned.push(`${rel}: ${whole}`);
  }
}
assert.deepStrictEqual(unversioned, [], "every served frontend asset carries the revision query:\n" + unversioned.join("\n"));

/* Dynamic builders: a car layer URL is built from a folder base, so the query cannot sit in the base. Every one of
   them goes through layerAsset() instead. A user photo never starts with SCRIPT_BASE, so it is never changed. */
const layerLine = card.match(/^const layerAsset = .*;$/m);
assert.ok(layerLine, "the built card defines layerAsset");
const layerAsset = new Function("assetUrl", "SCRIPT_BASE", "return (" +
  layerLine[0].replace(/^const layerAsset = /, "").replace(/;$/, "") + ");")(assetUrl, "/deepal_companion/frontend/");
const layerUrl = `/deepal_companion/frontend/images/iso/black/base.webp?v=${version}&rev=${revision}`;
assert.strictEqual(layerAsset("/deepal_companion/frontend/images/iso/black/base.webp"), layerUrl, "a car layer gets the version and revision");
assert.strictEqual(layerAsset("/deepal_companion/frontend/images/iso/black/base.webp?r=2"), layerUrl, "an old cache buster is replaced");
assert.strictEqual(layerAsset("https://example.com/car.jpg"), "https://example.com/car.jpg", "a user photo keeps its own address");
assert.strictEqual(layerAsset("/local/my_car/hero.jpg"), "/local/my_car/hero.jpg", "a user folder outside the card is never changed");
/* Markup that puts a layer file into the page, not the plain folder base that a builder receives and versions later. */
const putsAFile = /src="|data-src="|url\(|data-mn="|data-mt="/;
const layerBuilders = card.split("\n").filter((line) => /\.webp/.test(line) && putsAFile.test(line))
  .filter((line) => !/layerAsset\(|assetUrl\(/.test(line));
assert.deepStrictEqual(layerBuilders, [], "every car-layer URL that reaches the page adds the query through layerAsset() or assetUrl():\n" + layerBuilders.join("\n"));
/* Python side: the loader, the two panels and the Lovelace resource come from the same cached static path, so their
   URLs must carry the revision too. A version-only URL kept an old loader (and with it an old card) after a revision
   change inside one version. */
const setup = fs.readFileSync(path.join(root, "custom_components/deepal_companion/__init__.py"), "utf8");
assert.ok(new RegExp('^FRONTEND_QUERY\\s*=\\s*f"\\?v=\\{VERSION\\}&rev=\\{FRONTEND_REVISION\\}"', "m").test(constPy), "const.py builds the one query from VERSION and FRONTEND_REVISION");
/* Every URL of a bundled file that Python registers (loader, both panels, Lovelace resources) ends in FRONTEND_QUERY. */
const setupUrls = [...setup.matchAll(/FRONTEND_URL\s*\+\s*"(\/[^"]+)"(\s*\+\s*FRONTEND_QUERY)?/g)];
assert.ok(setupUrls.length >= 3, "the integration registers the loader and two panels");
const bare = setupUrls.filter(m => !m[2]).map(m => m[1]);
assert.deepStrictEqual(bare, [], "every Python-registered frontend URL carries the version and revision query:\n" + bare.join("\n"));
assert.ok(!/FRONTEND_VERSION/.test(setup + constPy), "the old double-revision constant is gone");
/* The Lovelace resource update writes the same query for Companion's own loader and card. */
assert.ok(/path \+ FRONTEND_QUERY/.test(setup) && /base \+ "loader\.js" \+ FRONTEND_QUERY/.test(setup), "the Lovelace resource update uses FRONTEND_QUERY");
console.log(`PASS: bundled artwork carries ?v=${version}&rev=${revision}; ${url}`);
console.log(`PASS: every served frontend asset URL carries the revision query (${served.size} files); ${unversioned.length} without it`);

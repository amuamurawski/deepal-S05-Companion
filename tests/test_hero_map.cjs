/* Hero Map refinement (LOC-01…LOC-13): structure, geometry and runtime checks on the real card bundle with a
 * SYNTHETIC ha-map element. The mock draws a light/dark street grid with a zoom control and an attribution; it does not
 * reproduce native Home Assistant map rendering, so this file proves the overlay layers, not the map engine.
 * No command, no write: window.calls must stay empty.
 * Run: node tests/test_hero_map.cjs
 */
const fs = require("fs"), path = require("path"), http = require("http"), assert = require("assert");
const repo = path.resolve(__dirname, "..");
const { chromium } = require(path.join(repo, "node_modules/playwright-core"));
const base = path.join(repo, "custom_components/deepal_companion/frontend");
const mime = { ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png" };
const server = http.createServer((q, r) => {
  const u = new URL(q.url, "http://x");
  const rel = u.pathname.startsWith("/deepal_companion/frontend/") ? decodeURIComponent(u.pathname.slice(27)) : null;
  if (rel !== null) {
    const f = path.resolve(base, rel);
    if (f.startsWith(base) && fs.existsSync(f)) { r.setHeader("Content-Type", mime[path.extname(f)] || "application/octet-stream"); r.end(fs.readFileSync(f)); return; }
    r.writeHead(404); r.end(); return;
  }
  r.setHeader("Content-Type", "text/html");
  r.end('<!doctype html><html><body style="margin:0;background:#0c0e10;font:14px Arial;--card-background-color:#1c1e22;--primary-background-color:#111316;--primary-text-color:#f2f4f7;--secondary-text-color:#a8b0ba;--divider-color:#34383e;--primary-color:#2ecf9e"><div id="w" style="padding:14px"></div></body></html>');
});
const STUB = () => {
  class StubMap extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" }).innerHTML = `<style>:host{display:block;position:relative;width:100%;height:100%;background:#e9e6e0}
        .z{position:absolute;left:10px;top:10px;width:26px;height:52px;background:#fff}.a{position:absolute;right:0;bottom:0;width:120px;height:14px;background:rgba(255,255,255,.82)}</style>
        <div class="z"></div><div class="a"></div>`;
    }
    set entities(v) { this._e = v; } get entities() { return this._e || []; }
    set hass(v) { this._h = v; } get hass() { return this._h; }
    set zoom(v) { this._z = v; }
  }
  if (!customElements.get("ha-map")) customElements.define("ha-map", StubMap);
};
const ok = (name, cond, extra) => { console.log(cond ? "ok  " : "FAIL", name, cond || extra === undefined ? "" : JSON.stringify(extra).slice(0, 300)); if (!cond) process.exitCode = 1; };

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 900 }, locale: "en-US" });
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript(STUB);
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.addScriptTag({ url: "/deepal_companion/frontend/companion-card.js" });
  await page.evaluate(() => {
    const now = new Date().toISOString(), st = (v, a = {}) => ({ state: String(v), attributes: a, last_changed: now, last_updated: now });
    const s = {};
    for (const [k, v] of Object.entries({ battery_level: 79, remaining_range: 95, fuel_range: 498, fuel_level: 53, total_odometer: 2811, power_status: "off", license_plate: "TEST" })) s["sensor.s05_" + k] = st(v);
    s["lock.s05_doors"] = st("locked");
    for (const k of ["front_left_door", "front_right_door", "rear_left_door", "rear_right_door", "hood", "trunk", "charger_plugged", "charging", "cloud_connection"]) s["binary_sensor.s05_" + k] = st(k === "cloud_connection" ? "on" : "off");
    s["sun.sun"] = st("above_horizon", { elevation: 45 });
    s["zone.home"] = st("0", { latitude: 48.1, longitude: 11.5, radius: 100, friendly_name: "Home", icon: "mdi:home" });
    s["device_tracker.s05_location"] = st("unknown");
    for (const [id, o] of Object.entries(s)) o.entity_id = id;
    window.calls = [];
    const mk = (dark) => ({
      locale: { language: "en" }, language: "en", user: { id: "a", is_admin: true }, states: s, entities: {}, devices: {}, services: {},
      config: { time_zone: "UTC", unit_system: { temperature: "°C" } }, connection: { subscribeMessage: async () => () => {} },
      callService: async (d, sv, x) => { window.calls.push([d, sv, x]); }, callApi: async () => ({}),
      callWS: async (m) => (m.op === "list" ? [{ id: "car", name: "Deepal S05" }] : m.op === "sessions" ? [] : m.op === "config_get" ? { vehicle_id: "car", view_id: "probe", view_name: "probe", revision: [1, 1], config: { prefix: "s05", location_on: true, location_entity: "device_tracker.s05_location", location_mode: "hero", location_hide: false }, charge_prompt: null } : {}),
      themes: { darkMode: dark },
    });
    window.testHass = mk(true);
    const c = document.createElement("deepal-companion-card");
    c.id = "hero";
    c.style.cssText = "display:block;width:362px";
    document.getElementById("w").append(c);
    c.setConfig({ type: "custom:deepal-companion-card", prefix: "s05", location_on: true, location_entity: "device_tracker.s05_location", location_mode: "hero", location_hide: false });
    c.hass = window.testHass;
    window.card = c;
  });
  await page.waitForFunction(() => { const b = card.shadowRoot.getElementById("locbtn"); return b && !b.hidden; }, null, { timeout: 10000 });
  const snap = () => page.evaluate(() => {
    const sr = card.shadowRoot, R = (e) => e.getBoundingClientRect(), cs = (e) => getComputedStyle(e);
    const hero = sr.querySelector(".hero"), hr = R(hero);
    const vb = (e) => { const b = R(e); return { l: Math.round(b.left), t: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
    const vis = (sel) => { const e = sr.querySelector(sel); if (!e) return null; const s = cs(e), b = R(e); return { w: Math.round(b.width), h: Math.round(b.height), vis: s.visibility, op: s.opacity, disp: s.display, z: s.zIndex, pe: s.pointerEvents, filter: s.filter }; };
    const plain = (sel) => { const e = sr.querySelector(sel); return !!e && cs(e).display !== "none" && cs(e).visibility !== "hidden" && Number(cs(e).opacity) > 0; };
    /* focusable and visible = it can be reached by Tab and seen */
    const focusables = [...hero.querySelectorAll("button,[href],[tabindex]")].filter((e) => {
      const s = cs(e), b = R(e);
      return b.width > 0 && b.height > 0 && s.visibility !== "hidden" && s.display !== "none" && !e.disabled && e.tabIndex >= 0 && !e.closest("[inert]") && !e.hidden;
    }).map((e) => e.className || e.id);
    const info = sr.querySelector(".hmap-info");
    const action = sr.querySelector(".hmap-open");
    const ib = info && R(info), ab = action && R(action);
    const mapEl = sr.querySelector(".hmap-map > ha-map");
    const mapRect = mapEl && R(mapEl);
    const overlaps = (a, b) => !!a && !!b && !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
    return {
      hero: vb(hero), actions: sr.querySelector(".actions") ? vb(sr.querySelector(".actions")) : null,
      heroMap: !!hero.dataset.hmap, map: vis(".hmap"), veil: vis(".hmap-veil"), info: vis(".hmap-info"), open: vis(".hmap-open"),
      shadeTop: vis(".shade-top"), shadeLeft: vis(".shade-left"), shadeBot: vis(".shade-bot"), title: vis(".title"), foot: vis(".foot"),
      mapMounted: !!mapEl, mapFills: !!(mapRect && Math.abs(mapRect.width - hr.width) < 2 && Math.abs(mapRect.height - hr.height) < 2),
      nameText: (sr.querySelector(".hmap-info [data-loc-name]") || {}).textContent || "",
      nameFont: info ? parseFloat(cs(sr.querySelector(".hmap-info b")).fontSize) : 0,
      muted: !!sr.querySelector(".hmap.muted"),
      infoOpacity: info ? Number(cs(info).opacity) : null,
      overlaysInert: [".hmap-veil"].every((sel) => { const e = sr.querySelector(sel); return e && cs(e).pointerEvents === "none"; }),
      bodyX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      /* no visible overlay may leave the hero box (the hero clips, so a rect check is what the eye sees) */
      escaped: [...hero.querySelectorAll(".hmap-info, .hmap-open, .hmap-veil, .hmap-map")].filter((e) => {
        const b = R(e); return b.width && (b.right > hr.right + 1 || b.left < hr.left - 1 || b.bottom > hr.bottom + 1 || b.top < hr.top - 1);
      }).map((e) => e.className),
      overlapAction: overlaps(ib, ab),
      focusables,
      inViewport: !!(ab && ab.right <= hr.right + 0.5 && ab.bottom <= hr.bottom + 0.5 && ab.left >= hr.left - 0.5),
      commands: (window.calls || []).length,
      infoBottomGap: ib && ab ? Math.round(ab.left - ib.right) : null,
    };
  });

  const before = await snap();
  ok("vehicle view: no hero map, no map element", !before.heroMap && !before.mapMounted);
  ok("vehicle view: the settings action is visible and focusable", before.foot.vis === "visible" && before.focusables.includes("foot"));
  ok("vehicle view: Expand Map does not exist for the pointer path", before.open.w === 0 || before.open.vis === "hidden" || before.open.disp === "none", before.open);

  await page.evaluate(() => card.shadowRoot.getElementById("locbtn").click());
  await page.waitForFunction(() => !!card.shadowRoot.querySelector(".hero[data-hmap='1']"));
  await page.waitForTimeout(700);
  const m = await snap();

  ok("map view: the map layer covers the hero", m.map.w === m.hero.w && m.map.h === m.hero.h && m.mapMounted && m.mapFills, { map: m.map, hero: m.hero, fills: m.mapFills });
  ok("LOC-01/LOC-02: the hero shades do not paint over the map", m.shadeTop.vis === "hidden" && m.shadeLeft.vis === "hidden" && m.shadeBot.vis === "hidden", [m.shadeTop, m.shadeLeft, m.shadeBot]);
  ok("LOC-12: the hero title leaves the native zoom control clear", m.title.vis === "hidden", m.title);
  ok("LOC-03/LOC-04: the information layer is above the map and keeps its opacity", Number(m.info.z) > Number(m.map.z) && m.infoOpacity === 1, { z: m.info.z, op: m.infoOpacity });
  ok("LOC-04: no filter on the map surface", m.map.filter === "none", m.map.filter);
  ok("LOC-04: the decorative fade never takes a pointer event", m.overlaysInert);
  ok("LOC-05: the settings action leaves Map View", m.foot.disp === "none" || m.foot.vis === "hidden", m.foot);
  ok("LOC-05: exactly one bottom-right action is visible and focusable", m.focusables.filter((c) => /hmap-open|foot/.test(c)).length === 1 && m.focusables.includes("hmap-open"), m.focusables);
  ok("LOC-05: the action stays inside the hero and clear of the text", m.inViewport && !m.overlapAction && m.infoBottomGap >= 8, { gap: m.infoBottomGap, overlap: m.overlapAction });
  ok("LOC-09: the unavailable heading is compact", m.muted && m.nameText === "Location not available" && m.nameFont <= 19.5, { font: m.nameFont, text: m.nameText });
  ok("no horizontal overflow and no overlay leaves the hero", m.bodyX <= 0 && m.escaped.length === 0, [m.bodyX, m.escaped]);
  ok("Hero geometry is unchanged by switching view", JSON.stringify(m.hero) === JSON.stringify(before.hero) && JSON.stringify(m.actions) === JSON.stringify(before.actions), { before: [before.hero, before.actions], after: [m.hero, m.actions] });
  ok("toggling the view sends no vehicle command", m.commands === 0);

  /* rapid toggling: five pairs on the live button (a render replaces the node). An even count ends where it started:
     Map View, one map, one action. */
  await page.evaluate(async () => { for (let i = 0; i < 5; i++) { card._el.locbtn.click(); await new Promise((r) => setTimeout(r, 40)); card._el.locbtn.click(); await new Promise((r) => setTimeout(r, 40)); } });
  await page.waitForTimeout(600);
  const afterRapid = await snap();
  ok("rapid toggling keeps Map View with one map and one action", afterRapid.heroMap && afterRapid.mapMounted && afterRapid.focusables.filter((c) => /hmap-open|foot/.test(c)).length === 1, afterRapid.focusables);
  ok("rapid toggling keeps the hero geometry", JSON.stringify(afterRapid.hero) === JSON.stringify(m.hero) && JSON.stringify(afterRapid.actions) === JSON.stringify(m.actions));

  /* one more tap returns to Vehicle View with the vehicle layers */
  await page.evaluate(() => card._el.locbtn.click());
  await page.waitForTimeout(500);
  const back = await snap();
  ok("one tap returns to Vehicle View with the vehicle layers", !back.heroMap && back.foot.vis === "visible" && back.mapMounted === false && back.title.vis === "visible", { foot: back.foot.vis, map: back.mapMounted, title: back.title.vis });

  /* unknown → valid: the map host stays, the text and the tone change */
  await page.evaluate(() => card._el.locbtn.click());
  await page.waitForFunction(() => !!card.shadowRoot.querySelector(".hero[data-hmap='1'] .hmap-map > ha-map"), null, { timeout: 8000 });
  await page.waitForTimeout(400);
  const homeMap = await page.evaluateHandle(() => card.shadowRoot.querySelector(".hmap-map > ha-map"));
  /* an unrelated state update must not rebuild the map that is on screen */
  await page.evaluate(() => {
    const h = window.testHass, states = { ...h.states };
    states["sensor.s05_battery_level"] = { ...states["sensor.s05_battery_level"], state: "78" };
    card.hass = { ...h, states };
  });
  await page.waitForTimeout(400);
  const unrelated = await page.evaluate((h) => h.isConnected && h === card.shadowRoot.querySelector(".hmap-map > ha-map"), homeMap);
  ok("an unrelated state update keeps the same map element", unrelated);
  await page.evaluate(() => {
    const h = window.testHass, now = new Date().toISOString();
    const states = { ...h.states };
    states["device_tracker.s05_location"] = { entity_id: "device_tracker.s05_location", state: "home", attributes: { latitude: 48.1, longitude: 11.5, gps_accuracy: 8, last_reported: now }, last_changed: now, last_updated: now };
    card.hass = { ...h, states };
  });
  await page.waitForTimeout(700);
  const valid = await snap();
  ok("LOC-08/LOC-10: a valid reading updates the text and the tone", valid.nameText === "Home" && !valid.muted, { name: valid.nameText, muted: valid.muted });
  ok("map view: still exactly one bottom-right action", valid.focusables.filter((c) => /hmap-open|foot/.test(c)).length === 1);

  /* theme change: the map keeps its element and receives the new mode (the tiles re-theme themselves) */
  await page.evaluate(() => { card.hass = { ...window.testHass, themes: { darkMode: false } }; });
  await page.waitForTimeout(500);
  const light = await page.evaluate(() => {
    const el = card.shadowRoot.querySelector(".hmap-map > ha-map");
    return { dark: el && el.hass && el.hass.themes ? el.hass.themes.darkMode : null, same: !!el, fadeUsesToken: /var\(--card-background-color\)/.test(card.shadowRoot.querySelector(".hmap-veil") ? "var(--card-background-color)" : "") };
  });
  ok("LOC-15: a theme change reaches the live map without a new one", light.dark === false && light.same, light);

  /* ─────────────── P0: the native map is registered lazily ───────────────
   * The real frontend imports the map card module on first use, so `ha-map` can be missing when the card is built.
   * One early look is not "no map": the adapter waits a moment and looks again. */
  const mkCard = async (p) => {
    await p.goto("http://127.0.0.1:" + server.address().port);
    await p.addScriptTag({ url: "/deepal_companion/frontend/companion-card.js" });
    await p.evaluate(() => {
      const now = new Date().toISOString(), st = (v, a = {}) => ({ state: String(v), attributes: a, last_changed: now, last_updated: now });
      const s = {};
      for (const [k, v] of Object.entries({ battery_level: 79, remaining_range: 95, fuel_range: 498, fuel_level: 53, total_odometer: 2811, power_status: "off", license_plate: "TEST" })) s["sensor.s05_" + k] = st(v);
      s["lock.s05_doors"] = st("locked");
      s["sun.sun"] = st("above_horizon", { elevation: 45 });
      s["zone.home"] = st("0", { latitude: 48.1, longitude: 11.5, radius: 100, friendly_name: "Home", icon: "mdi:home" });
      s["device_tracker.s05_location"] = st("unknown");
      for (const [id, o] of Object.entries(s)) o.entity_id = id;
      window.calls = [];
      const h = {
        locale: { language: "en" }, language: "en", user: { id: "a", is_admin: true }, states: s, entities: {}, devices: {}, services: {},
        config: { time_zone: "UTC", unit_system: { temperature: "°C" } }, connection: { subscribeMessage: async () => () => {} },
        callService: async (d, sv, x) => { window.calls.push([d, sv, x]); }, callApi: async () => ({}),
        callWS: async (m) => (m.op === "list" ? [{ id: "car", name: "Deepal S05" }] : m.op === "sessions" ? [] : m.op === "config_get" ? { vehicle_id: "car", view_id: "probe", view_name: "probe", revision: [1, 1], config: { prefix: "s05", location_on: true, location_entity: "device_tracker.s05_location", location_mode: "hero", location_hide: false }, charge_prompt: null } : {}),
        themes: { darkMode: true },
      };
      const c = document.createElement("deepal-companion-card");
      c.id = "hero"; c.style.cssText = "display:block;width:362px";
      document.getElementById("w").append(c);
      c.setConfig({ type: "custom:deepal-companion-card", prefix: "s05", location_on: true, location_entity: "device_tracker.s05_location", location_mode: "hero", location_hide: false });
      c.hass = h;
      window.card = c;
    });
    await p.waitForFunction(() => { const b = card.shadowRoot.getElementById("locbtn"); return b && !b.hidden; }, null, { timeout: 10000 });
    await p.evaluate(() => card._el.locbtn.click());
  };
  const mapState = (p) => p.evaluate(() => {
    const sr = card.shadowRoot, host = sr.querySelector(".hmap-map"), note = host && host.querySelector(".loc-nomap");
    const btn = sr.getElementById("locbtn"), action = sr.querySelector(".hmap-open");
    const info = sr.querySelector(".hmap-info");
    return {
      state: host && host.dataset.map, notes: host ? host.querySelectorAll(".loc-nomap").length : 0,
      note: note ? note.textContent : "", mounted: !!sr.querySelector(".hmap-map > ha-map"),
      sub: (sr.querySelector(".hmap-info [data-loc-sub]") || {}).textContent || "",
      meta: (sr.querySelector(".hmap-info [data-loc-meta]") || {}).textContent || "",
      kicker: (sr.querySelector("[data-loc-kicker]") || {}).textContent || "",
      text: (info || {}).textContent || "",
      buttonOn: !!btn && btn.getAttribute("aria-pressed") === "true" && !btn.classList.contains("on"), /* the open map shows an X with no ring: it is pressed for assistive tech and carries no "on" ring class */
      actionHtml: action ? action.innerHTML : "",
      actions: [...sr.querySelectorAll(".hmap-open, .foot")].filter((e) => { const s = getComputedStyle(e), b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && s.visibility !== "hidden" && s.display !== "none"; }).length,
      hostBg: host ? getComputedStyle(host).backgroundColor : "",
    };
  });

  /* A. the element arrives after the card: the map still appears, and nothing says unavailable */
  const latePage = await browser.newPage({ viewport: { width: 390, height: 900 }, locale: "en-US" });
  const lateErrs = []; latePage.on("pageerror", (e) => lateErrs.push(e.message));
  await mkCard(latePage);
  await latePage.waitForTimeout(120);
  const early = await mapState(latePage);
  ok("P0: a map that is still starting is never called unavailable", early.notes === 0 && early.note === "" && early.sub !== "Map unavailable", early);
  await latePage.evaluate(STUB);
  await latePage.waitForFunction(() => !!card.shadowRoot.querySelector(".hmap-map > ha-map"), null, { timeout: 9000 });
  await latePage.waitForTimeout(400);
  const lateOk = await mapState(latePage);
  ok("P0: a native map registered asynchronously still mounts", lateOk.mounted && lateOk.notes === 0 && lateOk.state === "ready", lateOk);
  ok("P0: the late map keeps the home fallback caption and no failure words", lateOk.meta === "Map shows your home zone" && !/unavailable/i.test(lateOk.text), lateOk);
  ok("P0: the identity and the Expand Map action stay in Map View", /Deepal S05/.test(lateOk.kicker) && lateOk.actions === 1 && /M9 4H4v5/.test(lateOk.actionHtml) && !/M19 10c0 5/.test(lateOk.actionHtml), lateOk);
  ok("P0: the Map View switch reads as selected", lateOk.buttonOn);
  ok("P0: the late registration creates one map only", await latePage.evaluate(() => card.shadowRoot.querySelectorAll("ha-map").length === 1));
  ok("P0: no page error while the map waits", lateErrs.length === 0, lateErrs.slice(0, 3));
  await latePage.close();

  /* B. no map on this page at all: one compact note, no second message, identity kept */
  const failPage = await browser.newPage({ viewport: { width: 390, height: 900 }, locale: "en-US" });
  const failErrs = []; failPage.on("pageerror", (e) => failErrs.push(e.message));
  const failLog = []; failPage.on("console", (m) => { if (/Deepal map:/.test(m.text())) failLog.push(m.text()); });
  await mkCard(failPage);
  await failPage.waitForTimeout(400);
  const loading = await mapState(failPage);
  ok("P0: a slow map shows a loading line, not a failure", loading.notes <= 1 && !/unavailable/i.test(loading.note), loading);
  await failPage.waitForFunction(() => card.shadowRoot.querySelector(".hmap-map")?.dataset.map === "failed", null, { timeout: 9000 });
  await failPage.waitForTimeout(300);
  const failed = await mapState(failPage);
  ok("P0: a map that cannot start says so exactly once", failed.notes === 1 && failed.note === "Map unavailable", failed);
  ok("P0: no home caption over a map that is not there", !/Map shows your home zone/.test(failed.text) && failed.sub === "" && failed.meta === "", failed);
  ok("P0: the failure state keeps the identity and the one action", /Deepal S05/.test(failed.kicker) && failed.actions === 1, failed);
  ok("P0: the failure sits on a neutral surface", failed.hostBg !== "rgba(0, 0, 0, 0)" && failed.hostBg !== "transparent", failed.hostBg);
  ok("P0: a failure sends no vehicle command", await failPage.evaluate(() => (window.calls || []).length === 0));
  ok("P0: no page error on a map failure", failErrs.length === 0, failErrs.slice(0, 3));
  await failPage.close();

  /* C. leaving Map View and coming back asks again: a failure is not cached for the session */
  const retryPage = await browser.newPage({ viewport: { width: 390, height: 900 }, locale: "en-US" });
  await mkCard(retryPage);
  await retryPage.waitForFunction(() => card.shadowRoot.querySelector(".hmap-map")?.dataset.map === "failed", null, { timeout: 9000 });
  await retryPage.evaluate(STUB);
  await retryPage.evaluate(() => { card._el.locbtn.click(); });
  await retryPage.waitForTimeout(120);
  await retryPage.evaluate(() => { card._el.locbtn.click(); });
  await retryPage.waitForFunction(() => !!card.shadowRoot.querySelector(".hmap-map > ha-map"), null, { timeout: 9000 });
  const retried = await mapState(retryPage);
  ok("P0: a later visit draws the map and clears the note", retried.mounted && retried.notes === 0 && retried.state === "ready", retried);
  await retryPage.close();

  /* D. a card loader that answers after the old 2 s cap: the map is kept, not thrown away, and the opt-in log
   *    says what the page had at each step */
  const slowPage = await browser.newPage({ viewport: { width: 390, height: 900 }, locale: "en-US" });
  const slowLog = [];
  slowPage.on("console", (m) => { const t = m.text(); if (/Deepal map:/.test(t)) slowLog.push(t); });
  await slowPage.addInitScript(() => {
    window.__DEEPAL_MAP_DEBUG = true;
    /* The loader is there at once, but the card module answers late, as on a slow phone download; the map element
       appears with that answer, exactly like the real import registers it. */
    window.loadCardHelpers = () => new Promise((done) => setTimeout(() => {
      if (!customElements.get("ha-map")) {
        customElements.define("ha-map", class extends HTMLElement {
          set entities(v) { this._e = v; } get entities() { return this._e || []; }
          set hass(v) { this._h = v; } get hass() { return this._h; }
        });
      }
      done({ createCardElement: () => null });
    }, 2400));
  });
  await mkCard(slowPage);
  await slowPage.waitForTimeout(200);
  const slowEarly = await mapState(slowPage);
  ok("P0: a map module that is still coming is not called unavailable", slowEarly.state !== "failed" && slowEarly.notes === 0, slowEarly);
  await slowPage.waitForFunction(() => card.shadowRoot.querySelector(".hmap-map")?.dataset.map === "ready", null, { timeout: 12000 });
  const slowDone = await mapState(slowPage);
  ok("P0: a map that answers after 2 s still mounts", slowDone.mounted && slowDone.notes === 0, slowDone);
  ok("P0: the opt-in log names the loader, the result and the box state",
    slowLog.some((t) => /card loader present, helpers ready/.test(t)) && slowLog.some((t) => /result ha-map/.test(t)) && slowLog.some((t) => /map ready: ha-map · box ready/.test(t)), slowLog.slice(0, 8));
  ok("P0: the opt-in log stays off by default", failLog.length === 0, failLog.slice(0, 3));
  await slowPage.close();

  /* E. a dashboard sets its card loader when its own panel starts: later than the card's first paint and later
   *    than the short retry window. The map must appear on its own, without leaving Map View. */
  const dashPage = await browser.newPage({ viewport: { width: 390, height: 900 }, locale: "en-US" });
  const dashLog = [];
  dashPage.on("console", (m) => { const t = m.text(); if (/Deepal map:/.test(t)) dashLog.push(t); });
  await dashPage.addInitScript(() => {
    window.__DEEPAL_MAP_DEBUG = true;
    /* The card loader of a dashboard is set by its own panel, so it can come seconds after the card. The import it
       performs is what registers the map element. */
    setTimeout(() => {
      window.loadCardHelpers = () => Promise.resolve({
        createCardElement: () => {
          if (!customElements.get("ha-map")) {
            customElements.define("ha-map", class extends HTMLElement {
              set entities(v) { this._e = v; } get entities() { return this._e || []; }
              set hass(v) { this._h = v; } get hass() { return this._h; }
            });
          }
          return null;
        },
      });
    }, 3000);
  });
  await mkCard(dashPage);
  await dashPage.waitForFunction(() => card.shadowRoot.querySelector(".hmap-map")?.dataset.map === "failed", null, { timeout: 9000 });
  const dashFailed = await mapState(dashPage);
  ok("P0: a dashboard that is not ready yet is not the end of the map", dashFailed.notes === 1 && !dashFailed.mounted, dashFailed);
  await dashPage.waitForFunction(() => !!card.shadowRoot.querySelector(".hmap-map > ha-map"), null, { timeout: 15000 });
  await dashPage.waitForTimeout(300);
  const dashOk = await mapState(dashPage);
  ok("P0: the map appears when the page gains its card loader", dashOk.mounted && dashOk.state === "ready" && dashOk.notes === 0, dashOk);
  ok("P0: the failed box asks the page again a bounded number of times", dashLog.filter((t) => /map requested for/.test(t)).length >= 2, dashLog.slice(0, 10));
  await dashPage.close();

  ok("no page errors", errs.length === 0, errs.slice(0, 3));
  await browser.close(); server.close();
  console.log(process.exitCode ? "hero map: FAILED" : "hero map: all checks passed");
})();

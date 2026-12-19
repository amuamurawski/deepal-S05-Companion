/* Shared preconditioning controls: cabin temperature (stepper and cool-to-warm slider), duration and the car's seat and
 * steering-wheel buttons. One look and one live behaviour for the manual Start panel (companion-precondition.js, quick
 * mode), the Control Center schedule editor and the Comfort defaults editor. Each caller keeps its own state, its own
 * data attributes and its own save or command path: these helpers only draw the controls and update them in place.
 *
 * A slider is never redrawn while it is being dragged: liveClimate() changes the text, track, thumb colour and presets of
 * the same <input> on every "input" event, so one gesture can travel the whole range. The caller commits on "change". */
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const TEMP_MIN = 18, TEMP_MAX = 32, TEMP_STEP = 0.5;
/* the manual panel's established scale, now used everywhere: cool up to 19 °C, comfortable up to 22.5 °C, warm above */
export const toneOf = t => Number(t) <= 19 ? "cool" : Number(t) <= 22.5 ? "neutral" : "warm";
const WORD = { cool: "Cool", neutral: "Comfortable", warm: "Warm" };
const pct = (v, min, max) => ((Math.min(max, Math.max(min, Number(v))) - min) / Math.max(1e-9, max - min) * 100).toFixed(1) + "%";

/* o: { t, n(value, digits), icon(name) -> html, temperature, duration, maxDuration, durationTitle,
        tempAttr, durAttr: the attribute string that names each range for the caller,
        stepAttr(field, delta) -> attribute string for the plus/minus buttons (omit for no stepper),
        presets: { temperature: [[value, label]], duration: [[value, label]] }, presetAttr(field, value) -> attribute string,
        comfort: html from comfortControls(), disabled, tag: optional html after the duration title } */
export function climateControls(o) {
  const t = o.t || (s => s), n = o.n || ((v, d) => Number(v).toFixed(d)), icon = o.icon || (() => "");
  const temp = Number(o.temperature), dur = Number(o.duration), max = Math.max(1, Number(o.maxDuration) || 15), tone = toneOf(temp);
  const dis = o.disabled ? " disabled" : "", ico = name => '<span class="se-ico">' + icon(name) + '</span>';
  const presets = (field, items, value) => items?.length ? '<div class="pcc-presets" role="group">' + items.map(([v, label]) => '<button type="button" ' + o.presetAttr(field, v) + ' data-pcc-preset="' + field + '" data-v="' + v + '" aria-pressed="' + String(Math.abs(Number(v) - value) < 0.05) + '"' + dis + '>' + esc(label) + '</button>').join("") + '</div>' : "";
  const step = (delta, label, name) => o.stepAttr ? '<button type="button" class="se-pm" ' + o.stepAttr("temperature", delta) + ' aria-label="' + esc(t(label)) + '"' + dis + '>' + icon(name) + '</button>' : "";
  return '<div class="pcc">'
    + (o.hideTemperature ? "" : '<div class="se-card se-temp" data-tone="' + tone + '">' + ico("mdi:thermometer") + '<strong>' + esc(t(o.temperatureTitle || "Cabin temperature")) + '</strong>'
    + '<div class="se-step">' + step(-TEMP_STEP, "Cooler", "mdi:minus") + '<b data-pcc-val="temperature">' + esc(n(temp, 1)) + ' °C</b>' + step(TEMP_STEP, "Warmer", "mdi:plus") + '</div>'
    + '<input class="rng se-trng" type="range" min="' + TEMP_MIN + '" max="' + TEMP_MAX + '" step="' + TEMP_STEP + '" ' + o.tempAttr + ' data-pcc="temperature" value="' + esc(String(temp)) + '" style="--p:' + pct(temp, TEMP_MIN, TEMP_MAX) + '" aria-label="' + esc(t("Cabin temperature")) + '" aria-valuetext="' + esc(n(temp, 1) + " °C") + '"' + dis + '>'
    + '<p class="se-tword" data-pcc-word>' + esc(t(WORD[tone])) + '</p>' + presets("temperature", o.presets?.temperature, temp) + '</div>')
    + (o.temperatureOnly ? "" : '<div class="se-card se-dur">' + ico("mdi:timer-outline") + '<strong>' + esc(t(o.durationTitle || "Duration")) + (o.tag || "") + '</strong>'
    + '<input class="rng se-drng" type="range" min="1" max="' + max + '" step="1" ' + o.durAttr + ' data-pcc="duration" value="' + esc(String(dur)) + '" style="--p:' + pct(dur, 1, max) + '" aria-label="' + esc(t(o.durationTitle || "Duration")) + '" aria-valuetext="' + esc(t("{0} min").replace("{0}", n(dur, 0))) + '"' + dis + '>'
    + '<b class="se-pill" data-pcc-val="duration">' + esc(t("{0} min").replace("{0}", n(dur, 0))) + '</b>' + presets("duration", o.presets?.duration, dur) + '</div>'
    + (o.comfort ? '<div class="se-card se-cmf">' + ico("mdi:car-seat") + '<strong>' + esc(t("Comfort functions")) + (o.comfortNote ? ' <small>' + esc(o.comfortNote) + '</small>' : '') + '</strong>' + o.comfort + '</div>' : "")) 
    + '</div>';
}

/* The value shown while a slider moves, on the same element: number, track fill, tone, word and preset state. */
export function liveClimate(input, { t = s => s, n = (v, d) => Number(v).toFixed(d) } = {}) {
  const kind = input?.dataset?.pcc; if (!kind) return;
  const card = input.closest(".se-card"), v = Number(input.value), min = Number(input.min), max = Number(input.max);
  input.style.setProperty("--p", pct(v, min, max));
  const text = kind === "temperature" ? n(v, 1) + " °C" : t("{0} min").replace("{0}", n(v, 0));
  input.setAttribute("aria-valuetext", text);
  const out = card?.querySelector('[data-pcc-val="' + kind + '"]'); if (out && out.textContent !== text) out.textContent = text;
  if (kind === "temperature" && card) {
    const tone = toneOf(v); if (card.dataset.tone !== tone) card.dataset.tone = tone;
    const word = card.querySelector("[data-pcc-word]"); if (word) word.textContent = t(WORD[tone]);
  }
  card?.querySelectorAll('[data-pcc-preset="' + kind + '"]').forEach(b => { const on = String(Math.abs(Number(b.dataset.v) - v) < 0.05); if (b.getAttribute("aria-pressed") !== on) b.setAttribute("aria-pressed", on); });
}

/* Seats and steering wheel: one tap steps a level (off, 1, 2, 3, off); heating warm, ventilation cool.
   o: { options (the car's comfort_options), comfort (the stored values: "heat2", "vent1", "on"), attr(key) -> attribute
        string, t, glyph(name) -> svg, disabled } */
export function comfortControls(o) {
  const options = o.options; if (!options) return "";
  const t = o.t || (s => s), c = o.comfort || {}, dis = o.disabled ? " disabled" : "";
  const has = key => options[key] && (options[key].heat || options[key].vent);
  if (!options.steering_wheel && !has("driver_seat") && !has("passenger_seat")) return "";
  const level = (area, kind, max) => { const cur = String(c[area] || ""); return cur.startsWith(kind) ? Math.min(Number(cur.slice(kind.length)) || 0, max) : 0; };
  const name = (area, kind, lv) => t(kind ? (area === "driver_seat" ? "Driver seat " : "Passenger seat ") + (kind === "heat" ? "heating" : "ventilation") : "Steering wheel heating") + (lv ? " · " + lv : "");
  const btn = (area, kind) => {
    const max = kind ? Number(options[area][kind]) || 3 : 0, lv = kind ? level(area, kind, max) : 0, on = kind ? lv > 0 : c[area] === "on";
    const dots = kind ? '<span class="cmf-lv">' + Array.from({ length: Math.min(3, max) }, (_, i) => '<i' + (i < lv ? ' class="f"' : '') + '></i>').join("") + '</span>' : "";
    return '<button type="button" class="cmf ' + (kind === "vent" ? "cool" : "hot") + '" ' + o.attr(area + (kind ? ":" + kind : "")) + ' aria-pressed="' + on + '" aria-label="' + esc(name(area, kind, lv)) + '" title="' + esc(name(area, kind, lv)) + '"' + dis + '>' + o.glyph(kind === "vent" ? "seatvent" : kind === "heat" ? "seatheat" : "steering") + dots + '</button>';
  };
  const group = (area, label) => has(area) ? '<div class="cmf-g"><span>' + esc(t(label)) + '</span><div>' + (options[area].heat ? btn(area, "heat") : "") + (options[area].vent ? btn(area, "vent") : "") + '</div></div>' : '<div></div>';
  return '<div class="cmf-row">' + group("driver_seat", "Driver") + (options.steering_wheel ? '<div class="cmf-g mid"><span>' + esc(t("Steering wheel")) + '</span><div>' + btn("steering_wheel", "") + '</div></div>' : '<div></div>') + group("passenger_seat", "Passenger") + '</div>';
}

/* ---- Intelligent Climate ------------------------------------------------------------------------------------------
 * An optional condition on a schedule: start only when the cabin needs it. The BACKEND decides (preconditioning.py,
 * decide_intelligent); decideIntelligent() below is the same rule for the live preview, and tests/intelligent_cases.json
 * is checked against both. Limits mirror the vehicle's climate entity (18-32 °C in 0.5 steps) and the backend ranges. */
export const INTEL = { target: [18, 32], threshold: [5, 40], step: 0.5 };
export const INTEL_DEFAULT = { enabled: false, strategy: "auto", target: 22, heat_below: 18, cool_above: 26 };
const num = v => typeof v === "number" && Number.isFinite(v);
/* status: "ok" | "unavailable" | "stale" (the backend's own verdict on the reading). */
export function decideIntelligent(cfg, cabin, status = "ok") {
  const { heat_below: heat, cool_above: cool, strategy } = cfg;
  if (status === "stale") return { activate: false, mode: null, reason: "temperature_stale" };
  if (status !== "ok" || !num(cabin)) return { activate: false, mode: null, reason: "temperature_unavailable" };
  if ((strategy === "auto" || strategy === "heat") && cabin < heat) return { activate: true, mode: "heat", reason: "heating_needed" };
  if ((strategy === "auto" || strategy === "cool") && cabin > cool) return { activate: true, mode: "cool", reason: "cooling_needed" };
  return { activate: false, mode: null, reason: { auto: "within_comfort_interval", heat: "heating_not_needed", cool: "cooling_not_needed" }[strategy] };
}
/* The starting values of a newly configured schedule: the Comfort Defaults temperature, kept inside the comfort interval. */
export function intelligentStart(defaultTemperature) {
  const t = Number(defaultTemperature), base = { ...INTEL_DEFAULT };
  if (Number.isFinite(t)) base.target = Math.min(base.cool_above, Math.max(base.heat_below, Math.round(Math.min(INTEL.target[1], Math.max(INTEL.target[0], t)) * 2) / 2));
  return base;
}
/* The same cross rules as the backend (an enabled configuration); returns the English message to translate, or "". */
export function intelligentProblem(cfg) {
  if (!cfg || !cfg.enabled) return "";
  const { heat_below: heat, cool_above: cool, target } = cfg;
  if (cfg.strategy === "auto") {
    if (heat >= cool) return "The heating threshold must be lower than the cooling threshold";
    if (target < heat || target > cool) return "The cabin target must lie between the heating and cooling thresholds";
  } else if (cfg.strategy === "heat" && target < heat) return "The cabin target must be at or above the heating threshold";
  else if (cfg.strategy === "cool" && target > cool) return "The cabin target must be at or below the cooling threshold";
  return "";
}
/* The limits the canonical validation (preconditioning.py, validate_intelligent) puts on one field given the others. The
   dragged field is clamped; no other temperature is ever changed to make a combination valid. */
export function intelligentLimits(cfg) {
  const [lo, hi] = INTEL.threshold, s = INTEL.step, auto = cfg.strategy === "auto", target = Number(cfg.target);
  return {
    heat: [lo, auto ? Math.min(Number(cfg.cool_above) - s, target) : target],
    cool: [auto ? Math.max(Number(cfg.heat_below) + s, target) : target, hi],
  };
}
/* The interval the cabin target may take: between the thresholds that apply, inside the vehicle's own 18-32 range. */
export function intelligentTargetLimits(cfg) {
  const [lo, hi] = INTEL.target, strategy = cfg.strategy;
  const from = strategy === "cool" ? lo : Math.max(lo, Number(cfg.heat_below)), to = strategy === "heat" ? hi : Math.min(hi, Number(cfg.cool_above));
  return from <= to ? [from, to] : [lo, hi];
}
/* One field set to a value: snapped to 0.5, kept inside its limits. Returns the same object when nothing changed. */
export function intelligentSet(cfg, field, value) {
  const [lo, top] = field === "target" ? intelligentTargetLimits(cfg) : field === "heat_below" ? intelligentLimits(cfg).heat : intelligentLimits(cfg).cool;
  const next = Math.min(Math.max(lo, top), Math.max(lo, Math.round(Number(value) * 2) / 2));
  return next === cfg[field] ? cfg : { ...cfg, [field]: next };
}
/* One step of a field, kept in range and in 0.5 steps. */
export function intelligentStep(cfg, field, delta) { return intelligentSet(cfg, field, Number(cfg[field]) + delta); }

/* What the schedule would do if it ran now: [icon, title, detail, tone]. {0} is the cabin reading, {1} the target. A reading
   that is not current never shows a heating or cooling decision; an outdated one already says that it will be refreshed. */
const PREVIEW = {
  heating_needed: ["mdi:fire", "Heating needed", "{0} → {1}", "heat"],
  cooling_needed: ["mdi:snowflake", "Cooling needed", "{0} → {1}", "cool"],
  within_comfort_interval: ["mdi:check-circle-outline", "No activation needed", "{0} · Within selected range", "ok"],
  heating_not_needed: ["mdi:check-circle-outline", "No activation needed", "{0} · Outside the activation range", "ok"],
  cooling_not_needed: ["mdi:check-circle-outline", "No activation needed", "{0} · Outside the activation range", "ok"],
  temperature_unavailable: ["mdi:thermometer-off", "Temperature unavailable", "The schedule will be skipped if a fresh temperature reading cannot be obtained.", "neutral"],
  temperature_stale: ["mdi:thermometer-alert", "Temperature outdated", "Vehicle data will be refreshed at scheduled start.", "neutral"],
};

/* The decision surface. cabin: { temperature, status } from the backend snapshot. cfg null = a standard schedule. */
export function intelligentPreview(o) {
  const t = o.t || (s => s), n = o.n || ((v, d) => Number(v).toFixed(d)), icon = o.icon || (() => "");
  const cab = o.cabin || {}, deg = v => n(v, Number.isInteger(v) ? 0 : 1) + "°C";
  if (!o.cfg || !o.cfg.enabled) return '<div class="ic-prev" data-tone="plain" role="status"><div class="ic-dec"><span class="ic-di">' + icon("mdi:calendar-check-outline") + '</span><span><strong>' + esc(t("Standard schedule")) + '</strong><small>' + esc(t("Uses your existing comfort preset.")) + '</small></span></div></div>';
  const spec = PREVIEW[decideIntelligent(o.cfg, cab.temperature, cab.status || "unavailable").reason], current = cab.status === "ok";
  const detail = t(spec[2]).replace("{0}", num(cab.temperature) ? deg(cab.temperature) : "—").replace("{1}", deg(Number(o.cfg.target)));
  const fresh = current ? '<p class="ic-note" data-fresh="1">' + icon("mdi:thermometer-check") + '<span>' + esc(t("Cabin temperature is up to date.")) + '</span></p>' : "";
  return '<div class="ic-prev" data-tone="' + spec[3] + '" role="status"><div class="ic-dec"><span class="ic-di">' + icon(spec[0]) + '</span><span><strong>' + esc(t(spec[1])) + '</strong><small>' + esc(detail) + '</small></span></div>'
    + fresh + (cab.status === "stale" ? "" : '<p class="ic-note">' + icon("mdi:refresh") + '<span>' + esc(t("Vehicle data will refresh at scheduled start if outdated.")) + '</span></p>') + '</div>';
}

/* The activation temperature range: ONE control, three regions (heating, no activation, cooling) and a handle for each end.
   The heating handle sits just left of its temperature and the cooling handle just right of theirs, so even a gap of one step
   can never make them overlap. A legacy Heat-only or Cool-only schedule shows only its own handle and region.
   o: { t, n, icon, cfg, cabin: { temperature, status }, disabled } */
export function intelligentRange(o) {
  const t = o.t || (s => s), n = o.n || ((v, d) => Number(v).toFixed(d)), cfg = o.cfg, dis = o.disabled, deg = v => n(v, Number.isInteger(v) ? 0 : 1);
  const heat = cfg.strategy !== "cool", cool = cfg.strategy !== "heat";
  const thumb = (field, label, on) => on ? '<span class="ir-th" data-ir-th="' + field + '" role="slider" tabindex="' + (dis ? -1 : 0) + '" aria-orientation="horizontal" aria-label="' + esc(t(label)) + '"' + (dis ? ' aria-disabled="true"' : '') + '></span>' : "";
  const val = (field, on) => on ? '<b class="ir-v" data-ir-v="' + field + '"></b>' : "";
  const mark = num(o.cabin?.temperature) && o.cabin.status === "ok" ? '<span class="ir-cab" aria-hidden="true"><i></i><small>' + esc(t("{0}° now").replace("{0}", deg(o.cabin.temperature))) + '</small></span>' : "";
  const box = '<div class="ir-box">' + val("heat_below", heat) + val("cool_above", cool) + '<div class="ir-track"></div>' + mark + thumb("heat_below", "Heat below", heat) + thumb("cool_above", "Cool above", cool) + '</div>';
  const icon = o.icon || (() => ""), row = (field, label, ic, on) => on ? '<div class="ir-row ' + (field === "heat_below" ? "h" : "k") + '"><span class="ir-ri">' + icon(ic) + '</span><span class="ir-rl">' + esc(t(label)) + '</span><b data-ir-val="' + field + '"></b></div>' : "";
  const rows = '<div class="ir-rows">' + row("heat_below", "Heat below", "mdi:white-balance-sunny", heat) + row("cool_above", "Cool above", "mdi:snowflake", cool) + '</div>';
  const leg = '<div class="ir-leg"><span class="h">' + esc(t("Heat")) + '</span><span class="c" data-ir-mid></span><span class="k">' + esc(t("Cool")) + '</span></div>';
  const el = '<div class="ir" data-ir="' + cfg.strategy + '" role="group" data-ir-cab="' + (mark ? String(o.cabin.temperature) : "") + '">' + box + leg + rows + '<span class="ir-sr" data-ir-sr></span></div>';
  return paintRangeHtml(el, cfg, t, deg);
}
const IR_SPAN = INTEL.threshold[1] - INTEL.threshold[0];
const frac = v => Math.min(1, Math.max(0, (Number(v) - INTEL.threshold[0]) / IR_SPAN));
/* The text of the legend and of the screen-reader summary, in one place for the first draw and for every drag step. */
function rangeText(cfg, t, deg) {
  const h = deg(cfg.heat_below), c = deg(cfg.cool_above);
  const mid = cfg.strategy === "auto" ? h + "–" + c + " °C · " + t("Skip") : cfg.strategy === "heat" ? "≥ " + h + " °C · " + t("Skip") : "≤ " + c + " °C · " + t("Skip");
  const say = cfg.strategy === "auto" ? [t("Heat below") + " " + h + " °C", t("Skip") + " " + h + "–" + c + " °C", t("Cool above") + " " + c + " °C"] : cfg.strategy === "heat" ? [t("Heat below") + " " + h + " °C"] : [t("Cool above") + " " + c + " °C"];
  return { mid, say: say.join(". ") + "." };
}
/* Sets every position, label and value of a range element in place: no markup is replaced. */
export function paintIntelligentRange(box, cfg, { t = s => s, n = (v, d) => Number(v).toFixed(d) } = {}) {
  const deg = v => n(v, Number.isInteger(v) ? 0 : 1), fa = frac(cfg.heat_below), fb = frac(cfg.cool_above), cab = box.dataset.irCab;
  box.style.setProperty("--fa", cfg.strategy === "cool" ? "0" : fa.toFixed(4)); box.style.setProperty("--fb", cfg.strategy === "heat" ? "1" : fb.toFixed(4));
  box.style.setProperty("--fc", cab === "" || cab == null ? "0" : frac(cab).toFixed(4));
  const lim = intelligentLimits(cfg), text = rangeText(cfg, t, deg);
  for (const [field, [lo, hi]] of [["heat_below", lim.heat], ["cool_above", lim.cool]]) {
    const th = box.querySelector('[data-ir-th="' + field + '"]'), v = box.querySelector('[data-ir-v="' + field + '"]'); if (!th) continue;
    const now = Number(cfg[field]), words = deg(now) + " °C";
    th.setAttribute("aria-valuemin", String(lo)); th.setAttribute("aria-valuemax", String(Math.max(lo, hi))); th.setAttribute("aria-valuenow", String(now)); th.setAttribute("aria-valuetext", words);
    if (v && v.textContent !== deg(now) + "°") v.textContent = deg(now) + "°";
    const out = box.querySelector('[data-ir-val="' + field + '"]'); if (out && out.textContent !== deg(now) + "°C") out.textContent = deg(now) + "°C";
  }
  const mid = box.querySelector("[data-ir-mid]"); if (mid && mid.textContent !== text.mid) mid.textContent = text.mid;
  const sr = box.querySelector("[data-ir-sr]"); if (sr && sr.textContent !== text.say) sr.textContent = text.say;
  if (box.getAttribute("aria-label") !== text.say) box.setAttribute("aria-label", text.say);
}
function paintRangeHtml(html, cfg, t, deg) {
  const text = rangeText(cfg, t, deg), fa = cfg.strategy === "cool" ? 0 : frac(cfg.heat_below), fb = cfg.strategy === "heat" ? 1 : frac(cfg.cool_above), cabin = /data-ir-cab="([^"]*)"/.exec(html)[1];
  return html.replace('<div class="ir" ', '<div class="ir" style="--fa:' + fa.toFixed(4) + ';--fb:' + fb.toFixed(4) + ';--fc:' + (cabin === "" ? "0" : frac(cabin).toFixed(4)) + '" aria-label="' + esc(text.say) + '" ')
    .replace(/(data-ir-v="(heat_below|cool_above)")><\/b>/g, (m, a, f) => a + '>' + esc(deg(Number(cfg[f])) + "°") + '</b>')
    .replace(/(data-ir-val="(heat_below|cool_above)")><\/b>/g, (m, a, f) => a + '>' + esc(deg(Number(cfg[f])) + "°C") + '</b>')
    .replace('data-ir-mid></span>', 'data-ir-mid>' + esc(text.mid) + '</span>').replace('data-ir-sr></span>', 'data-ir-sr>' + esc(text.say) + '</span>')
    .replace(/(data-ir-th="(heat_below|cool_above)")/g, (m, a, f) => { const [lo, hi] = f === "heat_below" ? intelligentLimits(cfg).heat : intelligentLimits(cfg).cool; return a + ' aria-valuemin="' + lo + '" aria-valuemax="' + Math.max(lo, hi) + '" aria-valuenow="' + Number(cfg[f]) + '" aria-valuetext="' + esc(deg(Number(cfg[f])) + " °C") + '"'; });
}
/* Mouse, touch, pen and keyboard for one range element. The handlers work on the element only: nothing is requested and no
   markup is replaced while a handle moves. o: { cfg() -> the current draft, apply(next) -> keeps the draft, change(next, final)
   optional, t, n }. A drag ends with change(…, true); the caller saves through its own existing save action. */
export function bindIntelligentRange(box, o) {
  const fmt = { t: o.t, n: o.n }, field = th => th.dataset.irTh, step = INTEL.step;
  const move = (name, value, final) => {
    const cur = o.cfg(), next = intelligentSet(cur, name, value);
    if (next !== cur) { o.apply(next); paintIntelligentRange(box, next, fmt); o.live?.(next); }
    if (final) o.done?.(o.cfg());
  };
  paintIntelligentRange(box, o.cfg(), fmt);
  box.querySelectorAll("[data-ir-th]").forEach(th => {
    const name = field(th);
    th.addEventListener("pointerdown", event => {
      if (event.button > 0 || th.getAttribute("aria-disabled") === "true") return;
      event.preventDefault(); th.focus({ preventScroll: true });
      const edge = name === "heat_below" ? th.getBoundingClientRect().right : th.getBoundingClientRect().left, grab = event.clientX - edge;
      try { th.setPointerCapture(event.pointerId); } catch (_) { /* a synthetic pointer without capture still works */ }
      th.dataset.irDrag = "1";
      const onMove = ev => {
        const rect = box.querySelector(".ir-box").getBoundingClientRect(), r = th.offsetWidth, width = Math.max(1, rect.width - 2 * r);
        const f = (ev.clientX - grab - rect.left - r) / width;
        move(name, INTEL.threshold[0] + Math.min(1, Math.max(0, f)) * IR_SPAN, false);
      };
      const end = ev => { th.removeEventListener("pointermove", onMove); th.removeEventListener("pointerup", end); th.removeEventListener("pointercancel", end); delete th.dataset.irDrag; try { th.releasePointerCapture(event.pointerId); } catch (_) { /* already released */ } if (ev.type === "pointerup") o.done?.(o.cfg()); };
      th.addEventListener("pointermove", onMove); th.addEventListener("pointerup", end); th.addEventListener("pointercancel", end);
    });
    th.addEventListener("keydown", event => {
      const cur = Number(o.cfg()[name]), lim = intelligentLimits(o.cfg())[name === "heat_below" ? "heat" : "cool"];
      const by = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step, PageDown: -2, PageUp: 2 }[event.key];
      if (by === undefined && event.key !== "Home" && event.key !== "End") return;
      event.preventDefault();
      move(name, event.key === "Home" ? lim[0] : event.key === "End" ? Math.max(lim[0], lim[1]) : cur + by, true);
    });
  });
}

/* The shared Intelligent Climate mark of a schedule: the Sparkles icon placed right after the schedule name. Green when the
   schedule's Intelligent Climate and the master scheduling switch are on, muted when either is off, nothing for a standard
   schedule. It describes the configuration; it never says that a climate is running. */
export function intelligentMark(schedule, { master = true, t = s => s } = {}) {
  if (!schedule || !schedule.intelligent || typeof schedule.intelligent !== "object") return "";
  const on = schedule.intelligent.enabled === true && master !== false, label = esc(t("Intelligent Climate"));
  return ' <span class="ic-spark" data-on="' + on + '" role="img" aria-label="' + label + '" title="' + label + '"><ha-icon icon="mdi:creation-outline"></ha-icon></span>';
}
export const SPARK_CSS = `
.ic-spark{display:inline-grid;place-items:center;vertical-align:-3px;margin-left:2px;color:var(--secondary-text-color);opacity:.6}
.ic-spark ha-icon{--mdc-icon-size:16px;width:16px;height:16px}
.ic-spark[data-on=true]{color:rgb(var(--ds-ac,52,211,153));opacity:1}
`;

/* o: { t, n, icon, cfg (validated or draft), cabin, switchHtml, targetHtml, problem (English message), disabled, convertAttr(strategy) } */
export function intelligentControls(o) {
  const t = o.t || (s => s), n = o.n || ((v, d) => Number(v).toFixed(d)), icon = o.icon || (() => ""), cfg = o.cfg, dis = o.disabled ? " disabled" : "";
  const head = '<div class="ic-head"><span class="ic-hi">' + icon("mdi:creation-outline") + '</span><span class="ic-ht"><strong>' + esc(t("Intelligent Climate")) + '</strong><small>' + esc(t("Precondition only when needed")) + '</small></span>' + o.switchHtml + '</div>';
  if (!cfg.enabled) return '<div class="ic">' + head + '</div>';
  const deg = v => n(v, Number.isInteger(v) ? 0 : 1) + "°C";
  /* an existing Heat-only or Cool-only schedule keeps its behaviour until the owner converts it with one explicit tap */
  const legacy = cfg.strategy === "auto" || !o.convertAttr ? "" : '<div class="ic-legacy"><span>' + icon("mdi:information-outline") + '<span>' + esc(t(cfg.strategy === "heat" ? "Heat only: starts only below {0}." : "Cool only: starts only above {0}.").replace("{0}", deg(cfg.strategy === "heat" ? cfg.heat_below : cfg.cool_above))) + '</span></span>'
    + '<button type="button" ' + o.convertAttr("auto") + (dis || "") + '>' + esc(t("Switch to automatic")) + '</button></div>';
  const bad = o.problem ? '<p class="ic-err" role="alert">' + icon("mdi:alert-circle-outline") + '<span>' + esc(t(o.problem)) + '</span></p>' : "";
  return '<div class="ic" data-on="true"' + (o.reveal ? ' data-reveal="1"' : '') + '>' + head + (o.targetHtml || "")
    + '<div class="ic-act"><span class="ic-lab">' + esc(t("Activation temperature")) + '</span><span class="ic-sub">' + esc(t("Drag the limits to choose when climate starts.")) + '</span>' + intelligentRange({ t, n, icon, cfg, cabin: o.cabin, disabled: !!o.disabled }) + '</div>' + legacy + bad + '</div>';
}

/* Styles for the block above: container-based geometry, only canonical tokens (--pc-*, --ds-*, --cc-*). */
export const INTELLIGENT_CSS = SPARK_CSS + `
.ic{display:grid;gap:12px;container-type:inline-size;min-width:0}
.ic-head{display:flex;align-items:center;gap:12px;min-width:0;padding:10px 14px 10px 10px;border-radius:18px;border:1px solid var(--cc-line);background:rgba(var(--rgb-primary-text-color,255,255,255),.025)}
.ic-hi,.ic-di{display:grid;place-items:center;flex:none;border-radius:12px;color:rgb(var(--ds-ac,52,211,153));background:color-mix(in srgb,rgb(var(--ds-ac,52,211,153)) 14%,transparent)}
.ic-hi{width:44px;height:44px}.ic-hi ha-icon{--mdc-icon-size:22px}
.ic-ht{display:grid;gap:2px;flex:1;min-width:0}.ic-ht strong{font-size:15px;font-weight:700;overflow-wrap:anywhere}.ic-ht small{font-size:12.5px;color:var(--secondary-text-color);overflow-wrap:anywhere}
.ic-head .ccsw{flex:none}
.ic-act{display:grid;gap:4px;padding:12px 14px 10px;border-radius:18px;border:1px solid var(--cc-line);background:rgba(var(--rgb-primary-text-color,255,255,255),.025);min-width:0}
.ic-lab{font-size:15px;font-weight:700}.ic-sub{font-size:12.5px;color:var(--secondary-text-color);margin-bottom:2px}
.ir{--r:30px;--hl:rgb(var(--pc-heat));--ok:rgb(var(--ds-ok,52,211,153));--cl:rgb(var(--pc-climate));display:grid;gap:4px;min-width:0;--xa:calc(var(--r) + var(--fa) * (100% - 2 * var(--r)));--xb:calc(var(--r) + var(--fb) * (100% - 2 * var(--r)))}
.ir-box{position:relative;height:84px;min-width:0;touch-action:pan-y}
.ir-track{position:absolute;left:0;right:0;top:36px;height:10px;border-radius:99px;background:linear-gradient(90deg,var(--hl) 0,var(--hl) var(--xa),var(--ok) var(--xa),var(--ok) var(--xb),var(--cl) var(--xb),var(--cl) 100%)}
.ir[data-ir=cool] .ir-track{background:linear-gradient(90deg,var(--ok) 0,var(--ok) var(--xb),var(--cl) var(--xb),var(--cl) 100%)}
.ir[data-ir=heat] .ir-track{background:linear-gradient(90deg,var(--hl) 0,var(--hl) var(--xa),var(--ok) var(--xa),var(--ok) 100%)}
.ir-th{position:absolute;top:26px;width:var(--r);height:var(--r);border-radius:50%;box-sizing:border-box;border:3px solid var(--tc);background:var(--card-background-color);cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;box-shadow:0 2px 8px rgba(0,0,0,.35);z-index:2;outline:none;transition:transform .12s}
.ir-th::before{content:"";position:absolute;inset:-12px 0 -12px 0}
.ir-th[data-ir-th=heat_below]{--tc:var(--hl);left:calc(var(--fa) * (100% - 2 * var(--r)))}.ir-th[data-ir-th=heat_below]::before{left:-14px}
.ir-th[data-ir-th=cool_above]{--tc:var(--cl);left:calc(var(--r) + var(--fb) * (100% - 2 * var(--r)))}.ir-th[data-ir-th=cool_above]::before{right:-14px}
.ir-th[data-ir-drag]{cursor:grabbing;transform:scale(1.08)}
.ir-th:focus-visible{box-shadow:0 0 0 3px rgb(var(--cc-ac-rgb,52,211,153))}
.ir-th[aria-disabled=true]{opacity:.45;cursor:default}
.ir-v{position:absolute;top:0;transform:translateX(-50%);padding:2px 0;font-size:14px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;pointer-events:none;text-align:center}
.ir-v[data-ir-v=heat_below]{left:clamp(26px,min(calc(var(--fa) * (100% - 2 * var(--r)) + var(--r) / 2),calc(var(--r) + var(--fb) * (100% - 2 * var(--r)) + var(--r) / 2 - 54px)),calc(100% - 80px));color:color-mix(in srgb,var(--hl) var(--cp-ink-keep,100%),var(--primary-text-color,currentColor))}
.ir-v[data-ir-v=cool_above]{left:clamp(80px,max(calc(var(--r) + var(--fb) * (100% - 2 * var(--r)) + var(--r) / 2),calc(var(--fa) * (100% - 2 * var(--r)) + var(--r) / 2 + 54px)),calc(100% - 26px));color:color-mix(in srgb,var(--cl) var(--cp-ink-keep,100%),var(--primary-text-color,currentColor))}
.ir[data-ir=heat] .ir-v[data-ir-v=heat_below]{left:clamp(26px,calc(var(--fa) * (100% - 2 * var(--r)) + var(--r) / 2),calc(100% - 26px))}
.ir[data-ir=cool] .ir-v[data-ir-v=cool_above]{left:clamp(26px,calc(var(--r) + var(--fb) * (100% - 2 * var(--r)) + var(--r) / 2),calc(100% - 26px))}
.ir-cab{position:absolute;top:57px;left:clamp(30px,calc(var(--r) + var(--fc) * (100% - 2 * var(--r))),calc(100% - 30px));transform:translateX(-50%);display:grid;justify-items:center;gap:1px;pointer-events:none;z-index:1}
.ir-cab i{width:0;height:0;border:6px solid transparent;border-top:0;border-bottom:9px solid var(--primary-text-color)}
.ir-cab small{font-size:12px;color:var(--secondary-text-color);white-space:nowrap;font-variant-numeric:tabular-nums}
.ir-leg{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;font-size:12px;font-weight:650}.ir-leg .c{text-align:center;color:color-mix(in srgb,var(--ok) var(--cp-ink-keep,100%),var(--primary-text-color,currentColor));overflow-wrap:anywhere}
.ir-leg .h{color:color-mix(in srgb,var(--hl) var(--cp-ink-keep,100%),var(--primary-text-color,currentColor))}.ir-leg .k{color:color-mix(in srgb,var(--cl) var(--cp-ink-keep,100%),var(--primary-text-color,currentColor))}
.ir-box:not(:has(.ir-cab)){height:62px}
.ir-rows{display:grid;margin-top:2px;border-top:1px solid var(--cc-line)}
.ir-row{display:flex;align-items:center;gap:12px;min-height:44px;font-size:14px;font-weight:600}
.ir-ri{display:grid;place-items:center;flex:none;width:28px}.ir-ri ha-icon{--mdc-icon-size:20px}.ir-rl{flex:1;min-width:0;color:var(--secondary-text-color);font-weight:500}
.ir-row b{font-size:17px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.ir-row.h .ir-ri,.ir-row.h b{color:color-mix(in srgb,var(--hl) var(--cp-ink-keep,100%),var(--primary-text-color,currentColor))}.ir-row.k .ir-ri,.ir-row.k b{color:color-mix(in srgb,var(--cl) var(--cp-ink-keep,100%),var(--primary-text-color,currentColor))}
.ir-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ic-legacy{display:grid;gap:8px;padding:10px 12px;border-radius:14px;border:1px solid var(--cc-line);font-size:12.5px;color:var(--secondary-text-color)}
.ic-legacy>span{display:flex;gap:8px;align-items:flex-start}.ic-legacy ha-icon{--mdc-icon-size:18px;flex:none}
.ic-legacy button{justify-self:start;min-height:40px;padding:6px 14px;border-radius:12px;border:1px solid var(--cc-line);background:var(--cc-soft);color:inherit;font:inherit;font-weight:650;cursor:pointer}
.ic-err{display:flex;align-items:flex-start;gap:8px;margin:0;font-size:12.5px;line-height:1.4;color:color-mix(in srgb,rgb(var(--ds-bad,248,113,113)) var(--cp-ink-keep,100%),var(--primary-text-color,currentColor))}.ic-err ha-icon{--mdc-icon-size:18px;flex:none}
.ic-prev{display:grid;gap:8px;padding:12px 14px;border-radius:18px;border:1px solid var(--cc-line);background:rgba(var(--rgb-primary-text-color,255,255,255),.025);min-width:0}
.ic-dec{display:flex;align-items:center;gap:12px;min-width:0}
.ic-di{width:38px;height:38px;color:var(--secondary-text-color);background:var(--cc-soft)}.ic-di ha-icon{--mdc-icon-size:20px}
.ic-dec>span:last-child{display:grid;gap:1px;min-width:0}.ic-dec strong{font-size:14px;overflow-wrap:anywhere}.ic-dec small{font-size:12.5px;color:var(--secondary-text-color);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.ic-note{display:flex;align-items:flex-start;gap:8px;margin:0;font-size:12.5px;line-height:1.35;color:var(--secondary-text-color)}.ic-note ha-icon{--mdc-icon-size:16px;flex:none;margin-top:1px}.ic-note span{min-width:0;overflow-wrap:anywhere}
.ic-prev[data-tone=heat] .ic-di{color:rgb(var(--pc-heat));background:color-mix(in srgb,rgb(var(--pc-heat)) 14%,transparent)}
.ic-prev[data-tone=cool] .ic-di{color:rgb(var(--pc-climate));background:color-mix(in srgb,rgb(var(--pc-climate)) 14%,transparent)}
.ic-prev[data-tone=ok] .ic-di{color:rgb(var(--ds-ok,52,211,153));background:color-mix(in srgb,rgb(var(--ds-ok,52,211,153)) 14%,transparent)}
.ic-prev[data-tone=neutral] .ic-di{color:var(--secondary-text-color);background:var(--cc-soft)}
.ic-prot{display:flex;align-items:center;gap:10px;padding:2px 6px;font-size:12.5px;color:var(--secondary-text-color)}.ic-prot ha-icon{--mdc-icon-size:18px;flex:none}.ic-prot span{flex:1;min-width:0;overflow-wrap:anywhere}.ic-prot b{color:var(--primary-text-color);font-variant-numeric:tabular-nums}
@container (max-width:380px){.ic-head{gap:8px;padding-right:10px}.ic-act{padding:10px 10px 8px}}
@media(prefers-reduced-motion:no-preference){.ic[data-reveal]{animation:ic-in .18s ease-out}@keyframes ic-in{from{opacity:.4;transform:translateY(-4px)}}}
`;

/* Scoped to .pcc, with fallbacks so the vehicle card (no Control Center variables) draws the same controls. */
export const CLIMATE_CSS = `
.pcc{display:grid;gap:12px;container-type:inline-size;--se-cool:rgb(var(--pc-climate));--se-neutral:rgb(var(--ds-ok,52,211,153));--se-warm:rgb(var(--pc-heat));--pcc-line:var(--cc-line,rgba(var(--rgb-primary-text-color,255,255,255),.12));--pcc-soft:var(--cc-soft,rgba(var(--rgb-primary-text-color,255,255,255),.045));--pcc-soft2:var(--cc-soft2,rgba(var(--rgb-primary-text-color,255,255,255),.07));--pcc-ac:var(--cc-ac,var(--cp-accent,rgb(var(--ds-ac,52,211,153))));--pcc-ink:var(--cc-ink,#101512)}
.pcc .se-ico{display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:12px;border:1px solid var(--pcc-line);background:var(--pcc-soft);color:var(--cp-muted-text,var(--secondary-text-color))}
.pcc .se-ico ha-icon{--mdc-icon-size:20px}
.pcc .se-card{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:6px 14px;padding:12px 14px 12px 12px;border-radius:18px;border:1px solid var(--pcc-line);background:rgba(var(--rgb-primary-text-color,255,255,255),.025);min-width:0}
.pcc .se-card>strong{font-size:15px;font-weight:700;min-width:0;overflow-wrap:anywhere}
.pcc .se-card>strong small{font-weight:400;font-size:12.5px;color:var(--cp-muted-text,var(--secondary-text-color))}
.pcc .se-temp{--se-tone:var(--se-cool)}.pcc .se-temp[data-tone=neutral]{--se-tone:var(--se-neutral)}.pcc .se-temp[data-tone=warm]{--se-tone:var(--se-warm)}
/* --se-tone is a complete colour (rgb(var(--pc-heat)) and so on): it is used as it is, never wrapped in rgb() again. */
.pcc .se-temp .se-ico{color:color-mix(in srgb,var(--se-tone) var(--cp-ink-keep,100%),var(--primary-text-color,currentColor))}
.pcc .se-tword{grid-column:2/-1;margin:-4px 0 0;font-size:12px;font-weight:650;color:color-mix(in srgb,var(--se-tone) var(--cp-ink-keep,100%),var(--primary-text-color,currentColor))}
.pcc .se-step{display:flex;align-items:center;gap:14px}
.pcc .se-step b{min-width:92px;text-align:center;font-size:30px;font-weight:720;letter-spacing:-.02em;color:color-mix(in srgb,var(--se-tone,var(--se-cool)) var(--cp-ink-keep,100%),var(--primary-text-color,currentColor));font-variant-numeric:tabular-nums}
.pcc .se-pm{display:grid;place-items:center;width:42px;height:42px;border-radius:12px;border:1px solid var(--pcc-line);background:var(--pcc-soft);color:inherit;padding:0;cursor:pointer;font:inherit}
.pcc .se-pm ha-icon{--mdc-icon-size:20px}
.pcc .se-pm:disabled{opacity:.45;cursor:default}
.pcc .rng{-webkit-appearance:none;appearance:none;display:block;width:100%;height:32px;margin:0;padding:0;background:transparent;--p:50%;touch-action:none;cursor:pointer;border:0;box-shadow:none}
.pcc .rng::-webkit-slider-runnable-track{height:8px;border-radius:8px;background:linear-gradient(90deg,var(--pcc-ac) var(--p),var(--pcc-soft2) var(--p))}
.pcc .rng::-moz-range-track{height:8px;border-radius:8px;background:var(--pcc-soft2)}
.pcc .rng::-moz-range-progress{height:8px;border-radius:8px;background:var(--pcc-ac)}
.pcc .rng::-webkit-slider-thumb{-webkit-appearance:none;width:26px;height:26px;margin-top:-9px;border-radius:50%;background:#fff;border:0;box-shadow:0 0 0 4px rgba(var(--ds-ac,52,211,153),.45),0 2px 8px rgba(0,0,0,.4)}
.pcc .rng::-moz-range-thumb{width:22px;height:22px;border-radius:50%;background:#fff;border:0}
.pcc .rng:disabled{opacity:.45;cursor:default}
.pcc .rng:focus-visible{outline:2px solid var(--pcc-ac);outline-offset:4px;border-radius:8px}
.pcc .se-trng{grid-column:2/-1}
.pcc .rng.se-trng::-webkit-slider-runnable-track{background:linear-gradient(90deg,transparent calc(var(--p) + .1%),color-mix(in srgb,var(--card-background-color,#1e1e1e) 72%,transparent) calc(var(--p) + .1%)),linear-gradient(90deg,var(--se-cool) 0%,var(--se-neutral) 28%,var(--se-neutral) 43%,var(--se-warm) 100%)}
.pcc .rng.se-trng::-webkit-slider-thumb{box-shadow:0 0 0 4px color-mix(in srgb,var(--se-tone,var(--se-cool)) 50%,transparent),0 2px 8px rgba(0,0,0,.4)}
.pcc .rng.se-trng::-moz-range-track{background:linear-gradient(90deg,var(--se-cool) 0%,var(--se-neutral) 28%,var(--se-neutral) 43%,var(--se-warm) 100%);opacity:.35}
.pcc .rng.se-trng::-moz-range-progress{background:transparent}
.pcc .se-dur .se-ico{color:color-mix(in srgb,rgb(var(--pc-charge)) var(--cp-ink-keep,100%),var(--primary-text-color,currentColor))}
.pcc .se-dur{grid-template-columns:auto auto minmax(0,1fr) auto}
.pcc .rng.se-drng{--pcc-ac:rgb(var(--pc-charge))}
.pcc .rng.se-drng::-webkit-slider-thumb{box-shadow:0 0 0 4px rgba(var(--pc-charge),.45),0 2px 8px rgba(0,0,0,.4)}
.pcc .se-pill{min-width:84px;padding:8px 12px;border-radius:12px;border:1px solid var(--pcc-line);background:var(--pcc-soft);text-align:center;font-size:17px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.pcc .pcc-presets{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px}
.pcc .pcc-presets button{flex:1 1 0;min-width:64px;min-height:38px;padding:6px 10px;border-radius:12px;border:1px solid var(--pcc-line);background:var(--pcc-soft);color:inherit;font:inherit;font-size:13px;font-weight:650;cursor:pointer}
.pcc .pcc-presets button[aria-pressed=true]{background:var(--cc-ac,rgb(var(--ds-ac,52,211,153)));border-color:transparent;color:var(--pcc-ink)}
.pcc .pcc-presets button:disabled{opacity:.45;cursor:default}
.pcc .se-cmf{grid-template-columns:auto minmax(0,1fr);align-items:start}
.pcc .se-cmf>strong{align-self:center}
.pcc .cmf-row{grid-column:1/-1;display:grid;grid-template-columns:1fr auto 1fr;gap:10px;align-items:end}
.pcc .cmf-g{display:grid;gap:8px;justify-items:center;min-width:0}
.pcc .cmf-g:first-child{justify-self:start}.pcc .cmf-g:last-child{justify-self:end}
.pcc .cmf-g.mid{padding:0 18px;border-left:1px solid var(--pcc-line);border-right:1px solid var(--pcc-line)}
.pcc .cmf-g>span{font-size:12.5px;color:var(--cp-muted-text,var(--secondary-text-color));text-align:center}
.pcc .cmf-g>div{display:flex;gap:10px}
.pcc .cmf{--c:var(--pc-heat,251,146,60);display:flex;flex-direction:column;flex-wrap:nowrap;align-items:center;justify-content:center;gap:5px;width:64px;height:60px;min-width:0;max-width:none;margin:0;padding:0;border-radius:16px;border:1px solid var(--pcc-line);background:var(--pcc-soft);color:var(--cp-muted-text,var(--secondary-text-color));transition:background .2s,border-color .2s,color .2s;cursor:pointer;font:inherit}
.pcc .cmf.cool{--c:var(--pc-climate,96,165,250)}
.pcc .cmf[aria-pressed=true]{border-color:rgba(var(--c),.7);background:rgba(var(--c),.14);color:color-mix(in srgb,rgb(var(--c)) var(--cp-ink-keep,100%),var(--primary-text-color,currentColor))}
.pcc .cmf:disabled{opacity:.45;cursor:default}
.pcc .cmf .ci{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.pcc .cmf .ci .k{fill:currentColor;stroke:none}
.pcc .cmf-lv{display:flex;gap:4px;height:6px}
.pcc .cmf-lv i{width:6px;height:6px;border-radius:50%;background:rgba(var(--rgb-primary-text-color,255,255,255),.22)}
.pcc .cmf-lv i.f{background:rgb(var(--c))}
@container (max-width:520px){
  .pcc .se-card{grid-template-columns:auto minmax(0,1fr);padding:12px}
  .pcc .se-step{grid-column:1/-1;justify-content:center}
  .pcc .se-trng{grid-column:1/-1}
  .pcc .se-dur{grid-template-columns:auto minmax(0,1fr) auto}.pcc .se-drng{grid-column:1/-1;grid-row:2}
  .pcc .cmf{width:52px;height:54px;border-radius:14px}.pcc .cmf-row{gap:6px}.pcc .cmf-g>div{gap:6px}.pcc .cmf-g.mid{padding:0 8px}
}
@container (max-width:330px){
  .pcc .se-step{gap:8px}.pcc .se-step b{min-width:0;font-size:26px}
  .pcc .cmf{width:46px;height:50px}.pcc .cmf-g.mid{padding:0 4px}
}
`;

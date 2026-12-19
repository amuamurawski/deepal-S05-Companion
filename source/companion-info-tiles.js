/* Information Tiles component: the tile markup of the Info section (built-in items from INFO_ITEMS in the configured order and
   visibility, then the custom items) and its write into the section. Stateless: the card passes the configuration and these
   lookups (deps): hasFuel(), chargerLimitTile(), plan() -> {on, text} | null, numeric(id) -> {v, stale}, str(id), fmtNum(n, d),
   unit(id), entityId(id), entity(id). Taps and keys on the tiles (data-ent, data-plan, data-tap, data-hold) stay with the card's
   shared handlers; INFO_ITEMS stays in card.js because Statistics and the settings use it too. */
function infoTilesMarkup(c, deps) {
  const tiles = [];
  for (const id of c.info_order.filter(id=>(c.info||[]).includes(id))) {
    const it = INFO_ITEMS[id]; if (!it) continue;
    if (id === "charger_limit") { const ct = deps.chargerLimitTile(); if (ct) tiles.push(ct); continue; }
    if (id === "next_service") { const mt = maintenanceTile(deps.maintenance(), deps); if (mt) tiles.push(mt); continue; }
    if ((id === "fuel_level" || id === "fuel_volume") && !deps.hasFuel()) continue;
    if (id === "charge_plan") {
      const plan = deps.plan(); if (!plan) continue;
      tiles.push(`<div class="tile" data-plan role="button" tabindex="0">${ico("plan")}<div><div class="v">${esc(plan.text)}</div><div class="l">${esc(T("Charge plan"))}</div></div>${plan.on ? '<i class="cpd"></i>' : ""}</div>`);
      continue;
    }
    const { v: n } = it[3] === null ? { v: null } : deps.numeric(it[0]);
    const s = deps.str(it[0]);
    if (s === null && n === null) continue;
    const val = it[3] === null ? (s === null ? "--" : stateText(s)) : n === null ? "--" : `${deps.fmtNum(n, it[3])} ${deps.unit(it[0])}`.trim();
    tiles.push(`<div class="tile" data-ent="${esc(deps.entityId(it[0]))}" role="button" tabindex="0">${ico(it[2])}<div><div class="v">${esc(val)}</div><div class="l">${esc(T(it[1]))}</div></div></div>`);
  }
  for (const x of c.info_custom || []) {
    const o = deps.entity(x.entity), n = o ? parseFloat(o.state) : NaN;
    const val = !o || BAD.includes(o.state) ? "--" : Number.isFinite(n) ? `${deps.fmtNum(n, 1)} ${o.attributes?.unit_of_measurement || x.unit || ""}`.trim() : stateText(o.state);
    tiles.push(`<div class="tile" data-ent="${esc(x.entity)}" role="button" tabindex="0"${x.tap_action ? ` data-tap="${esc(JSON.stringify(x.tap_action))}"` : ""}${x.hold_action ? ` data-hold="${esc(JSON.stringify(x.hold_action))}"` : ""}>${ico(x.icon || "info")}<div><div class="v">${esc(val)}</div><div class="l">${esc(x.label || o?.attributes?.friendly_name || x.entity)}</div></div></div>`);
  }
  return tiles;
}
/* The section is hidden when it has no tiles or the user hid it. */
function infoTilesPaint(host, tiles, hidden) {
  host.innerHTML = tiles.join("");
  host.toggleAttribute("data-off", !tiles.length || hidden);
}

/* Next Service tile and its read-only details sheet. The backend (maintenance.py) calculates every deadline; this code only words
   and places what it sends. Days and kilometres of the tile always belong to the same maintenance item. deps: fmtNum(n, d), fmtDate(iso), and for the sheet fmtLong(iso). */
const MS_TONE = { due_soon: "warn", due: "warn", overdue: "bad" };
const MS_STATUS = { ok: "OK", due_soon: "Due soon", due: "Due", overdue: "Overdue", setup_required: "Setup required", unavailable: "Unavailable", disabled: "Disabled" };
const msHas = (n) => n !== null && n !== undefined;
function msDays(n) { return T(n === 1 ? "{0} day" : "{0} days", n); }
function msLeft(ms, deps) {
  const km = ms.remaining_km, d = ms.remaining_days;
  if (ms.status === "overdue") return msHas(km) && km < 0 ? T("{0} km overdue", deps.fmtNum(-km, 0)) : T(d === -1 ? "{0} day overdue" : "{0} days overdue", deps.fmtNum(-d, 0));
  if (ms.status === "due") return T("Service due");
  const parts = [];
  if (msHas(km)) parts.push(T("{0} km", deps.fmtNum(km, 0)));
  if (msHas(d)) parts.push(msDays(d));
  return parts.join(" · ");
}
function maintenanceTile(ms, deps) {
  if (!ms || ms.status === "disabled") return null;
  let value, sub = "", spoken = ""; /* sub is short so the tile stays as narrow as its neighbours; the aria-label says it in full */
  if (ms.status === "setup_required" || !ms.item) value = T("Setup required");
  else if (ms.status === "unavailable") value = T("Unavailable");
  else if (ms.status === "due" || ms.status === "overdue") value = msLeft(ms, deps);
  else if (msHas(ms.remaining_km)) { value = T("{0} km", deps.fmtNum(ms.remaining_km, 0)); if (msHas(ms.remaining_days)) { sub = "· " + T("{0} d", ms.remaining_days); spoken = msDays(ms.remaining_days) + " " + T("remaining"); } }
  else { value = msDays(ms.remaining_days); if (ms.time_only && ms.due_date) sub = deps.fmtDate(ms.due_date); }
  const tone = MS_TONE[ms.status] || "", att = ms.attention > 0;
  const label = T("Next service") + (att ? " · " + T("{0} more need attention", ms.attention) : "");
  return `<div class="tile" data-ms${tone ? ` data-tone="${tone}"` : ""} role="button" tabindex="0" aria-label="${esc(label + ": " + value + (sub ? ", " + (spoken || sub) : ""))}">${ico("wrench")}<div><div class="v">${esc(value)}${sub ? ` <span class="sub">${esc(sub)}</span>` : ""}</div><div class="l">${esc(T("Next service"))}</div></div>${att ? '<i class="cpd" aria-hidden="true"></i>' : ""}</div>`;
}
/* ── The Service Timeline: one compact summary and the service groups, the same markup and styles in the card's sheet and in
   the Control Center's Maintenance workspace (through __DEEPAL_COMPANION_UI.maintenance). The backend decides which items
   share a deadline (service_groups in maintenance.py), their order and every figure; this only words and places them.
   d: { t, num(n), date(iso), icon(name, class), itemIcon(id), chip(status) optional, pick: true when an item opens its editor }. */
const MV_STATUS = { ...MS_STATUS, ok: "On track" };
const mvChip = (status, d) => `<span class="mv-chip" data-tone="${MS_TONE[status] || (status === "ok" ? "ok" : "off")}">${esc(d.t(MV_STATUS[status] || status))}</span>`;
function mvDays(n, d) { return n < 0 ? d.t(n === -1 ? "{0} day overdue" : "{0} days overdue", d.num(-n)) : d.t(n === 1 ? "{0} day remaining" : "{0} days remaining", d.num(n)); }
function mvKm(n, d) { return n < 0 ? d.t("{0} km overdue", d.num(-n)) : d.t("{0} km remaining", d.num(n)); }
function maintenanceSummary(ms, d) {
  const time = msHas(ms.remaining_days) ? `<div data-meter="time"${ms.remaining_days < 0 ? ' data-tone="bad"' : ""}>${d.icon("calendar")}<span><b>${esc(mvDays(ms.remaining_days, d))}</b><small>${esc(d.date(ms.due_date))}</small></span></div>` : "";
  const known = msHas(ms.remaining_km), far = ms.time_only ? "" : known || msHas(ms.due_km) || ms.mileage_unavailable
    ? `<div data-meter="distance"${known && ms.remaining_km < 0 ? ' data-tone="bad"' : ""}>${d.icon("road")}<span><b>${esc(known ? mvKm(ms.remaining_km, d) : d.t("Mileage unavailable"))}</b>${msHas(ms.due_km) ? `<small>${esc(d.t("Due at {0} km", d.num(ms.due_km)))}</small>` : ""}</span></div>` : "";
  /* the share of the interval that is used, from the backend and only when it has a real baseline; never worked out here */
  const used = msHas(ms.progress) ? Math.round(ms.progress * 100) : null;
  return `<section class="mv-sum" data-hero data-tone="${MS_TONE[ms.status] || ""}"><div class="mv-top"><span class="mv-eb">${esc(d.t("Next scheduled service"))}</span>${mvChip(ms.status, d)}</div><h3>${esc(d.t(ms.name))}</h3>
    <div class="mv-meters">${time}${far}</div>${used === null ? "" : `<div class="mv-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${used}" aria-label="${esc(d.t("Service interval used"))}"><i style="width:${used}%"></i></div>`}
    ${ms.attention ? `<p class="mv-attn">${d.icon("alert")}<span>${esc(d.t(ms.attention === 1 ? "{0} other item needs earlier attention: {1}" : "{0} other items need earlier attention: {1}", ms.attention, d.t(ms.attention_item || "")))}</span></p>` : ""}</section>`;
}
/* `open` holds what the reader opened or closed (key -> boolean); without a choice only the nearest group with a deadline is open. */
function maintenanceGroups(groups, items, d, open = new Map()) {
  const byId = new Map((items || []).map((x) => [x.id, x])), name = (id) => d.t(byId.get(id)?.name || id);
  return `<div class="mv-groups">${groups.map((g, i) => {
    const n = g.items.length, setup = g.key === "setup", tone = MS_TONE[g.status] || (g.status === "ok" ? "" : "off"), count = d.t(n === 1 ? "{0} item" : "{0} items", d.num(n));
    const title = setup ? d.t("Setup required") : g.time_only ? (n === 1 ? name(g.items[0]) : d.t("Time-based service")) : msHas(g.due_km) ? d.t("{0} km service", d.num(g.due_km)) : d.t("Scheduled service");
    const sub = [g.due_date ? d.date(g.due_date) : "", count].filter(Boolean).join(" · ");
    const row = (id) => { const inner = `${d.itemIcon(id)}<span>${esc(name(id))}</span>`; return d.pick ? `<button type="button" class="mv-item" data-item="${esc(id)}">${inner}${d.icon("chevron", "mv-go")}</button>` : `<div class="mv-item">${inner}</div>`; };
    return `<details class="mv-g" data-mg="${esc(g.key)}" data-tone="${tone}"${(open.has(g.key) ? open.get(g.key) : i === 0 && !setup) ? " open" : ""}><summary><i class="mv-dot" aria-hidden="true"></i><span class="mv-gt"><b>${esc(title)}</b><small>${esc(sub)}</small></span>${tone && !setup ? mvChip(g.status, d) : ""}${d.icon("chevron", "mv-ch")}</summary><div class="mv-items">${g.items.map(row).join("")}</div></details>`;
  }).join("")}</div>`;
}
/* which groups are open now, read before the markup is written again */
function maintenanceOpen(root, seen) { for (const g of root.querySelectorAll("details[data-mg]")) seen.set(g.dataset.mg, g.open); return seen; }
function maintenanceCss() {
  const ink = (v) => `color-mix(in srgb,rgb(var(--ds-${v})) var(--cp-ink-keep,100%),var(--primary-text-color,currentColor))`;
  return `.mv-sum,.mv-g{border:1px solid var(--cp-off-line,var(--divider-color));border-radius:var(--cp-block-r,16px);background:var(--cp-off-bg)}
.mv-sum{display:grid;gap:10px;padding:14px;min-width:0}.mv-sum p{margin:0}
.mv-top{display:flex;align-items:center;justify-content:space-between;gap:10px}.mv-eb{font-size:12px;font-weight:600;color:var(--ds-fg2,var(--secondary-text-color))}
.mv-sum h3{margin:-6px 0 0;font-size:19px;line-height:1.25;font-weight:720;letter-spacing:-.01em;color:var(--ds-fg,var(--primary-text-color));overflow-wrap:anywhere}
.mv-chip{flex:none;padding:3px 10px;border-radius:999px;font-size:11.5px;font-weight:650;white-space:nowrap;color:var(--ds-fg2,var(--secondary-text-color));background:var(--cp-off-bg);box-shadow:inset 0 0 0 1px var(--cp-off-line,var(--divider-color))}
${["ok", "warn", "bad"].map((v) => `.mv-chip[data-tone=${v}]{color:color-mix(in srgb,${ink(v)} 78%,var(--primary-text-color,currentColor));background:rgba(var(--ds-${v}),.1);box-shadow:inset 0 0 0 1px rgba(var(--ds-${v}),.36)}`).join("")}
.mv-meters{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:10px 16px}.mv-meters>div{display:flex;align-items:flex-start;gap:10px;min-width:0}
.mv-meters :is(.i,ha-icon){--is:20px;--mdc-icon-size:20px;flex:none;color:${"rgb(var(--pc-service))"}}.mv-meters b{display:block;font-size:15.5px;font-weight:680;font-variant-numeric:tabular-nums;color:var(--ds-fg,var(--primary-text-color));overflow-wrap:anywhere}
.mv-meters small{display:block;margin-top:1px;font-size:12.5px;color:var(--ds-fg2,var(--secondary-text-color));font-variant-numeric:tabular-nums}.mv-meters [data-tone=bad] b{color:${ink("bad")}}
.mv-bar{height:5px;border-radius:999px;background:color-mix(in srgb,var(--primary-text-color,currentColor) 10%,transparent);overflow:hidden}.mv-bar i{display:block;height:100%;border-radius:inherit;background:rgb(var(--ds-ok))}.mv-sum[data-tone=warn] .mv-bar i{background:rgb(var(--ds-warn))}.mv-sum[data-tone=bad] .mv-bar i{background:rgb(var(--ds-bad))}
.mv-attn{display:flex;align-items:center;gap:8px;font-size:12.5px;color:${ink("warn")}}.mv-attn :is(.i,ha-icon){--is:17px;--mdc-icon-size:17px;flex:none}
.mv-groups{display:grid;gap:8px;min-width:0}.mv-g{min-width:0;overflow:hidden}
.mv-g>summary{display:flex;align-items:center;gap:11px;min-height:56px;padding:8px 12px;box-sizing:border-box;list-style:none;cursor:pointer}.mv-g>summary::-webkit-details-marker{display:none}.mv-g>summary:focus-visible{outline:2px solid var(--cp-accent);outline-offset:-2px;border-radius:inherit}
.mv-dot{flex:none;width:9px;height:9px;border-radius:50%;background:rgb(var(--ds-ok))}.mv-g:is([data-mg=setup],[data-tone=off]) .mv-dot{background:var(--ds-fg2,var(--secondary-text-color))}.mv-g[data-tone=warn] .mv-dot{background:rgb(var(--ds-warn))}.mv-g[data-tone=bad] .mv-dot{background:rgb(var(--ds-bad))}
.mv-gt{flex:1;min-width:0}.mv-gt b{display:block;font-size:14px;font-weight:650;color:var(--ds-fg,var(--primary-text-color));overflow-wrap:anywhere}.mv-gt small{display:block;margin-top:1px;font-size:12px;color:var(--ds-fg2,var(--secondary-text-color))}
.mv-ch{--is:18px;--mdc-icon-size:18px;flex:none;color:var(--ds-fg2,var(--secondary-text-color));transition:transform .2s ease}.mv-g[open]>summary .mv-ch{transform:rotate(90deg)}@media (prefers-reduced-motion:reduce){.mv-ch{transition:none}}
.mv-items{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));column-gap:22px;margin-left:16px;padding:0 12px 8px 14px;border-left:1px solid var(--cp-off-line,var(--divider-color));margin-bottom:10px}
.mv-item{display:flex;align-items:center;gap:10px;width:100%;min-height:36px;padding:4px 0;border:0;background:none;color:var(--ds-fg,var(--primary-text-color));font:inherit;font-size:13.5px;text-align:left}.mv-item>span{flex:1;min-width:0;overflow-wrap:anywhere}.mv-item :is(.i,ha-icon){--is:17px;--mdc-icon-size:17px;flex:none;color:var(--ds-fg2,var(--secondary-text-color))}
button.mv-item{min-height:44px;cursor:pointer}button.mv-item:focus-visible{outline:2px solid var(--cp-accent);outline-offset:-2px;border-radius:8px}`;
}
/* The card's read-only sheet. `write` is the card's box writer; what the reader opened stays open through a data update and
   starts fresh each time the sheet opens. */
const MV_ICONS = { calendar: "plan", road: "road", alert: "alert", chevron: "chevr" };
const MV_ITEM_ICONS = [[/oil/, "drop"], [/filter/, "fan"], [/spark|hv_|battery|electrical/, "bolt"], [/thermostat|coolant/, "thermo"], [/fuel|carbon/, "fuel"], [/brake|handbrake/, "brake"], [/tyre|wheel/, "tire"], [/steering/, "steering"], [/ac_|condenser|climate/, "snow"], [/engine/, "engine"], [/drivetrain/, "car"]];
function maintenanceSheetPaint(box, ms, deps, write) {
  const live = box._html && box._first && box.firstElementChild === box._first && box.querySelector(".mv-groups");
  const seen = live ? maintenanceOpen(box, new Map()) : new Map();
  const d = { t: T, num: (n) => deps.fmtNum(n, 0), date: deps.fmtLong, icon: (n, c) => ico(MV_ICONS[n], c), itemIcon: (id) => ico((MV_ITEM_ICONS.find(([re]) => re.test(id)) || [0, "wrench"])[1]) };
  const ready = ms && ms.item && ms.status !== "setup_required";
  const body = !ms || !ms.item ? `<p class="mshint">${esc(T("Setup required"))}</p>`
    : (ready ? maintenanceSummary(ms, d) : `<p class="mshint">${esc(T("Enter the vehicle history in Setup so the deadlines can be calculated."))}</p>`)
      + (ms.groups ? (ms.groups.length ? `<h4>${esc(T("Service timeline"))}</h4>${maintenanceGroups(ms.groups, ms.items, d, seen)}` : "") : `<p class="mshint">${esc(T("Restart Home Assistant to load the updated Companion backend."))}</p>`);
  write(`${sheetHd("wrench", T("Maintenance"), "")}<div class="msbody">${body}<a class="msopen" href="/deepal-companion#maintenance">${esc(T("Open Maintenance page"))}</a></div>`);
}

const fs=require("fs"),path=require("path"),http=require("http");
const repo=path.resolve(__dirname,".."),outDir=process.argv[2]||null;
const {chromium}=require(path.join(repo,"node_modules/playwright-core"));
const base=path.join(repo,"custom_components/deepal_companion/frontend");
const mime={".js":"text/javascript; charset=utf-8",".css":"text/css",".svg":"image/svg+xml",".webp":"image/webp",".jpg":"image/jpeg",".png":"image/png"};
const server=http.createServer((q,r)=>{const u=new URL(q.url,"http://x");const rel=u.pathname.startsWith("/deepal_companion/frontend/")?u.pathname.slice(27):null;
 if(rel!==null){const f=path.resolve(base,rel);if(f.startsWith(base)&&fs.existsSync(f)){r.setHeader("Content-Type",mime[path.extname(f)]||"application/octet-stream");r.end(fs.readFileSync(f));return}r.writeHead(404);r.end();return}
 r.setHeader("Content-Type","text/html");r.end('<html><body style="margin:0;background:#17191c;color:#eee;font:14px Arial;--card-background-color:#232528;--primary-background-color:#17191c;--primary-text-color:#eee;--secondary-text-color:#aaa;--divider-color:#42464a;--primary-color:#29c99a"><div id="w" style="padding:16px;box-sizing:border-box"></div></body></html>')});

(async()=>{await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const b=await chromium.launch({headless:true});const page=await b.newPage({viewport:{width:422,height:1000}});const errs=[];page.on("pageerror",e=>errs.push(e.message));
 await page.goto("http://127.0.0.1:"+server.address().port);await page.addScriptTag({url:"/deepal_companion/frontend/companion-card.js"});
 await page.evaluate(({vw})=>{
    const now=new Date().toISOString(),st=(v,a={})=>({state:String(v),attributes:a,last_changed:now,last_updated:now});
    const s={};for(const [k,v] of Object.entries({battery_level:79,remaining_range:95,fuel_range:498,fuel_level:53,total_odometer:2811,inside_temperature:26,outside_temperature:22,power_status:"off",license_plate:"TEST"}))s["sensor.s05_"+k]=st(v);
    s["lock.s05_doors"]=st("locked");s["cover.s05_windows"]=st("closed");s["cover.s05_trunk"]=st("closed");
    for(const k of ["front_left_door","front_right_door","rear_left_door","rear_right_door","hood","trunk","charger_plugged","charging","cloud_connection","climate_on","position_lamp","low_beam","high_beam"])s["binary_sensor.s05_"+k]=st(k==="cloud_connection"?"on":"off");
    s["sun.sun"]=st("above_horizon",{elevation:45});s["switch.s05_charge_schedule"]=st("on");s["switch.s05_charge_schedule_to_full"]=st("off");s["time.s05_charge_schedule_start"]=st("23:00:00",{time_zone:"GMT+02:00"});s["time.s05_charge_schedule_end"]=st("07:00:00");window.calls=[];for(const [id,o] of Object.entries(s))o.entity_id=id;
    const hass={locale:{language:"en",time_format:"24"},language:"en",user:{id:"a",is_admin:true},states:s,entities:{},devices:{},services:{},config:{time_zone:"UTC",unit_system:{temperature:"°C"}},connection:{subscribeMessage:async()=>()=>{}},callService:async(d,sv,x)=>{window.calls.push([d,sv,x])},callApi:async()=>({}),callWS:async m=>{if(m.type==="deepal_companion/request"&&m.op==="plan_access")return window.planAccess||{can_control:true};if(m.type==="deepal_companion/request"&&m.op==="plan_set"){const d=m.data;if(d.no_end){window.calls.push(["plan_set_no_end",d]);return {ok:true}}if(window.planFail)throw new Error(window.planFail);if(d.until_full!==true&&!/^\d\d:\d\d$/.test(d.end_time))throw new Error("Choose a start and end time");if(d.until_full&&d.enabled){window.calls.push(["plan_set",d]);return {ok:true}}window.calls.push(["deepal","set_charge_schedule",{start_time:d.start_time,end_time:d.end_time,enabled:d.enabled}]);return {ok:true}}if(m.type==="deepal_companion/request"&&m.op==="sessions")return [];if(m.type!=="deepal_companion/request")return {};if(m.op==="list")return [{id:"car",name:"Deepal S05"}];if(m.op==="config_get")return {vehicle_id:"car",view_id:"shot",view_name:"shot",revision:[1,1],config:{prefix:"s05",hero_style:"carview",hero_sky:"neon",car_color:"silver"},charge_prompt:null};return {};},themes:{darkMode:true}};
    const c=document.createElement("deepal-companion-card");c.style.display="block";c.style.width=vw+"px";document.getElementById("w").append(c);
    c.setConfig({type:"custom:deepal-companion-card",view_id:"shot",info:["odometer","charge_plan"]});c.hass=hass;window.card=c;
   },{vw:390});
 await page.waitForTimeout(2000);

 const q=(f)=>page.evaluate(f);let fails=0;const ok=(n,c)=>{console.log(c?"ok  ":"FAIL",n);if(!c)fails++};
 await q(()=>{card._c.info=["odometer","charge_plan"];card._planSheet=true;card._planDraft=null;card._force()});await page.waitForTimeout(500);
 ok("pill shown, off, both time fields visible", await q(()=>{const s=card.shadowRoot;const f=s.querySelector("[data-plan-full]");return !!f&&f.getAttribute("aria-pressed")==="false"&&!!s.querySelector("[data-plan-t=start]")&&!!s.querySelector("[data-plan-t=end]")}));
 ok("Save plan is off while nothing differs from the car", await q(()=>card.shadowRoot.querySelector("[data-plan-save]").disabled===true));
 await page.evaluate(()=>card.shadowRoot.querySelector("[data-plan-sw]").click());await page.waitForTimeout(150);
 ok("turning the plan switch makes Save plan available, and turning it back switches it off again", await q(()=>{const b=card.shadowRoot.querySelector("[data-plan-save]"),on=b.disabled===false;card.shadowRoot.querySelector("[data-plan-sw]").click();return on&&b.disabled===true}));
 await q(()=>{const i=card.shadowRoot.querySelector("[data-plan-t=start]");i.value="22:30";i.dispatchEvent(new Event("input",{bubbles:true}))});
 ok("changing the start time enables Save plan", await q(()=>card.shadowRoot.querySelector("[data-plan-save]").disabled===false));
 await q(()=>{const i=card.shadowRoot.querySelector("[data-plan-t=start]");i.value="23:00";i.dispatchEvent(new Event("input",{bubbles:true}))});
 await page.evaluate(()=>card.shadowRoot.querySelector("[data-plan-full]").click());await page.waitForTimeout(300);
if(outDir)await page.screenshot({path:outDir+"/plan_full.png"});
 ok("pressing the pill swaps the end time for Until battery full / No cutoff and keeps Save enabled", await q(()=>{const s=card.shadowRoot;return !s.querySelector("[data-plan-t=end]")&&!!s.querySelector("[data-plan-t=start]")&&!!s.querySelector(".cpfb")&&s.querySelector(".cpfb").textContent.includes("Until full")&&s.querySelector(".cpfb").textContent.includes("No cutoff")&&s.querySelector("[data-plan-full]").getAttribute("aria-pressed")==="true"&&!s.querySelector("[data-plan-save]").disabled&&s.querySelector(".cpr").textContent.includes("Charging from 23:00 until full")}));
 await page.evaluate(()=>card.shadowRoot.querySelector("[data-plan-save]").click());await page.waitForTimeout(300);
 const savedCalls=await q(()=>JSON.stringify(window.calls));
 /* Until full: the backend owns the transport end (R-12), so the card sends an empty end and the switch decides. */
 ok("saving sends one Until full request with no end time: "+savedCalls, savedCalls===JSON.stringify([["plan_set",{start_time:"23:00",end_time:"",enabled:true,until_full:true}]]));
 await q(()=>{window.calls.length=0;card._hass.states["switch.s05_charge_schedule_to_full"]={...card._hass.states["switch.s05_charge_schedule_to_full"],state:"on"};card._hass={...card._hass};card._planSheet=true;card._planDraft=null;card._force()});await page.waitForTimeout(500);
 ok("reopens pressed, no end field; tile reads From 23:00", await q(()=>{const s=card.shadowRoot;return s.querySelector("[data-plan-full]").getAttribute("aria-pressed")==="true"&&!s.querySelector("[data-plan-t=end]")&&card._planVal(true,"23:00","07:00",true)==="From 23:00"}));
 await page.evaluate(()=>card.shadowRoot.querySelector("[data-plan-full]").click());await page.waitForTimeout(300);
 ok("pressing the pill again brings the end time back", await q(()=>!!card.shadowRoot.querySelector("[data-plan-t=end]")));
 await page.evaluate(()=>card.shadowRoot.querySelector("[data-plan-save]").click());await page.waitForTimeout(300);
 const offCalls=await q(()=>JSON.stringify(window.calls));
 ok("saving a fixed window sends only the schedule, which ends Until full without overwriting the end: "+offCalls, offCalls===JSON.stringify([["deepal","set_charge_schedule",{start_time:"23:00",end_time:"07:00",enabled:true}]]));
 /* The owner's case: the car already has Until full on, the plan is off and has no end. Save plan must work. */
 const car=(on,full,start,end)=>page.evaluate(([on,full,start,end])=>{const now=new Date().toISOString(),set=(id,state)=>{card._hass.states[id]={...card._hass.states[id],entity_id:id,state,last_changed:now,last_updated:now}};set("switch.s05_charge_schedule",on);set("switch.s05_charge_schedule_to_full",full);set("time.s05_charge_schedule_start",start);set("time.s05_charge_schedule_end",end);window.calls.length=0;window.planFail="";card._closeSheet();card.hass={...card._rawHass};card._planSheet=true;card._planDraft=null;card._force()},[on,full,start,end]).then(()=>page.waitForTimeout(500));
 const press=async(sel)=>{await page.evaluate((s)=>card.shadowRoot.querySelector(s).click(),sel);await page.waitForTimeout(300)};
 const start=(v)=>page.evaluate((v)=>{const i=card.shadowRoot.querySelector("[data-plan-t=start]");i.value=v;i.dispatchEvent(new Event("input",{bubbles:true}))},v);
 const sched=(s,e,on)=>["deepal","set_charge_schedule",{start_time:s,end_time:e,enabled:on}],untilFull=(s)=>["plan_set",{start_time:s,end_time:"",enabled:true,until_full:true}]; /* the payload test_plan_until_full.py feeds the backend */
 const sent=()=>q(()=>JSON.stringify(window.calls));
 for(const t of ["14:00","00:15","23:45"]){
  await car("off","on","00:00:00","unknown");await press("[data-plan-sw]");await start(t);await press("[data-plan-save]");
  const got=await sent();ok("Until full already on: Save plan at "+t+" sends one Until full request: "+got,got===JSON.stringify([untilFull(t)]));
 }
 await car("on","on","23:45:00","unknown");
 ok("the confirmed Until full plan reopens as Until full with its start",await q(()=>{const s=card.shadowRoot;return s.querySelector("[data-plan-full]").getAttribute("aria-pressed")==="true"&&s.querySelector("[data-plan-t=start]").value==="23:45"&&!s.querySelector("[data-plan-t=end]")}));
 await press("[data-plan-sw]");await press("[data-plan-save]");
 let got=await sent();ok("disabling an Until full plan sends enabled false and leaves the switch alone: "+got,got===JSON.stringify([sched("23:45","",false)]));
 await car("off","on","00:00:00","unknown");await press("[data-plan-sw]");await start("");
 ok("Until full without a start time cannot be saved",await q(()=>card.shadowRoot.querySelector("[data-plan-save]").disabled===true));
 await car("off","off","14:00:00","unknown");await press("[data-plan-sw]");
 ok("a fixed window without an end time cannot be saved",await q(()=>card.shadowRoot.querySelector("[data-plan-save]").disabled===true));
 await car("off","on","00:00:00","unknown");await press("[data-plan-sw]");await start("14:00");await q(()=>{window.planFail="The car refused the plan"});await press("[data-plan-save]");
 ok("a refused save shows the error, not success, and the plan stays as the car reports it",await q(()=>window.calls.length===0&&card.shadowRoot.textContent.includes("The car refused the plan")&&card._planOn()===false&&card._planFull()===true));
 await car("on","off","23:00:00","07:00:00");
 await q(()=>{delete card._hass.states["switch.s05_charge_schedule_to_full"];card._hass={...card._hass};card._planSheet=true;card._planDraft=null;card._force()});await page.waitForTimeout(500);
 ok("without the switch entity the Until full pill is still there (S05 EV), not pressed while an end time is set", await q(()=>{const f=card.shadowRoot.querySelector("[data-plan-full]");return !!f&&f.getAttribute("aria-pressed")==="false"&&!!card.shadowRoot.querySelector("[data-plan-t=end]")}));
 /* S05 EV: no Until full switch; Until full means a plan with only a start time, as in the car and the Deepal app. */
 await q(()=>{window.calls.length=0;card._hass={...card._hass,companionRequest:async(op,d)=>{if(op==="plan_access")return {can_control:true};window.calls.push([op,d]);return {ok:true}}};card._closeSheet();card._planSheet=true;card._planDraft=null;card._force()});await page.waitForTimeout(500);
 await page.evaluate(()=>card.shadowRoot.querySelector("[data-plan-full]").click());await page.waitForTimeout(300);
 ok("EV: the pill swaps the end time for Until full / No cutoff, says Charging from 23:00 until full and Save is on", await q(()=>{const s=card.shadowRoot;return !s.querySelector("[data-plan-t=end]")&&!!s.querySelector(".cpfb")&&s.querySelector("[data-plan-save]").disabled===false&&s.querySelector(".cpr").textContent.includes("until full")}));
 await page.evaluate(()=>card.shadowRoot.querySelector("[data-plan-save]").click());await page.waitForTimeout(300);
 ok("EV: saving asks the backend for a plan without an end", await q(()=>window.calls.length===1&&window.calls[0][0]==="plan_set"&&window.calls[0][1].start_time==="23:00"&&window.calls[0][1].enabled===true&&window.calls[0][1].no_end===true));
 await q(()=>{window.calls.length=0;card._hass.states["time.s05_charge_schedule_end"]={...card._hass.states["time.s05_charge_schedule_end"],state:"unknown"};card._hass={...card._hass};card._planSheet=true;card._planDraft=null;card._force()});await page.waitForTimeout(500);
 ok("EV: a car plan without an end reopens with Until full pressed, no end field and Save off", await q(()=>{const s=card.shadowRoot;return s.querySelector("[data-plan-full]").getAttribute("aria-pressed")==="true"&&!s.querySelector("[data-plan-t=end]")&&s.querySelector("[data-plan-save]").disabled===true}));
 await page.evaluate(()=>card.shadowRoot.querySelector("[data-plan-full]").click());await page.waitForTimeout(300);
 ok("EV: turning Until full off needs an end time before Save is on", await q(()=>{const s=card.shadowRoot;return !!s.querySelector("[data-plan-t=end]")&&s.querySelector("[data-plan-save]").disabled===true}));
 /* An unavailable end time entity is not an intentionally empty end: only unknown (no end set) is Until full. */
 const endFull=(state)=>q(new Function("const now=new Date().toISOString();card._hass.states['time.s05_charge_schedule_end']={state:"+JSON.stringify(state)+",attributes:{},last_changed:now,last_updated:now,entity_id:'time.s05_charge_schedule_end'};return card._planFull()"));
 ok("EV: an end time that is unknown still means Until full", await endFull("unknown")===true);
 ok("EV: an end time that is unavailable is not Until full", await endFull("unavailable")===false);
 ok("EV: a set end time is not Until full", await endFull("07:00:00")===false);
 await q(()=>{const now=new Date().toISOString();card._hass.states["time.s05_charge_schedule_end"]={state:"07:00:00",attributes:{},last_changed:now,last_updated:now,entity_id:"time.s05_charge_schedule_end"};const {companionRequest,...rest}=card._hass;card._hass=rest;card._closeSheet();card._planSheet=true;card._planDraft=null;card._force()});await page.waitForTimeout(500);
 /* Compact (minimal) and Ultra designs paint the Info tiles their own way: the charge plan is a chip / an item there, shows the
    plan time (or From … with Until full) and opens the same plan window, never Home Assistant's more-info. */
 await q(()=>{card._closeSheet();const now=new Date().toISOString();card._hass.states["switch.s05_charge_schedule_to_full"]={state:"off",attributes:{},last_changed:now,last_updated:now};card._hass={...card._hass};
   card._c.info=["charge_plan","odometer"];card._c.info_order=["charge_plan","odometer",...(card._c.info_order||[]).filter(x=>x!=="charge_plan"&&x!=="odometer")];
   window.moreInfo=[];card.addEventListener("hass-more-info",e=>window.moreInfo.push(e.detail&&e.detail.entityId));card._pageDesign="minimal";card._force();});await page.waitForTimeout(400);
 const plan=(sel)=>q(new Function("return [...card.shadowRoot.querySelectorAll("+JSON.stringify(sel)+")].map(x=>({t:x.textContent,dot:!!x.querySelector('.cpd'),ent:x.getAttribute('data-ent')}))"));
 let cp=await plan(".dz [data-plan]");
 ok("Compact: one charge plan chip with the plan time and the on dot", cp.length===1&&/23:00/.test(cp[0].t)&&/07:00/.test(cp[0].t)&&cp[0].dot);
 await page.evaluate(()=>card.shadowRoot.querySelector(".dz [data-plan]").click());await page.waitForTimeout(400);
 ok("Compact: the chip opens the plan window", await q(()=>card._planSheet===true&&!!card.shadowRoot.querySelector(".cpp [data-plan-t=start]")&&window.moreInfo.length===0));
 await q(()=>{card._closeSheet();card._hass.states["switch.s05_charge_schedule_to_full"]={...card._hass.states["switch.s05_charge_schedule_to_full"],state:"on"};card._hass={...card._hass};card._force();});await page.waitForTimeout(400);
 cp=await plan(".dz [data-plan]");
 ok("Compact: Until full shows From and the start time", cp.length===1&&/From 23:00/.test(cp[0].t)&&!/07:00/.test(cp[0].t));
 await q(()=>{card._pageDesign="ultra";card._force();});await page.waitForTimeout(800);
 const up=await plan(".dz .u-i");
 ok("Ultra: one charge plan item with the plan text and no entity id", up.filter(x=>/From 23:00/.test(x.t)).length===1&&up.every(x=>x.ent!=="undefined"));
 await page.evaluate(()=>[...card.shadowRoot.querySelectorAll(".dz .u-i")].find(x=>/From 23:00/.test(x.textContent)).click());await page.waitForTimeout(400);
 ok("Ultra: the item opens the plan window, not more-info", await q(()=>card._planSheet===true&&window.moreInfo.length===0));
 await q(()=>{card._closeSheet();card._pageDesign=undefined;card._force();});await page.waitForTimeout(300);
 /* Who may change the plan is decided by the backend: a refused user sees a read only window and nothing is sent. */
 await q(()=>{card._hass={...card._hass,companionRequest:async(op)=>{if(op==="plan_access")return window.planAccess||{can_control:true};window.calls.push(["request",op]);return {}}};});
 await q(()=>{window.planAccess={can_control:false,reason:"permission"};window.calls.length=0;card._planSheet=true;card._planDraft=null;card._force()});await page.waitForTimeout(700);
 ok("a refused user: the window says why, fields and the switch are disabled, Save is off", await q(()=>{const s=card.shadowRoot;return !!s.querySelector("[data-plan-denied]")&&s.querySelector("[data-plan-t=start]").disabled&&s.querySelector("[data-plan-sw]").disabled&&s.querySelector("[data-plan-save]").disabled}));
 await page.evaluate(()=>{const b=card.shadowRoot.querySelector("[data-plan-save]");b.removeAttribute("disabled");b.click()});await page.waitForTimeout(300);
 ok("a refused user sends nothing, even with a forced Save", await q(()=>window.calls.length===0));
 await q(()=>{window.planAccess={can_control:true};card._closeSheet();card._planSheet=true;card._planDraft=null;card._force()});await page.waitForTimeout(700);
 ok("an authorized user can edit again", await q(()=>!card.shadowRoot.querySelector("[data-plan-denied]")&&!card.shadowRoot.querySelector("[data-plan-t=start]").disabled));
 /* Owner flow, end to end on the real Charge Plan editor: car has Until full already on and no end; enable Scheduled
    charging, set 14:00, leave Until full and no end time, press Save plan. The mocked backend receives the request
    and answers ok; the confirmed entity state (what Home Assistant reports after the commands) reopens as Until full. */
 await car("off","on","00:00:00","unknown");
 ok("owner flow: the editor opens with Until full chosen, no end field and the plan off", await q(()=>{const s=card.shadowRoot;return s.querySelector("[data-plan-full]").getAttribute("aria-pressed")==="true"&&!s.querySelector("[data-plan-t=end]")&&card._planOn()===false}));
 await press("[data-plan-sw]"); await start("14:00"); await press("[data-plan-save]");
 got=await sent();
 ok("owner flow: Save plan at 14:00 Until full sends one request with no end time: "+got,got===JSON.stringify([untilFull("14:00")]));
 await q(()=>{const now=new Date().toISOString(),set=(id,state)=>{card._hass.states[id]={...card._hass.states[id],entity_id:id,state,last_changed:now,last_updated:now}};set("switch.s05_charge_schedule","on");set("time.s05_charge_schedule_start","14:00:00");set("time.s05_charge_schedule_end","unknown");set("switch.s05_charge_schedule_to_full","on");card._hass={...card._hass};card._closeSheet();card._planSheet=true;card._planDraft=null;card._force()});await page.waitForTimeout(500);
 ok("confirmed state: the plan is on, Until full, and the tile reads From 14:00",await q(()=>card._planOn()===true&&card._planFull()===true&&card._planVal(true,"14:00","",true)==="From 14:00"));
 ok("reopened editor shows the confirmed Until full plan with start 14:00 and no end",await q(()=>{const s=card.shadowRoot;return s.querySelector("[data-plan-full]").getAttribute("aria-pressed")==="true"&&s.querySelector("[data-plan-t=start]").value==="14:00"&&!s.querySelector("[data-plan-t=end]")&&s.querySelector("[data-plan-save]").disabled===true}));
 /* Home Assistant 12-hour formatting changes only the shown clock; the input, the car time zone line and any command stay the same. */
 await q(()=>{window.calls.length=0;card._hass={...card._hass,locale:{language:"en-US",date_format:"MDY",time_format:"12",number_format:"language"}};card._planSheet=true;card._planDraft=null;card._force()});await page.waitForTimeout(400);
 ok("12-hour Home Assistant profile shows 2:00 PM for the same 14:00 plan and keeps Car time zone",await q(()=>{const s=card.shadowRoot;return s.querySelector("[data-plan-sub]").textContent.includes("2:00 PM")&&s.querySelector(".cptz")&&s.querySelector(".cptz").textContent.includes("GMT+02:00")&&s.querySelector("[data-plan-t=start]").value==="14:00"}));
 ok("showing the 12-hour format sends nothing and leaves the confirmed plan unchanged",await q(()=>window.calls.length===0&&card._planOn()===true&&card._planFull()===true));
 /* Removing the card closes an open Charge target window (the Energy tile limit button) and clears the handle. */
 ok("removing the card closes its open Charge target window", await q(()=>{window.ctClosed=0;card._ctWin={close(){window.ctClosed++}};card.remove();return window.ctClosed===1&&card._ctWin===null}));
 ok("no page errors", errs.length===0);if(errs.length)console.log(errs);
 await b.close();server.close();process.exit(fails?1:0);})();

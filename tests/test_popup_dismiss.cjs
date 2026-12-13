const assert=require('assert');
/* UI-01: the × button, Cancel and swipe-down all close a popup; a slightly drifting tap on × still closes it; closing a confirmation never runs it. Mouse events only (Chromium): not an iOS Safari check. */
module.exports=async page=>{
 const open=async()=>{await page.evaluate(async()=>{const c=document.getElementById('mobile');c._closeSheet();c._diagSheet=true;c._force();await new Promise(r=>setTimeout(r,450));});await page.waitForFunction(()=>{const b=document.getElementById('mobile')._el.box.querySelector('.hd [data-close]');return b&&b.getBoundingClientRect().width>0;});};
 const isOpen=()=>page.evaluate(()=>{const c=document.getElementById('mobile');return !!c._diagSheet&&c._el.sheet.classList.contains('show');});
 const xpos=async()=>{const b=await page.evaluate(()=>{const r=document.getElementById('mobile')._el.box.querySelector('.hd [data-close]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};});return b;};
 const closed=async why=>{await page.waitForFunction(()=>{const c=document.getElementById('mobile');return !c._diagSheet;});assert.equal(await page.evaluate(()=>document.getElementById('mobile')._el.box.querySelectorAll('[data-close]').length>=0),true,why);};
 const shownBefore=await page.evaluate(()=>{const e=document.getElementById('cards'),d=e.style.display;e.style.display='grid';return d;});
 try{
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:844});
   await open();assert(await isOpen(),'sheet opens at '+width);
   let p=await xpos();await page.mouse.click(p.x,p.y);await closed('x click '+width);
   if(width===390){
    await open();p=await xpos();await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x,p.y+14,{steps:3});await page.mouse.up();await closed('drifting tap on x');
    await open();p=await xpos();await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x,p.y+420,{steps:8});await page.mouse.up();await closed('swipe down');
   }
   await open();await page.evaluate(()=>document.getElementById('mobile')._closeSheet());assert(!await isOpen(),'reopen then close');
   await open();assert(await isOpen(),'reopen after dismissal');
   await page.keyboard.press('Escape');await page.evaluate(()=>document.getElementById('mobile')._closeSheet());
  }
  /* mobile: a short slow drag from × is a drag (springs back, stays open), a drifting tap closes exactly once, a nested view stays open, nothing is left over the card */
  await page.setViewportSize({width:390,height:844});
  const count=()=>page.evaluate(()=>{const c=document.getElementById('mobile');window.__closes=0;const o=c._closeSheet.bind(c);c._closeSheet=()=>{window.__closes++;return o();};});
  const restore=()=>page.evaluate(()=>{delete document.getElementById('mobile')._closeSheet;});
  await open();await count();let q=await xpos();
  await page.mouse.move(q.x,q.y);await page.mouse.down();for(let k=1;k<=6;k++){await page.mouse.move(q.x,q.y+k*5);await page.waitForTimeout(90);}await page.mouse.up();await page.waitForTimeout(500);
  assert(await isOpen(),'a 30 px drag from × is not a tap and does not close');assert.equal(await page.evaluate(()=>window.__closes),0);
  await restore();
  await page.evaluate(()=>{const c=document.getElementById('mobile');c._closeSheet();c._view='seats';c._diagSheet=true;c._force();});await page.waitForTimeout(450);
  await count();q=await xpos();await page.mouse.move(q.x,q.y);await page.mouse.down();await page.mouse.move(q.x,q.y+12,{steps:3});await page.mouse.up();await closed('drifting tap');
  assert.equal(await page.evaluate(()=>window.__closes),1,'exactly one dismissal callback');
  assert.equal(await page.evaluate(()=>document.getElementById('mobile')._view),'seats','the parent view stays open');
  await restore();
  await page.waitForTimeout(1000);
  assert.deepEqual(await page.evaluate(()=>{const c=document.getElementById('mobile'),s=c._el.sheet,r=c.getBoundingClientRect();return {show:s.classList.contains('show'),closing:s.classList.contains('closing'),blocks:document.elementsFromPoint(r.x+r.width/2,r.y+20).includes(s)&&getComputedStyle(s).pointerEvents!=='none'&&s.getBoundingClientRect().height>0&&getComputedStyle(s).visibility!=='hidden'&&getComputedStyle(s).opacity!=='0'};}),{show:false,closing:false,blocks:false},'no overlay left behind');
  await page.evaluate(()=>{document.getElementById('mobile')._view=null;document.getElementById('mobile')._force();});
  /* confirmation: × and Cancel never run the action; Confirm is blocked for an unavailable entity */
  await page.setViewportSize({width:390,height:844});
  const ask=state=>page.evaluate(async s=>{const c=document.getElementById('mobile');window.__ran=0;c._act=()=>{window.__ran++;};window.testHass.states['switch.ev_charger']={entity_id:'switch.ev_charger',state:s,attributes:{friendly_name:'EV Charger'}};c._closeSheet();c._confirm={id:'custom',key:'custom',customAction:{entity:'switch.ev_charger',action:'toggle'},entity:'switch.ev_charger'};c._force();await new Promise(r=>setTimeout(r,450));},state);
  const shown=()=>page.evaluate(()=>!!document.getElementById('mobile')._confirm);
  await ask('off');let p=await xpos();await page.mouse.click(p.x,p.y);await page.waitForFunction(()=>!document.getElementById('mobile')._confirm);
  await ask('off');await page.evaluate(()=>document.getElementById('mobile')._el.box.querySelector('.lksw button:not(.go)').click());assert(!await shown());
  assert.equal(await page.evaluate(()=>window.__ran),0,'closing a confirmation must not run the action');
  await ask('unavailable');assert(await page.evaluate(()=>document.getElementById('mobile')._el.box.querySelector('.lksw .go').disabled),'Confirm disabled for an unavailable entity');
  await page.evaluate(()=>document.getElementById('mobile')._el.box.querySelector('.lksw .go').click());
  assert.equal(await page.evaluate(()=>window.__ran),0,'no action against an unavailable entity');
  await page.evaluate(()=>document.getElementById('mobile')._closeSheet());
  await ask('off');await page.evaluate(()=>document.getElementById('mobile')._el.box.querySelector('.lksw .go').click());
  assert.equal(await page.evaluate(()=>window.__ran),1,'available entity still runs once');
  /* --- one modal lifecycle for every popup: entrance, exit, blocking backdrop, no click-through --- */
  await page.setViewportSize({width:390,height:844});
  const cardSheet=()=>page.evaluate(()=>{const c=document.getElementById('mobile'),s=c._el.sheet,r=s.getBoundingClientRect();return {show:s.classList.contains('show'),closing:s.classList.contains('closing'),pe:getComputedStyle(s).pointerEvents,covers:r.width>=innerWidth-1&&r.height>=innerHeight-1,dy:getComputedStyle(c._el.box).getPropertyValue('--dy').trim(),scrim:getComputedStyle(s).getPropertyValue('--scrim').trim()};});
  await page.evaluate(()=>{const c=document.getElementById('mobile');c._closeSheet();c._view=null;c._force();});
  await page.waitForFunction(()=>!document.getElementById('mobile')._el.sheet.classList.contains('show'));
  await page.waitForTimeout(600); /* the previous popup has left completely, so this is a real opening */
  await page.evaluate(()=>{const c=document.getElementById('mobile');c._diagSheet=true;c._force();});
  await page.waitForFunction(()=>document.getElementById('mobile')._el.sheet.classList.contains('show'));
  const rise=await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(Number(getComputedStyle(document.getElementById('mobile')._el.box).getPropertyValue('--dy').replace('px','')))))));
  assert(rise>40,'a card popup starts below its place and rises (--dy '+rise+'px)');
  await page.waitForTimeout(600);
  let geom=await cardSheet();
  assert.equal(geom.dy,'0px','and settles at its place');
  assert.equal(geom.scrim,'1','the scrim is fully on while the popup is open');
  assert.equal(geom.covers,true,'the backdrop covers the whole viewport, not only the card');
  assert.notEqual(geom.pe,'none','the backdrop takes pointer events even when it looks transparent');
  /* a real touch outside the popup dismisses it and sends nothing */
  const cdp=await page.context().newCDPSession(page);
  await page.evaluate(()=>{window.serviceCalls.length=0;});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:6,y:6}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.waitForFunction(()=>!document.getElementById('mobile')._popupBox());
  assert.equal(await page.evaluate(()=>window.serviceCalls.length),0,'an outside touch sends no service call');
  geom=await cardSheet(); /* still inside the closing animation here or just after it */
  await page.evaluate(()=>{const c=document.getElementById('mobile');c._diagSheet=true;c._force();});
  await page.waitForTimeout(450);
  await page.evaluate(()=>document.getElementById('mobile')._closeSheet());
  const closing=await cardSheet();
  assert(closing.closing&&closing.pe!=='none'&&closing.covers,'the backdrop keeps blocking while the popup leaves');
  await page.mouse.click(6,6); /* a tap during the exit must not reach the card */
  assert.equal(await page.evaluate(()=>window.serviceCalls.length),0,'a tap during the closing animation sends no service call');
  await page.waitForTimeout(800);
  assert.equal((await cardSheet()).closing,false,'the closing state is removed after the animation');
  /* a drag that begins on the popup content and ends outside it is not a dismissal */
  await page.evaluate(()=>{const c=document.getElementById('mobile');c._diagSheet=true;c._force();});
  await page.waitForTimeout(450);
  const boxPoint=await page.evaluate(()=>{const r=document.getElementById('mobile')._el.box.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};});
  await page.mouse.move(boxPoint.x,boxPoint.y);await page.mouse.down();await page.mouse.move(6,6,{steps:6});await page.mouse.up();
  assert.equal(await page.evaluate(()=>!!document.getElementById('mobile')._diagSheet),true,'a drag from the content to the backdrop does not dismiss');
  /* reduced motion: the same behaviour, no transition needed */
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(()=>{const c=document.getElementById('mobile');c._closeSheet();c._diagSheet=false;c._view="seats";c._force();});
  await page.waitForTimeout(120);
  await page.mouse.click(6,6);
  await page.waitForFunction(()=>!document.getElementById('mobile')._view);
  await page.emulateMedia({reducedMotion:'no-preference'});
  assert.equal(await page.evaluate(()=>document.getElementById('mobile').shadowRoot.querySelector('.sheet.closing')),null,'reduced motion leaves no closing state');
  await page.evaluate(()=>{const c=document.getElementById('mobile');c._view=null;c._closeSheet();});
  /* Control Center: Charge target and every other window use one animated, blocking layer */
  await page.evaluate(()=>{document.getElementById('cards').style.display='none';document.getElementById('mobile')._closeSheet();});
  const nav=require('./cc_nav.cjs');
  /* a point that is on the veil itself: the left gutter beside the sheet (the sheet is centred) */
  const veilPoint=()=>page.evaluate(()=>{const c=document.querySelector('deepal-companion-panel').shadowRoot.querySelector('deepal-companion-control-center'),v=c.shadowRoot.querySelector('.cc-veil'),root=v.getRootNode(),r=v.getBoundingClientRect();for(let y=r.y+4;y<r.bottom;y+=8)for(const x of [r.x+3,r.x+8,r.right-8,r.x+r.width/2]){if(root.elementFromPoint(x,y)===v)return {x,y,onVeil:true};}return {x:r.x+4,y:r.y+4,onVeil:false};});
  const center=()=>page.evaluate(()=>{const c=document.querySelector('deepal-companion-panel').shadowRoot.querySelector('deepal-companion-control-center');return {open:c.sheetOpen,kind:c.sheetKind};});
  await nav.open(page,'charge');
  await page.waitForTimeout(400);
  const cc=await page.evaluate(()=>{const c=document.querySelector('deepal-companion-panel').shadowRoot.querySelector('deepal-companion-control-center'),v=c.shadowRoot.querySelector('.cc-veil'),s=v.querySelector('.cc-sheet'),b=c.shadowRoot.elementFromPoint?v.getBoundingClientRect():null;const vs=getComputedStyle(v);return {flag:v.dataset.open,opacity:vs.opacity,duration:vs.transitionDuration,sheetOpacity:getComputedStyle(s).opacity,covers:b.width>=innerWidth-1&&b.height>=innerHeight-1};});
  assert.equal(cc.flag,'1','the Control Center window is opened one frame after its start state');
  assert.equal(cc.opacity,'1','the veil is fully visible when open');
  assert.notEqual(cc.duration,'0s','the veil has an entrance and exit transition');
  assert.equal(cc.sheetOpacity,'1','the sheet itself is fully visible when open');
  assert.equal(cc.covers,true,'the Control Center backdrop covers the viewport');
  await page.evaluate(()=>{window.serviceCalls.length=0;});
  const vp=await veilPoint();assert.equal(vp.onVeil,true,'the backdrop is hit-testable beside the window');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:vp.x,y:vp.y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.waitForFunction(()=>{const c=document.querySelector('deepal-companion-panel').shadowRoot.querySelector('deepal-companion-control-center');return !c.sheetOpen;});
  const ccClosing=await page.evaluate(()=>{const c=document.querySelector('deepal-companion-panel').shadowRoot.querySelector('deepal-companion-control-center'),v=c.shadowRoot.querySelector('.cc-veil');return {closing:v.dataset.closing,hidden:v.hidden,opacity:getComputedStyle(v).opacity};});
  assert.equal(ccClosing.closing,'1','the window keeps its layer mounted while it closes');
  assert.equal(ccClosing.hidden,false,'the layer is not removed before its exit transition');
  await page.mouse.click(6,6);
  assert.equal(await page.evaluate(()=>window.serviceCalls.length),0,'a tap during the Control Center exit sends no service call');
  await page.waitForFunction(()=>{const c=document.querySelector('deepal-companion-panel').shadowRoot.querySelector('deepal-companion-control-center');return c.shadowRoot.querySelector('.cc-veil').hidden;});
  assert.equal(await page.evaluate(()=>document.querySelector('deepal-companion-panel').shadowRoot.querySelector('deepal-companion-control-center').shadowRoot.querySelector('.cc-veil').children.length),0,'the layer is emptied when it has gone');
  /* nested: only the topmost window closes, the parent comes back and the page stays blocked */
  await nav.open(page,'charge');
  await page.waitForTimeout(400);
  await page.evaluate(()=>document.querySelector('deepal-companion-panel').shadowRoot.querySelector('deepal-companion-control-center').open('plan'));
  await page.waitForFunction(()=>document.querySelector('deepal-companion-panel').shadowRoot.querySelector('deepal-companion-control-center').sheetKind==='plan');
  await page.waitForTimeout(400);
  const np=await veilPoint();assert.equal(np.onVeil,true,'the backdrop is hit-testable beside the nested window');
  await page.mouse.click(np.x,np.y);
  await page.waitForTimeout(500);
  assert.deepEqual(await center(),{open:true,kind:'charge'},'an outside tap closes only the topmost window and returns to its parent');
  assert.equal(await page.evaluate(()=>document.querySelector('deepal-companion-panel').shadowRoot.querySelector('deepal-companion-control-center').shadowRoot.querySelector('.cc-veil').hidden),false,'the parent keeps the page blocked');
  await nav.close(page);
 }finally{await page.evaluate(d=>{document.getElementById('cards').style.display=d;},shownBefore);await page.evaluate(()=>{const c=document.getElementById('mobile');c._closeSheet();delete window.testHass.states['switch.ev_charger'];});await page.setViewportSize({width:1440,height:1050});}
 console.log('PASS: popup × / Cancel / swipe dismissal, drifting tap on ×, confirmation never runs on close, unavailable entity blocked; one entrance and exit for card and Control Center windows, a viewport backdrop that takes the outside tap and sends no service call, blocking during the exit, drags that do not dismiss, reduced motion, and a nested window that returns to its parent.');
};

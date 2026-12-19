const assert=require('assert');
/* The on-screen keyboard in a popup (UI.drawer, source/ui/ui-tools.js). A fake visualViewport stands in for the phone keyboard:
   the layer must follow it while a text field has focus, the focused field must end up fully visible without moving a field
   that is already visible, checkboxes and ranges must not start it, and every listener must be gone after blur or close.
   Chromium cannot prove iOS behaviour; the real-device checks are listed in the 2.1.3 hand-over. Mocked page, no commands. */
module.exports=async page=>{
  const result=await page.evaluate(async()=>{
    const out={},UI=window.__DEEPAL_COMPANION_UI,wait=ms=>new Promise(r=>setTimeout(r,ms)),frames=async n=>{for(let i=0;i<n;i++)await new Promise(r=>requestAnimationFrame(r));};
    const real=Object.getOwnPropertyDescriptor(window,'visualViewport');
    const fake=Object.assign(new EventTarget(),{height:innerHeight,offsetTop:0,adds:0,removes:0});
    const add=fake.addEventListener.bind(fake),rem=fake.removeEventListener.bind(fake);
    fake.addEventListener=(...a)=>{fake.adds++;return add(...a);};fake.removeEventListener=(...a)=>{fake.removes++;return rem(...a);};
    Object.defineProperty(window,'visualViewport',{configurable:true,get:()=>fake});
    const style=document.createElement('style');style.textContent=UI.popupCss+'.cc-veil{position:fixed;inset:0;z-index:99999;display:grid;place-items:end stretch}.cc-sheet{display:flex;flex-direction:column;max-height:calc(100dvh - 10px);min-height:50dvh;background:#222;overflow:hidden}.sh{height:56px;flex:none}.body{overflow:auto;flex:1}.row{height:90px}';
    const veil=document.createElement('div');veil.className='cc-veil';
    veil.innerHTML='<div class="cc-sheet"><div class="sh">Header</div><div class="body">'+Array.from({length:12},(_,i)=>'<label class="row"><span>Field '+i+'</span><input id="f'+i+'" inputmode="decimal"></label>').join('')+'<input id="chk" type="checkbox"><input id="rng" type="range"></div></div>';
    document.head.append(style);document.body.append(veil);
    const drawer=UI.drawer(veil,{box:()=>veil.querySelector('.cc-sheet'),open:()=>true});
    const body=veil.querySelector('.body'),keyboard=(h,top=0)=>{fake.height=h;fake.offsetTop=top;fake.dispatchEvent(new Event('resize'));};
    /* 1. a checkbox or a range never starts keyboard handling */
    veil.querySelector('#chk').focus();await frames(3);out.chk=[veil.hasAttribute('data-kb'),fake.adds];
    veil.querySelector('#rng').focus();await frames(3);out.rng=[veil.hasAttribute('data-kb'),fake.adds];
    /* 2. a field far down: the keyboard opens, the layer follows the visual viewport and the field is visible */
    body.scrollTop=0;const f9=veil.querySelector('#f9');f9.focus();await frames(2);keyboard(innerHeight-300,40);await frames(3);await wait(30);
    const r=f9.closest('label').getBoundingClientRect(),vr=veil.getBoundingClientRect(),h=veil.querySelector('.sh').getBoundingClientRect();
    out.layer=[veil.hasAttribute('data-kb'),Math.round(vr.top),Math.round(vr.height),fake.height+0,fake.offsetTop+0];
    out.field=[Math.round(r.top),Math.round(r.bottom),Math.round(h.bottom),Math.round(fake.offsetTop+fake.height)];
    out.listeners=[fake.adds,fake.removes];
    /* 3. a field that is already visible does not move the scroller */
    const f9scroll=body.scrollTop;veil.querySelector('#f8').focus();await frames(2);await wait(160);keyboard(innerHeight-300,40);await frames(3);
    out.stay=[f9scroll,body.scrollTop,Math.round(veil.querySelector('#f8').closest('label').getBoundingClientRect().top)];
    /* 4. blur: the layout returns and nothing is left listening */
    document.activeElement.blur();keyboard(innerHeight,0);await wait(220);
    out.after=[veil.hasAttribute('data-kb'),veil.style.getPropertyValue('--kb-top'),veil.style.getPropertyValue('--kb-h'),fake.adds,fake.removes,Math.round(veil.getBoundingClientRect().height)===innerHeight];
    /* 5. closing with the keyboard up clears it */
    veil.querySelector('#f1').focus();await frames(2);keyboard(innerHeight-300);await frames(3);const open=veil.hasAttribute('data-kb');
    await new Promise(r=>drawer.leave(r));out.closed=[open,veil.hasAttribute('data-kb'),fake.adds===fake.removes];
    veil.remove();style.remove();if(real)Object.defineProperty(window,'visualViewport',real);else delete window.visualViewport;
    return out;
  });
  assert.deepStrictEqual(result.chk,[false,0],'a checkbox does not start keyboard handling');
  assert.deepStrictEqual(result.rng,[false,0],'a range does not start keyboard handling');
  assert.equal(result.layer[0],true,'the layer is marked while the keyboard is open');
  assert.equal(result.layer[1],result.layer[4],'the layer starts at the top of the visual viewport');
  assert.equal(result.layer[2],result.layer[3],'the layer is as tall as the visual viewport');
  assert.ok(result.field[0]>=result.field[2]&&result.field[1]<=result.field[3],'the focused field is fully visible below the header and above the keyboard: '+JSON.stringify(result.field));
  assert.deepStrictEqual(result.listeners,[2,0],'two viewport listeners exist while a field has focus');
  assert.equal(result.stay[0],result.stay[1],"a field that is already visible does not move the scroller");
  assert.deepStrictEqual(result.after.slice(0,3),[false,'',''],'the layout returns after blur');
  assert.equal(result.after[3],result.after[4],'every viewport listener is removed after blur');
  assert.equal(result.after[5],true,'the layer covers the screen again');
  assert.deepStrictEqual(result.closed,[true,false,true],'closing the window with the keyboard up clears it and its listeners');
};

  if(get()?.companionRequest&&!options.chartOnly){
    const tabs=document.createElement("div");tabs.className="en-cost-tabs";
    tabs.innerHTML='<button data-en-mode="energy" aria-pressed="true">'+esc(T("Energy"))+'</button><button data-en-mode="costs" aria-pressed="false">'+esc(T("Costs"))+'</button>';
    d.insertBefore(tabs,body());
    if(card._compOpenCosts){card._compOpenCosts=false;costView=true;tabs.querySelectorAll("button").forEach(n=>n.setAttribute("aria-pressed",String(n.dataset.enMode==="costs")));}
    /* The Costs tab ends with Charging profiles & tariffs. That editor belongs to the Energy tab, so the panel switches
       there first and opens it in place. */
    d.addEventListener("click",async event=>{
      if(!costView||!event.target.closest?.('[data-cc="profiles"][data-cc-tab="energy"]'))return;
      event.preventDefault();
      if(costs.dirty||costs.saving){
        costs.message=T("Save or close the location editor first.");const status=costs.editorNode?.querySelector("[role=status]");
        if(status){status.hidden=false;status.textContent=costs.message;}return;
      }
      /* where to come back to: the same tab, the same period and the same place in the list */
      costs.returnTo={scroll:d.scrollTop};
      costView=false;
      tabs.querySelectorAll("button").forEach(n=>n.setAttribute("aria-pressed",String(n.dataset.enMode==="energy")));
      body().innerHTML=LOAD();
      await run(true,true);
      if(costView||!d.isConnected)return;
      costs.editor="profiles";costs.renderEditor();
    });
    tabs.addEventListener("click",event=>{
      const button=event.target.closest("[data-en-mode]");if(!button)return;
      if(costs.dirty||(button.dataset.enMode==="costs"&&costs.editor==="profiles"&&(costs.autoTimer||costs.saving))){costs.message=T("Save or close the location editor first.");const status=costs.editorNode?.querySelector("[role=status]");if(status){status.hidden=false;status.textContent=costs.message;}return;}
      costView=button.dataset.enMode==="costs";
      if(costView&&costs.editor==="profiles")costs.editor=null; /* Charging profiles live on the Energy tab only */
      if(!costView)costs.returnTo=null;
      tabs.querySelectorAll("button").forEach(n=>n.setAttribute("aria-pressed",String(n===button)));
      body().innerHTML=LOAD();run(true,true);
    });
    /* Closing the profiles editor that the Costs tab opened returns there, at the period and place it was left */
    costs.onEditorClosed=what=>{
      const back=costs.returnTo;if(what!=="profiles"||!back)return;
      costs.returnTo=null;costView=true;costs.editor=null;
      tabs.querySelectorAll("button").forEach(n=>n.setAttribute("aria-pressed",String(n.dataset.enMode==="costs")));
      body().innerHTML=LOAD();
      run(true,true).then(()=>{if(d.isConnected)requestAnimationFrame(()=>{d.scrollTop=back.scroll||0;});});
    };
  }
  /* costs tab timeline: month navigator and the tap/keyboard read-out of the cost-per-week chart */
  const cctShow=(g)=>{const tip=g?.closest('.cct-chart')?.querySelector('.cct-tip');if(!tip)return;tip.textContent=g.dataset.tip||'';tip.hidden=!g.dataset.tip;g.closest('svg').querySelectorAll('[data-cct-week]').forEach(n=>n.classList.toggle('on',n===g));};
  d.addEventListener("click",event=>{
    const week=event.target.closest?.('[data-cct-week]');if(week){cctShow(week);return;}
    const button=event.target.closest?.('[data-cct-month]');if(!button||button.disabled||!costView)return;
    if(costs.dirty){const status=d.querySelector(".cc-editor [role=status]");if(status){status.hidden=false;status.textContent=T("Save or close the editor before changing dates.");}return;}
    /* an open refuelling editor or Add form with typed values keeps the month: changing it would drop what was typed */
    if([...d.querySelectorAll(".fh-x .fh-edit input")].some(input=>input.value!==input.defaultValue)){const status=d.querySelector(".fh-x [data-fh-status]");if(status){status.hidden=false;status.setAttribute("role","status");status.textContent=T("Save or close the editor before changing dates.");}return;}
    const view=window.__DEEPAL_COMPANION_FUEL?.view(card);if(view)view.month=Number(button.dataset.cctMonth);
    startPeriodLoading();run(true,true);
  });
  d.addEventListener("keydown",event=>{
    const week=event.target.closest?.('[data-cct-week]');if(!week)return;
    if(event.key==="Enter"||event.key===" "){event.preventDefault();cctShow(week);return;}
    if(!["ArrowLeft","ArrowRight"].includes(event.key))return;event.preventDefault();
    const all=[...week.closest('svg').querySelectorAll('[data-cct-week]')],i=Math.max(0,Math.min(all.length-1,all.indexOf(week)+(event.key==="ArrowRight"?1:-1)));all[i].focus();cctShow(all[i]);
  });
  /* the refuelling editor in the costs tab: a focused field is brought to the middle of the view, again when the on-screen
     keyboard resizes the viewport, so the keyboard never covers it (the room below is the .cct padding in the CSS) */
  const vv=window.visualViewport;let vvFit=null;
  const fit=field=>{if(!field?.isConnected)return;field.scrollIntoView?.({block:"center",behavior:matchMedia?.("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});};
  d.addEventListener("focusin",event=>{
    const field=event.target;if(!field.matches?.('.cct .fh-edit input'))return;
    requestAnimationFrame(()=>fit(field));
    if(vv){if(vvFit)vv.removeEventListener("resize",vvFit);vvFit=()=>{vv.removeEventListener("resize",vvFit);vvFit=null;if(field.getRootNode()?.activeElement===field)fit(field);};vv.addEventListener("resize",vvFit);}
  });
  const vvStop=()=>{if(vvFit){vv.removeEventListener("resize",vvFit);vvFit=null;}};
  d.addEventListener("focusout",event=>{if(!event.relatedTarget?.matches?.('.cct .fh-edit input'))vvStop();});
  {const cleanup=d.energyCleanup;d.energyCleanup=()=>{vvStop();cleanup?.();};} /* the sheet's cleanup (energy.js) also drops a waiting keyboard listener */
  /* ── Costs tab: the shared custom date range (frontend/date-range.js) ──
     Custom opens the same calendar as the Energy popup. The applied window drives every number of the tab and is saved in
     its own place per user, vehicle and workspace (`cardcosts`), apart from the month of All sessions. */
  const costVehKey=()=>card._c?.prefix||"s05";
  const costDrReady=()=>window.__DEEPAL_COMPANION_DATE_RANGE?Promise.resolve(window.__DEEPAL_COMPANION_DATE_RANGE):import("/deepal_companion/frontend/date-range.js?v=2.1.2&rev=20261212-07").then(()=>window.__DEEPAL_COMPANION_DATE_RANGE).catch(()=>null);
  const costDrCss=()=>{const M=window.__DEEPAL_COMPANION_DATE_RANGE;if(!M||d.querySelector("style[data-dr]"))return;const s=document.createElement("style");s.dataset.dr="1";s.textContent=M.CSS;d.append(s);};
  const costLang=()=>get()?.locale?.language||get()?.language||"en";
  const costSay=text=>{const status=d.querySelector(".cc-editor [role=status]")||d.querySelector("[data-cct-status]");if(status){status.hidden=false;status.textContent=text;}};
  const costPaintNav=()=>{const nav=body()?.querySelector(".cct-nav"),tl=costs.tl;if(!nav||!tl)return;nav.innerHTML=costNav(tl,{...(costs.ctx||{}),lang:costLang()});costMountRange();};
  /* mounted after every render of the tab while the editor is open; nothing is requested until Apply */
  const costMountRange=()=>{
    const tl=costs.tl,host=body()?.querySelector("[data-dr-host]");
    costs.drEditor?.destroy();costs.drEditor=null;
    if(!costs.drOpen||!host||!tl)return false;
    const M=window.__DEEPAL_COMPANION_DATE_RANGE;if(!M){costs.drOpen=false;return false;}
    costDrCss();
    const cur=costs.range;
    costs.drEditor=M.editor(host,{t:T,lang:costLang(),tz:K.haFmt(get()).timeZone,from:(cur||costs.lastRange)?.from||"",to:(cur||costs.lastRange)?.to||"",
      onCancel:()=>{costs.drOpen=false;costs.drEditor=null;if(tl)tl.editor=false;costPaintNav();},
      onApply:async(from,to)=>{
        try{
          const w=await M.resolve(get(),from,to);if(!d.isConnected)return false;
          costs.range={from:w.from,to:w.to,start:w.start*1000,end:w.end*1000,days:w.days};
          costs.lastRange={from:w.from,to:w.to}; /* Custom opens these dates again after Monthly */
          costs.drOpen=false;costs.drEditor=null;if(tl)tl.editor=false;
          M.save(get(),costVehKey(),"cardcosts",{mode:"custom",from:w.from,to:w.to});
          startPeriodLoading();run(true,true);return true;
        }catch(error){return {error:tError(error?.message||String(error))};}
      }});
    costs.drEditor?.focus();
    return true;
  };
  d.addEventListener("click",event=>{
    if(!costView)return;
    const mode=event.target.closest?.("[data-cct-mode]");
    if(mode){
      event.stopImmediatePropagation(); /* the Energy tab's own date handler never sees this click */
      if(costs.dirty||costs.saving){costSay(T("Save or close the location editor first."));return;}
      const want=mode.dataset.cctMode;
      if(want==="custom"&&costs.drOpen)return;
      costDrReady().then(M=>{
        if(!M||!d.isConnected)return;
        if(want==="custom"){costs.drOpen=true;if(costs.tl)costs.tl.editor=true;costPaintNav();return;}
        costs.drOpen=false;costs.drEditor?.destroy();costs.drEditor=null;if(costs.tl)costs.tl.editor=false;
        if(costs.range){costs.range=null;M.save(get(),costVehKey(),"cardcosts",M.withLast({mode:"month"},costs.lastRange));startPeriodLoading();run(true,true);}
        else costPaintNav();
      });
      return;
    }
    if(event.target.closest?.("[data-dr-edit]")){
      event.stopImmediatePropagation();
      costDrReady().then(()=>{costs.drOpen=true;if(costs.tl)costs.tl.editor=true;costPaintNav();});
    }
  });

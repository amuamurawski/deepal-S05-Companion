      if(costView&&hass.companionRequest){
        await costs.load();
        /* one window for charging and refuelling: the month that lives in the fuel view state (so a refuelling saved in
           another month follows it), or the shared custom range the calendar resolved. */
        const FU=window.__DEEPAL_COMPANION_FUEL,F=K.haFmt(hass),view=FU?.view(card),monthOf=t=>FU?FU.monthStart(F,t):new Date(new Date(t).getFullYear(),new Date(t).getMonth(),1).getTime(),M=window.__DEEPAL_COMPANION_DATE_RANGE;
        /* the saved choice of this workspace (its own: not the month of All sessions), once: a preset or the last valid range */
        if(!costs.drPrefLoaded){
          costs.drPrefLoaded=true;
          if(M){try{const pick=(await M.load(hass,costVehKey())).cardcosts;if(my!==reqId||stop)return;costs.lastRange=M.lastOf(pick);if(pick&&pick.mode==="custom"&&typeof pick.from==="string"&&typeof pick.to==="string"){const w=await M.resolve(hass,pick.from,pick.to);costs.range={from:w.from,to:w.to,start:w.start*1000,end:w.end*1000,days:w.days};}else if(pick&&pick.mode==="month")costs.range=null;}catch(_){costs.range=null;}}
          if(my!==reqId||stop)return;
        }
        const custom=costs.range,month=custom?custom.start:(view?.month&&view.month<=real?view.month:monthOf(real)),next=custom?Math.min(real,custom.end):monthOf(month+32*86400000),prev=custom?null:monthOf(month-86400000);
        /* every total of the tab, the distance and the cost per km are the backend's (expenses_get); the rows only fill the list and the chart */
        const until=Math.min(next-1,real),readExpenses=()=>hass.companionRequest("expenses_get",{start_time:new Date(month).toISOString(),end_time:new Date(until).toISOString(),distance:true}).catch(()=>null);
        const [available,fuel,expenses]=await Promise.all([EN.loadChargingSessions(card),FU?.loadMonth?FU.loadMonth(card,month,next):null,readExpenses()]);
        if(my!==reqId||stop||!d.isConnected)return; /* a detached sheet sends no odometer request */
        const charges=available.rows;
        const m={chg:charges,days:[],t0:charges.length?charges[0].s:real,now:real};
        const ctx={cap,lang:hass.locale?.language||hass.language||"en",fmt:F,now:real,currency:hass.config?.currency};
        const tl={start:month,end:Math.min(next,real),month,next,prev,now:real,mode:custom?"custom":"month",range:custom,editor:!!costs.drOpen,fuel,expenses,fm:fuel&&!fuel.error?FU.fmt(hass,fuel.currency):null,money:v=>costs.money(v),canEdit:hass.user?.is_admin!==false,css:FU?.css||"",
          name:g=>{const r=costs.record(g)||g.assignment;return r?.profile?profileName(r.profile):"";}};
        costs.tl=tl;costs.ctx=ctx;
        /* after a price change: the new totals are read from the backend before they are shown */
        let current=true; /* the first paint follows the read above */
        m.costTimeline={paint:async()=>{if(!current){const fresh=await readExpenses();if(costs.tl!==tl)return;tl.expenses=fresh; /* a failed read: the old total no longer matches the prices, so it is unknown */}current=false;const top=body()?.querySelector('.cct-top');if(top)top.innerHTML=costTimelineTop(m.chg,tl,ctx);}};
        costs.archiveOnly=true;
        body().innerHTML=renderCostTimeline(charges,tl,ctx);
        if(available.warning){const note=document.createElement("p");note.className="cc-info";note.textContent=available.warning;body().prepend(note);}
        costMountRange(); /* the calendar editor sits in the navigator, above the totals */
        if(fuel&&!fuel.error){ /* plug-in hybrid: one list, the charges mixed with the refuellings (their editors stay the fuel module's) */
          await FU.mountHistory(body(),card,{data:fuel,host:body().querySelector('.cct-fuel'),merge:{title:T("Transactions"),rows:costTimelineCharges(charges,tl,ctx),note:costTimelineCount} /* the same title a battery-only car gets, and true after the window moves */,reload:()=>run(false,true)});
          if(my!==reqId||stop)return;
        }
        costs.decorate(m,ctx);
        return;
      }
      costs.archiveOnly=false;

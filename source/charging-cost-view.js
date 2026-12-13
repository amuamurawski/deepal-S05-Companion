/* The costs tab, one timeline: a period navigator (one month, or the shared custom date range), one period total split
   Electricity · Fuel, one chart of the cost per bucket (charging and refuelling columns together) and one list of the
   period's charges and refuellings ("This month" for a month). Charging profiles stay on the Energy tab.
   Every amount is the backend's: a session's pricing.cost and the refuel_list rows and summary. A missing price is counted
   as unpriced and never as 0; the period total only adds those confirmed amounts. Fuel appears only when the backend
   reports refuelling data (a plug-in hybrid); an electric car sees electricity alone.

   The window is [start, end): one calendar month, or the range the shared calendar resolved. The chart resolution follows
   the length of the window (parts of a day, days, weeks or months), so a year never draws more than 62 columns, and every
   total is the same arithmetic whatever the columns are. */
/* the window of a timeline: an explicit start/end, else the month the older callers pass */
function costBounds(tl){
  const s=Number.isFinite(tl.start)?tl.start:tl.month,e=Number.isFinite(tl.end)?tl.end:tl.next;
  return {s:Number.isFinite(s)?s:0,e:Number.isFinite(e)?e:0};
}
/* the column length for a window: up to 2 days in six-hour parts, up to 2 weeks in days, up to about 4 months in weeks,
   and months for a longer window; never more than 62 columns */
function costUnit(s,e){
  const days=Math.max(1,(e-s)/864e5);
  return days<=2?"hour":days<=14?"day":days<=120?"week":"month";
}
function costSteps(s,e,unit,ctx){
  const F=ctx.fmt,day=(t,n)=>{if(F?.dayStart)return F.dayStart(t,n);const d=new Date(t),x=new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);return x.getTime();};
  const monthStart=t=>{if(F?.timeZone){const n=Number(new Intl.DateTimeFormat("en-CA",{day:"numeric",timeZone:F.timeZone}).format(new Date(t)));return day(t,-(n-1));}const d=new Date(t);return new Date(d.getFullYear(),d.getMonth(),1).getTime();};
  const next=at=>unit==="hour"?at+6*36e5:unit==="day"?day(at,1):unit==="week"?day(at,7):monthStart(monthStart(at)+32*864e5);
  const out=[];let at=unit==="month"?monthStart(s):day(s,0);
  while(at<e&&out.length<62){const n=next(at);out.push({t:at,end:Math.min(n,e),next:n,el:0,fu:0,miss:0,elN:0,fuN:0,elFree:0,est:false});at=n;}
  return out;
}
/* the window's buckets with their confirmed electricity and fuel, the unpriced counts and the energy behind the cost */
function costTimelineData(charges,tl,ctx){
  const {s,e}=costBounds(tl),unit=costUnit(s,e),steps=costSteps(s,e,unit,ctx);
  const at=t=>{for(let i=steps.length-1;i>=0;i--)if(t>=steps[i].t)return steps[i];return null;};
  const r={steps,unit,el:0,elPriced:0,elFree:0,elMissing:0,estimated:false,kwh:0,kwhEach:true,sessions:0,fuel:null,fuelMissing:0,fuelCount:0,foreign:false};
  const cur=c=>String(c||"").toUpperCase(),home=cur(ctx.currency); /* a refuelling saved in another currency is never added to this currency's totals or bars */
  for(const g of charges){
    if(g.live||!(g.s>=s&&g.s<e))continue;
    const step=at(g.s),cost=g.pricing?.cost,energy=Number.isFinite(g.pricing?.energy)?g.pricing.energy:Number.isFinite(g.kwh)&&g.kwh>0?g.kwh:null;
    r.sessions++;
    if(energy!==null){r.kwh+=energy;if(!Number.isFinite(g.pricing?.energy))r.kwhEach=false;}
    if(Number.isFinite(cost)){
      r.el+=cost;r.elPriced++;if(g.pricing.free===true)r.elFree++;
      if(step){step.el+=cost;step.elN++;if(g.pricing.free===true)step.elFree++;}
      if(g.pricing.cost_estimated){r.estimated=true;if(step)step.est=true;}
    }else{r.elMissing++;if(step)step.miss++;}
  }
  if(tl.fuel){
    const sum=tl.fuel.summary||{};r.fuelCount=sum.count||0;r.fuelMissing=sum.unpriced_count||0;
    r.fuel=r.fuelCount&&Number.isFinite(sum.cost)?sum.cost:null;
    for(const row of tl.fuel.rows||[]){const other=!!(home&&cur(row.currency)&&cur(row.currency)!==home);if(other)r.foreign=true;const step=at(row.t);if(!step||other)continue;if(Number.isFinite(row.total)){step.fu+=row.total;step.fuN++;}else step.miss++;}
    if(r.foreign)r.fuel=null;
  }
  return r;
}
/* Every recorded session is confirmed free and there is no other money in the window: no chart to draw, one compact summary
   instead. A missing price, a paid refuelling or a refuelling in another currency is not this state and keeps the chart. */
function costFreeOnly(s,fuelFailed){
  return !fuelFailed&&!s.foreign&&!s.fuelMissing&&!(Number.isFinite(s.fuel)&&s.fuel>0)&&s.elPriced>0&&s.elMissing===0&&s.elFree===s.elPriced&&s.sessions===s.elPriced;
}
/* the part that depends on the charging prices: repainted alone after a profile save (the refuelling list keeps its editors) */
function costTimelineTop(charges,tl,ctx){
  const s=costTimelineData(charges,tl,ctx),fuelFailed=!!tl.fuel?.error,fuelOn=!!tl.fuel&&!fuelFailed,fm=tl.fm,money=tl.money;
  const sameCurrency=!s.foreign; /* per refuelling: row.currency is the currency it was saved in (the list's currency is only today's HA currency) */
  const fuelKnown=fuelOn&&s.fuel!==null,known=s.elPriced>0||fuelKnown,missing=s.elMissing+s.fuelMissing;
  const total=known&&sameCurrency&&!fuelFailed?s.el+(fuelKnown?s.fuel:0):null; /* a failed fuel read: no total and no cost per km, never the electricity alone */
  /* cost per km: the window total above divided by the odometer distance of the window (shown only with a known, fully priced
     total and at least 1 km: with unpriced items it would be understated; never 0) */
  const km=tl.km,perKm=total!==null&&!missing&&Number.isFinite(km)&&km>=1?'<small class="cct-km">'+esc((s.estimated?"≈ ":"")+money(total/km)+" / km · "+new Intl.NumberFormat(ctx.lang||"en",{maximumFractionDigits:0}).format(km)+" km")+'</small>':"";
  let html='<div class="cct-side"><div class="cct-sum"><div><small>'+esc(T("Total cost"))+'</small><b>'+(total!==null?(s.estimated?"≈ ":"")+esc(money(total)):"—")+'</b>'+perKm+'</div>'+(fuelFailed?'<span class="cct-pend">'+esc(T("Fuel costs could not be loaded."))+'</span>':missing?'<span class="cct-pend">'+esc(T("{0} unpriced",missing))+'</span>':"")+'</div>';
  if(fuelOn&&total>0&&s.el+(fuelKnown?s.fuel:0)>0){const e=Math.round(s.el/(s.el+(fuelKnown?s.fuel:0))*1000)/10;html+='<div class="cct-split" aria-hidden="true"><i class="e" style="width:'+e+'%"></i><i class="f" style="width:'+(100-e)+'%"></i></div>';}
  html+='<div class="cct-lg"><span class="e">'+esc(T("Electricity"))+'<em>'+(s.elPriced?(s.estimated?"≈ ":"")+esc(money(s.el)):"—")+'</em></span>'+(fuelOn?'<span class="f">'+esc(T("Fuel"))+'<em>'+(fuelKnown?esc(fm.money(s.fuel)):"—")+'</em></span>':"")+'</div>';
  const steps=s.steps,max=Math.max(0,...steps.map(w=>w.el+w.fu));
  if(costFreeOnly(s,fuelFailed)){
    const kwh=new Intl.NumberFormat(ctx.lang||"en",{minimumFractionDigits:1,maximumFractionDigits:1});
    return html+'</div><section class="cct-chart cct-free" aria-label="'+esc(T("Free charging"))+'"><div class="cct-chart-hd">'+esc(T("Free charging"))+'</div><dl class="cct-free-list">'
      +'<div><dt>'+esc(T("Charging sessions"))+'</dt><dd>'+esc(String(s.sessions))+'</dd></div>'
      +'<div><dt>'+esc(T("Energy"))+'</dt><dd>'+esc((s.kwhEach?"":"≈ ")+kwh.format(s.kwh)+" kWh")+'</dd></div>'
      +'<div><dt>'+esc(T("Total cost"))+'</dt><dd>'+esc(money(0))+'</dd></div></dl>'
      +'<p class="cct-free-note">'+esc(T("Every charging session in this period is free."))+'</p></section>';
  }
  if(!max&&!steps.some(w=>w.miss))return html+'<p class="cc-hint cct-empty">'+esc(tl.mode==="custom"?T("No costs recorded in this period."):T("No costs recorded this month."))+'</p></div>';
  /* one wide column per bucket: electricity below, fuel stacked on top, the bucket total above; a bucket with only unpriced
     items says "—", never 0; a priced part is never thinner than 3 units */
  const n=Math.max(1,steps.length),L=8,R=332,B=140,slot=(R-L)/n,w=Math.min(56,slot*.62),scale=max?104/max:0;
  const label=T(s.unit==="hour"?"Cost per hour":s.unit==="day"?"Cost per day":s.unit==="week"?"Cost per week":"Cost per month");
  const tall=v=>v>0?Math.max(3,v*scale):0,tz=ctx.fmt?.timeZone,dm=t=>ctx.fmt?.dm?ctx.fmt.dm(t):"";
  const range=(a,b)=>{try{return new Intl.DateTimeFormat(ctx.lang||"en",{day:"numeric",month:"short",...(tz?{timeZone:tz}:{})}).formatRange(new Date(a),new Date(b-1));}catch(_){return a===b?dm(a):dm(a)+"–"+dm(b);}};
  const day=t=>{try{return new Intl.DateTimeFormat(ctx.lang||"en",{day:"numeric",...(tz?{timeZone:tz}:{})}).format(new Date(t));}catch(_){return "";}};
  const hour=t=>{try{return new Intl.DateTimeFormat(ctx.lang||"en",{hour:"2-digit",minute:"2-digit",...(tz?{timeZone:tz}:{})}).format(new Date(t));}catch(_){return "";}};
  const month=t=>{try{return new Intl.DateTimeFormat(ctx.lang||"en",{month:"short",...(tz?{timeZone:tz}:{})}).format(new Date(t));}catch(_){return "";}};
  const title=k=>s.unit==="hour"?hour(k.t)+"–"+hour(k.end):s.unit==="day"?day(k.t):s.unit==="week"?range(k.t,k.end):month(k.t);
  const axis=k=>s.unit==="hour"?hour(k.t):s.unit==="day"||s.unit==="week"?day(k.t):month(k.t);
  const tip=k=>[title(k),T("Electricity")+" "+(k.elN?(k.elFree===k.elN?T("Free"):(k.est?"≈ ":"")+money(k.el)):"—"),fuelOn?T("Fuel")+" "+(k.fuN?fm.money(k.fu):"—"):"",k.miss?T("{0} unpriced",k.miss):""].filter(Boolean).join(" · ");
  const head=k=>k.elN+k.fuN?(k.elFree===k.elN&&!k.fuN?T("Free"):(k.est?"≈ ":"")+money(k.el+k.fu)):k.miss?"—":"";
  const bars=steps.map((k,i)=>{
    const x=L+i*slot+(slot-w)/2,cx=(x+w/2).toFixed(1),he=tall(k.el),hf=tall(k.fu),text=head(k),t=tip(k);
    return '<g class="cct-wk" data-cct-week="'+i+'" data-tip="'+esc(t)+'" tabindex="0" role="button" aria-label="'+esc(t)+'"><rect class="hit" x="'+(L+i*slot).toFixed(1)+'" y="0" width="'+slot.toFixed(1)+'" height="'+(B+22)+'" rx="8" fill="transparent"/>'
      +(he>0?'<rect class="e" x="'+x.toFixed(1)+'" y="'+(B-he).toFixed(1)+'" width="'+w.toFixed(1)+'" height="'+he.toFixed(1)+'" rx="3"/>':"")
      +(hf>0?'<rect class="f" x="'+x.toFixed(1)+'" y="'+(B-he-hf).toFixed(1)+'" width="'+w.toFixed(1)+'" height="'+hf.toFixed(1)+'" rx="3"/>':"")
      +(text?'<text class="tv" x="'+cx+'" y="'+Math.max(10,B-he-hf-6).toFixed(1)+'" text-anchor="middle" font-size="9">'+esc(text)+'</text>':"")
      +(k.miss?'<circle cx="'+cx+'" cy="'+(B+5)+'" r="2"/>':"")
      +'<text x="'+cx+'" y="'+(B+18)+'" text-anchor="middle" fill="currentColor" font-size="9">'+esc(axis(k))+'</text><title>'+esc(t)+'</title></g>';
  }).join("");
  return html+'</div><section class="cct-chart"><div class="cct-chart-hd">'+esc(T("Expense breakdown"))+'</div><svg viewBox="0 0 340 '+(B+24)+'" role="group" aria-label="'+esc(label)+'"><line x1="'+L+'" y1="'+B+'" x2="'+R+'" y2="'+B+'" stroke="currentColor" opacity=".2"/>'+bars+'</svg><p class="cct-tip" role="status" hidden></p></section>';
}
/* the period's charges as rows in the refuelling row layout (.fh-row), mixed with the refuellings by date, newest first.
   The cost is the backend's pricing.cost: Free only for a confirmed 0, Not priced when it is missing; never computed here. */
function costTimelineCharges(charges,tl,ctx){
  const {s,e}=costBounds(tl),F=ctx.fmt,money=tl.money,kwh=new Intl.NumberFormat(ctx.lang||"en",{minimumFractionDigits:1,maximumFractionDigits:1});
  return charges.filter(g=>!g.live&&g.s>=s&&g.s<e).map(g=>{
    const p=g.pricing||{},energy=Number.isFinite(p.energy)?p.energy:Number.isFinite(g.kwh)&&g.kwh>0?g.kwh:null,name=tl.name?.(g)||"";
    const when=(F?.dm?F.dm(g.s):"")+" · "+(F?.hm?F.hm(g.s).replace(/ /g,"\u00a0"):""),batteryOnly=!Number.isFinite(p.energy)&&energy!==null,sub=[energy!==null?(batteryOnly?T("{0} kWh added to battery (estimated)",kwh.format(energy)):(p.estimated===false?"":"≈ ")+kwh.format(energy)+" kWh"):"",name].filter(Boolean).join(" · ")||T("Charging");
    const cost=Number.isFinite(p.cost)?p.cost:null,free=p.free===true,waiting=cost===null&&g.origin==="recorder"&&!g.pricing,missingText=waiting?T("Waiting to be archived"):T("Not priced"),tag=(text,free)=>'<span class="fh-mk cct-tag'+(free?' free':'')+'">'+esc(text)+'</span>';
    const value=cost===null?tag(missingText):free?tag(T("Free"),true):'<b>'+(p.cost_estimated?"≈ ":"")+esc(money(cost))+'</b>';
    const said=[when,sub,cost===null?missingText:free?T("Free"):money(cost)].join(", ");
    return {t:g.s,html:'<div class="fh-row cct-c" role="listitem" data-charge="'+esc(String(g.s))+'" tabindex="0" aria-label="'+esc(said)+'"><span class="fh-ic">'+ico("bolt")+'</span><div class="fh-m"><b>'+esc(when)+'</b><small>'+esc(sub)+'</small></div><div class="fh-v">'+value+'</div><span></span></div>'};
  });
}
function costTimelineCount(n){return n===1?T("1 entry"):T("{0} entries",n);}
/* an electric car (no refuelling data): the list holds the charges alone, in the same row layout */
function costTimelineList(items,tl){
  if(!items.length)return "";
  const rows=items.slice().sort((a,b)=>b.t-a.t);
  return (tl.css?'<style>'+tl.css+'</style>':"")+'<section class="fh-fuel cct-list" aria-label="'+esc(T("Transactions"))+'"><div class="fh-hd"><b>'+esc(T("Transactions"))+'</b><small>'+esc(costTimelineCount(rows.length))+'</small></div><div class="fh-list" role="list">'+rows.map(r=>r.html).join("")+'</div></section>';
}
/* the period navigator: Monthly | Custom, then the month's arrows and name, or the applied range with its day count and
   edit button. The editor itself is mounted by the caller in [data-dr-host]. */
function costNav(tl,ctx){
  const M=window.__DEEPAL_COMPANION_DATE_RANGE,custom=tl.mode==="custom"&&!!tl.range,lang=ctx.lang,tz=ctx.fmt?.timeZone;
  const monthLabel=new Intl.DateTimeFormat(lang||"en",{month:"long",year:"numeric",...(tz?{timeZone:tz}:{})}).format(new Date((Number.isFinite(tl.month)?tl.month:0)+86400000));
  const text=custom&&M?M.label(tl.range.from,tl.range.to,lang,tz,tl.range.from.slice(0,4)!==tl.range.to.slice(0,4)):custom?tl.range.from+" – "+tl.range.to:"";
  const mode='<div class="cct-mode" role="group" aria-label="'+esc(T("Period"))+'"><button type="button" data-cct-mode="month" class="'+(custom?"":"on")+'" aria-pressed="'+!custom+'">'+esc(T("Monthly"))+'</button><button type="button" data-cct-mode="custom" class="'+(custom?"on":"")+'" aria-pressed="'+!!custom+'">'+(M?M.ICON:"")+'<span>'+esc(T("Custom"))+'</span></button></div>';
  const dates=custom
    ?'<div class="cct-dates">'+(M?M.row({t:T,text}):'<b>'+esc(text)+'</b>')+'</div><p class="hint cct-days">'+esc(T("{0} days selected",tl.range.days||(M?M.days(tl.range.from,tl.range.to):0)))+'</p>'
    :'<div class="cct-dates"><button type="button" class="btn" data-cct-month="'+tl.prev+'" aria-label="'+esc(T("Previous month"))+'">'+ico("chevl")+'</button><b>'+esc(monthLabel)+'</b><button type="button" class="btn" data-cct-month="'+tl.next+'" aria-label="'+esc(T("Next month"))+'"'+(Number.isFinite(tl.now)&&tl.next>tl.now?" disabled":"")+'>'+ico("chevr")+'</button></div>';
  return mode+dates+(tl.editor?'<div class="en-custom cct-custom" data-dr-host></div>':"");
}
function renderCostTimeline(charges,tl,ctx){
  return '<div class="cct"><div class="cct-nav" data-cct-nav>'+costNav(tl,ctx)+'</div>'
    +'<div class="cct-top">'+costTimelineTop(charges,tl,ctx)+'</div><div class="cct-fuel">'+(tl.fuel&&!tl.fuel.error?"":costTimelineList(costTimelineCharges(charges,tl,ctx),tl))+'</div>'
    +(tl.canEdit?'<div class="cct-acts"><button type="button" class="cc-button" data-cc="profiles" data-cc-tab="energy">'+esc(T("Charging profiles & tariffs"))+'</button></div>':"")+'</div>';
}
EN.costTimelineTop=costTimelineTop;EN.costTimelineCharges=costTimelineCharges;EN.renderCostTimeline=renderCostTimeline; /* for tests */
EN.costBounds=costBounds;EN.costUnit=costUnit;EN.costSteps=costSteps;EN.costTimelineData=costTimelineData;EN.costFreeOnly=costFreeOnly;EN.costNav=costNav;

/* Creator Desk: one dated working context, existing editors and storage.
   No historical records or CV/cap calculations are created by navigation. */
(() => {
  'use strict';
  const eventPanel=document.getElementById('eventsPanel');
  const content=eventPanel?.querySelector('.events-content');
  if(!content||document.getElementById('pbDeskInputTabs'))return;
  const $=id=>document.getElementById(id);
  const el=(name,cls='',value='')=>{const n=document.createElement(name);if(cls)n.className=cls;if(value)n.textContent=value;return n};
  const items=[['subs','subs'],['stats','stats'],['analytics','analytics'],['cv','cv'],['slots','top slots'],['events','events'],['web','web'],['check','✓']];
  // The same line glyphs used in the existing tracker menu and taskbar.
  const svg=(mark)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+mark+'</svg>';
  const icons={
    subs:svg('<path d="M5 19v-8a7 7 0 1 1 14 0v8l-3.5-2-3.5 2-3.5-2L5 19Z"/><circle cx="9.5" cy="11" r=".8" fill="currentColor" stroke="none"/><circle cx="14.5" cy="11" r=".8" fill="currentColor" stroke="none"/>'),
    stats:svg('<path d="M12 3.5a8.5 8.5 0 0 0-8.5 8.5c0 1.65.46 3.19 1.26 4.5l-.5 3.3 3.4-1.1A8.5 8.5 0 1 0 12 3.5Z"/><path d="M9.3 9.8H11l-.35 3.3h-1.7Zm4.8 0h1.7l-.35 3.3h-1.7Z" fill="currentColor" stroke="none"/>'),
    analytics:svg('<path d="M4 20V12h3v8m4 0V4h3v16m4 0V8h3v12"/>'),
    cv:svg('<path d="m3 7 5 4 4-7 4 7 5-4-2 13H5Z" stroke-width="1.6"/>'),
    slots:svg('<path d="M12 20 4.5 12.6C-1 7 6.8 0 12 6c5.2-6 13 1 7.5 6.6Z"/>'),
    events:svg('<path d="m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2Z" stroke-width="1.5"/>'),
    web:PB_PURE_MARK,
    check:svg('<path d="M6 6 18 18M18 6 6 18"/>')
  };
  const bar=el('nav','pb-desk-input-tabs');bar.id='pbDeskInputTabs';bar.setAttribute('role','tablist');bar.setAttribute('aria-label','Creator Desk');
  const head=el('div','pb-desk-input-head'),caption=el('button','pb-desk-input-day');
  caption.type='button';caption.setAttribute('aria-live','polite');caption.setAttribute('aria-label','select date');
  caption.setAttribute('aria-controls','pbToolbarDates');
  caption.addEventListener('click',()=>window.pbOpenDeskDatePicker?.({period:tab==='cv'&&cvMode==='ledger'&&!!ledgerRange()}));
  head.append(caption);
  const mount=el('section','pb-desk-input-content');mount.id='pbDeskInputContent';mount.setAttribute('role','tabpanel');mount.hidden=true;
  const cvTabs=el('nav','pb-desk-cv-tabs');cvTabs.setAttribute('aria-label','CV');cvTabs.hidden=true;
  const cvReading=el('div','pb-desk-cv-reading');cvReading.hidden=true;
  const cvBadge=el('span','pb-desk-cv-badge'),cvLast=el('div','pb-desk-cv-last');
  const cvLastLabel=el('small','','last known'),cvLastValue=el('strong','','—');
  cvLast.append(cvLastLabel,cvLastValue);cvReading.append(cvBadge,cvLast);
  const check=el('section','pb-desk-check');check.id='pbDeskDayCheck';check.hidden=true;
  content.prepend(bar,head);content.append(cvTabs,cvReading,mount,check);
  const buttons=new Map();let tab='events',cvMode='ledger',mounted=null,entered=false,lastDate='',refreshQueued=false;
  const ctx=()=>window.pbDeskInputContext?.()||{active:false,ids:[],all:[],day:'',locked:true};
  const active=key=>entered&&ctx().active&&(!key||tab===key);
  window.pbDeskInputActive=active;
  window.pbDeskInputCanLeave=()=>canLeaveEditor();
  const targets={subs:'subscriberPanel',stats:'dashboardHistoricalBackfill',analytics:'pbAnalyticsOfficialPane',cv:'cvPanel',slots:'dashboardTopSlots',web:'pbWebHub'};
  const dateOK=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'');
  const dayLabel=d=>d?d.slice(8)+'/'+d.slice(5,7)+'/'+d.slice(0,4):'—';
  const number=v=>Number.isFinite(v)?fmt.format(v):'—';
  function button(label,fn,cls=''){const b=el('button',cls,label);b.type='button';b.addEventListener('click',fn);return b}
  function stepDay(delta){
    const selected=window.pbDeskDateSelection?.read();
    if(!selected||selected.disabled)return;
    const day=rankingsAddDays(selected.value,delta);
    if(!dateOK(day)||day>selected.max)return;
    window.pbDeskDateSelection.set(day);
    syncNav();window.pbSyncSharedDates?.();
  }
  const prevDay=button('‹',()=>stepDay(-1),'pb-desk-day-step');
  const nextDay=button('›',()=>stepDay(1),'pb-desk-day-step');
  prevDay.setAttribute('aria-label','previous day');nextDay.setAttribute('aria-label','next day');
  head.prepend(prevDay);head.append(nextDay);
  for(const [key,label] of items){
    const b=button(label,()=>select(key),'pb-desk-input-tab');b.dataset.deskTab=key;b.id='pbDeskInput-'+key;
    b.setAttribute('role','tab');b.setAttribute('aria-controls',key==='events'?'eventsPrivate':key==='check'?'pbDeskDayCheck':mount.id);
    b.setAttribute('aria-label',key==='check'?'day check':label);
    if(icons[key]){
      b.innerHTML=icons[key];
      b.title=label;
    }
    bar.append(b);buttons.set(key,b);
  }
  bar.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();const ix=items.findIndex(([k])=>k===tab);
    const next=e.key==='Home'?0:e.key==='End'?items.length-1:(ix+(e.key==='ArrowRight'?1:-1)+items.length)%items.length;
    if(select(items[next][0]))buttons.get(items[next][0]).focus({preventScroll:true});
  });
  const cvButtons=['ledger','gaps'].map(k=>{const b=button(k,()=>{if(cvMode===k)return;if(!canLeaveEditor())return;cvMode=k;syncNav();renderCv();},'pb-desk-cv-tab');cvTabs.append(b);return [k,b]});
  function positionDay(c){
    // One label, below the controls. Keep the Events date with its pinned toolbar.
    const toolbar=$('eventsPrivate')?.querySelector('.pb-events-toolbar');
    const slotsTools=$('dashboardTopSlots')?.querySelector('.slots-tool-row');
    if(tab==='events'&&!c.locked&&toolbar){
      if(head.parentElement!==toolbar)toolbar.append(head);
    }else{
      const anchor=tab==='cv'?cvTabs:tab==='slots'&&!c.locked&&slotsTools?slotsTools:bar;
      if(anchor.nextElementSibling!==head)anchor.after(head);
    }
  }
  function ledgerRange(){
    const r=window.pbSharedDateSelection?.();
    return r?.mode==='period'&&dateOK(r.from)&&dateOK(r.to)&&r.to===ctx().day?{from:r.from,to:r.to,period:r.period}:null;
  }
  function syncCvReading(c){
    cvReading.hidden=tab!=='cv'||cvMode!=='ledger'||c.locked;
    if(cvReading.hidden)return;
    const readings=(cvState.adminSnapshot?.rows||[])
      .filter(r=>dateOK(r.date)&&r.date<=c.day&&Number.isFinite(r.measured))
      .sort((a,b)=>a.date.localeCompare(b.date)||(a.order||0)-(b.order||0));
    const last=readings.at(-1),entries=readings.map(r=>({total:r.measured,type:r.parts?.some(p=>p.type==='settlement')?'settlement':'update'}));
    // Display the existing level rule and only a genuinely registered balance.
    const level=last?cvProjectionOpening(entries,null,last.measured).level||null:null;
    const src=POLYBUZZ_ORIGINAL_LEVEL_BADGES[level]||'';
    if(cvBadge.dataset.level!==String(level||'')){
      cvBadge.dataset.level=String(level||'');cvBadge.replaceChildren();
      if(src){const img=el('img');img.src=src;img.alt='Lv'+level;cvBadge.append(img);}
      else{const mark=el('span','pb-desk-cv-badge-fallback',level?'Lv'+level:'Lv—');if(level)mark.style.setProperty('--level-color',DASHBOARD_LEVEL_COLORS[level]||'#ad91a6');cvBadge.append(mark);}
    }
    // The ledger shows the selected day's changes below this opening balance.
    // Use its own chronological balance, including exact calculated bookings,
    // rather than skipping them in favour of the last independent measurement.
    const prior=(cvState.adminSnapshot?.rows||[]).filter(r=>dateOK(r.date)&&r.date<c.day);
    const opening=window.pbEffectiveCvLedger?.balance(prior)
      .findLast(b=>Number.isFinite(b.r.measured)||Number.isFinite(b.calculated));
    const stand=opening?(opening.r.measured??opening.calculated):null;
    cvLastLabel.textContent=opening?'last known · '+dayLabel(opening.r.date):'last known';
    cvLastValue.textContent=Number.isFinite(stand)?number(stand)+' CV':'—';
  }
  function syncNav(){
    const c=ctx(),range=tab==='cv'&&cvMode==='ledger'?ledgerRange():null;
    caption.textContent=range?(range.period==='all'?'All · '+dayLabel(range.to):dayLabel(range.from)+' – '+dayLabel(range.to)):dayLabel(c.day);
    const selected=window.pbDeskDateSelection?.read();
    caption.disabled=prevDay.disabled=!selected||selected.disabled;
    nextDay.disabled=!selected||selected.disabled||selected.value>=selected.max;
    for(const [k,b] of buttons){const yes=k===tab;b.setAttribute('aria-selected',String(yes));b.tabIndex=yes?0:-1;b.disabled=c.locked&&k!=='events'&&k!=='analytics';}
    mount.setAttribute('aria-labelledby','pbDeskInput-'+tab);
    eventPanel.dataset.deskTab=tab;positionDay(c);syncCvReading(c);
    if(c.locked&&tab!=='events'&&tab!=='analytics')mount.hidden=true;
  }
  function focusTab(){
    const b=buttons.get(tab),box=bar.getBoundingClientRect(),r=b.getBoundingClientRect();
    if(r.left<box.left)bar.scrollLeft+=r.left-box.left-5;
    else if(r.right>box.right)bar.scrollLeft+=r.right-box.right+5;
  }
  function ledgerSignal(){
    const f=$('cvAdminLedger');if(!active('cv')||cvMode!=='ledger'||!f)return;
    f.contentWindow?.postMessage({cvLedger:'desk-day',day:ctx().day,ids:ctx().ids,range:ledgerRange()},location.origin);
  }
  $('cvAdminLedger')?.addEventListener('load',ledgerSignal);
  function canLeaveEditor(){
    const f=$('cvAdminLedger');
    if(active('cv')&&cvMode==='ledger'&&f?.contentDocument?.querySelector('dialog[open]')){
      if(!confirm('Discard unsaved CV entry?'))return false;
      f.contentDocument.querySelector('dialog[open]').close();
    }
    return true;
  }
  function captureCv(panel){
    return [...panel.querySelectorAll('.cv-upgrade-view,#cvAuditScan,[data-cv-tab]')].map(n=>({n,hidden:n.hidden,selected:n.getAttribute('aria-selected'),tabindex:n.getAttribute('tabindex')}));
  }
  function restore(){
    if(!mounted)return;
    const {node,marker,hidden,view,style,open,cvState:prior,saveLabel}=mounted;
    // The CV iframe is the existing authorized editor. Only its display mode changes.
    if(node.id==='cvPanel'){
      $('cvAdminLedger')?.contentWindow?.postMessage({cvLedger:'desk-day',day:null},location.origin);
      for(const {n,hidden,selected,tabindex} of prior||[]){n.hidden=hidden;if(selected===null)n.removeAttribute('aria-selected');else n.setAttribute('aria-selected',selected);if(tabindex===null)n.removeAttribute('tabindex');else n.setAttribute('tabindex',tabindex)}
    }
    if(node.id==='pbAnalyticsOfficialPane')window.pbOfficialDeskDay?.(null);
    if(saveLabel!=null)$('backfillCharacterSave').textContent=saveLabel;
    if(node.id==='subscriberPanel')$('subscriberTotal').placeholder='subscribers';
    marker.after(node);marker.remove();node.removeAttribute('data-desk-input');
    if(view===null)node.removeAttribute('data-dashboard-view');else node.setAttribute('data-dashboard-view',view);
    // dashboardShowView may already have selected the original hub.
    node.hidden=!(view&&dashboardCurrentView===view)&&hidden;
    if(style===null)node.removeAttribute('style');else node.setAttribute('style',style);
    if(open!==undefined&&node.tagName==='DETAILS')node.open=open;
    mounted=null;
  }
  function move(key){
    const node=$(targets[key]);if(!node)return false;
    if(mounted?.node===node)return true;
    restore();
    const marker=document.createComment('Creator Desk editor origin');node.before(marker);
    mounted={node,marker,hidden:node.hidden,view:node.getAttribute('data-dashboard-view'),style:node.getAttribute('style'),open:node.tagName==='DETAILS'?node.open:undefined,cvState:key==='cv'?captureCv(node):null,saveLabel:key==='stats'?$('backfillCharacterSave')?.textContent:null};
    node.dataset.deskInput=key;node.removeAttribute('data-dashboard-view');mount.append(node);node.hidden=false;if(node.tagName==='DETAILS')node.open=true;
    if(key==='stats')$('backfillCharacterSave').textContent='save';
    return true;
  }
  function select(key){
    if(!buttons.has(key)||!entered||(ctx().locked&&key!=='events'&&key!=='analytics'))return false;
    if(tab!==key&&!canLeaveEditor())return false;
    window.pbDeskToolbarSelection?.close();
    if(tab!==key)restore();
    tab=key;syncNav();cvTabs.hidden=key!=='cv';check.hidden=key!=='check';
    mount.hidden=key==='events'||key==='check'||(ctx().locked&&key!=='analytics');
    if(targets[key]&&!mount.hidden){if(!move(key))return false;apply(true)}
    else if(key==='check')renderCheck();
    else if(key==='events')window.pbRefreshSharedEvents?.();
    focusTab();renderCheckStatus();window.pbSyncSharedDates?.();window.pbChartBotToolbarSync?.();return true;
  }
  window.pbDeskInputSelect=select;
  window.pbDeskInputEnter=()=>{
    if(!ctx().active)return;
    if(!entered){entered=true;tab='events';lastDate=ctx().day;select('events')}
    else if(mounted&&tab!=='events')mounted.node.hidden=false;
  };
  window.pbDeskInputAuthChanged=()=>{if(!entered)return;if(ctx().locked){restore();tab='events';mount.hidden=cvTabs.hidden=check.hidden=true;syncNav();renderCheckStatus()}else queue()};
  window.pbDeskInputLeave=()=>{
    if(!entered)return;
    bar.after(head);restore();entered=false;tab='events';mount.hidden=cvTabs.hidden=check.hidden=true;
    cvReading.hidden=true;delete eventPanel.dataset.deskTab;window.pbDeskToolbarSelection?.close();
  };
  // Do not discard prepared data when clicking another tab. Day changes require a
  // deliberate choice if any dated editor still contains unsaved input.
  window.pbDeskInputCanDate=(day,{automatic=false}={})=>{
    if(!ctx().active||day===ctx().day)return true;
    if(backfillCharacterBusy||subscriberQuickSaving||topSlotsState.saving||$('subscriberStatus')?.textContent==='saving…')return false;
    if(automatic){
      // Never discard an in-progress input at midnight, including a modal.
      if($('cvAdminLedger')?.contentDocument?.querySelector('dialog[open]')||
         document.querySelector('#pbOfficialAnalytics dialog[open],#pbWebHub dialog[open]'))return false;
    }else if(!canLeaveEditor())return false;
    const dirtyStats=[...backfillCharacterRows.values()].some(backfillCharacterDirty);
    const dirtySlots=topSlotsState.dirty&&topSlotsState.editDate===ctx().day;
    const dirtySubs=!!$('subscriberTotal')?.value.trim()&&$('subscriberDate')?.value===ctx().day;
    const dirtyEvents=window.pbDeskEventPending?.();
    if((dirtyStats||dirtySlots||dirtySubs||dirtyEvents)&&(automatic||!confirm('Change date and discard unsaved input?')))return false;
    if(dirtyStats){for(const row of backfillCharacterRows.values()){row.messages.value=row.initialMessages;row.collectors.value=row.initialCollectors}}
    if(dirtySlots)topSlotsPrepareEditor(day);
    if(dirtySubs)clearSubscriberForm();
    return true;
  };
  function renderStats(){
    if(!active('stats')||backfillCharacterBusy)return;
    const {ids,day}=ctx();const wanted=new Set(ids);
    const date=$('backfillCharacterDate');
    const changed=date.value!==day;
    date.value=day;
    // Keep an unsaved visible draft even if a filter hides that character.
    for(const [cid,row] of backfillCharacterRows){
      if(!wanted.has(cid)&&!backfillCharacterDirty(row)){row.node.remove();backfillCharacterRows.delete(cid)}
    }
    for(const cid of [...ids].reverse())if(!backfillCharacterRows.has(cid))backfillCharacterAdd(cid,{refresh:false});
    backfillCharacterRefresh({reset:changed});
    for(const cid of ids){const row=backfillCharacterRows.get(cid);if(row)$('backfillCharacterRows').append(row.node)}
    const auto=state.daily.find(r=>r.date===day)?.snapshot;
    for(const [cid,row] of backfillCharacterRows){
      const recorded=auto&&snapshotBot(auto,cid);const fresh=recorded&&!recorded.stale&&Number.isFinite(recorded.messages);
      if(fresh){row.summaryMessages.textContent=number(recorded.messages)+' messages';row.summaryCollectors.textContent=number(recorded.collectors)+' ♡';row.messages.placeholder=number(recorded.messages);row.collectors.placeholder=number(recorded.collectors);row.messages.disabled=row.collectors.disabled=true;}
    }
    backfillCharacterButtons();
  }
  function renderSubs(reset=false){
    const day=ctx().day,date=$('subscriberDate');
    if(date.value!==day){clearSubscriberForm();date.value=day;}
    const current=analyticsEntryAtOrBefore(analyticsSubscriberDaily(),day);
    $('subscriberTotal').placeholder=current&&Number.isFinite(Number(current.total))?String(current.total):'subscribers';
    renderSubscriberLedger();
  }
  function renderCv(){
    if(!active('cv'))return;
    for(const [k,b] of cvButtons)b.setAttribute('aria-pressed',String(cvMode===k));
    if(cvMode==='ledger'){
      $('cvAuditScan').hidden=true;cvSelectHubTab('ledger');ledgerSignal();
    }else{
      $('cvView-ledger').hidden=true;
      for(const n of $('cvPanel').querySelectorAll('.cv-upgrade-view'))n.hidden=true;
      $('cvAuditScan').hidden=false;$('cvAuditScan').open=true;cvRenderCapAuditScan();
    }
  }
  function apply(force=false){
    if(!active())return;
    syncNav();const day=ctx().day;
    if(tab==='stats')renderStats();
    if(tab==='subs')renderSubs();
    if(tab==='analytics')window.pbOfficialDeskDay?.(day);
    if(tab==='slots'){
      if(topSlotsState.editDate!==day||force&&!topSlotsState.dirty)topSlotsPrepareEditor(day,{preserveDirty:true});
      else topSlotsFillAddOptions();
    }
    if(tab==='cv'){if(force||cvMode==='gaps')renderCv();else ledgerSignal();}
    if(tab==='web')window.pbRenderWebHub?.();
    if(tab==='check')renderCheck();
    lastDate=day;renderCheckStatus();
  }
  function queue(){
    if(refreshQueued||!active())return;
    refreshQueued=true;queueMicrotask(()=>{refreshQueued=false;if(active())apply(false)});
  }
  window.pbDeskInputDateChanged=()=>{if(active()){apply(true);window.pbSyncSharedDates?.()}};
  window.pbDeskInputCanRangeChange=()=>!(active('cv')&&cvMode==='ledger')||canLeaveEditor();
  window.pbDeskInputSharedRangeChanged=()=>{if(active('cv')&&cvMode==='ledger'){syncNav();ledgerSignal();}};
  window.pbDeskInputSelectionChanged=queue;
  window.pbDeskInputSaved=queue;
  window.addEventListener('pbOfficialAnalyticsChanged',()=>{if(active())renderCheckStatus()});
  // Record only the owner's explicit review of categories with no available entry.
  // This is a separate checklist, never a substitute for a missing reading.
  const reviewKey='pbCreatorDeskReviewed:v1:'+EVENTS_PROFILE;
  function reviews(){try{return JSON.parse(localStorage.getItem(reviewKey)||'{}')||{}}catch(_){return {}}}
  function review(day,key,done){
    const data=reviews(),items={...(data[day]||{})};if(done)items[key]=true;else delete items[key];
    if(Object.keys(items).length)data[day]=items;else delete data[day];
    try{localStorage.setItem(reviewKey,JSON.stringify(data));renderCheck();renderCheckStatus()}catch(_){}
  }
  let gapModel=null,cachedGaps=new Map();
  function gapMap(model){if(gapModel===model)return cachedGaps;gapModel=model;cachedGaps=new Map();for(const g of cvAuditScan(model)){if(g.gap<=1+1e-7)continue;if(!cachedGaps.has(g.date))cachedGaps.set(g.date,[]);cachedGaps.get(g.date).push(g)}return cachedGaps}
  function dayInfo(){
    const c=ctx(),day=c.day;
    if(!dateOK(day)||c.locked)return [];
    const ro=reviews()[day]||{};
    const readings=analyticsSourceDays().find(r=>r.date===day)?.snapshot;
    const activeCids=c.all.filter(cid=>cvEligibleCharacter(cid));
    const data=activeCids.map(cid=>snapshotBot(readings,cid));
    const valid=data.filter(b=>b&&!b.stale&&Number.isFinite(b.messages)&&Number.isFinite(b.collectors));
    const allValid=activeCids.length>0&&valid.length===activeCids.length;
    const subs=analyticsEntryAtOrBefore(analyticsSubscriberDaily(),day);
    const cvRows=(cvState.adminSnapshot?.rows||[]).filter(r=>r.date===day);
    const cvMeasured=cvRows.filter(r=>Number.isFinite(r.measured)).at(-1);
    const gaps=cvTimelineModel?gapMap(cvTimelineModel).get(day)||[]:null;
    const compared=cvTimelineModel?.byDate?.has(day)||cvEffectiveReplay?.anchor?.date===day;
    const gap=gaps?.reduce((max,g)=>Math.max(max,g.gap),0)||0;
    // Before the 733-CV reconstruction checkpoint, a registered reading is sufficient.
    const checkpoint=cvEffectiveReplay?.anchor?.date||'2026-03-17';
    const beforeCheckpoint=day<checkpoint;
    const fixedBalance=!cvMeasured&&cvRows.length?window.pbEffectiveCvLedger?.fixedDayBalance(cvState.adminSnapshot.rows,day,checkpoint):null;
    const cvRecorded=!!cvMeasured||Number.isFinite(fixedBalance);
    // Fixed character entries are legitimate records, not missing measurements.
    // Preserve the existing comparison and gap requirement at/after the checkpoint.
    const cvMatches=cvRecorded&&gap<=1&&(beforeCheckpoint||(!!compared&&gaps!==null));
    const cvReviewable=!!cvState.adminSnapshot&&!cvMeasured&&!cvMatches&&gap<=1;
    const cvReviewed=cvReviewable&&!!ro.cv;
    const cvOk=cvReviewed||cvMatches;
    topSlotsLoadLocal();
    const slotKind=topSlotsRecordKind(day),slots=topSlotsSnapshot(day);
    const real=(eventsState.events||[]).filter(e=>e.date===day&&(c.all.includes(String(e.cid))||e.cid==='__profile__'));
    const webEvents=real.filter(e=>typeof e.status?.tagged==='boolean'||e.tags?.some(t=>['tagged','web','__tagged_off__'].includes(t)));
    let webRecords=[],webObs={};try{webObs=JSON.parse(localStorage.getItem('pb-web-observations-v1:'+EVENTS_PROFILE)||'{}')||{};webRecords=(webObs.changes||[]).filter(e=>e.date===day&&c.all.includes(String(e.cid)))}catch(_){}
    // Carry known greeting states without making artificial daily observations.
    const greetingsKnown=activeCids.length>0&&activeCids.every(cid=>!!window.pbWebGreetingAt?.(webObs,cid,day));
    const webCount=webEvents.length+webRecords.length;
    const official=window.pbOfficialDeskEntry?.(day);
    const has=(v)=>v!==undefined&&v!==null&&v!=='';
    const analyticsOk=!!official&&['week','all'].every(p=>['messages','collectors','subscribers','comments','characters'].every(k=>has(official[p]?.[k])));
    const analyticsReviewed=!official&&!!ro.analytics;
    return [
      {key:'subs',label:'subscribers',ok:!!subs&&Number.isFinite(Number(subs.total)),value:subs?number(Number(subs.total)):'—'},
      {key:'stats',label:'stats',ok:allValid,value:valid.length+' / '+activeCids.length+' characters',detail:valid.length?number(valid.reduce((s,b)=>s+b.messages,0))+' messages · '+number(valid.reduce((s,b)=>s+b.collectors,0))+' collectors':''},
      {key:'analytics',label:'analytics',ok:analyticsOk||analyticsReviewed,value:has(official?.week?.messages)?official.week.messages+' / 7D':analyticsReviewed?'no data':'—',detail:has(official?.all?.messages)?official.all.messages+' all':'',reviewable:!official,reviewed:analyticsReviewed},
      {key:'cv',label:'cv',ok:cvOk,value:cvMeasured?number(cvMeasured.measured)+' CV':Number.isFinite(fixedBalance)?number(fixedBalance)+' CV':cvReviewed?'no data':'—',detail:gap>1?cvAuditFormat(gap)+' CV gap':'',gaps:gap>1,reviewable:cvReviewable,reviewed:cvReviewed},
      {key:'slots',label:'top slots',ok:slotKind!=='missing',value:slotKind==='unknown'?'unknown':slotKind==='empty'?'no top slots':slotKind==='missing'?'—':slots.length+' slots'},
      {key:'events',label:'events',ok:!!real.length||!!ro.events,value:real.length?real.length+' events':ro.events?'checked':'—',reviewable:!real.length,reviewed:!!ro.events},
      {key:'web',label:'web',ok:!!webCount||greetingsKnown||!!ro.web,value:webCount?webCount+' observations':greetingsKnown||ro.web?'checked':'—',reviewable:!webCount&&!greetingsKnown,reviewed:!!ro.web}
    ];
  }
  function renderCheckStatus(){
    if(!active())return;
    const rows=dayInfo(),b=buttons.get('check'),complete=rows.length&&rows.every(r=>r.ok);
    b.innerHTML=complete?svg('<path d="m5 12 4.5 4.5L19 7"/>'):icons.check;b.dataset.complete=String(!!complete);
    b.setAttribute('aria-label',complete?'day check: complete':'day check: incomplete');
  }
  function renderCheck(){
    const rows=dayInfo(),day=ctx().day;
    check.replaceChildren();
    for(const r of rows){
      const row=el('div','pb-desk-check-row');const open=button('',()=>{}, 'pb-desk-check-link');
      open.onclick=()=>{if(r.key==='cv'&&r.gaps)cvMode='gaps';else if(r.key==='cv')cvMode='ledger';select(r.key)};
      open.append(el('span','pb-desk-check-mark',r.ok?'✓':'✕'),el('span','pb-desk-check-label',r.label),el('strong','pb-desk-check-value',r.value));
      open.dataset.ok=String(r.ok);row.append(open);
      if(r.detail)row.append(el('small','pb-desk-check-detail',r.detail));
      if(r.reviewable)row.append(button(r.reviewed?'undo check':'mark checked',()=>review(day,r.key,!r.reviewed),'pb-desk-check-review'));
      check.append(row);
    }
    if(!rows.length)check.append(el('span','','—'));
  }
  // Existing editors can remain open in other hubs. Do not mount on their pages.
  if(ctx().active)window.pbDeskInputEnter();
})();

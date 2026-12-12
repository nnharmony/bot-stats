'use strict';
(()=>{

function messageRange(value, raw, approximate) {
  if (!Number.isSafeInteger(value) || value < 0) return null;
  if (!approximate) return [value,value];
  const clean=String(raw||'').trim().replace(/^[~≈]\s*/, '').replace(/\s*(messages?)$/i,'');
  const m=clean.match(/^(\d+)(?:[.,](\d+))?([KM])?$/i);
  if(!m) return null;
  const n=Number(m[1]+(m[2]?'.'+m[2]:''));
  const unit=m[3]?({K:1000,M:1000000})[m[3].toUpperCase()]:[1000,1000000].find(x=>Math.round(x*n)===value);
  if(!unit || Math.round(n*unit)!==value) return null;
  return [value,value+Math.max(1,Math.round(unit/10**(m[2]?.length||0)))-1];
}
function buildReplayInputs(meta,daily,historical,getRecord,ledgerEntries,{opening='2026-03-17',openingCount=22,oldCreation=30,openingCompliant='XKZNk',anchorCid='YVLJv',anchorDate='2026-03-30',marks=new Set()}={}){
 const byCid=Object.fromEntries([...meta.keys()].map(c=>[String(c),[]])), name=Object.fromEntries([...meta].map(([c,m])=>[c,m.name||c]));
 const dates=new Map();
 for(const date of historical){
  const found=getRecord(date)||{};
  const selected=new Map();
  for(const [cid,r] of Object.entries(found)){
    if(!Object.hasOwn(byCid,cid)||r.messagesCarried||r.messagesInferred||!Number.isSafeInteger(r.messages))continue;
    const range=messageRange(r.messages,r.messagesRaw,r.messagesApproximate);
    if(range)selected.set(cid,range);
  }
  dates.set(date,selected);
 }
 for(const day of daily){
  const dt=String(day.date||'');
  if(!dates.has(dt))dates.set(dt,new Map());
  for(const b of day.snapshot?.bots||[]){
   const cid=String(b.cid||'');
   if(Object.hasOwn(byCid,cid)&&Number.isSafeInteger(b.messages)&&!b.stale)dates.get(dt).set(cid,[b.messages,b.messages]);
  }
 }
 for(const [day,bots] of [...dates].sort(([a],[b])=>a.localeCompare(b)))for(const [cid,[lo,hi]] of bots)byCid[cid].push({day,lo,hi});
 const valid=ledgerEntries.filter(e=>/^\d{4}-\d{2}-\d{2}$/.test(e.date||'')&&e.total!==null&&e.total!==''&&Number.isFinite(Number(e.total)));
 const first=[...valid].reverse().find(e=>e.date===opening);
 if(!first) throw Error('cv checkpoint not found');
 const grouped=new Map(), eligibleMarks=[];
 let previous=Number(first.total);
 const byEntryMark=new Set(marks);
 for(const [seq,e] of valid.entries()){
  if(e.date<=opening)continue;
  const total=Number(e.total), delta=total-previous; previous=total;
  const supplied=e.adjustment!==null&&e.adjustment!==undefined&&e.adjustment!==''&&Number.isFinite(Number(e.adjustment))?Number(e.adjustment):0;
  let adj=e.type==='settlement'?delta:supplied;
  if(!adj&&['new','hq_new','compliant_new','unbanned','ban','shadow_ban','hard_ban','hard_ban_extra'].includes(e.type)){
   const defaults={new:30,hq_new:30,compliant_new:10,unbanned:20,ban:-20,shadow_ban:-20,hard_ban:-30,hard_ban_extra:-10};
   if(delta===defaults[e.type])adj=delta;
  }
  const key=String(e.id||[e.date,total,seq].join(':'));
  // Existing measured adjustment only; never create or change an entry.
  if((delta===30||delta===-30)&&!adj&&!e.botCid){
   const agreed=e.date==='2026-03-27'&&delta===30;
   eligibleMarks.push({key,date:e.date,delta,selected:agreed||byEntryMark.has(key),locked:agreed});
   if(agreed||byEntryMark.has(key))adj=delta;
  }
  const group=grouped.get(e.date)||{profileEnd:total,organic:0,adjustments:0};
  group.profileEnd=total;group.adjustments+=adj;group.organic+=delta-adj;
  grouped.set(e.date,group);
 }
 let prevDate=opening;
 const periods=[...grouped].map(([to,row])=>{const from=prevDate;prevDate=to;return {...row,from,to};});
 if(!periods.length) throw Error('no CV periods after checkpoint');
 const baseline=Object.entries(byCid).flatMap(([cid,rows])=>{
  const x=rows.findLast(o=>o.day<=opening);
  return x?[{cid,recorded:x.day,creationCv:cid===openingCompliant?10:30,lo:x.lo,hi:x.hi}]:[];
 });
 if(baseline.length!==openingCount)throw Error('checkpoint: '+baseline.length+' / '+openingCount+' characters');
 const messageRoom=(Number(first.total)-oldCreation-baseline.reduce((s,b)=>s+b.creationCv,0))*400;
 const lower=baseline.reduce((s,b)=>s+b.lo,0), breadth=baseline.reduce((s,b)=>s+b.hi-b.lo,0);
 if(lower>messageRoom+1e-8)throw Error('checkpoint: message CV exceeds profile CV');
 const quantile=breadth?Math.max(0,Math.min(.5,(messageRoom-lower)/breadth)):0;
 for(const x of baseline)x.point=x.lo+quantile*(x.hi-x.lo);
 return {periods,byCid,baseline,name,eligibleMarks,openingTotal:Number(first.total),capAnchors:{[anchorCid]:anchorDate}};
}
function runChronologicalCv({ledger, series, baseline, capAnchors={}, reserveAmbiguous=true, point='low'}) {
 const eps=1e-8, scale=400, cap=500, cursors={}, previous={}, accounts={}, report=[];
 const seen=new Set(), seeds=new Map(baseline.map(a=>[a.cid,a]));
 for(const [cid,data] of Object.entries(series)){
  const s=seeds.get(cid); cursors[cid]=0;previous[cid]=null;
  accounts[cid]={cid,creation:s?.creationCv??30,message:s?s.point/scale:0,ucu:0,cap:null,capSource:null,first:null,flags:0};
 }
 const first=ledger[0].from;
 const choose=o=>point==='mid'?(o.lo+o.hi)/2:point==='high'?o.hi:o.lo;
 for(const [cid,data] of Object.entries(series)){
  while(cursors[cid]<data.length&&data[cursors[cid]].day<=first)previous[cid]=data[cursors[cid]++];
  if(previous[cid]){seen.add(cid);accounts[cid].first=first;}
 }
 for(const day of ledger){
  const ps=[], bridged=[], openings=[];
  for(const [cid,data] of Object.entries(series)){
   const current=accounts[cid], prev=previous[cid]; let obs=prev;
   while(cursors[cid]<data.length&&data[cursors[cid]].day<=day.to)obs=data[cursors[cid]++];
   if(obs===null||obs===prev)continue;
   previous[cid]=obs;
   if(!seen.has(cid)){
    seen.add(cid);current.first=obs.day;
    current.message=Math.min(cap-current.creation,choose(obs)/scale);
    openings.push([cid,obs.lo,obs.hi]);continue;
   }
   const start=choose(prev), end=choose(obs);
   const amount=Math.max(0,end-start)/scale, knownCap=capAnchors[cid];
   const room=current.cap||knownCap&&knownCap<day.to?0:Math.max(0,cap-current.creation-current.message-current.ucu);
   if(amount>0&&room>0&&prev.day<day.from)bridged.push(cid);
   if(amount>0)ps.push({
    cid,from:prev.day,to:obs.day,start,end,amount,room,
    capToday:room>eps&&(knownCap===day.to||(!knownCap&&amount>=room-eps)),
    anchored:knownCap===day.to,observed:[prev.lo,prev.hi,obs.lo,obs.hi]
   });
  }
  const organic=day.organic, capBudget=Math.max(0,organic);
  const modeled=p=>Math.min(p.room,p.amount);
  const modeledTotal=ps.reduce((s,p)=>s+modeled(p),0);
  const budgetDisputed=modeledTotal>capBudget+eps;
  for(const p of ps){
   const others=modeledTotal-modeled(p);
   p.remaining=Math.max(0,capBudget-others);
   // Cap date must use message CV only, never UCU.
   p.msg=p.capToday?Math.min(modeled(p),p.remaining):modeled(p);
   if(budgetDisputed&&p.capToday&&!p.anchored)p.msg=Math.min(p.msg,Math.max(0,p.room-1/scale));
   // Leave at least one message worth of room if allocating UCU to an open bot.
   p.ucuRoom=p.capToday||p.msg<=0?0:Math.max(0,p.room-p.msg-1/scale);
  }
  const need=ps.reduce((s,p)=>s+p.msg,0), available=Math.max(0,organic-need);
  const pool=k=>ps.reduce((s,p)=>s+Math.min(p.ucuRoom,p.msg*k),0);
  let k=0;
  if(!budgetDisputed&&available>eps&&(!reserveAmbiguous||bridged.length===0)){
   let hi=1,lo=0;
   while(hi<16384&&pool(hi)<available-eps)hi*=2;
   for(let i=0;i<36;i++){const m=(lo+hi)/2;if(pool(m)>available)hi=m;else lo=m;}
   k=lo;
  }
  const allocations=[];
  for(const p of ps){
   const c=accounts[p.cid], msg=p.msg, ucu=Math.min(p.ucuRoom,msg*k), prior=c.creation+c.message+c.ucu;
   c.message+=msg; c.ucu+=ucu;
   if(budgetDisputed&&p.room>0)c.flags++;
   if(!c.cap&&p.capToday&&(p.anchored||!budgetDisputed&&Math.abs(p.room-msg)<eps)){
    c.cap=day.to;c.capSource=p.anchored?'anchor':'estimate';
    c.capDetail={date:day.to,from:p.from,profile:day.profileEnd,growth:organic,others:need-msg,prior,msg,ucu,total:prior+msg,start:p.start,end:p.end,included:msg*scale,cut:Math.max(0,p.end-p.start-msg*scale),at:p.start+msg*scale,observed:p.observed};
   } else if(!c.cap&&p.capToday&&budgetDisputed&&!c.pendingCap){
    c.pendingCap=day.to;
   }
   allocations.push({cid:p.cid,msg,ucu,eligible:msg*scale});
  }
  for(const [cid,date] of Object.entries(capAnchors))if(date===day.to&&!accounts[cid].cap){accounts[cid].cap=date;accounts[cid].capSource='anchor';}
  const msg=allocations.reduce((s,p)=>s+p.msg,0),ucu=allocations.reduce((s,p)=>s+p.ucu,0);
  report.push({from:day.from,to:day.to,profile:day.profileEnd,organic,adjustments:day.adjustments,observedMinScenario:modeledTotal,accountsAfter:Object.values(accounts).filter(a=>a.first).map(a=>[a.cid,a.creation,a.message,a.ucu,a.cap,a.flags]),potentials:ps,message:msg,ucu,unallocated:organic-msg-ucu,shortfall:Math.max(0,modeledTotal-organic),bridged,openings,allocations});
 }
 return {report,accounts};
}

function replayCapOverview(result,names){
 return Object.values(result.accounts).map(a=>({
  cid:a.cid,name:names[a.cid]||a.cid,cap:a.cap,capSource:a.capSource,capDetail:a.capDetail,
  state:a.cap?(a.capSource==='anchor'?'checkpoint':'estimated'):(a.pendingCap?'cap date unresolved':a.first?'not reached in replay':'no measurement')
 })).sort((a,b)=>(a.cap||'9999').localeCompare(b.cap||'9999')||a.name.localeCompare(b.name));
}
function installCvReplay(document,source) {
 const parent=document.querySelector('#cvCapReconstructionPanel');
 if(!parent||document.getElementById('pbCvReplay'))return null;
 const panel=document.createElement('details'); panel.id='pbCvReplay';panel.className='cv-cap-recon';
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const format=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:2}), number=n=>Number.isFinite(n)?format.format(Math.abs(n)<0.00005?0:n):'—';
 panel.innerHTML='<summary>cv replay · without manual caps</summary><div class="cv-cap-recon-body"><div class="cv-cap-recon-toolbar"><strong>cap dates · all characters</strong><button class="copy-table-button" type="button" data-r-go>recalculate</button></div><p data-r-status class="cv-cap-recon-muted" aria-live="polite"></p><div data-r-overview></div><details><summary>daily cv breakdown</summary><div class="cv-cap-recon-toolbar"><label>cv date <select data-r-date aria-label="CV replay date"></select></label></div><p data-r-day-status class="cv-cap-recon-muted"></p><div data-r-result></div></details><details><summary>separate ledger adjustments</summary><p class="cv-cap-recon-muted">Marks apply to this replay only.</p><div data-r-marks></div></details><p><a href="?">back to regular tracker</a></p></div>';
 // The original reconstruction uses live, manually set caps. Keep it out of the replay view.
 parent.before(panel);
 parent.style.display='none';
 const get=x=>panel.querySelector('[data-r-'+x+']'), marks=new Set();
 let result=null, input=null;
 function render(){
  const date=get('date').value, data=result?.report.find(p=>p.to===date);
  if(!data)return;
  const stats=[['profile cv',data.profile],['growth cv',data.organic],['message cv',data.message],['estimated ucu cv',data.ucu],['unassigned cv',data.unallocated]];
  const rows=[...data.accountsAfter].sort((a,b)=>(b[1]+b[2]+b[3])-(a[1]+a[2]+a[3]));
  get('result').innerHTML='<div class="cv-cap-recon-score">'+stats.map(([label,n])=>'<div><small>'+label+'</small><strong>'+number(n)+'</strong></div>').join('')+'</div><div class="cv-cap-observed" style="overflow-x:auto"><table><thead><tr><th>character</th><th>creation cv</th><th>message cv</th><th>est. ucu cv</th><th>est. total cv</th><th>cap in replay</th></tr></thead><tbody>'+rows.map(r=>'<tr data-cid="'+esc(r[0])+'"><th scope="row">'+esc(input.name[r[0]]||r[0])+' <small>'+esc(r[0])+'</small></th><td>'+number(r[1])+'</td><td>'+number(r[2])+'</td><td>'+number(r[3])+'</td><td>'+number(r[1]+r[2]+r[3])+'</td><td>'+esc(r[4] ? r[4]+(input.capAnchors[r[0]]===r[4]?' · checkpoint':' · calculated') : '—')+'</td></tr>').join('')+'</tbody></table></div>';
  get('day-status').textContent=data.shortfall>.005?'CV shortfall: '+number(data.shortfall)+' · not assigned to a character':'replay only · existing caps unchanged';
 }
 function refresh(){
  try{
   input=buildReplayInputs(...source(),{marks});
   result=runChronologicalCv({ledger:input.periods,series:input.byCid,baseline:input.baseline,capAnchors:input.capAnchors,point:'mid',reserveAmbiguous:false});
   const list=replayCapOverview(result,input.name), end=result.report.at(-1).to;
   get('status').textContent=list.filter(x=>x.cap).length+' / '+list.length+' caps · 2026-03-17 → '+end;
   const formatDate=x=>esc(x.split('-').reverse().join('-'));
   const show=(label,value)=>'<div><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></div>';
   const details=row=>{
    const d=row.capDetail;
    if(!d)return '<p class="cv-cap-recon-muted">'+(row.cap?'No message interval saved for this checkpoint.':esc(row.state))+'</p>';
    const rounded=d.observed[0]!==d.observed[1]||d.observed[2]!==d.observed[3];
    return '<div class="cv-cap-recon-score">'+[
     ['profile CV total',number(d.profile)],['growth CV that day',number(d.growth)],['other characters · message CV',number(d.others)],
     ['character CV before cap day',number(d.prior)],['counted message CV',number(d.msg)],['UCU CV on cap day',number(d.ucu)],
     ['character CV at cap',number(d.total)],['messages before growth',number(Math.round(d.start))],['messages after growth',number(Math.round(d.end))],
     ['messages counted for cap',number(Math.round(d.included))],['messages above cap',number(Math.round(d.cut))],['message count at cap',number(Math.round(d.at))]
    ].map(([label,value])=>show(label,value)).join('')+'</div><p class="cv-cap-recon-muted">'+formatDate(d.from)+' → '+formatDate(d.date)+(rounded?' · estimated within the saved K/M ranges':'')+'</p>';
   };
   get('overview').innerHTML='<div class="cv-cap-observed"><table><thead><tr><th>character</th><th>cap date in replay</th></tr></thead><tbody>'+list.map(row=>'<tr data-cap-cid="'+esc(row.cid)+'"><th scope="row"><button type="button" class="copy-table-button" aria-expanded="false" aria-controls="replay-cap-'+esc(row.cid)+'" data-r-bot>'+esc(row.name)+' ▾</button></th><td>'+(row.cap?'<strong>'+formatDate(row.cap)+'</strong><br><small>'+esc(row.state)+'</small>':esc(row.state))+'</td></tr><tr id="replay-cap-'+esc(row.cid)+'" hidden><td colspan="2">'+details(row)+'</td></tr>').join('')+'</tbody></table></div>';
   const old=get('date').value;get('date').innerHTML=[...result.report].reverse().map(x=>'<option>'+esc(x.to)+'</option>').join('');
   if(result.report.some(p=>p.to===old))get('date').value=old;
   get('marks').innerHTML=input.eligibleMarks.map(x=>'<label class="cv-cap-recon-mini"><input type="checkbox" data-mark="'+esc(x.key)+'" '+(x.selected?'checked ':'')+(x.locked?'disabled':'')+'> '+esc(x.date)+' · '+(x.delta>0?'+':'')+number(x.delta)+' cv</label>').join('')||'<p class="cv-cap-recon-muted">no unclassified ±30 updates</p>';
   render();
  }catch(e){get('status').textContent=e.message;get('result').textContent='';get('marks').textContent='';get('overview').textContent='';get('day-status').textContent='';result=null;}
 }
 panel.addEventListener('toggle',()=>{if(panel.open)refresh();});
 get('go').addEventListener('click',refresh);
 get('overview').addEventListener('click',e=>{
  const button=e.target.closest('button[data-r-bot]');if(!button)return;
  const row=document.getElementById(button.getAttribute('aria-controls'));if(!row)return;
  row.hidden=!row.hidden;button.setAttribute('aria-expanded',String(!row.hidden));
 });
 get('date').addEventListener('change',render);
 get('marks').addEventListener('change',e=>{const key=e.target.dataset.mark;if(!key)return;if(e.target.checked)marks.add(key);else marks.delete(key);refresh();});
 return {panel,refresh};
}
function capDateUpdates(items,currentDate,hasKnownBoundary){
 return [...items.values()].flatMap(item=>{
  const before=currentDate(item.cid);
  if(!before||!item.cap||before===item.cap||!item.capDetail||hasKnownBoundary(item.cid,before))return [];
  return [{cid:item.cid,name:item.name,before,after:item.cap,anchor:item.capSource==='anchor'}];
 });
}
async function applyCapDateUpdates(items,currentDate,persist,reload,protectedBoundary=()=>false){
 const pending=[], losses=[];
 for(const item of items){
  if(currentDate(item.cid)!==item.before||protectedBoundary(item.cid,item.before)){losses.push(item.name);continue;}
  try{await persist(item.cid,true,item.after);pending.push(item);}
  catch{losses.push(item.name);}
 }
 await reload();
 const changed=[];
 for(const item of pending){
  if(currentDate(item.cid)===item.after)changed.push(item);
  else losses.push(item.name);
 }
 return {changed,losses};
}
function installCharacterCapSuggestions(document,getRows,batch=null){
 const box=document.getElementById('cvBotEstimatorRows');
 const view=document.getElementById('cvCaps-character');
 const caps=document.getElementById('cvView-caps');
 const hub=document.getElementById('cvPanel');
 if(!box||!view||!caps||!hub)return;
 const number=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:2});
 let scheduled=false;
 const panel=batch?document.createElement('details'):null;
 if(panel){
  panel.className='cv-cap-recon';
  panel.innerHTML='<summary>review new cap dates</summary><div class="cv-cap-recon-body"><div data-r-batch-list></div><button type="button" class="copy-table-button" data-r-batch-save>save selected cap dates</button><p data-r-batch-status aria-live="polite"></p></div>';
  box.before(panel);
 }
 let pending=[], busy=false;
 const batchList=panel?.querySelector('[data-r-batch-list]');
 const batchButton=panel?.querySelector('[data-r-batch-save]');
 const status=panel?.querySelector('[data-r-batch-status]');
 let lastSignature='';
 const displayDate=s=>s.split('-').reverse().join('-');
 function refreshBatch(lookup){
  if(!panel||busy)return;
  const next=capDateUpdates(lookup,batch.current,batch.hasKnownBoundary);
  const sig=JSON.stringify(next);
  if(sig===lastSignature)return;
  lastSignature=sig;
  pending=next;
  panel.hidden=!pending.length&&!status.textContent;
  panel.querySelector('summary').textContent=pending.length?'review new cap dates · '+pending.length:'review new cap dates';
  batchButton.disabled=!pending.length;
  batchList.replaceChildren(...pending.map(item=>{
   const label=document.createElement('label');
   label.className='cv-cap-recon-mini';label.style.display='block';
   const check=document.createElement('input');check.type='checkbox';check.checked=true;check.dataset.rItem=item.cid;
   label.append(check,' '+item.name+' · '+displayDate(item.before)+' → '+displayDate(item.after)+(item.anchor?' · checkpoint':' · estimated'));
   return label;
  }));
 }
 if(panel){
  panel.hidden=true;
  batchButton.addEventListener('click',async ()=>{
   if(busy)return;
   const picks=new Set([...batchList.querySelectorAll('input:checked')].map(x=>x.dataset.rItem));
   const selected=pending.filter(item=>picks.has(item.cid));
   if(!selected.length)return;
   busy=true;batchButton.disabled=true;status.textContent='saving…';
   try{
    const out=await batch.apply(selected);status.textContent=out.changed.length+' cap dates saved'+(out.losses.length?' · not confirmed: '+out.losses.join(', '):'');
   }catch(error){status.textContent=error?.message||'save not confirmed';}
   finally{busy=false;lastSignature='';refresh();}
  });
 }
 const visible=()=>!view.hidden&&!caps.hidden&&!hub.hidden;
 const refresh=()=>{
  if(!visible()||scheduled)return;
  scheduled=true;
  setTimeout(()=>{
   scheduled=false;if(!visible())return;
   const lookup=getRows();if(!lookup)return;
   refreshBatch(lookup);
   for(const row of box.querySelectorAll('[data-cv-cap-cid]')){
    const item=lookup.get(row.dataset.cvCapCid), detail=item?.capDetail;
    const current=row.querySelector('[data-r-cap-inline]'), key=detail?JSON.stringify(detail):'';
    if(current&&current.dataset.rCapInline===key)continue;
    current?.remove();if(!detail)continue;
    const section=document.createElement('details');section.dataset.rCapInline=key;
    section.className='cv-bot-estimator-detail';
    const title=document.createElement('summary');title.textContent=(item.capSource==='anchor'?'cap checkpoint · ':'estimated cap · ')+detail.date.split('-').reverse().join('-');
    const line=document.createElement('div');line.textContent=number.format(Math.round(detail.at))+' messages at cap · '+number.format(Math.round(detail.included))+' counted · '+number.format(Math.round(detail.cut))+' above cap';
    const bottom=document.createElement('div');bottom.textContent='profile '+number.format(detail.profile)+' CV · character '+number.format(detail.total)+' CV · '+number.format(detail.ucu)+' UCU CV that day';
    const use=document.createElement('button');use.type='button';use.className='copy-table-button';use.textContent='use date';
    use.addEventListener('click',()=>{
     const editor=row.querySelector('.cv-manual-cap-editor');
     const checked=row.querySelector('[data-cv-cap-toggle]'), date=row.querySelector('[data-cv-cap-date]');
     if(!editor||!checked||!date)return;
     checked.checked=true;date.disabled=false;date.value=detail.date;editor.hidden=false;date.focus();
    });
    section.append(title,line,bottom,use);
    row.querySelector('.cv-manual-cap-controls')?.before(section);
   }
  },35);
 };
 const observer=new MutationObserver(refresh);
 observer.observe(box,{childList:true});
 for(const node of [hub,caps,view])observer.observe(node,{attributes:true,attributeFilter:['hidden']});
 refresh();
}
function liveCharacterCapSuggestions(){
 let cached=null, refs=[], tried=null;
 return installCharacterCapSuggestions(document,()=>{
  if(!cvState.loaded||!state.meta.size)return null;
  const stamp=typeof characterTimelineRecovery==='undefined'?0:(characterTimelineRecovery?.dates()?.length||0);
  const next=[cvState.entries,state.meta,state.meta.size,state.daily,state.daily.length,stamp];
  if(next.every((v,i)=>v===refs[i]))return cached;
  if(tried&&next.every((v,i)=>v===tried[i]))return null;
  try{
   const i=buildReplayInputs(...liveCvReplaySource());
   const result=runChronologicalCv({ledger:i.periods,series:i.byCid,baseline:i.baseline,capAnchors:i.capAnchors,point:'mid',reserveAmbiguous:false});
   cached=new Map(replayCapOverview(result,i.name).map(row=>[row.cid,row]));
   refs=next; return cached;
  }catch{tried=next;return null;}
 },{
  current:cvCappedDate,
  hasKnownBoundary:(cid,date)=>(eventsState.events||[]).some(e=>String(e.cid)===cid&&e.date===date&&cvCapEventHasMarker(e)&&/^Cap messages: \\d+\\s*$/m.test(e.note||'')),
  apply:async function(items){
   if(!eventsState.unlocked)throw Error('Unlock events before saving cap dates.');
   await loadEvents();
   const out=await applyCapDateUpdates(items,cvCappedDate,cvPersistManualCap,loadEvents,this.hasKnownBoundary);
   try{drawCompareChart();dashboardRefresh();}catch{}return out;
  }
 });
}
function liveCvReplaySource(){
 backfillLoad();
 const restored=typeof characterTimelineRecovery==='undefined'?null:characterTimelineRecovery;
 const dateList=[...new Set([...backfillSavedDates(),...(restored?.dates()||[])])];
 const view=date=>{
  const legacy=backfillSnapshot(date);
  return restored?.mergeDate(date,legacy,backfillPreviousObservedField)||legacy;
 };
 return [state.meta,state.daily,dateList,view,cvSortedEntriesAsc()];
}
if(typeof module!=='undefined'&&module.exports)module.exports={messageRange,buildReplayInputs,runChronologicalCv,installCvReplay,replayCapOverview,installCharacterCapSuggestions,capDateUpdates,applyCapDateUpdates};
else if(typeof document!=='undefined'){
 const ready=()=>{
  liveCharacterCapSuggestions();
  if(new URLSearchParams(location.search).get('cv-replay')!=='1')return;
  const replay=installCvReplay(document,liveCvReplaySource);
  if(!replay)return;
  dashboardShowView('cv',{scroll:false,remember:false});
  cvSelectHubTab('caps');
  cvSelectCapsTab('reconstruction');
  const start=Date.now();
  const openWhenReady=()=>{
   if(cvState.loaded&&state.meta.size>0){replay.panel.open=true;return;}
   if(Date.now()-start<20000){setTimeout(openWhenReady,250);return;}
   replay.panel.open=true;
  };
  openWhenReady();
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
}

})();

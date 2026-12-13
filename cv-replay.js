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
 let periods=[...grouped].map(([to,row])=>{const from=prevDate;prevDate=to;return {...row,from,to};});
 if(!periods.length) throw Error('no CV periods after checkpoint');
 for(const entry of ledgerEntries.filter(e=>e.creationOnly&&e.date>opening)){
  const period=periods.find(p=>p.to>=entry.date);
  if(period){period.adjustments+=Number(entry.adjustment)||0;period.organic-=Number(entry.adjustment)||0;}
 }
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
 const profileByDate=Object.fromEntries(periods.map(p=>[p.to,p.profileEnd]));
 // The counters were frozen across these two updates. Retain the source
 // ledger totals, but use one growth window through the first restart.
 const j=periods.findIndex(p=>p.from==='2026-08-30'&&p.to==='2026-08-31');
 if(j>=0&&periods[j+1]?.to==='2026-09-01'&&periods[j+2]?.to==='2026-09-02'){
  const block=periods.slice(j,j+3), last=block[2];
  periods=[...periods.slice(0,j),{...last,from:block[0].from,
   adjustments:block.reduce((t,p)=>t+p.adjustments,0),organic:block.reduce((t,p)=>t+p.organic,0)},
   ...periods.slice(j+3)];
 }
 return {periods,byCid,baseline,name,eligibleMarks,profileByDate,openingTotal:Number(first.total),capAnchors:{[anchorCid]:anchorDate}};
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
  const nonCap=ps.filter(p=>!p.capToday).reduce((s,p)=>s+modeled(p),0);
  const capDemand=modeledTotal-nonCap;
  const capFactor=capDemand>eps?Math.min(1,Math.max(0,capBudget-nonCap)/capDemand):0;
  for(const p of ps){
   const others=modeledTotal-modeled(p);
   p.remaining=Math.max(0,capBudget-others);
   // Cap date must use message CV only, never UCU.
   p.msg=modeled(p)*(p.capToday?capFactor:1);
   // A cap is a hard limit; never artificially hold a character below it.
   // Leave at least one message worth of room if allocating UCU to an open bot.
   p.ucuRoom=p.capToday||p.msg<=0?0:Math.max(0,p.room-p.msg-1/scale);
  }
  const need=ps.reduce((s,p)=>s+p.msg,0), available=Math.max(0,organic-need);
  const budgetDisputed=need>capBudget+eps||capFactor<1-eps&&capDemand>eps;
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
   if(!c.cap&&p.capToday&&Math.abs(p.room-msg)<eps){
    c.cap=day.to;c.capSource=p.anchored?'anchor':'calculated';
    c.capDetail={date:day.to,from:p.from,profile:day.profileEnd,growth:organic,others:need-msg,prior,msg,ucu,total:prior+msg,start:p.start,end:p.end,included:msg*scale,cut:Math.max(0,p.end-p.start-msg*scale),at:p.start+msg*scale,observed:p.observed};
   } else if(!c.cap&&p.capToday&&budgetDisputed&&!c.pendingCap){
    c.pendingCap=day.to;
   }
   allocations.push({cid:p.cid,msg,ucu,eligible:msg*scale});
  }
  for(const [cid,date] of Object.entries(capAnchors))if(date===day.to&&!accounts[cid].cap){const c=accounts[cid];c.pendingCap=date;c.flags++;}
  const msg=allocations.reduce((s,p)=>s+p.msg,0),ucu=allocations.reduce((s,p)=>s+p.ucu,0);
  report.push({from:day.from,to:day.to,profile:day.profileEnd,organic,adjustments:day.adjustments,observedMinScenario:modeledTotal,accountsAfter:Object.values(accounts).filter(a=>a.first).map(a=>[a.cid,a.creation,a.message,a.ucu,a.cap,a.flags]),potentials:ps,message:msg,ucu,unallocated:organic-msg-ucu,shortfall:Math.max(0,msg-organic),bridged,openings,allocations});
 }
 return {report,accounts};
}

function replayCapOverview(result,names){
 return Object.values(result.accounts).map(a=>({
  cid:a.cid,name:names[a.cid]||a.cid,cap:a.cap,capSource:a.capSource,capDetail:a.capDetail,
  cv:a.first?{message:a.message,ucu:a.ucu,through:result.report.at(-1)?.to}:null,
  state:a.cap?(a.capSource==='anchor'?'checkpoint':'calculated'):(a.pendingCap?'cap date unresolved':a.first?'not reached in replay':'no measurement')
 })).sort((a,b)=>(a.cap||'9999').localeCompare(b.cap||'9999')||a.name.localeCompare(b.name));
}
// Build a single character's view from the shared replay. A raw observation
// without a matching ledger update never allocates UCU or creates a new cap.
function buildCharacterTimeline(input,result,cid){
 const own=input.byCid[cid]||[], first=own[0]?.day;
 if(!first)return [];
 const opening=result.report[0]?.from;
 const seed=input.baseline.find(b=>b.cid===cid);
 const reports=new Map(result.report.map(p=>[p.to,p]));
 const raw=new Map(own.map(p=>[p.day,p]));
 const dates=[...new Set([...raw.keys(),...reports.keys(),...(seed&&opening?[opening]:[])])].sort();
 const rows=[];
 let point=null, balance=null;
 for(const date of dates){
  if(date<first)continue;
  const observed=raw.get(date), p=reports.get(date), old=point;
  if(observed)point=observed;
  const account=p?.accountsAfter.find(a=>a[0]===cid);
  const allocation=p?.allocations.find(a=>a.cid===cid);
  const before=balance;
  if(account)balance={creation:account[1],message:account[2],ucu:account[3],cap:account[4]};
  else if(date===opening&&seed)balance={creation:seed.creationCv,message:seed.point/400,ucu:0,cap:null};
  const actualGrowth=observed&&old?{lo:observed.lo-old.hi,hi:observed.hi-old.lo}:null;
  rows.push({
   date,observed:observed||null,stand:point,growth:actualGrowth,start:p?.from||null,
   foundation:date===opening&&!!seed,profile:p?.profile??input.profileByDate?.[date]??(date===opening&&seed?input.openingTotal:null),
   adjustment:p?.adjustments??null,unassigned:p?.unallocated??null,
   balance:account||(date===opening&&seed)?balance:null,
   addedMessage:account&&before?balance.message-before.message:account?allocation?.msg??balance.message:null,
   addedUcu:account&&before?balance.ucu-before.ucu:account?allocation?.ucu??0:null,
   counted:account?(allocation?.eligible??(before?0:balance.message*400)):null,
   status:date<opening?'before CV checkpoint':date===opening&&seed?'CV checkpoint':
    !account?'message measurement only':balance.cap===date?'cap reached':balance.cap?'already capped':''
  });
 }
 return rows;
}
function renderCharacterTimeline(details,rows,document){
 const fmt=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:2});
 const n=x=>Number.isFinite(x)?fmt.format(x):'—';
 const range=r=>r?(r.lo===r.hi?n(r.lo):n(r.lo)+' – '+n(r.hi)):'—';
 const day=d=>d?d.split('-').reverse().join('-'):'—';
 const hint=document.createElement('p');
 hint.className='cv-cap-recon-muted';
 hint.textContent='First measurement: '+day(rows[0]?.date)+'. * = last known stand. UCU is estimated. Before the CV checkpoint, message CV shows only the amount from the saved messages; no profile CV is filled in.';
 details.append(hint);
 if(!rows.length)return;
 const wrap=document.createElement('div');wrap.className='cv-cap-observed';wrap.style.overflowX='auto';
 const table=document.createElement('table');
 table.setAttribute('aria-label','Character CV timeline');
 const head=table.createTHead().insertRow();
 for(const label of ['update','messages','growth','counted','HQ','+ message CV','+ UCU CV','message CV','UCU CV','CV total','profile CV','']) {
  const cell=document.createElement('th');cell.scope='col';cell.textContent=label;head.append(cell);
 }
 const tbody=table.createTBody();wrap.append(table);
 const older=document.createElement('button');older.type='button';older.className='copy-table-button';older.textContent='show older updates';
 const sorted=[...rows].reverse();
 let done=0;
 const append=()=>{
  for(const p of sorted.slice(done,done+40)){
   const row=tbody.insertRow();
   if(p.status==='cap reached')row.dataset.highlight='cap';
   if(p.start)row.title='Ledger window '+day(p.start)+' → '+day(p.date)+(p.unassigned?' · profile remainder '+n(p.unassigned)+' CV':'');
   const s=p.balance;
   [
    day(p.date),range(p.stand)+(p.stand&&!p.observed?' *':''),range(p.growth),n(p.counted),n(s?.creation),
    n(p.addedMessage),n(p.addedUcu),
    s?n(s.message):p.status==='before CV checkpoint'&&p.stand?range({lo:p.stand.lo/400,hi:p.stand.hi/400}):'—',
    n(s?.ucu),n(s?s.creation+s.message+s.ucu:null),n(p.profile),p.status
   ].forEach(x=>{row.insertCell().textContent=x;});
  }
  done+=40;older.hidden=done>=sorted.length;
 };
 older.addEventListener('click',append);
 details.append(wrap,older);append();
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
     ['character CV before cap day',number(d.prior)],['counted message CV',number(d.msg)],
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
function installCharacterCapSuggestions(document,getRows){
 const box=document.getElementById('cvBotEstimatorRows');
 const view=document.getElementById('cvCaps-character');
 const caps=document.getElementById('cvView-caps');
 const hub=document.getElementById('cvPanel');
 if(!box||!view||!caps||!hub)return;
 const number=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:2});
 let scheduled=false;
 const visible=()=>!view.hidden&&!caps.hidden&&!hub.hidden;
 const refresh=()=>{
  if(!visible()||scheduled)return;
  scheduled=true;
  setTimeout(()=>{
   scheduled=false;if(!visible())return;
   const lookup=getRows();if(!lookup)return;
   for(const row of box.querySelectorAll('[data-cv-cap-cid]')){
    const item=lookup.get(row.dataset.cvCapCid), detail=item?.capDetail;
    const current=row.querySelector('[data-r-cap-inline]'), key=item?.revision??'';
    const section=row.querySelector('[data-r-character-timeline]');
    const oldOpen=section?.open===true;
    if((detail?current?.dataset.rCapInline===key:!current)&&(item?.getTimeline?section?.dataset.rCharacterTimeline===key:!section))continue;
    current?.remove();section?.remove();
    const anchor=row.querySelector('.cv-manual-cap-controls');
    const insert=node=>anchor?anchor.before(node):row.append(node);
    if(detail){
     const capBox=document.createElement('details');capBox.dataset.rCapInline=key;capBox.className='cv-bot-estimator-detail';
     const title=document.createElement('summary');title.textContent=(item.capSource==='anchor'?'cap checkpoint · ':'calculated cap · ')+detail.date.split('-').reverse().join('-');
     const line=document.createElement('div');line.textContent=number.format(Math.round(detail.at))+' messages at cap · '+number.format(Math.round(detail.included))+' counted · '+number.format(Math.round(detail.cut))+' above cap';
     const bottom=document.createElement('div');bottom.textContent='profile '+number.format(detail.profile)+' CV · character '+number.format(detail.total)+' CV';
     capBox.append(title,line,bottom);insert(capBox);
    }
    if(item?.getTimeline){
     const timeline=document.createElement('details');timeline.dataset.rCharacterTimeline=key;
     timeline.className='cv-bot-estimator-detail';
     const title=document.createElement('summary');title.textContent='CV timeline';timeline.append(title);
     let rendered=false;
     const show=()=>{if(rendered)return;rendered=true;renderCharacterTimeline(timeline,item.getTimeline(),document);};
     timeline.addEventListener('toggle',()=>{if(timeline.open)show();});
     insert(timeline);if(oldOpen){timeline.open=true;show();}
    }
   }
  },35);
 };
 const observer=new MutationObserver(refresh);
 observer.observe(box,{childList:true});
 for(const node of [hub,caps,view])observer.observe(node,{attributes:true,attributeFilter:['hidden']});
 refresh();
}
function initLiveAutoCaps(){
 let cached=null, refs=[], tried=null, revision=0;
 const getRows=()=>{
  if(!cvState.loaded||!state.meta.size)return null;
  const stamp=typeof characterTimelineRecovery==='undefined'?0:(characterTimelineRecovery?.dates()?.length||0);
  const next=[cvState.entries,state.meta,state.meta.size,state.daily,state.daily.length,stamp];
  if(next.every((v,i)=>v===refs[i]))return cached;
  if(tried&&next.every((v,i)=>v===tried[i]))return null;
  try{
   const i=buildReplayInputs(...liveCvReplaySource());
   const result=runChronologicalCv({ledger:i.periods,series:i.byCid,baseline:i.baseline,capAnchors:i.capAnchors,point:'mid',reserveAmbiguous:false});
   revision++;
   cached=new Map(replayCapOverview(result,i.name).map(row=>[row.cid,{...row,revision:String(revision),getTimeline:()=>buildCharacterTimeline(i,result,row.cid)}]));
   refs=next; return cached;
  }catch{tried=next;return cached;}
 };
 window.pbRefreshAutoCaps=getRows;
 window.pbAutoCapForCid=cid=>cached?.get(String(cid))||null;
 installCharacterCapSuggestions(document,getRows);
 if(getRows()?.size)renderCvDashboard();
}
function liveCvReplaySource(){
 backfillLoad();
 const restored=typeof characterTimelineRecovery==='undefined'?null:characterTimelineRecovery;
 const dateList=[...new Set([...backfillSavedDates(),...(restored?.dates()||[])])];
 const view=date=>{
  const legacy=backfillSnapshot(date);
  return restored?.mergeDate(date,legacy,backfillPreviousObservedField)||legacy;
 };
 const measured=cvSortedEntriesAsc();
 const annotations=cvSortedEntriesAsc(true).filter(cvMarkedAdjustmentOnly).map(e=>({...e,total:null,creationOnly:true}));
 return [state.meta,state.daily,dateList,view,[...measured,...annotations]];
}
if(typeof module!=='undefined'&&module.exports)module.exports={messageRange,buildReplayInputs,runChronologicalCv,installCvReplay,replayCapOverview,installCharacterCapSuggestions,buildCharacterTimeline,renderCharacterTimeline};
else if(typeof document!=='undefined'){
 const ready=()=>{
  initLiveAutoCaps();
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


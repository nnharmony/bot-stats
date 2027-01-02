'use strict';
(()=>{
const TYPES={
 hq_new:['+30 HQ character','creation',30],compliant_new:['+10 compliant character','creation',10],removed_add:['+30 removed character','removed',30],removed_sub:['−30 removed character','removed',-30],removed_sub20:['−20 removed character','removed',-20],removed_sub10:['−10 removed character','removed',-10],
 hard_ban:['−30 violation','moderation',-30],shadow_ban:['−20 shadow ban','moderation',-20],hard_ban_extra:['−10 hard ban','moderation',-10],hard_ban30:['−30 hard ban','moderation',-30],violation10:['−10 violation','moderation',-10],violation30:['−30 violation','moderation',-30],unbanned:['+20 unban','moderation',20],unban30:['+30 unban','moderation',30],unban10:['+10 compliant unban','moderation',10],
 update:['CV update','update'],settlement:['monthly settlement','adjustment'],manual:['manual adjustment','adjustment'],cap:['cap','marker'],uncap:['uncap','marker'],level_up:['↑ level upgrade','marker'],level_down:['↓ level downgrade','marker'],baseline:['baseline','marker'],legacy:['unknown type','adjustment']};
const ADMIN='__cv_ledger_admin__';
const uid=()=>crypto.randomUUID(), cp=x=>structuredClone(x);
const number=x=>typeof x==='number'&&Number.isFinite(x);
const num=x=>x===''||x==null?null:Number(x);
const fmt=x=>new Intl.NumberFormat('nl-NL',{maximumFractionDigits:2}).format(x);
const sort=rows=>[...rows].sort((a,b)=>a.date.localeCompare(b.date)||a.order-b.order);
const known=type=>Object.hasOwn(TYPES,type)?TYPES[type]:TYPES.legacy;
const component=(type='update',cv=null,cid='',note='',name='')=>({type,cv,cid,note,name});
const entry=(date,order,measured,parts,note='',id=uid())=>({id,date,order,measured,parts,note,group:null});
function normalize(rows){
 let day='',i=0;for(const r of sort(rows)){if(r.date!==day){day=r.date;i=0}r.order=i++;}
 const groups=new Map();
 for(const r of sort(rows))if(r.group){if(!groups.has(r.group))groups.set(r.group,[]);groups.get(r.group).push(r)}
 for(const group of groups.values())if(group.length<2)group[0].group=null;
 return sort(rows)
}
// Quick entry modes store compatible raw CV types; the private marker preserves
// the two previously conflated reasons without reclassifying historical rows.
const QUICK_TYPES={
 settlement:{mode:'minus',label:'settlement',raw:'settlement'},
 shadow_ban:{mode:'minus',label:'ban',raw:'shadow_ban',amount:-20,art:'banned'},
 hard_ban_extra:{mode:'minus',label:'hard ban',raw:'hard_ban_extra',amount:-10,art:'banned'},
 hard_ban30:{mode:'minus',label:'hard ban',raw:'hard_ban',amount:-30,art:'banned'},
 violation10:{mode:'minus',label:'violation',raw:'hard_ban_extra',amount:-10,art:'violation'},
 violation30:{mode:'minus',label:'violation',raw:'hard_ban',amount:-30,art:'violation'},
 hq_new:{mode:'plus',label:'HQ',raw:'hq_new',amount:30,art:'new'},
 unbanned:{mode:'plus',label:'unban',raw:'unbanned',amount:20,art:'new'},
 compliant_new:{mode:'plus',label:'compliant',raw:'compliant_new',amount:10,art:'banned'},
 update:{mode:'update',label:'update',raw:'update'}
};
const QUICK_REASON_PREFIX='[cv booking: ';
function quickKind(r){
 const lines=String(r?.note||'').split('\n');
 if(lines[0]!=='[character adjustment only — no profile measurement]')return null;
 const kind=/^\[cv booking: (hard_ban30|violation10|violation30)\]$/.exec(lines[1]||'')?.[1];
 const q=QUICK_TYPES[kind];
 return q&&(r.type===q.raw||r.type===kind)&&Number(r.adjustment)===q.amount?kind:null;
}
function quickEntry(rows,{date,kind,cid='',total='',amount=''}){
 const q=QUICK_TYPES[kind];
 if(!q||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('choose a date and entry');
 const whole=v=>String(v??'').trim()!==''&&Number.isSafeInteger(Number(v))&&Number(v)>=0;
 const prior=sort(rows).filter(r=>r.date<=date);
 if(kind==='update'){
  if(!whole(total))throw Error('enter the new CV total');
  return {date,type:'update',total:Number(total),botCid:'',adjustment:0,note:''};
 }
 if(kind==='settlement'){
  if(!whole(amount))throw Error('enter the settlement amount');
  if(prior.some(r=>r.date===date&&r.parts.some(p=>p.type==='settlement')))throw Error('settlement already recorded for this date');
  const latest=balance(prior).findLast(b=>number(b.r.measured)||b.r.parts.some(p=>known(p.type)[1]!=='marker'));
  const previous=latest?(latest.r.measured??latest.calculated):null;
  if(!number(previous)||previous<Number(amount))throw Error('no valid CV balance for this settlement');
  // A settlement is an explicit, exact deduction from the ledger's known
  // balance and remains the existing settlement boundary for monthly history.
  return {date,type:'settlement',total:previous-Number(amount),botCid:'',adjustment:-Number(amount),note:''};
 }
 if(!cid)throw Error('choose a character');
 const creation=kind==='hq_new'||kind==='compliant_new';
 if(creation&&rows.some(r=>r.parts.some(p=>p.cid===cid&&p.type===kind)))throw Error('creation CV already recorded for this character');
 const marker=creation?'[creation only — no profile measurement]':'[character adjustment only — no profile measurement]';
 return {date,type:q.raw,total:prior.findLast(r=>number(r.measured))?.measured??0,botCid:cid,adjustment:q.amount,
  note:marker+(kind!==q.raw?'\n'+QUICK_REASON_PREFIX+kind+']':'')};
}
const alias={new:'hq_new',ban:'shadow_ban',violation:'hard_ban',unban:'unbanned',level_upgrade:'level_up',level_downgrade:'level_down',removed_character_add:'removed_add',removed_character_sub:'removed_sub',manual_adjustment:'manual'};
function convert(cv,names,captured){
 const rows=normalize(cv.entries.map((r,i)=>{
  let type=alias[r.type]||r.type||'legacy'; const original=type;
  if(type==='unbanned'&&Number(r.adjustment)===30)type='unban30';
  if(type==='unbanned'&&Number(r.adjustment)===10)type='unban10';
  if(type==='removed_sub'&&Number(r.adjustment)===-10)type='removed_sub10';
  if(type==='removed_sub'&&Number(r.adjustment)===-20)type='removed_sub20';
  if(!Object.hasOwn(TYPES,type))type='legacy';
  const lines=String(r.note||'').split('\n'),marked=/^\[(creation only|character adjustment only)\s+.*no profile measurement\]/i.test(lines[0]);
  const explicitKind=quickKind(r);if(explicitKind)type=explicitKind;
  const rawTotal=num(r.total), rawAdjustment=num(r.adjustment);
  const oldHq={'2025-11-12|XQ5RC':[484,514],'2025-11-15|XRdDd':[544],'2025-11-15|XSNEh':[574],'2025-11-18|XSahn':[604],'2025-11-18|XS5br':[634],'2025-11-18|XAFVe':[664],'2025-11-20|XA5He':[694],'2025-12-15|XUEfB':[239],'2025-12-15|XUUmn':[269],'2025-12-17|XVWHL':[299],'2025-12-20|XKZNk':[329],'2025-12-21|XKK4Q':[413],'2025-12-23|XYqtB':[380]};
  const virtual=type==='hq_new'&&rawAdjustment===30&&(oldHq[r.date+'|'+r.botCid]?.includes(rawTotal)||(r.date==='2026-03-23'&&r.botCid==='YYZd8'&&rawTotal===816&&cv.entries.some(e=>e.date===r.date&&e.type==='update'&&!e.botCid&&num(e.total)===774)));
  const p={...component(type,number(rawAdjustment)&&rawAdjustment!==0?rawAdjustment:null,String(r.botCid||'')),...(type==='legacy'?{original}:{})};
  const item=entry(r.date,i,!marked&&!virtual&&number(rawTotal)?rawTotal:null,[p],marked?lines.slice(explicitKind?2:1).join('\n'):String(r.note||''),String(r.id||uid()));
  item.originalIndex=i;item.createdAt=String(r.createdAt||'');
  if(type==='legacy'||number(known(type)[2])&&p.cv!==known(type)[2])item.uncertain='Original event type or amount kept for review.';
  if(virtual)item.uncertain='Old auto-filled total ('+fmt(rawTotal)+'); kept in the original backup, not treated as a measured total here.';
  return item
 }).sort((a,b)=>a.date.localeCompare(b.date)||a.createdAt.localeCompare(b.createdAt)||a.originalIndex-b.originalIndex).map((a,i)=>({...a,order:i})));
 return {version:1,source:'live',captured,names,rows,history:[]};
}

const folded=r=>r==null?null:JSON.stringify([r.date,r.order,r.measured,r.parts,r.note,r.group||null,!!r.adminReading]);
function fits(rows,h){
 const index=new Map(rows.map(r=>[r.id,r]));
 return h.deltas.every(d=>folded(index.get(d.id))===folded(d.before))
}
function applyRevision(rows,h){
 const index=new Map(rows.map(r=>[r.id,cp(r)]));
 for(const d of h.deltas){if(d.after)index.set(d.id,cp(d.after));else index.delete(d.id)}
 return normalize([...index.values()])
}
function assemble(cv,events,names){
 const d=convert(cv,names,new Date().toISOString());d.conflicts=[];
 const revisions=[];
 for(const raw of events){
  if(typeof raw.cid!=='string'||!/^__cv_ledger_admin__[a-f0-9]{32}$/.test(raw.cid))continue;
  try{
   const h=JSON.parse(raw.note);
   if(h.v!==1||typeof h.id!=='string'||typeof h.time!=='string'||typeof h.label!=='string'||!Array.isArray(h.deltas)||!h.deltas.length||raw.cid!==ADMIN+h.id.replaceAll('-',''))continue;
   if(!h.deltas.every(x=>typeof x.id==='string'&&[x.before,x.after].every(r=>r===null||r?.id===x.id&&typeof r.date==='string'&&Array.isArray(r.parts))))continue;
   revisions.push({recorded:String(raw.createdAt||raw.updatedAt||h.time),h})
  }catch{}
 }
 const ids=new Set();
 for(const {h} of revisions.sort((a,b)=>a.recorded.localeCompare(b.recorded)||a.h.time.localeCompare(b.h.time)||a.h.id.localeCompare(b.h.id))){
  if(ids.has(h.id))continue;ids.add(h.id);
  if(!fits(d.rows,h)){d.conflicts.push(h);continue}
  d.rows=applyRevision(d.rows,h);d.history.push(h)
 }
 return d
}
function balance(rows,baseline='2026-03-17'){
 let prev=null, running=null,pending=0,boundary=false,runningCalculated=false;
 return sort(rows).map(r=>{
  const parts=r.parts.filter(p=>known(p.type)[1]!=='marker');
  const amount=p=>number(p.cv)?p.cv:known(p.type)[2];
  const stated=parts.reduce((s,p)=>s+(number(amount(p))?amount(p):0),0), unresolved=parts.some(p=>!number(amount(p))&&p.type!=='update');
  if(r.date>=baseline&&!boundary){prev=null;running=null;runningCalculated=false;pending=0;boundary=true}
  // Calculated rows advance the effective balance. Measured totals replace it.
  const before=running,beforeCalculated=runningCalculated,target=r.measured;
  const delta=number(target)&&number(before)?target-before:null;
  // Review still reconciles all event amounts between two absolute readings.
  pending+=stated;
  const remainder=number(target)&&number(prev)?target-prev-pending:null;
  const knownEvent=parts.length>0&&parts.every(p=>number(amount(p)));
  if(number(target)){prev=target;running=target;runningCalculated=false;pending=0}
  else if(parts.length){running=number(before)&&knownEvent?before+stated:null;runningCalculated=number(running)}
  const calculated=!number(target)&&knownEvent&&number(running)?running:null;
  return {r,delta,remainder,stated,unresolved,before,calculated,beforeCalculated};
 });
}
// A day containing only fixed, fully resolved character bookings was recorded
// even without a separate measured CV input. Never turn its calculated balance
// into a measurement, or accept an unknown/mismatched amount as exact.
function fixedDayBalance(rows,day,baseline='2026-03-17'){
 const entries=balance(rows,baseline).filter(b=>b.r.date===day);
 if(!entries.length)return null;
 const isFixed=p=>{const amount=known(p.type)[2];return number(amount)&&(p.cv==null||p.cv===amount)};
 if(!entries.every(b=>number(b.calculated)&&b.r.parts.length&&b.r.parts.every(isFixed)))return null;
 return entries.at(-1).calculated;
}
function replay(book,eligible,opening='2026-03-17'){
 const rows=sort(book.rows);
 const anchor=rows.findLast(r=>r.date===opening&&r.measured===733);
 if(!anchor) throw Error('17 March baseline (733 CV) is missing from the ledger');
 const creationEvents=Object.create(null), capRules=Object.create(null), groupsOut=new Map();
 let previous=anchor.measured, pending=[], issues=[], lastMeasured=anchor;
 for(const r of rows){
  for(const p of r.parts){
   const cid=String(p.cid||''), kind=known(p.type)[1];
   if(eligible.has(cid)&&(p.type==='cap'||p.type==='uncap'))capRules[cid]={date:p.type==='cap'?r.date:'',eventDate:r.date,source:'manual'};
   if(eligible.has(cid)&&kind==='creation'&&!creationEvents[cid]){
    const value=number(p.cv)?p.cv:known(p.type)[2];
    if(number(value))creationEvents[cid]={date:r.date,value};
   }
  }
  if(r.date<=opening)continue;
  // Amounts are accounted for once, in the next real measurement interval.
  // An update component describes organic CV, not a second balance or adjustment.
  pending.push(...r.parts.map(p=>({...p,date:r.date})));
  if(!number(r.measured))continue;
  const delta=r.measured-previous, measuredBefore=previous;
  const parts=pending;pending=[];
  const adjustments=parts.filter(p=>known(p.type)[1]!=='marker'&&p.type!=='update');
  const resolved=[], unknown=[];
  for(const p of adjustments){
   const amount=number(p.cv)?p.cv:known(p.type)[2];
   if(number(amount))resolved.push({...p,amount});
   else unknown.push(p);
  }
  let stated=resolved.reduce((a,p)=>a+p.amount,0);
  // A legacy measured settlement without an amount can account for its own
  // negative remainder only; never relabel another row's growth or a reversal.
  if(unknown.length===1&&unknown[0].type==='settlement'&&
     r.parts.some(p=>p.type==='settlement')&&
     !parts.some(p=>p.type==='update'&&!number(p.cv))&&delta-stated<0){
   const knownGrowth=parts.filter(p=>p.type==='update').reduce((n,p)=>n+p.cv,0);
   const amount=delta-stated-knownGrowth;
   if(amount<0){resolved.push({...unknown.pop(),amount});stated+=amount;}
  }
  if(unknown.length)issues.push({date:r.date,types:unknown.map(p=>p.type)});
  const group=groupsOut.get(r.date)||{from:lastMeasured.date,to:r.date,profileStart:measuredBefore,profileEnd:r.measured,organic:0,adjustments:0,events:[],unresolvedAdjustments:0};
  group.profileEnd=r.measured;group.organic+=delta-stated;group.adjustments+=stated;group.events.push(...resolved);
  group.unresolvedAdjustments+=unknown.length;
  groupsOut.set(r.date,group);
  previous=r.measured;lastMeasured=r;
 }
 return {anchor,periods:[...groupsOut.values()],creationEvents,capRules,issues,lastMeasured};
}

window.pbEffectiveCvLedger={assemble,replay,normalize,fits,applyRevision,TYPES,balance,fixedDayBalance,QUICK_TYPES,quickEntry,quickKind};
})();

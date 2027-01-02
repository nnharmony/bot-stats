/* Private character observations. This module contains no account data. */
'use strict';
const characterTimelineRecovery=(()=>{
 const CID='__historical_ledger__', PRIOR_CID='__character_timeline_v1__', CHUNK=850, MAX=80;
 const migrationDates=/^2020-0[1-3]-\d{2}$/;
 const isPrivatePart=r=>r.cid===PRIOR_CID||(r.cid===CID&&migrationDates.test(r.date)&&typeof r.note==='string'&&r.note.includes('"timelineRecovery":'));
 let dates=new Map(), series=new Map(), ready=false, activation='';
 const isDay=s=>typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s+'T00:00:00Z')) && new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
 const isCid=s=>typeof s==='string' && /^[a-zA-Z0-9_-]{1,60}$/.test(s);
 const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))), x=>x.toString(16).padStart(2,'0')).join('');
 const encode=async value=>{
   const bytes=new Uint8Array(await new Response(new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
   return btoa(Array.from(bytes,x=>String.fromCharCode(x)).join(''));
 };
 const decode=async s=>JSON.parse(await new Response(new Blob([Uint8Array.from(atob(s),x=>x.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
 const rowField=(r,f)=>{
   if(r[f+'Carried'] || r[f+'Inferred'] || r[f]===null || r[f]===undefined)return null;
   const n=r[f], raw=r[f+'Raw'];
   if(!Number.isSafeInteger(n)||n<0||typeof raw!=='string'||!raw.trim()||raw.length>80) throw Error('Invalid historical value');
   return [n,raw,Boolean(r[f+'Approximate'])];
 };
 function observations(file){
   if(!file || file.version!==7 || !file.snapshots || Array.isArray(file.snapshots) || typeof file.snapshots!=='object')throw Error('Not a tracker back-up');
   const out=[];
   for(const [d,byCid] of Object.entries(file.snapshots).sort()){
     if(!isDay(d)||!byCid||typeof byCid!=='object'||Array.isArray(byCid))throw Error('Invalid date');
     for(const [cid,r] of Object.entries(byCid).sort()){
       if(!isCid(cid)||!r||typeof r!=='object'||Array.isArray(r))throw Error('Invalid character');
       const m=rowField(r,'messages'),c=rowField(r,'collectors');
       if(m||c) out.push([d,cid,m,c,typeof r.savedAt==='string'?r.savedAt:'']);
     }
   }
   if(!out.length||out.length>15000)throw Error('Unexpected observation count');
   return out;
 }
 function parseEvents(events){
   const parts=[];
   for(const row of events){
     if(!isPrivatePart(row))continue;
     try{
       const body=JSON.parse(row.note); const p=row.cid===CID?body.timelineRecovery:body;
       if(p && p.v===1 && /^[a-f0-9]{64}$/.test(p.h) && Number.isInteger(p.n) && p.n>0 && p.n<=MAX && Number.isInteger(p.i) && p.i>=-1 && p.i<p.n && typeof p.s==='string' && p.s.length<=CHUNK)
         parts.push(p);
     }catch(_){}
   }
   return parts;
 }
 async function assemble(parts, expected, requireManifest=true){
   const manifest=parts.filter(p=>p.i===-1 && p.s==='').map(p=>p.h);
   const names=[...new Set(manifest)];
   const hash=expected || (names.length===1 ? names[0] : '');
   if(!hash || (requireManifest&&!names.includes(hash)))return null;
   const selected=parts.filter(p=>p.h===hash&&p.i>=0);
   const n=selected[0]?.n;
   if(!n||selected.length<n||selected.some(p=>p.n!==n))return null;
   const slots=new Map();
   for(const p of selected){
     if(slots.has(p.i)&&slots.get(p.i)!==p.s)throw Error('Conflicting timeline segment');
     slots.set(p.i,p.s);
   }
   if(slots.size!==n)return null;
   const raw=Array.from({length:n},(_,i)=>slots.get(i)).join('');
   if(await digest(raw)!==hash)throw Error('Timeline verification failed');
   return await decode(raw);
 }
 function view(rows){
   const map=new Map();
   const keys=new Set();
   for(const entry of rows){
      if(!Array.isArray(entry)||entry.length!==5)throw Error('Invalid timeline row');
      const [d,cid,m,c,savedAt]=entry;
      if(!isDay(d)||!isCid(cid)||(!m&&!c)||keys.has(d+'|'+cid))throw Error('Invalid timeline key');
      keys.add(d+'|'+cid);
      if(!map.has(d))map.set(d,new Map());
      const row={savedAt};
      for(const [f,v] of [['messages',m],['collectors',c]]){
        if(!v)continue;
        if(!Array.isArray(v)||v.length!==3||!Number.isSafeInteger(v[0])||v[0]<0||typeof v[1]!=='string'||!v[1].trim()||typeof v[2]!=='boolean')throw Error('Invalid timeline observation');
        Object.assign(row,{[f]:v[0],[f+'Raw']:v[1],[f+'Approximate']:v[2],[f+'Carried']:false,[f+'Inferred']:false});
      }
      map.get(d).set(cid,row);
   }
   return map;
 }
 async function load(events){
   const parts=parseEvents(events), rows=await assemble(parts);
   const manifest=parts.find(p=>p.i===-1&&p.s==='');
   const manifestEvent=manifest&&events.find(e=>isPrivatePart(e)&&String(e.note||'').includes(manifest.h)&&String(e.note||'').includes('"i":-1'));
   activation=manifestEvent?.updatedAt||manifestEvent?.createdAt||'';
   if(rows){
     dates=view(rows);
     series=new Map();
     for(const [date, byCid] of dates){
       for(const [cid,row] of byCid){
         if(!series.has(cid))series.set(cid,{messages:[],collectors:[]});
         for(const f of ['messages','collectors']){
           if(f in row)series.get(cid)[f].push({date,value:row[f],raw:row[f+'Raw'],approximate:row[f+'Approximate']});
         }
       }
     }
     for(const byField of series.values())for(const entries of Object.values(byField))entries.sort((a,b)=>a.date.localeCompare(b.date));
     ready=true;
   }
 }
 // Read exact restored observations without mutating either source. An
 // explicit, newer manual reading wins on its own field and date only.
 function mergeExact(date,fallback){
   const restored=ready&&dates.get(date);
   if(!restored)return fallback;
   const out={...fallback};
   for(const [cid,recovered] of restored){
     const legacy=out[cid];let row;
     for(const f of ['messages','collectors']){
       if(!Number.isSafeInteger(recovered[f]))continue;
       const ownTime=legacy&&Object.hasOwn(legacy,f+'SavedAt');
       const manualTime=Date.parse(ownTime?legacy[f+'SavedAt']:legacy?.savedAt||'');
       const originalTime=Date.parse(recovered.savedAt||activation||'');
       const observed=Number.isSafeInteger(legacy?.[f])&&legacy[f]>=0&&!legacy[f+'Carried']&&!legacy[f+'Inferred']&&String(legacy[f+'Raw']??legacy[f]).trim()!=='';
       // A field-level edit is explicit. Legacy row timestamps can also prove
       // a correction when they postdate the restored observation.
       if(observed&&Number.isFinite(manualTime)&&(Number.isFinite(originalTime)?manualTime>originalTime:ownTime))continue;
       if(!row)row={...legacy};
       Object.assign(row,{[f]:recovered[f],[f+'Raw']:recovered[f+'Raw'],[f+'Approximate']:recovered[f+'Approximate'],[f+'Carried']:false,[f+'Inferred']:false,[f+'SavedAt']:recovered.savedAt||activation||''});
     }
     if(row)out[cid]=row;
   }
   return out;
 }
 function atOrBefore(entries,date){
   let lo=0,hi=entries.length;
   while(lo<hi){
     const mid=(lo+hi)>>1;
     if(entries[mid].date<=date)lo=mid+1;else hi=mid;
   }
   return entries[lo-1];
 }
 function mergeDate(date,fallback,legacyObservation){
   if(!ready)return fallback;
   const out={...fallback};
   for(const [cid,byField] of series){
     const legacy=out[cid];
     let row;
     for(const f of ['messages','collectors']){
       const best=atOrBefore(byField[f],date);
       if(!best)continue;
       if(best.date<date){
         if(Number.isFinite(legacy?.[f])&&!legacy[f+'Carried']&&!legacy[f+'Inferred'])continue;
         const old=legacyObservation?.(cid,date,f);
         if(old?.date>best.date)continue;
       }
       if(!row)row={...legacy};
       Object.assign(row,{[f]:best.value,[f+'Raw']:best.raw,[f+'Approximate']:best.approximate,[f+'Carried']:best.date!==date,[f+'Inferred']:false});
     }
     if(row)out[cid]=row;
   }
   return out;
 }
 const reservedDate=i=>new Date(Date.UTC(2020,0,i+2)).toISOString().slice(0,10);
 async function restore(file,request,progress){
   const rows=observations(file);
   view(rows);
   const data=await encode(rows), h=await digest(data);
   const n=Math.ceil(data.length/CHUNK);
   if(n>MAX)throw Error('Too many timeline segments');
   const before=await request('/events').catch(e=>{throw Error('private history read: '+e.message);});
   if(!Array.isArray(before.events))throw Error('Could not read the private tracker');
   const incoming=view(rows);
   // Compare the same readable snapshots the old tracker actually displayed.
   // Unreadable originals are kept unchanged. An incomplete row is not a measurement.
   const legacyByDate=new Map();
   for(const event of before.events.filter(e=>e.cid===CID&&!isPrivatePart(e)).sort((a,b)=>String(a.updatedAt||'').localeCompare(String(b.updatedAt||'')))){
     let note; try{note=JSON.parse(event.note||'{}');}catch(_){continue;}
     if(isDay(event.date)&&note&&note.snapshot&&typeof note.snapshot==='object'&&!Array.isArray(note.snapshot))
       legacyByDate.set(event.date,note.snapshot);
   }
   for(const [date,snapshot] of legacyByDate){
     for(const [cid,r] of Object.entries(snapshot)){
       if(!isCid(cid)||!r||typeof r!=='object')continue;
       const candidate=incoming.get(date)?.get(cid);
       for(const f of ['messages','collectors']){
         const current=rowField(r,f);
         if(!current)continue;
         if(!candidate||candidate[f]!==current[0]||candidate[f+'Approximate']!==current[2])
           throw Error('A different measured value exists online ('+date+' · '+f+'); no data was replaced');
       }
     }
   }
   const previous=parseEvents(before.events);
   if(previous.some(p=>p.i===-1 && p.h!==h))throw Error('Another restored timeline already exists');
   const unpacked=await assemble(previous,h);
   if(unpacked && JSON.stringify(unpacked)===JSON.stringify(rows))return rows.length;
   async function write(i,s){
     const old=previous.find(p=>p.i===i && p.h===h);
     if(old){
       if(old.s!==s||old.n!==n)throw Error('Different existing timeline segment');
       return;
     }
     if(before.events.some(r=>r.cid===CID&&r.date===reservedDate(i)))throw Error('Reserved date already in use');
     await request('/events',{method:'POST',body:JSON.stringify({date:reservedDate(i),cid:CID,tags:['history'],status:{},note:JSON.stringify({version:7,snapshot:{},timelineRecovery:{v:1,h,n,i,s}})})});
   }
   for(let i=0;i<n;i++){
     try{await write(i,data.slice(i*CHUNK,(i+1)*CHUNK));}catch(e){throw Error('segment '+(i+1)+'/'+n+': '+e.message);}
     progress(i+1,n);
   }
   const readback=await request('/events');
   const observed=await assemble(parseEvents(readback.events||[]),h,false);
   if(JSON.stringify(observed)!==JSON.stringify(rows))throw Error('Server did not return every observation; activation stopped');
   await write(-1,'');
   const final=await request('/events');
   const active=await assemble(parseEvents(final.events||[]),h);
   if(JSON.stringify(active)!==JSON.stringify(rows))throw Error('Restored data could not be verified');
   return rows.length;
 }
 return {CID,isPrivatePart,load,restore,mergeDate,mergeExact,dates:()=>[...dates.keys()],observations,view,clear:()=>{dates=new Map();series=new Map();ready=false;}};
})();

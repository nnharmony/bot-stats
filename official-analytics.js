(() => {
'use strict';
const fields=[['subscribers','Subscribers'],['messages','Messages'],['collectors','Collectors'],['comments','Comments'],['characters','Characters']];
const key='pbOfficialAnalytics.v1', root=document.querySelector('#pbOfficialAnalytics');
if(!root)return;
const tracker=typeof analyticsSourceDays==='function';
const h=(tag,value,attrs={})=>{const e=document.createElement(tag);if(value!=null)e.textContent=value;for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;};
const fmt=new Intl.NumberFormat('en-GB',{maximumFractionDigits:0});
const num=/^(?:\d+(?:\.\d+)?[kmb]|\d+|\d{1,3}(?:,\d{3})+)$/i, pct=/^[+\-−]?\d+(?:\.\d+)?%$/;
const supplied=(x)=>String(x??'').trim();
const dateOK=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function normalize(raw){
  const date=supplied(raw?.date);if(!dateOK(date))throw Error('Use the Last updated date.');
  const out={date,week:{},all:{},change:{}};
  for(const period of ['week','all','change','allChange'])for(const [k,label] of fields){
    const percent=period==='change'||period==='allChange';
    if(percent&&k==='characters')continue;
    const v=supplied(raw[period]?.[k]);
    if(v&&!(percent?pct:k==='characters'?/^\d+$/:num).test(v))throw Error('Check '+label+' ('+(period==='week'?'7 days':period)+').');
    if(v)(out[period]??={})[k]=v;
  }
  if(!Object.keys(out.week).length&&!Object.keys(out.all).length)throw Error('Enter at least one analytics value.');
  return out;
}
let rows=[], storageIssue=false;
function reload(){try{const saved=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(saved))throw Error();rows=saved.map(normalize);storageIssue=false;}catch{storageIssue=true;}}
reload();
const summary=h('summary','PolyBuzz Analytics');root.append(summary);
const inner=h('div',null,{class:'pboa-body'});root.append(inner);
const status=h('div','',{role:'status',class:'pboa-status'});
function message(s){status.textContent=s;}
function save(next){
  if(storageIssue)throw Error('Existing data could not be opened. No data was replaced.');
  localStorage.setItem(key,JSON.stringify(next));rows=next;
}
function button(label,fn,attrs={}){const b=h('button',label,{type:'button',...attrs});b.addEventListener('click',fn);return b;}
function input(type,attrs={}){return h('input',null,{type,...attrs});}
const top=h('div',null,{class:'pboa-top'});
const upload=input('file',{accept:'image/*',multiple:'',hidden:''});
const importer=input('file',{accept:'.json,application/json',hidden:''});
const correctionFile=input('file',{accept:'.json,application/json',hidden:''});
const fileMenu=h('details',null,{class:'pboa-files'});
const fileActions=h('div',null,{class:'pboa-file-actions'});
fileActions.append(button('Import file',()=>{fileMenu.open=false;importer.click();}),button('Import corrections',()=>{fileMenu.open=false;correctionFile.click();}),button('Export file',()=>{fileMenu.open=false;exportFile();}));
if(tracker)fileActions.append(h('a','Open separately ↗',{href:'official-analytics.html'}));
fileMenu.append(h('summary','Files'),fileActions);
const scanButton=button('Scan screenshots',()=>{if(mode){openEditor();return;}upload.click();},{class:'pboa-primary'});
const addButton=button('Add entry',()=>{if(mode){openEditor();return;}begin('add');});
const correctionPreview=h('div',null,{class:'pboa-corrections',hidden:''});
top.append(scanButton,addButton,fileMenu,upload,importer,correctionFile);inner.append(top,status,correctionPreview);

const editor=h('dialog',null,{class:'pboa-dialog','aria-labelledby':'pboaEditorTitle'}), form=h('form');
const head=h('header',null,{class:'pboa-editor-head'}), editorTitle=h('h2','Add entry',{id:'pboaEditorTitle',tabindex:'-1',autofocus:''});
const position=h('div','',{class:'pboa-position','aria-live':'polite'}), headerCopy=h('div');
const pauseButton=button('×',()=>editor.close(),{'aria-label':'Close editor',class:'pboa-close'});
headerCopy.append(editorTitle,position);head.append(headerCopy,pauseButton);
const date=input('date',{required:'',id:'pboaLastUpdated'}), dateRow=h('div',null,{class:'pboa-date'});
const preview=h('details',null,{hidden:'',class:'pboa-preview'}), previewImg=h('img',null,{alt:'PolyBuzz Analytics screenshot'});
preview.append(h('summary','Screenshot'),previewImg);
dateRow.append(h('label','Last updated',{for:'pboaLastUpdated'}),date);
const scroll=h('div',null,{class:'pboa-scroll'}), scanHint=h('div','',{role:'status',class:'pboa-scan-hint'});
scroll.append(preview,scanHint);
const previewToggle=preview.querySelector('summary');
previewImg.draggable=false;
let swipe=null, entryScroll=0, wasPreviewOpen=false;
function setScreenshot(open){
  if(preview.hidden||preview.open===open)return;
  if(open)entryScroll=scroll.scrollTop;
  preview.open=open;
}
previewToggle.addEventListener('click',e=>{e.preventDefault();setScreenshot(!preview.open);});
preview.addEventListener('toggle',()=>{
  previewToggle.textContent=preview.open?'Back to entry':'Screenshot';
  if(preview.open){scroll.scrollTop=0;wasPreviewOpen=true;}
  else if(wasPreviewOpen){scroll.scrollTop=entryScroll;wasPreviewOpen=false;}
});
scroll.addEventListener('touchstart',e=>{
  if(e.touches.length!==1||preview.hidden||e.target.closest('input, button, summary, select, a, textarea')){swipe=null;return;}
  const t=e.touches[0];swipe=t.clientX<20||t.clientX>innerWidth-20?null:{id:t.identifier,x:t.clientX,y:t.clientY};
},{passive:true});
scroll.addEventListener('touchmove',e=>{if(e.touches.length!==1)swipe=null;},{passive:true});
scroll.addEventListener('touchcancel',()=>{swipe=null;},{passive:true});
scroll.addEventListener('touchend',e=>{
  const origin=swipe;swipe=null;if(!origin||preview.hidden||e.touches.length)return;
  const t=Array.from(e.changedTouches).find(x=>x.identifier===origin.id);if(!t)return;
  const dx=t.clientX-origin.x,dy=t.clientY-origin.y;
  if(Math.abs(dx)>=56&&Math.abs(dx)>Math.abs(dy)*1.6)setScreenshot(dx<0);
},{passive:true});

const inputs={week:{},all:{},change:{}};
const grid=h('div',null,{class:'pboa-entry-grid'});
function valueInput(scope,k,label,klass,placeholder='—'){
  const field=input('text',{autocomplete:'off',spellcheck:'false','aria-label':label,placeholder,class:klass});
  if(k==='characters')field.inputMode='numeric';
  if(scope==='change'){
    const tone=()=>{field.dataset.tone=/^[-−]/.test(field.value)?'down':/^\+/.test(field.value)?'up':'';};
    field.addEventListener('input',tone);field.addEventListener('change',tone);
  }
  inputs[scope][k]=field;return field;
}
for(const [scope,title,meta] of [['week','7 Days','Stats from'],['all','All','Created']]){
  const panel=h('section',null,{class:'pboa-stat-card','aria-label':title});
  const header=h('div',null,{class:'pboa-stat-head'}), count=h('span',null,{class:'pboa-count'});
  const label=scope==='week'?'Stats from characters':'Created characters';
  count.append(h('span',meta),valueInput(scope,'characters',label,'pboa-count-value'),h('span','characters'));
  header.append(h('h3',title),count);panel.append(header);
  const metrics=h('div',null,{class:'pboa-metrics'});
  for(const [k,label] of fields.slice(0,4)){
    const card=h('div',null,{class:'pboa-metric-card'});
    card.append(h('span',label),valueInput(scope,k,label+' · '+title,'pboa-value'));
    if(scope==='week')card.append(valueInput('change',k,label+' change · '+title,'pboa-percent','—%'));
    metrics.append(card);
  }
  panel.append(metrics);grid.append(panel);
}
scroll.append(grid);
let imageUrl='',editing='',pending=[],busy=false,mode='',batchTotal=0,batchIndex=0;
const footer=h('footer',null,{class:'pboa-footer'}), storeBtn=h('button','Save entry',{type:'submit',class:'pboa-primary pboa-save'});
const skipButton=button('Cancel',()=>finishDraft());
const footerActions=h('div',null,{class:'pboa-footer-actions'});
footerActions.append(skipButton,storeBtn);footer.append(dateRow,footerActions);form.append(head,scroll,footer);editor.append(form);root.append(editor);
editor.addEventListener('close',()=>syncButtons());
editor.addEventListener('cancel',e=>{e.preventDefault();editor.close();});
function syncButtons(){scanButton.textContent=mode==='scan'?'Resume review':mode?'Resume entry':'Scan screenshots';}
function openEditor(){
  if(!editor.open){editor.showModal();editorTitle.focus({preventScroll:true});}
  syncButtons();
}
function clearDraft(){
  form.reset();form.querySelectorAll('.pboa-percent').forEach(el=>{el.dataset.tone='';});preview.hidden=true;preview.open=false;
  if(imageUrl){URL.revokeObjectURL(imageUrl);imageUrl='';previewImg.removeAttribute('src');}
  scanHint.textContent='';position.textContent='';entryScroll=0;wasPreviewOpen=false;scroll.scrollTop=0;
}
function begin(next,row){
  clearDraft();mode=next;editing=row?.date||'';
  editorTitle.textContent=next==='scan'?'Review screenshot':next==='edit'?'Edit entry':'Add entry';
  skipButton.textContent=next==='scan'?'Skip':'Cancel';
  storeBtn.textContent=next==='scan'&&pending.length?'Save & next':'Save entry';
  if(row)fill(row);
  openEditor();
}
function finishDraft(){
  if(busy)return;
  if(pending.length){nextImage();return;}
  mode='';editing='';clearDraft();editor.close();syncButtons();
}
function fill(row){date.value=row?.date||'';for(const scope of Object.keys(inputs))for(const [k,el] of Object.entries(inputs[scope])){el.value=row?.[scope]?.[k]||'';if(el.classList.contains('pboa-percent'))el.dispatchEvent(new Event('change'));}}
function sorted(a=rows){return a.slice().sort((x,y)=>y.date.localeCompare(x.date));}
const view=h('div',null,{class:'pboa-actions pboa-compare-controls'}), select=h('select',null,{'aria-label':'Saved analytics date'}), scope=h('select',null,{'aria-label':'Analytics period'});
scope.append(h('option','7 Days',{value:'week'}),h('option','All',{value:'all'}));view.append(select,scope,button('Edit',()=>{
  if(mode){openEditor();return;}
  const r=rows.find(x=>x.date===select.value);if(r)begin('edit',r);
}));
const result=h('div'), history=h('details'), historyControls=h('div',null,{class:'pboa-actions'}), trendMetric=h('select',null,{'aria-label':'History metric'}), trend=h('div');
for(const [k,label] of fields)trendMetric.append(h('option',label,{value:k}));trendMetric.value='messages';historyControls.append(trendMetric);history.append(h('summary','History'),historyControls,trend);
inner.append(view,result,history);
function table(headers,lines){const t=h('table'),head=h('thead'),titles=h('tr'),body=h('tbody');
  for(const n of headers)titles.append(h('th',n,{scope:'col'}));
  for(const line of lines){const row=h('tr');line.forEach((v,i)=>row.append(h(i?'td':'th',v,i?{}:{scope:'row'})));body.append(row);}
  head.append(titles);t.append(head,body);return t;
}
function count(v){if(!v)return null;const m=v.match(/([kmb])$/i);return +v.replace(/[,kmb]/gi,'')*(m?{k:1e3,m:1e6,b:1e9}[m[1].toLowerCase()]:1);}
function trackerMetrics(day,period){
  const value={};if(!tracker)return value;
  // PolyBuzz labels the activity day; tracker snapshots label the following update.
  const endDate=rankingsAddDays(day,1), startDate=rankingsAddDays(endDate,-7);
  const source=analyticsSourceDays(), end=source.find(x=>x.date===endDate)?.snapshot;
  const start=period==='week'?source.find(x=>x.date===startDate)?.snapshot:null;
  const subs=analyticsSubscriberDaily();
  const subEnd=analyticsCarriedValue(subs,endDate);
  const subStart=period==='week'?analyticsCarriedValue(subs,startDate):null;
  if(subEnd!=null&&(period==='all'||subStart!=null)){
    value.subscribers={n:period==='week'?subEnd-subStart:subEnd,approx:false};
  }
  for(const k of ['messages','collectors']){
    if(!end||period==='week'&&!start)continue;
    const before=new Map((start?.bots||[]).filter(rankingsIsPublic).map(x=>[String(x.cid),x]));
    const all=(end.bots||[]).filter(rankingsIsPublic);
    const list=all.flatMap(x=>{
      const y=before.get(String(x.cid));
      const n=analyticsReliableNumber(x,k,true,true), p=period==='week'?analyticsReliableNumber(y,k,true,true):0;
      return n==null||p==null?[]:[{n:n-p,approx:!!(x[k+'Approximate']||y?.[k+'Approximate'])}];
    });
    if(list.length)value[k]={n:list.reduce((s,x)=>s+x.n,0),approx:list.some(x=>x.approx),bots:list.length,total:all.length};
  }
  return value;
}
function render(want=select.value){
  const list=sorted(); select.replaceChildren(...list.map(r=>h('option',r.date,{value:r.date})));
  if(list.some(x=>x.date===want))select.value=want;
  view.hidden=history.hidden=!list.length;summary.textContent='PolyBuzz Analytics'+(list.length?' · '+list.length:'');
  if(!list.length){result.replaceChildren(h('p','No entries yet.'));return;}
  const r=list.find(x=>x.date===select.value)||list[0],period=scope.value, metric=trendMetric.value;
  const observed=trackerMetrics(r.date,period);
  const pretty=x=>(x.approx?'≈':'')+fmt.format(x.n);
  const delta=(v,x)=>{const a=count(v);if(a==null||!x)return '—';const n=Math.round(a-x.n);return (/[kmb]$/i.test(v)||x.approx?'≈':'')+(n>0?'+':'')+fmt.format(n);};
  const percent=period==='week'?r.change:r.allChange;
  const showChange=period==='week'||Boolean(percent&&Object.keys(percent).length);
  const lines=fields.map(([k,label])=>{
    const v=r[period][k],x=observed[k];const row=[label,v||'—'];
    if(showChange)row.push(percent?.[k]||'—');
    if(tracker)row.push(x?pretty(x):'—',delta(v,x));
    return row;
  });
  const title=period==='week'?'7 Days · '+rankingsDate(r.date,-6)+' – '+r.date:'All · '+r.date;
  const note=tracker?[
    'Tracker update: '+rankingsDate(r.date,1)+(period==='week'?' (baseline: '+rankingsDate(r.date,-6)+')':''),
    ...(period==='week'&&observed.messages?[observed.messages.bots+' matched characters']:[])
  ].join(' · '):'';
  result.replaceChildren(h('h3',title),table(['Metric','PolyBuzz',...(showChange?['Change']:[]),...(tracker?['Tracker','Difference']:[])],lines),...(note?[h('small',note)]:[]));
  if(!history.open)return;
  const historyLines=list.filter(x=>x[period][metric]).map(x=>{
    const other=tracker?trackerMetrics(x.date,period)[metric]:null,v=x[period][metric];return [x.date,v,...(tracker?[other?pretty(other):'—',delta(v,other)]:[])];
  });
  trend.replaceChildren(table(['Date','PolyBuzz',...(tracker?['Tracker','Difference']:[])],historyLines));
}
function rankingsDate(d,n){const dt=new Date(d+'T12:00:00Z');dt.setUTCDate(dt.getUTCDate()+n);return dt.toISOString().slice(0,10);}
history.addEventListener('toggle',()=>{if(history.open)render();});
for(const x of [select,scope,trendMetric])x.addEventListener('change',()=>render());
root.addEventListener('toggle',()=>{if(root.open){reload();render();}});
form.addEventListener('submit',e=>{e.preventDefault();if(busy)return;
  try{
    reload();
    const draft={date:date.value,week:{},all:{},change:{},allChange:rows.find(x=>x.date===editing)?.allChange};
    for(const period of Object.keys(inputs))for(const [k,input] of Object.entries(inputs[period]))draft[period][k]=input.value;
    const row=normalize(draft), existing=rows.find(x=>x.date===row.date);
    if(existing&&row.date!==editing)throw Error('That date already exists. Open Edit to change the saved entry.');
    save([...rows.filter(x=>x.date!==editing&&x.date!==row.date),row]);render(row.date);message('Saved · '+row.date);finishDraft();
  }catch(err){scanHint.textContent=err.message;}
});
function exportFile(){
  reload();if(storageIssue){message('Stored data could not be opened.');return;}
  const url=URL.createObjectURL(new Blob([JSON.stringify({format:'polybuzz-official-analytics',version:1,entries:sorted()},null,2)],{type:'application/json'}));const a=h('a',null,{href:url,download:'polybuzz-analytics.json'});a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
}
importer.addEventListener('change',async()=>{
  const file=importer.files[0];importer.value='';if(!file)return;
  try{const data=JSON.parse(await file.text());
    if(data.format!=='polybuzz-official-analytics'||data.version!==1||!Array.isArray(data.entries))throw Error('Choose a PolyBuzz Analytics export.');
    reload();const fresh=data.entries.map(normalize),map=new Map(rows.map(r=>[r.date,r]));let added=0,skipped=0;
    for(const row of fresh){if(map.has(row.date)){skipped++;continue;}map.set(row.date,row);added++;}
    if(added)save([...map.values()]);render();message(added+' imported · '+skipped+' existing dates kept');
  }catch(err){message(err.message);}
});
function planCorrections(current,fresh){
  const next=new Map(current.map(row=>[row.date,row])),seen=new Set(),changed=[],dates=new Set(),added=[];
  const labels={week:'7 Days',all:'All',change:'7 Days %',allChange:'All %'};
  for(const row of fresh){
    if(seen.has(row.date))throw Error('More than one entry for '+row.date+'. No changes applied.');
    seen.add(row.date);
    const previous=next.get(row.date);
    if(!previous){next.set(row.date,row);added.push(row.date);continue;}
    const updated={...previous};
    for(const period of Object.keys(labels)){
      for(const [k,label] of fields){
        const after=row[period]?.[k],before=previous[period]?.[k];
        if(!after||after===before)continue;
        if(updated[period]===previous[period])updated[period]={...previous[period]};
        updated[period][k]=after;
        changed.push([row.date,labels[period]+' · '+label,before||'—',after]);
        dates.add(row.date);
      }
    }
    if(dates.has(row.date))next.set(row.date,updated);
  }
  return {next:[...next.values()],changed,dates,added};
}
function closeCorrections(){correctionPreview.hidden=true;correctionPreview.replaceChildren();}
correctionFile.addEventListener('change',async()=>{
  const file=correctionFile.files[0];correctionFile.value='';if(!file)return;
  closeCorrections();message('');
  try{
    const data=JSON.parse(await file.text());
    if(data.format!=='polybuzz-official-analytics'||data.version!==1||!Array.isArray(data.entries))throw Error('Choose a PolyBuzz Analytics export.');
    const fresh=data.entries.map(normalize);
    reload();if(storageIssue)throw Error('Existing data could not be opened.');
    const snapshot=JSON.stringify(rows),{next,changed,dates,added}=planCorrections(rows,fresh);
    if(!changed.length&&!added.length){message('No changes needed.');return;}
    const heading=changed.length+' field changes across '+dates.size+' dates'+(added.length?' · '+added.length+' new dates':'');
    const actions=h('div',null,{class:'pboa-correction-actions'});
    actions.append(button('Cancel',closeCorrections),button('Apply corrections',()=>{
      try{
        reload();
        if(storageIssue||JSON.stringify(rows)!==snapshot){closeCorrections();throw Error('Entries changed. Select the correction file again.');}
        save(next);closeCorrections();render();message(changed.length+' fields updated'+(added.length?' · '+added.length+' dates added':''));
      }catch(err){message(err.message);}
    },{class:'pboa-primary'}));
    const details=h('details',null,{class:'pboa-correction-list'});
    details.append(h('summary','See changes'));
    const lines=h('ul');
    for(const [day,field,before,after] of changed)lines.append(h('li',day+' · '+field+': '+before+' → '+after));
    for(const day of added)lines.append(h('li',day+' · New date'));
    details.append(lines);
    correctionPreview.append(h('strong',heading),details,actions);
    correctionPreview.hidden=false;
  }catch(err){message(err.message);}
});
function extract(tsv,dateText){
  const words=tsv.trim().split('\n').slice(1).map(l=>l.split('\t')).filter(c=>c[0]==='5'&&c[11]?.trim()).map(c=>({x:+c[6],y:+c[7],w:+c[8],t:c[11].trim()}));
  const later=(w,y)=>w.y>y+8;
  const stamp=String(dateText).match(/(?:updated[^0-9]{0,20})?(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(20\d{2})/i);
  const draft={date:stamp?stamp[3]+'-'+stamp[1].padStart(2,'0')+'-'+stamp[2].padStart(2,'0'):'',week:{},all:{},change:{}};
  const anchors=words.filter(w=>/^subscribers$/i.test(w.t)).sort((a,b)=>a.y-b.y);
  const values=(label,bottom,right)=>{
    if(!label)return [];
    return words.filter(w=>later(w,label.y)&&w.y<bottom&&(right?w.x>label.x-28:w.x>=label.x-28&&w.x<label.x+205))
      .sort((a,b)=>a.y-b.y||a.x-b.x).map(w=>w.t.replace(/[–—]/g,'-'));
  };
  for(let i=0;i<Math.min(2,anchors.length);i++){
    const anchor=anchors[i],period=i?'all':'week', lower=anchors[i+1]?.y??Infinity;
    const within=words.filter(w=>w.y>=anchor.y-22&&w.y<lower);
    const sub=within.find(w=>/^collectors$/i.test(w.t));
    for(const [k,l] of fields.slice(0,4)){
      const label=within.find(w=>w.t.toLowerCase()===l.toLowerCase());
      const list=values(label,k==='messages'||k==='subscribers'?sub?.y??lower:lower,k==='messages'||k==='comments');
      const v=list.find(x=>num.test(x));if(v)draft[period][k]=v;
      const p=list.find(x=>pct.test(x));if(!i&&p)draft.change[k]=p;
    }
    const header=words.filter(w=>w.y<anchor.y&&w.y>anchor.y-230&&w.x>anchor.x+220);
    const found=header.filter(w=>/^\d+$/.test(w.t)).sort((a,b)=>b.y-a.y)[0];if(found)draft[period].characters=found.t;
  }
  if(!dateOK(draft.date))draft.date='';
  return draft;
}
let frame,channel,init,requestNo=0;
function workerFrame(){
  if(init)return init;
  frame=h('iframe',null,{sandbox:'allow-scripts',hidden:'',title:'Local screenshot reader'});
  channel=crypto.getRandomValues(new Uint32Array(4)).join('-');
  const program=`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net; worker-src blob:; connect-src https://cdn.jsdelivr.net https://tessdata.projectnaptha.com; img-src blob: data:"><script src="https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js"><\/script><script>
    let worker;
    onmessage=async e=>{
      if(e.source!==parent||e.data?.channel!==${JSON.stringify(channel)}||!e.data.file)return;
      const send=data=>parent.postMessage({channel:e.data.channel,id:e.data.id,...data},'*');
      try{
        const bmp=await createImageBitmap(e.data.file);
        const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true});
        canvas.width=942;canvas.height=Math.round(bmp.height*942/bmp.width);
        ctx.drawImage(bmp,0,0,canvas.width,canvas.height);bmp.close();
        worker=worker||await Tesseract.createWorker('eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',langPath:'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int',cacheMethod:'none',errorHandler:err=>send({error:String(err)})});
        await worker.setParameters({tessedit_pageseg_mode:3});
        const {data}=await worker.recognize(canvas,{}, {text:true,tsv:true});
        const lower=document.createElement('canvas'),lc=lower.getContext('2d',{willReadFrequently:true});
        lower.width=canvas.width;lower.height=Math.round(canvas.height*.31);
        lc.drawImage(canvas,0,canvas.height-lower.height,lower.width,lower.height,0,0,lower.width,lower.height);
        const pixels=lc.getImageData(0,0,lower.width,lower.height);
        for(let i=0;i<pixels.data.length;i+=4){const v=pixels.data[i]>42?0:255;pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v;}
        lc.putImageData(pixels,0,0);
        await worker.setParameters({tessedit_pageseg_mode:11});
        const stamp=await worker.recognize(lower);
        send({tsv:data.tsv,dateText:stamp.data.text+' '+data.text});
      }catch(err){send({error:String(err)});}
    };
    parent.postMessage({channel:${JSON.stringify(channel)},ready:true},'*');
  <\/script>`;
  init=new Promise((resolve,reject)=>{
    const end=()=>{clearTimeout(timer);window.removeEventListener('message',on);};
    const on=e=>{if(e.source===frame.contentWindow&&e.data?.channel===channel&&e.data.ready){end();resolve();}};
    const timer=setTimeout(()=>{end();reject(Error('Reader unavailable'));},18000);window.addEventListener('message',on);
  });
  frame.srcdoc=program;root.append(frame);return init;
}
async function scan(file){
  await workerFrame();
  return new Promise((resolve,reject)=>{
    const id=++requestNo;
    const finish=()=>{clearTimeout(timer);window.removeEventListener('message',on);};
    const on=e=>{const d=e.data;if(e.source!==frame.contentWindow||d?.channel!==channel||d?.id!==id)return;finish();
      if(d.error)reject(Error(d.error));else resolve(extract(d.tsv,d.dateText));};
    const timer=setTimeout(()=>{finish();reject(Error('Reader timed out'));},75000);window.addEventListener('message',on);
    frame.contentWindow.postMessage({channel,id,file},'*');
  });
}
async function nextImage(){
  if(busy||!pending.length)return;
  const file=pending.shift();batchIndex++;busy=true;storeBtn.disabled=true;skipButton.disabled=true;
  begin('scan');
  position.textContent=batchIndex+' / '+batchTotal;
  imageUrl=URL.createObjectURL(file);previewImg.src=imageUrl;preview.hidden=false;
  scanHint.textContent='Reading screenshot…';grid.setAttribute('aria-busy','true');
  dateRow.hidden=true;grid.hidden=true;
  try{
    const row=await scan(file);fill(row);reload();
    scanHint.textContent=row.date&&rows.some(x=>x.date===row.date)?'This date is already saved.':!row.date?'Check Last updated.':'';
  }catch(err){
    frame?.remove();frame=null;init=null;scanHint.textContent='Could not read the screenshot. Tap Screenshot to see it.';console.warn('Analytics screenshot reader:',err.message);
  }finally{busy=false;storeBtn.disabled=false;skipButton.disabled=false;grid.removeAttribute('aria-busy');dateRow.hidden=false;grid.hidden=false;}
}
upload.addEventListener('change',()=>{
  pending=Array.from(upload.files).filter(f=>(f.type.startsWith('image/')||!f.type)&&f.size<25e6);upload.value='';
  batchTotal=pending.length;batchIndex=0;
  if(batchTotal)nextImage();else message('Choose a screenshot under 25 MB.');
});
const style=h('style');
style.textContent=`
#pbOfficialAnalytics{color:#eaddeb;background:#251f29;border-radius:12px;padding:0 10px;margin:9px 0;min-width:0;font:inherit}
#pbOfficialAnalytics summary{cursor:pointer;min-height:38px;box-sizing:border-box}
#pbOfficialAnalytics>summary{padding:10px 0;font-weight:650}
#pbOfficialAnalytics [hidden]{display:none!important}
#pbOfficialAnalytics .pboa-body{padding-bottom:10px}
#pbOfficialAnalytics .pboa-actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:5px 0}
#pbOfficialAnalytics .pboa-top{display:grid;grid-template-columns:1.55fr 1fr .65fr;gap:6px;margin:4px 0 12px}
#pbOfficialAnalytics :is(button,input,select,.pboa-files>summary){min-height:40px;border:1px solid #69566b;background:#302733;color:#f1e7f2;border-radius:9px;padding:4px 8px;box-sizing:border-box;font:inherit;margin:0}
#pbOfficialAnalytics button{cursor:pointer}
#pbOfficialAnalytics button.pboa-primary{background:#d9bddb;border-color:#d9bddb;color:#271c2a;font-weight:700}
#pbOfficialAnalytics .pboa-file-actions a{color:#d2bed6;font-size:13px}
#pbOfficialAnalytics :is(small,.pboa-status){color:#cab8ce;font-size:12px}
#pbOfficialAnalytics .pboa-status:empty{display:none}
#pbOfficialAnalytics .pboa-corrections{display:grid;gap:8px;margin:6px 0 10px;padding:10px;border-radius:10px;background:#302733;font-size:13px}
#pbOfficialAnalytics .pboa-correction-actions{display:flex;gap:6px;flex-wrap:wrap}
#pbOfficialAnalytics .pboa-correction-list ul{max-height:160px;overflow:auto;margin:5px 0;padding-left:22px}
#pbOfficialAnalytics .pboa-correction-list li{padding-block:3px}
#pbOfficialAnalytics .pboa-files{position:relative;min-width:0}
#pbOfficialAnalytics .pboa-files>summary{display:grid;place-items:center;list-style:none}
#pbOfficialAnalytics .pboa-files>summary::-webkit-details-marker{display:none}
#pbOfficialAnalytics .pboa-file-actions{position:absolute;z-index:2;right:0;min-width:145px;background:#302733;padding:6px;border:1px solid #69566b;border-radius:10px;display:grid;gap:5px;margin-top:3px}
#pbOfficialAnalytics .pboa-file-actions a{padding:7px}
#pbOfficialAnalytics .pboa-compare-controls{display:grid;grid-template-columns:1.2fr 1fr auto;gap:6px}
#pbOfficialAnalytics .pboa-compare-controls>select{min-width:0;width:100%}
#pbOfficialAnalytics h3{margin:8px 0;font-weight:650;font-size:13px}

#pbOfficialAnalytics .pboa-dialog{box-sizing:border-box;width:min(460px,calc(100% - 16px));max-width:none;max-height:calc(100dvh - 20px - env(safe-area-inset-top) - env(safe-area-inset-bottom));padding:0;margin:auto;overflow:hidden;border:1px solid #6b5670;border-radius:18px;background:#241e28;color:#fbf2fc;color-scheme:dark;font:inherit}
#pbOfficialAnalytics .pboa-dialog::backdrop{background:#100c14bd}
#pbOfficialAnalytics .pboa-dialog[open] form{max-height:inherit;display:grid;grid-template-rows:auto minmax(0,1fr) auto;margin:0}
#pbOfficialAnalytics .pboa-editor-head,#pbOfficialAnalytics .pboa-footer{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;background:#27202c}
#pbOfficialAnalytics .pboa-editor-head{border-bottom:1px solid #443549}
#pbOfficialAnalytics .pboa-editor-head h2{margin:0;color:#fbf2fc;font-size:17px;font-weight:680;outline:none}
#pbOfficialAnalytics .pboa-position{margin:3px 0 0;color:#d9c4dc;font-size:12px;font-variant-numeric:tabular-nums}
#pbOfficialAnalytics .pboa-position:empty{display:none}
#pbOfficialAnalytics .pboa-dialog .pboa-close{font-size:23px;border:0;background:#352a3a;width:40px;height:40px;padding:0;flex:none}
#pbOfficialAnalytics .pboa-scroll{overflow:auto;overscroll-behavior:contain;touch-action:pan-y pinch-zoom;padding:8px 12px 12px}
#pbOfficialAnalytics .pboa-preview:not([hidden]){margin-bottom:8px}
#pbOfficialAnalytics .pboa-date{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);align-items:center;gap:6px;min-height:46px;color:#eedbef;font-size:14px}
#pbOfficialAnalytics .pboa-date input{width:100%;min-width:0;font-size:16px}
#pbOfficialAnalytics .pboa-scroll:has(.pboa-preview[open]:not([hidden])) :is(.pboa-entry-grid,.pboa-scan-hint),
#pbOfficialAnalytics form:has(.pboa-preview[open]:not([hidden])) .pboa-footer .pboa-date{display:none}
#pbOfficialAnalytics .pboa-preview>summary{color:#dac0e0;min-height:30px;font-size:13px;padding:6px 0}
#pbOfficialAnalytics img{width:min(100%,360px);display:block;margin:auto;border-radius:9px}
#pbOfficialAnalytics .pboa-scan-hint:not(:empty){margin:6px 0 10px;color:#f0d7ef;font-size:13px}
#pbOfficialAnalytics .pboa-entry-grid{display:grid;gap:8px}
#pbOfficialAnalytics .pboa-stat-card{margin:0;padding:0 10px 3px;border-radius:12px;background:#302637;min-width:0}
#pbOfficialAnalytics .pboa-stat-head{display:flex;justify-content:space-between;align-items:center;gap:4px;padding-block:4px;border-bottom:1px solid #534158}
#pbOfficialAnalytics .pboa-stat-head h3{margin:0;color:#fff4ff;font-size:16px;flex-shrink:0}
#pbOfficialAnalytics .pboa-count{display:flex;align-items:center;justify-content:flex-end;gap:4px;color:#dac6dd;font-size:11px;white-space:nowrap;min-width:0}
#pbOfficialAnalytics .pboa-stat-card input{margin:0;border:1px solid transparent;border-radius:6px;min-width:0;min-height:0;color:#fff1ff;background:#382b40;text-align:left;padding:2px 6px;font-size:16px;font-variant-numeric:tabular-nums}
#pbOfficialAnalytics .pboa-stat-card input:focus{outline:2px solid #ddc0e0;outline-offset:-2px}
#pbOfficialAnalytics .pboa-stat-card input::placeholder{color:#c7afce;opacity:1}
#pbOfficialAnalytics .pboa-stat-card .pboa-count-value{width:3ch;box-sizing:content-box;text-align:center;padding:1px 3px;min-height:30px;color:#8abcf5}
#pbOfficialAnalytics .pboa-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
#pbOfficialAnalytics .pboa-metric-card{display:grid;justify-items:start;gap:1px;padding:6px 6px 5px 0;min-width:0}
#pbOfficialAnalytics .pboa-metric-card:nth-child(even){padding-left:9px;border-left:1px solid #4a3b50}
#pbOfficialAnalytics .pboa-metric-card:nth-child(n+3){border-top:1px solid #4a3b50}
#pbOfficialAnalytics .pboa-metric-card>span{font-size:12px;color:#e3cee7}
#pbOfficialAnalytics .pboa-stat-card .pboa-value{width:100%;max-width:9ch;height:32px;font-size:18px;font-weight:650}
#pbOfficialAnalytics .pboa-stat-card .pboa-percent{width:100%;max-width:9ch;height:28px;color:#dfc4e3;background:transparent}
#pbOfficialAnalytics .pboa-stat-card .pboa-percent[data-tone="up"]{color:#a7d888}
#pbOfficialAnalytics .pboa-stat-card .pboa-percent[data-tone="down"]{color:#f478a1}
/* Missing source values should stand out; All percentages are optional. */
#pbOfficialAnalytics .pboa-stat-card :is(.pboa-value,.pboa-count-value):placeholder-shown,
#pbOfficialAnalytics .pboa-stat-card[aria-label="7 Days"] .pboa-percent:placeholder-shown,
#pbOfficialAnalytics .pboa-date input:invalid{border-color:#cf6496}
#pbOfficialAnalytics .pboa-date input{display:block;max-width:100%;-webkit-appearance:none;appearance:none}
#pbOfficialAnalytics .pboa-footer{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;border-top:1px solid #443549}
#pbOfficialAnalytics .pboa-footer-actions{display:flex;align-items:center;gap:10px}
#pbOfficialAnalytics .pboa-footer button{min-height:44px}
#pbOfficialAnalytics .pboa-save{flex:1}
#pbOfficialAnalytics button:disabled{opacity:.55}
#pbOfficialAnalytics table{width:100%;border-collapse:collapse;font-size:11px;font-variant-numeric:tabular-nums}
#pbOfficialAnalytics :is(th,td){text-align:right;padding:6px 2px;border-bottom:1px solid #443848;white-space:nowrap;font-weight:400}
#pbOfficialAnalytics thead th{color:#d9c5dc;font-weight:650}
#pbOfficialAnalytics tr :first-child{text-align:left}
#pbOfficialAnalytics p{margin:8px 0;font-size:13px}
@media(max-width:350px){#pbOfficialAnalytics .pboa-top :is(button,summary){font-size:12px;padding-inline:4px}#pbOfficialAnalytics .pboa-scroll{padding-inline:9px}}
`;document.head.append(style);
window.addEventListener('storage',e=>{if(e.key===key){reload();render();}});
render();
})();

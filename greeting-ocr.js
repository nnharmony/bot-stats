/* Local OCR for the existing preset-greeting editor. Screenshots are never
   stored or uploaded; only the editable text returned to the form is saved. */
(() => {
  'use strict';
  function greetingText(raw){
    let lines=String(raw||'').replace(/\r\n?/g,'\n').replace(/\f/g,'\n').split('\n');
    // When the screenshot contains the editor heading, preserve only its body.
    // Do not guess at or rewrite content if the heading is not recognizable.
    const heading=lines.findIndex(line=>/^\s*(?:[‹<×]\s*)?preset\s+greeting(?:\s*[:：])?\s*(?:[×›])?\s*$/i.test(line));
    if(heading>=0){
      lines=lines.slice(heading+1);
      while(lines.length&&!lines[0].trim())lines.shift();
      if(/^\s*greeting\s+text\s*$/i.test(lines[0]||''))lines.shift();
      // Only remove a recognizable footer with multiple action labels.
      // An isolated word such as "Done" can actually belong to the greeting.
      const action=/^\s*(?:save(?:\s+(?:changes|greeting))?|cancel|done|confirm|copy(?:\s+text)?)(?:\s*\|?\s*(?:save|cancel|done|confirm))?\s*$/i;
      let end=lines.length;while(end&&!lines[end-1].trim())end--;
      let start=end,count=0;
      while(start&&(!lines[start-1].trim()||action.test(lines[start-1]))){
        if(lines[start-1].trim())count+=(lines[start-1].match(/\b(?:save|cancel|done|confirm|copy)\b/gi)||[]).length;
        start--;
      }
      if(count>=2)lines=lines.slice(0,start);
    }else{
      while(lines.length&&!lines[0].trim())lines.shift();
      // iPhone status-bar time, only if it is an isolated first line.
      if(/^\s*\d{1,2}:\d{2}\s*$/.test(lines[0]||''))lines.shift();
    }
    return lines.join('\n').trim();
  }
  let frame=null,channel='',ready=null,requestNo=0,queue=Promise.resolve();
  function reset(){
    frame?.remove();frame=null;ready=null;channel='';
  }
  function workerFrame(){
    if(ready)return ready;
    const host=document.createElement('iframe');
    host.hidden=true;
    host.setAttribute('sandbox','allow-scripts');
    host.title='Local greeting screenshot reader';
    const token=crypto.getRandomValues(new Uint32Array(4)).join('-');
    frame=host;channel=token;
    host.srcdoc=`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net; worker-src blob:; connect-src https://cdn.jsdelivr.net https://tessdata.projectnaptha.com; img-src blob: data:"><script src="https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js"><\/script><script>
      let worker;
      const token=${JSON.stringify(token)};
      async function imageFrom(file){
        if(typeof createImageBitmap==='function'){
          try{return await createImageBitmap(file);}catch(_){}
        }
        const url=URL.createObjectURL(file);
        try{
          const picture=new Image();
          await new Promise((resolve,reject)=>{picture.onload=resolve;picture.onerror=reject;picture.src=url;});
          return picture;
        }finally{URL.revokeObjectURL(url);}
      }
      onmessage=async e=>{
        if(e.source!==parent||e.data?.channel!==token||!e.data.file)return;
        const id=e.data.id,send=data=>parent.postMessage({channel:token,id,...data},'*');
        try{
          const picture=await imageFrom(e.data.file);
          const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
          const w=picture.width,h=picture.height;
          if(!w||!h)throw Error('Empty image');
          const scale=Math.min(1.6,1600/w,3200/h);
          canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
          ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
          ctx.drawImage(picture,0,0,canvas.width,canvas.height);picture.close?.();
          if(!self.Tesseract)throw Error('Reader unavailable');
          worker=worker||await Tesseract.createWorker('eng',1,{
            workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
            corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
            langPath:'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int',
            cacheMethod:'none'
          });
          await worker.setParameters({tessedit_pageseg_mode:3,preserve_interword_spaces:'0'});
          const {data}=await worker.recognize(canvas,{}, {text:true});
          send({text:data.text});
        }catch(error){send({error:String(error?.message||error)});}
      };
      parent.postMessage({channel:token,ready:true},'*');
    <\/script>`;
    ready=new Promise((resolve,reject)=>{
      const finish=()=>{clearTimeout(timer);window.removeEventListener('message',on);};
      const on=e=>{
        if(e.source!==host.contentWindow||e.data?.channel!==token||!e.data.ready)return;
        finish();resolve();
      };
      const timer=setTimeout(()=>{finish();reject(Error('Reader unavailable'));},20000);
      window.addEventListener('message',on);
    });
    document.body.append(host);
    return ready;
  }
  async function recognize(file){
    try{
      await workerFrame();
      const host=frame,token=channel,id=++requestNo;
      const raw=await new Promise((resolve,reject)=>{
        const finish=()=>{clearTimeout(timer);window.removeEventListener('message',on);};
        const on=e=>{
          if(e.source!==host.contentWindow||e.data?.channel!==token||e.data?.id!==id)return;
          finish();
          if(e.data.error)reject(Error(e.data.error));else resolve(e.data.text);
        };
        const timer=setTimeout(()=>{finish();reject(Error('Reader timed out'));},90000);
        window.addEventListener('message',on);
        host.contentWindow.postMessage({channel:token,id,file},'*');
      });
      const text=greetingText(raw);
      if(!text)throw Error('No text found');
      return text;
    }catch(error){reset();throw error;}
  }
  window.pbGreetingReadScreenshot=file=>{
    if(!file||!file.size||file.size>25e6||(file.type&&!file.type.startsWith('image/')))return Promise.reject(Error('Choose an image under 25 MB'));
    const job=queue.then(()=>recognize(file));
    queue=job.catch(()=>{});
    return job;
  };
})();

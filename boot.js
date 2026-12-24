let booting=false;
async function boot(){
 if(booting)return;booting=true;let done=0;
 const status=$('startupStatus'),progress=$('startupProgress'),retry=$('startupRetry');
 retry.hidden=true;progress.value=0;$('startupCount').textContent='0 / 12';
 for(const w of preparedWorkers.values())w.terminate();preparedWorkers.clear();preparedSamples.clear();
 function advance(){progress.value=++done;$('startupCount').textContent=done+' / 12'}
 try{
  for(const key of ['H','F3'])for(let i=0;i<5;i++){
   status.textContent='Valmistellaan ääninäytteitä…';
   const res=await fetch((key==='H'?'r23-':'r20-')+key+i+'.wav');if(!res.ok)throw Error('Ääninäytettä ei saatu ladattua');
   const bytes=await res.arrayBuffer();if(bytes.byteLength<=44)throw Error('Tyhjä ääninäyte');
   const item={};prepareParts(item,Float32Array.from(new Int16Array(bytes,44),n=>n/32768));preparedSamples.set('sample'+key+i,item);advance();
  }
  for(const key of ['H','F3']){
   status.textContent='Alustetaan '+(key==='H'?'Harrin ääntä':'naisääntä')+' ja tarkistetaan puhesynteesi…';
   const w=new Worker(key==='H'?'harri23.js?v=121':'synth21.js?v=121');preparedWorkers.set(key,w);
   await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Puhemallin alustus ei valmistunut.')),240000);
    const finish=(error)=>{clearTimeout(timer);w.onmessage=null;w.onerror=null;w.onmessageerror=null;error?reject(error):resolve()};
    w.onerror=()=>finish(Error('Puhemoottorin käynnistys epäonnistui.'));w.onmessageerror=w.onerror;
    w.onmessage=({data})=>finish(data.error||!data.samples?.length?Error(data.error||'Puhetta ei muodostunut'):null);
    w.postMessage({id:-1,text:'Hei.',voice:key});
   });advance();
  }
  $('startup').hidden=true;$('appContent').inert=false;
 }catch(e){for(const w of preparedWorkers.values())w.terminate();preparedWorkers.clear();status.textContent='Valmistelu epäonnistui: '+e.message;retry.hidden=false}
 finally{booting=false}
}
$('startupRetry').onclick=boot;boot();

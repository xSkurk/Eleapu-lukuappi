const $=i=>document.getElementById(i),txt=$('txt'),rate=$('rate'),gap=$('gap'),play=$('play'),native=window.Device;
const msg=m=>{if($('status').textContent!==m)$('status').textContent=m};
const mediaMode=!native&&(/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const media=mediaMode?new Audio():null;
if(media){media.preload='auto';media.setAttribute('playsinline','');document.body.appendChild(media);media.hidden=true;}
let mediaUrl=null;
function wavBlob(x){const b=new ArrayBuffer(44+x.length*2),v=new DataView(b);const tag=(p,t)=>{for(let i=0;i<t.length;i++)v.setUint8(p+i,t.charCodeAt(i))};tag(0,'RIFF');v.setUint32(4,b.byteLength-8,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,HZ,true);v.setUint32(28,HZ*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,x.length*2,true);for(let i=0;i<x.length;i++)v.setInt16(44+i*2,Math.max(-32768,Math.min(32767,x[i]*32767)),true);return new Blob([b],{type:'audio/wav'})}
function mediaSet(x){media.pause();if(mediaUrl)URL.revokeObjectURL(mediaUrl);mediaUrl=URL.createObjectURL(wavBlob(x));media.src=mediaUrl}
function mediaUnlock(r){media.onended=null;media.muted=false;media.volume=1;mediaSet(new Float32Array(HZ/10));r.unlocking=true;media.play().then(()=>{r.unlocking=false;mediaTick(r)}).catch(e=>{r.unlocking=false;if(run===r){r.paused=true;ui();msg('Äänentoisto: '+e.message)}});}
function mediaTick(r){if(run!==r||r.paused||r.unlocking)return;if(r.mediaPlaying)return;if(r.waitUntil&&Date.now()<r.waitUntil)return;const item=r.items[r.i];if(!item.parts){msg('Valmistellaan puhetta…');pump();return}r.mediaPlaying=true;mediaSet(item.parts[0]);media.playbackRate=+rate.value;media.preservesPitch=true;media.onended=()=>{if(run!==r)return;r.mediaPlaying=false;const dest=after(r,{index:r.i});if(!dest)return halt(r.demo?'Näyte päättyi.':'Luettu loppuun.');r.i=dest.index;r.waitUntil=Date.now()+1000*spacing(dest.kind);pump()};media.play().then(()=>{if(run===r)msg(progress(r))}).catch(e=>{if(run!==r)return;r.mediaPlaying=false;r.paused=true;ui();msg('Paina Jatka: '+e.message)})}

let voice='H';
try{if(localStorage.eleapuVoice21==='F3')voice='F3'}catch{}
function showVoice(){
 for(const v of ['H','F3'])$(v).setAttribute('aria-pressed',String(voice===v));
 $('chosen').textContent=voice==='H'?'Harri · suomi':'Naisääni'
}
for(const v of ['H','F3'])$(v).onclick=()=>{
 if(v===voice)return;
 const demo=run?.demo,at=run?.i||0,paused=run?.paused;
 if(worker){clearTimeout(busy?.timer);busy=null;worker=null;loaded=false}
 voice=v;showVoice();try{localStorage.eleapuVoice21=v}catch{}
 if(run)start(demo,at,paused)
};
showVoice();
let run=null,worker,busy=null,loaded=false,ctx,jobId=0,lastDemo=false;
const memory=new Map();
let memorySize=0;
function remember(key,parts){
 const bytes=parts.reduce((n,x)=>n+x.byteLength,0);
 if(memory.has(key)||bytes>40*1024*1024)return;
 while(memorySize+bytes>40*1024*1024){
  const first=memory.keys().next().value;
  memorySize-=memory.get(first).bytes;memory.delete(first)
 }
 memory.set(key,{parts,bytes});memorySize+=bytes
}
function discard(){memory.clear();memorySize=0}

function adjust(){
 $('out').textContent=(+rate.value).toLocaleString('fi-FI',{minimumFractionDigits:1,maximumFractionDigits:2})+' ×';
 $('seconds').textContent=(+gap.value).toFixed(1).replace('.',',')+' s';

 try{localStorage.setItem('readerSpeed',rate.value);localStorage.setItem('readerGap16',gap.value)}catch{}
}
try{rate.value=localStorage.readerSpeed||'1';const old=localStorage.readerGap;
 gap.value=localStorage.readerGap16??(old&&old!=='0.8'?old:'0.3')}catch{}
rate.oninput=()=>{adjust();retime(true)};gap.oninput=()=>{adjust();retime(false)};adjust();
function ui(){
 play.textContent=!run?'▶　Lue ääneen':run.paused?'▶　Jatka':'Ⅱ　Tauko';
 $('stop').disabled=!run;
 $('restart').hidden=!run&&!txt.value.trim()&&!lastDemo;
 $('restart').textContent=run?'Alusta':'Kuuntele uudelleen';
 $('demo').textContent=run?.demo?'■ Lopeta näyte':'▷ Kuuntele näyte'
}
function stopSource(seg){
 if(!seg)return;
 try{seg.node.stop()}catch{}
 seg.node.disconnect()
}
function halt(m=''){
 if(mediaMode&&media){media.onended=null;media.pause()}
 if(run){clearInterval(run.timer);stopSource(run.current);stopSource(run.next)}
 run=null;ui();msg(m)
}
function fail(r){
 if(run===r)halt('Toisto epäonnistui. '+(native?'Avaa sovellus uudelleen.':'Tarkista verkkoyhteys ja yritä uudelleen.'))
}
function splitText(t){
 const list=[];let para=0;
 for(let line of t.split(/[\r\n\u2028\u2029]+/u)){
  line=line.trim();if(!line||!/[\p{L}\p{N}]/u.test(line))continue;
  para++;
  while(line.length){
   // Keep each sentence independent so neighbouring text cannot alter its timing.
   const ends=Array.from(line.slice(0,166).matchAll(/[.!?…]+[”"»)]?(?=\s+\p{Lu}|$)/gu),
     m=>m.index+m[0].length).filter(e=>e<=160);
   let n=line.length;
   if(ends.length)n=ends[0];
   if(n>160){
    const cuts=Array.from(line.slice(0,161).matchAll(/[,;:]\s/gu),m=>m.index+1);
    const cut=cuts[cuts.length-1];
    n=cut>=55?cut:line.lastIndexOf(' ',160);
    if(n<1){
     const boundary=line.indexOf(' ');
     n=boundary<0?line.length:boundary;
     if(n>300)n=300
    }
    if(/[\uD800-\uDBFF]/.test(line[n-1]))n--
   }
   const text=line.slice(0,n).trim();line=line.slice(n).trimStart();
   if(/[\p{L}\p{N}]/u.test(text))list.push({text,para})
  }
 }
 return list
}
function progress(r){return (r.demo?'Näyte':'Kappale')+' · '+r.items[r.i].para+' / '+r.items[r.items.length-1].para}
function chunkKey(r,item){return r.voice+'|'+item.text}
function pump(){
 const r=run;if(!r||r.demo)return;
 const windowItems=r.items.slice(r.i,r.i+7);
 for(const item of windowItems){
  if(item.parts)continue;
  const hit=memory.get(chunkKey(r,item));
  if(hit){item.parts=hit.parts}
 }
 if(busy)return;
 const item=windowItems.find(x=>!x.parts);
 if(!item)return;
 if(!worker){
  loaded=preparedWorkers.has(r.voice);
  const w=worker=preparedWorkers.get(r.voice)||new Worker(r.voice==='H'?'harri23.js?v=120':'synth21.js');
  const error=()=>{
   if(worker!==w)return;
   const job=busy;clearTimeout(job?.timer);busy=null;worker=null;loaded=false;w.terminate();preparedWorkers.delete(r.voice);
   if(run&&!run.demo&&job?.r===run)fail(run);else pump()
  };
  w.onerror=error;w.onmessageerror=error;
  w.onmessage=({data:d})=>{
   const job=busy;
   if(worker!==w||!job||job.id!==d.id)return;
   if(d.error||!d.samples?.length)return error();
   clearTimeout(job.timer);busy=null;loaded=true;
   if(job.r===run||run&&!run.demo&&run.voice===job.r.voice&&run.items.slice(run.i,run.i+7).some(x=>x.text===job.item.text)){
    prepareParts(job.item,job.r.voice==='H'?cleanHarri(d.samples):renderSpeech(d.samples));
    remember(chunkKey(job.r,job.item),job.item.parts);
   }
   pump();
   if(run&&!run.demo)tick(run)
  }
 }
 const id=++jobId;
 busy={r,item,id,timer:setTimeout(()=>{if(busy?.id===id)worker.onerror()},120000)};
 worker.postMessage({id,text:item.text,voice:r.voice})
}
function after(r,s){
 const index=s.index+1;
 if(index===r.items.length)return null;
 const prev=r.items[s.index];
 return {index,part:0,kind:r.items[index].para!==prev.para?'paragraph':/[.!?…][”"»)]?$/.test(prev.text)?sentenceKind(prev.text):'phrase'}
}
function sentenceKind(text){
 const count=text.trim().split(/\s+/).length;
 return count>=9?'long':count>=5?'medium':'short'
}
function prepareParts(item,x){item.parts=speechParts(x)}
function spacing(kind){
 const seconds=+gap.value;
 if(kind==='paragraph')return seconds;
 // The slider is an upper bound even at a sentence or comma.
 const normal={short:.14,medium:.17,long:.20,phrase:.065}[kind]??.12;
 return Math.min(seconds,normal/Math.max(.9,+rate.value))
}
function tempo(){return +rate.value}
function schedule(r,point,time,offset=0){
 const x=r.items[point.index].parts[point.part],speed=tempo(r,point.index);
 const values=stretch(x,speed),b=ctx.createBuffer(1,values.length,HZ);
 b.copyToChannel(values,0);
 const node=ctx.createBufferSource();node.buffer=b;node.connect(ctx.destination);
 const start=Math.max(ctx.currentTime+.004,time),pos=Math.min(offset/speed,b.duration-1/HZ);
 node.start(start,pos);
 return {...point,node,start,speed,offset,end:start+b.duration-pos}
}
function tick(r){
 if(mediaMode)return mediaTick(r);
 if(r!==run||r.paused||ctx?.state!=='running')return;
 const now=ctx.currentTime;
 if(!r.current){
  const first=r.items[r.i];
  const target=r.items.slice(r.i,r.i+5);
  const ready=target.filter(i=>i.parts).length;
  if(!first.parts||ready<target.length){
   msg(!preparedWorkers.has(r.voice)&&!loaded&&!native&&!r.demo?(r.voice==='H'?'Ladataan Harrin ääntä (noin 92 Mt)…':'Ladataan naisääntä (noin 115 Mt)…'):'Valmistellaan puhetta · '+ready+' / '+target.length);
   pump();return
  }
  r.current=schedule(r,{index:r.i,part:0},now);
 }
 if(r.next&&now>=r.next.start){
  const old=r.current;
  old.node.disconnect();r.current=r.next;r.next=null;
  r.i=r.current.index;
  if(!r.demo&&r.i!==old.index)r.items[old.index].parts=null;
  pump()
 }
 const cur=r.current,dest=after(r,cur);
 if(dest&&!r.next&&r.items[dest.index].parts){
  r.next=schedule(r,dest,cur.end+spacing(dest.kind))
 }
 if(now>=cur.end){
  if(!dest)return halt(r.demo?'Näyte päättyi.':'Luettu loppuun.');
  if(!r.next&&now>=cur.end+spacing(dest.kind))msg('Valmistellaan seuraavaa jaksoa…');
  else if(dest.kind==='paragraph'&&+gap.value>0)msg('Kappaletauko · '+$('seconds').textContent)
 }else msg(progress(r))
}
function retime(changeSpeed){
 const r=run;if(mediaMode){if(media)media.playbackRate=+rate.value;return}if(!r?.current)return;
 if(!r.paused)tick(r);
 if(run!==r)return;
 stopSource(r.next);r.next=null;
 const c=r.current;
 if(changeSpeed&&ctx.currentTime<c.end&&c.speed!==tempo(r,c.index)){
  const offset=c.offset+Math.max(0,ctx.currentTime-c.start)*c.speed;
  stopSource(c);r.current=schedule(r,{index:c.index,part:c.part},ctx.currentTime,offset)
 }
 if(!r.paused)tick(r)
}
function unlock(r){
 const active=ctx;
 

 ctx.resume().then(()=>{if(ctx!==active||run!==r)return;if(ctx.state!=='running'){r.paused=true;ui();msg('Äänentoisto: '+ctx.state);return}tick(r)}).catch(()=>{if(run===r){r.paused=true;ui();msg('Käynnistä ääni painamalla Jatka.')}})
}
function start(demo,at=0,paused=false){
 lastDemo=demo;
 halt();
 const items=demo?["Tänään on hyvä sää.", "Lähdetäänkö yhdessä kävelylle?", "Meillä ei ole mikään kiire.", "Voimme kävellä rauhassa ja pysähtyä välillä lepäämään.", "Kun pääsemme kotiin, keitetään kahvit."].map((text,i)=>({text,para:[1,1,2,2,3][i]})):splitText(finnish($('standard').checked?standardFinnish(txt.value):txt.value));
 if(!items.length){txt.focus();return msg('Kirjoita tai liitä ensin teksti.')}
 const r=run={demo,items,voice,i:Math.min(at,items.length-1),paused,current:null,next:null};ui();
 try{
  if(mediaMode){if(!paused){try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}mediaUnlock(r)}}else{
  if(ctx&&!paused&&ctx.state!=='running'){ctx.close().catch(()=>{});ctx=null}
  if(!ctx||ctx.state==='closed')ctx=new (window.AudioContext||window.webkitAudioContext)();
  try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
  if(!paused)unlock(r);else msg('Tauolla')}
 }catch{return fail(r)}
 if(demo){
  const key=r.voice;
  Promise.all(items.map(async (it,i)=>{
   const cached=preparedSamples.get('sample'+key+i)||memory.get('sample'+key+i);if(cached){it.parts=cached.parts;return}
   const response=await fetch((key==='H'?'r23-':'r20-')+key+i+'.wav');if(!response.ok)throw Error();
   const bytes=await response.arrayBuffer();
   prepareParts(it,Float32Array.from(new Int16Array(bytes,44),n=>n/32768));remember("sample"+key+i,it.parts)
  })).then(()=>tick(r)).catch(()=>fail(r))
 }
 r.timer=setInterval(()=>tick(r),30);
 pump();tick(r)
}
play.onclick=()=>{
 const r=run;if(!r)return start(!txt.value.trim()&&lastDemo);
 if(!r.paused){
  r.paused=true;if(mediaMode)media.pause();else ctx.suspend();msg('Tauolla')
 }else{r.paused=false;if(mediaMode){if(r.mediaPlaying)media.play().catch(e=>{r.paused=true;ui();msg(e.message)});else mediaTick(r)}else unlock(r)}
 ui()
};
$('demo').onclick=()=>run?.demo?halt():start(true);$('stop').onclick=()=>halt();
$('restart').onclick=()=>start(run?.demo??lastDemo);
function offerReading(){
 const converted=standardFinnish(txt.value);
 $('variant').hidden=converted===txt.value;
 $('spoken').textContent=$('variant').hidden?'':converted
}
$('standard').onchange=()=>{
 const r=run;
 if(r&&!r.demo)start(false,0,r.paused);
 else if(!r)msg($('standard').checked?'Yleiskielinen lukutapa valittu.':'Alkuperäinen lukutapa valittu.')
};
txt.oninput=()=>{offerReading();lastDemo=false;discard();halt();$('count').textContent=txt.value.length+' merkkiä'};
$('erase').onclick=()=>{txt.value='';$('standard').checked=false;txt.oninput();txt.focus()};
function insert(s){if(!s){txt.focus();return msg('Paina tekstikenttää pitkään ja valitse Liitä.')}txt.setRangeText(s,txt.selectionStart,txt.selectionEnd,'end');txt.oninput()}
$('paste').onclick=async()=>{if(native)return native.paste();try{insert(await navigator.clipboard.readText())}catch{insert('')}};
ui();
if(!native){
 $('load').textContent+=' Puhe tuotetaan sovelluksen omilla puhemalleilla.';
 $('tech').innerHTML='<a href="credits.txt">Äänimalli ja ohjelmistot</a>'
}

// Release only the audio output when leaving the foreground. Keep models and PCM cache.
function releaseAudioOutput(){
 if(media){media.pause();media.onended=null;media.removeAttribute('src');media.load();if(mediaUrl){URL.revokeObjectURL(mediaUrl);mediaUrl=null;}}
 if(run)halt('Paina Lue ääneen jatkaaksesi.');
 const old=ctx;ctx=null;
 if(old&&old.state!=='closed')old.close().catch(()=>{});
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseAudioOutput()});
window.addEventListener('pagehide',releaseAudioOutput);

const diagnostic=document.createElement('details');
diagnostic.innerHTML='<summary>Äänentoiston diagnostiikka</summary><button type="button" id="audioTest">Testaa ääni</button><pre id="audioReport" style="white-space:pre-wrap;overflow-wrap:anywhere"></pre>';
$('status').after(diagnostic);
let testAudio=null,testResult='Ei testattu';
function reportAudio(){ $('audioReport').textContent='Äänimoottori: '+(ctx?.state||'ei avattu')+'\nPuhemallit: '+preparedWorkers.size+' / 2\\nÄäninäytteet: '+preparedSamples.size+' / 10\\nToisto: '+(run?'käynnissä':'ei käynnissä')+'\nTila: '+$('status').textContent+'\nTesti: '+testResult; }
$('audioTest').onclick=async()=>{
 try{
 if(testAudio)testAudio.pause();
 testAudio=new Audio('r23-H0.wav');
 testAudio.onended=()=>{testResult='WAV päättyi';reportAudio()};
 testAudio.onerror=()=>{testResult='WAV-virhe '+(testAudio.error?.code||'');reportAudio()};
 await testAudio.play();testResult='WAV-toisto käynnistyi';
 }catch(e){testResult=e.name+': '+e.message}reportAudio();
};
setInterval(()=>{if(diagnostic.open)reportAudio()},500);

function cleanHarri(raw){const y=new Float32Array(raw.length*2);for(let i=0;i<raw.length;i++){y[2*i]=raw[i];y[2*i+1]=(raw[i]+(raw[i+1]??raw[i]))/2}return y}


importScripts("ort.wasm.min.js");
ort.env.wasm.numThreads=1;
ort.env.wasm.wasmPaths=new URL(".",self.location.href).href;
let dp,enc,ve,voc,ix,profiles={},ready;
const floats=(a,d=[a.length])=>new ort.Tensor('float32',Float32Array.from(a),d);
const mask=n=>floats(new Float32Array(n).fill(1),[1,1,n]);
async function get(path){
 const r=await fetch(path);
 if(!r.ok)throw Error(path);
 return r
}
async function load(files){
 const chunks=await Promise.all(files.map(async f=>new Uint8Array(await (await get(f)).arrayBuffer())));
 const bytes=chunks.length===1?chunks[0]:new Uint8Array(chunks.reduce((n,x)=>n+x.length,0));
 if(chunks.length>1){let off=0;for(const x of chunks){bytes.set(x,off);off+=x.length}}
 chunks.length=0;
 return ort.InferenceSession.create(bytes,{executionProviders:['wasm'],enableCpuMemArena:false,enableMemPattern:false})
}
async function setup(){
 ix=await (await get('unicode_indexer.json')).json();
 for(const key of ['F3']){
  const style=await (await get(key+'.json')).json();
  const tensor=s=>floats(s.data.flat(2),s.dims);
  profiles[key]={style_dp:tensor(style.style_dp),style_ttl:tensor(style.style_ttl)}
 }
 dp=await load(['st-d']);enc=await load(['st-e']);
 ve=await load(['st-v-aa','st-v-ab','st-v-ac','st-v-ad']);
 voc=await load(['st-c-aa','st-c-ab'])
}
async function say(text,voice){
 const {style_dp,style_ttl}=profiles[voice];
 let t=text.normalize('NFKD').replace(/[<>]/g,' ').replace(/[–—]/g,', ').replace(/\s+/g,' ').trim();
 if(!/[.?!:;]$/.test(t))t+='.';
 const ids=Array.from('<fi>'+t+'</fi>',c=>ix[c.codePointAt(0)]).filter(x=>x>=0);
 const text_ids=new ort.Tensor('int64',BigInt64Array.from(ids,BigInt),[1,ids.length]),text_mask=mask(ids.length);
 const {duration}=await dp.run({text_ids,text_mask,style_dp});
 // One timing rule for every Finnish sentence, independent of its spelling.
 const pace=1.02;
 const l=Math.ceil(duration.data[0]/pace*44100/3072);
 if(!(l>0&&l<660))throw Error('duration');
 const {text_emb}=await enc.run({text_ids,text_mask,style_ttl});
 const latent_mask=mask(l),total_step=floats([8]);
 let seed=42;
 const rnd=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)+.5)/4294967296;
 const noise=Float32Array.from({length:144*l},()=>Math.sqrt(-2*Math.log(rnd()))*Math.cos(2*Math.PI*rnd()));
 let latent=floats(noise,[1,144,l]);
 for(let i=0;i<8;i++)latent=(await ve.run({noisy_latent:latent,text_emb,style_ttl,latent_mask,text_mask,current_step:floats([i]),total_step})).denoised_latent;
 return (await voc.run({latent})).wav_tts.data.slice()
}
async function handleMessage({data:{id,text,voice}}){
 try{
  await (ready||(ready=setup()));
  const samples=await say(text,voice);
  postMessage({id,samples},[samples.buffer])
 }catch(e){postMessage({id,error:String(e)})}
}

let queue=Promise.resolve();onmessage=e=>{queue=queue.then(()=>handleMessage(e));};

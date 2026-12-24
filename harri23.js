// IDs from the bundled fi_FI-harri-medium phoneme map. Preserve every
// length marker and doubled consonant, and keep the original spelling.
function finnishProsody(ids){
 const PAD=0,BOS=1,EOS=2,SPACE=3,I=21,SHORT_I=74,PRIMARY=120,SECONDARY=121;
 const weak=new Set(['25,120,39','31,120,39','25,120,33,32','25,120,33,24,24,14','31,120,18,26','23,120,33']);
 const out=[];
 let word=[];
 function flush(followedBySpace){
  const light=followedBySpace&&weak.has(word.join(','));
  const main=word.includes(PRIMARY);
  for(const id of word){
   if((light&&id===PRIMARY)||(main&&id===SECONDARY))continue;
   out.push(id===SHORT_I?I:id,PAD)
  }
  word=[]
 }
 for(const id of ids){
  if(id===PAD)continue;
  if(id===SPACE||id===EOS||id===BOS){
   flush(id===SPACE);
   out.push(id);if(id!==EOS)out.push(PAD)
  }else word.push(id)
 }
 return out.length&&out[out.length-1]===EOS?out:ids
}
importScripts("ort.wasm.min.js","piper_phonemize.js");
ort.env.wasm.numThreads=1;
ort.env.wasm.wasmPaths=new URL(".",self.location.href).href;
let model,phone,ready,phrases;
async function joinFiles(files){
 const chunks=await Promise.all(files.map(async name=>{
  const r=await fetch(name);if(!r.ok)throw Error(name);
  return new Uint8Array(await r.arrayBuffer())
 }));
 const b=new Uint8Array(chunks.reduce((sum,c)=>sum+c.length,0));
 let i=0;for(const c of chunks){b.set(c,i);i+=c.length}
 return b
}
async function setup(){
 model=await ort.InferenceSession.create(await joinFiles(['haa','hab','hac','had']),{executionProviders:['wasm'],enableCpuMemArena:false,enableMemPattern:false});
 const data=await joinFiles(['fi-data-aa','fi-data-ab']);
 phone=await createPiperPhonemize({
  locateFile:n=>new URL(n,self.location.href).href,
  getPreloadedPackage:()=>data.buffer,
  print:v=>{const p=JSON.parse(v).phoneme_ids;if(p?.length)phrases.push(p)}
 })
}
async function generate(ids){
 const out=await model.run({
  input:new ort.Tensor('int64',BigInt64Array.from(ids,BigInt),[1,ids.length]),
  input_lengths:new ort.Tensor('int64',BigInt64Array.of(BigInt(ids.length)),[1]),
  scales:new ort.Tensor('float32',Float32Array.of(.34,1.025,.11),[3])
 });
 return out[model.outputNames[0]].data.slice()
}
async function handleMessage({data:{id,text}}){
 try{
  await (ready||(ready=setup()));
  phrases=[];
  const normalized=text.normalize('NFC').replace(/[<>\[\]]/g,' ').replace(/\s+/gu,' ').trim();
  phone.callMain(['-l','fi','--input',JSON.stringify([{text:normalized}]),'--espeak_data','/espeak-ng-data']);
  if(!phrases.length)throw Error('phonemes');
  const chunks=[];
  for(const ids of phrases)chunks.push(await generate(finnishProsody(ids)));
  const samples=new Float32Array(chunks.reduce((n,x)=>n+x.length,0));
  let i=0;for(const x of chunks){samples.set(x,i);i+=x.length}
  postMessage({id,samples},[samples.buffer])
 }catch(e){postMessage({id,error:String(e)})}
}

let queue=Promise.resolve();onmessage=e=>{queue=queue.then(()=>handleMessage(e));};

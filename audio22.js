// Estimate punctuation locations from the spoken text. Keep a margin around
// each mark, then shorten only sustained, low-energy gaps elsewhere.
function smoothHarriPauses(x,text){
 const hop=110, spans=[];
 let start=-1,first=-1,last=-1;
 for(let i=0;i+hop<=x.length;i+=hop){
  let sum=0;
  for(let j=i;j<i+hop;j++)sum+=x[j]*x[j];
  if(sum<hop*.003**2){if(start<0)start=i;continue}
  if(first<0)first=i;
  if(start>first && i-start>=hop*36)spans.push([start,i]);
  last=i+hop;start=-1
 }
 if(!spans.length)return x;
 const marks=Array.from(text.matchAll(/[,;:.!?…–—]+/gu),m=>m.index)
  .filter(i=>/[\p{L}\p{N}]/u.test(text.slice(i+1)));
 const cuts=[];
 for(const [a,b] of spans){
  const at=(a+b)/2;
  const near=marks.some(i=>Math.abs(first+(last-first)*i/text.length-at)<Math.min(22050*.7,(last-first)*.12));
  if(near||a-first<2205||last-b<2205)continue;
  const fade=110;
  cuts.push([a+hop*3,b-hop*3,fade])
 }
 if(!cuts.length)return x;
 const y=new Float32Array(x.length-cuts.reduce((n,[a,b,f])=>n+b-a+f,0));
 let from=0,pos=0;
 for(const [a,b,f] of cuts){
  y.set(x.subarray(from,a-f),pos);pos+=a-f-from;
  for(let j=0;j<f;j++)y[pos++]=x[a-f+j]*(1-j/f)+x[b+j]*(j/f);
  from=b+f
 }
 y.set(x.subarray(from),pos);return y
}
// Harri outputs 22.05 kHz. Resample to the player's 44.1 kHz without changing timing.
function harriAudio(raw){
 const y=new Float32Array(2*raw.length);
 for(let i=0;i<raw.length;i++){
  const a=raw[i-1]??0,b=raw[i],c=raw[i+1]??0,d=raw[i+2]??0;
  y[2*i]=b;y[2*i+1]=(9*(b+c)-a-d)/16
 }
 // Reduce the background floor in very quiet regions only. Use a look-ahead
 // window and smooth transitions so consonants and vowel tails survive.
 const hop=220,env=[];
 for(let i=0;i<y.length;i+=hop){
  let sum=0;for(let j=i;j<Math.min(i+hop,y.length);j++)sum+=y[j]*y[j];
  env.push(Math.sqrt(sum/hop))
 }
 let gain=0;
 for(let i=0;i<env.length;i++){
  let peak=0;
  for(let j=Math.max(0,i-5);j<=Math.min(env.length-1,i+4);j++)peak=Math.max(peak,env[j]);
  const t=Math.max(0,Math.min(1,(peak-.0016)/.004));
  const target=.09+.91*t*t*(3-2*t);
  for(let j=i*hop;j<Math.min((i+1)*hop,y.length);j++){
   gain+=(target-gain)*(target>gain?.008:.002);
   y[j]*=gain
  }
 }
 return renderSpeech(y)
}
// Fixed filter and level for all passages. Trim only the outer padding.
function renderSpeech(x){
 const fs=44100,n=x.length;
 const k=Math.tan(Math.PI*82/fs),c=1/(1+Math.SQRT2*k+k*k),a=2*(k*k-1)*c,b=(1-Math.SQRT2*k+k*k)*c;
 let u=0,v=0,p=0,q=0,first=n,last=0;
 for(let i=0;i<n;i++){
  const t=x[i],y=c*(t-2*u+v)-a*p-b*q;
  v=u;u=t;q=p;p=y;
  const z=2.1*y;
  x[i]=Math.abs(z)<.74?z:Math.sign(z)*(.74+.20*Math.tanh((Math.abs(z)-.74)/.20));
  if(Math.abs(y)>.003){first=Math.min(first,i);last=i}
 }
 if(last<=first)return x;
 const r=x.subarray(Math.max(0,first-2350),Math.min(n,last+3600));
 for(let i=0;i<Math.min(220,r.length);i++){r[i]*=i/220;r[r.length-1-i]*=i/220}
 return r
}
const HZ=44100;
// Keep every interior sample, including quiet consonants and natural phrasing.
function speechParts(x){
 const hop=220;
 let first=x.length,last=0;
 for(let i=0;i<x.length;i+=hop){
  let power=0;
  for(let j=i;j<Math.min(x.length,i+hop);j++)power+=x[j]*x[j];
  if(power>hop*0.00155**2){first=Math.min(first,i);last=i+hop}
 }
 if(!last)return [x];
 const y=x.slice(Math.max(0,first-540),Math.min(x.length,last+1050));
 for(let j=0;j<Math.min(135,y.length);j++){y[j]*=j/135;y[y.length-1-j]*=j/135}
 return [y]
}
// Waveform similarity overlap-add. Use original samples at normal speed.
// At other speeds, align successive blocks at similar waveform phases.
function stretch(x,speed){
 if(speed===1||x.length<3000)return x;
 const step=1764,overlap=706,len=Math.round(x.length/speed);
 const y=new Float32Array(len);
 y.set(x.subarray(0,Math.min(len,step+overlap)));
 for(let p=step;p<len;p+=step){
  let center=Math.round(p*speed),end=Math.min(len-p,step+overlap);
  const max=x.length-end;
  center=Math.max(0,Math.min(max,center));
  const size=Math.min(overlap,end);
  let best=center,score=-Infinity;
  function scan(lo,hi,stride,sample){
   for(let q=Math.max(0,lo);q<=Math.min(max,hi);q+=stride){
    let cross=0,energy=1e-8;
    for(let j=0;j<size;j+=sample){
     const u=x[q+j],v=y[p+j];cross+=u*v;energy+=u*u+v*v
    }
    const value=2*cross/energy-.18*Math.abs(q-center)/440;
    if(value>score){best=q;score=value}
   }
  }
  scan(center-440,center+440,5,5);
  score=-Infinity;scan(best-5,best+5,1,1);
  for(let j=0;j<size;j++)y[p+j]+=(x[best+j]-y[p+j])*(j/size);
  y.set(x.subarray(best+size,best+end),p+size)
 }
 const fade=Math.min(300,len);
 for(let i=0;i<fade;i++)y[len-i-1]*=i/fade;
 return y
}

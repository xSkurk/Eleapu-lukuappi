function numberFi(n){
 const names=['nolla','yksi','kaksi','kolme','neljä','viisi','kuusi','seitsemän','kahdeksan','yhdeksän','kymmenen'];
 for(const [scale,name] of [[1e12,'biljoona'],[1e9,'miljardi'],[1e6,'miljoona']]){
  if(n<scale)continue;
  const count=Math.floor(n/scale),rest=n%scale;
  return (count===1?name:numberFi(count)+' '+name+'a')+(rest?' '+numberFi(rest):'')
 }
 if(n<=10)return names[n];
 if(n<20)return names[n-10]+'toista';
 for(const [unit,one,many] of [[1000,'tuhat','tuhatta'],[100,'sata','sataa'],[10,'kymmenen','kymmentä']]){
  if(n<unit)continue;
  const count=Math.floor(n/unit),rest=n%unit;
  return (count===1?one:numberFi(count)+many)+(rest?numberFi(rest):'')
 }
}
function readAmount(whole,integer,fraction,unit){
 const n=integer.replace(/\D/g,'');
 const digits=v=>Array.from(v,d=>numberFi(+d)).join(' ');
 if(n.length>15||(n.length>1&&n.startsWith('0'))){
  return digits(n)+(fraction?' pilkku '+digits(fraction):'')+(unit==='€'?' euroa':unit==='%'?' prosenttia':'')
 }
 const value=+n;
 let words=numberFi(value);
 if(unit==='€'&&(!fraction||fraction.length<=2)){
  const cents=+(fraction||'').padEnd(2,'0');
  return words+(value===1?' euro':' euroa')+(cents?' ja '+numberFi(cents)+(cents===1?' sentti':' senttiä'):'')
 }
 if(fraction)words+=' pilkku '+digits(fraction);
 if(unit==='%')words+=value===1&&!fraction?' prosentti':' prosenttia';
 if(unit==='€')words+=' euroa';
 return words
}
function finnish(s){
 const digits=n=>Array.from(n,d=>numberFi(+d)).join(' ');
 return s.normalize('NFC')
 .replace(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/g,dateFi)
 .replace(/\btiedote\s*\/\s*viesti\b/gi,'tiedote tai viesti')
 .replace(/\bEleApu\b/gi,'Ele-apu')
 .replace(/\besim\./gi,'esimerkiksi')
 .replace(/\bmm\./gi,'muun muassa')
 .replace(/\bns\./gi,'niin sanottu')
 .replace(/\bjne\./gi,'ja niin edelleen')
 .replace(/\byms\./gi,'ja muuta sellaista')
 .replace(/\bklo\.?\s*([01]?\d|2[0-3])[:.]([0-5]\d)\b/gi,(_,h,m)=>'kello '+numberFi(+h)+(+m?' '+(+m<10?'nolla ':'')+numberFi(+m):''))
 .replace(/\bklo\.?/gi,'kello')
 // Keep phone numbers separate from quantities. Never join across lines.
 .replace(/(?:\+358|0\d{1,3})(?:[ \u00a0\u202f-]+\d{1,7}){1,4}\b/g,(v,i,t)=>{
  if((i&&/\d/.test(t[i-1]))||/\d\p{Zs}+$/u.test(t.slice(Math.max(0,i-12),i))||v.replace(/\D/g,'').length<7)return v;
  return (v.startsWith('+')?'plus ':'')+digits(v.replace(/\D/g,''))
 })
 .replace(/(\d{1,3}(?:[\p{Zs}]+\d{3}(?!\d))+|\d+)(?:,(\d+))?(?:\p{Zs}*([€%]))?/gu,readAmount)
 .replace(/[ 	]*&[ 	]*/g,' ja ')
}
function dateFi(original,d,m,y){
 const days=['','ensimmäinen','toinen','kolmas','neljäs','viides','kuudes','seitsemäs','kahdeksas','yhdeksäs','kymmenes','yhdestoista','kahdestoista'];
 const months=' tammi helmi maalis huhti touko kesä heinä elo syys loka marras joulu'.split(' ');
 const test=new Date(+y,+m-1,+d);
 if(!months[+m]||test.getDate()!==+d||test.getMonth()!==m-1)return original;
 const day=days[+d]||(+d<20?days[d-10]+'toista':(+d<30?'kahdeskymmenes':'kolmaskymmenes')+(d%10?days[d%10]:''));
 return day+' '+months[+m]+'kuuta '+numberFi(+y)
}
// Original text stays unchanged. Offer a limited, reviewable spoken variant.
function standardFinnish(text){
 const forms=new Map(Object.entries({
 'mä':'minä','sä':'sinä','mulla':'minulla','sulla':'sinulla','mulle':'minulle','sulle':'sinulle',
 'mun':'minun','sun':'sinun','tiiä':'tiedä','tiedäks':'tiedätkö','tiiät':'tiedät','tiijä':'tiedä',
 'oon':'olen','oot':'olet','ois':'olisi','oisko':'olisiko','vois':'voisi',
 'pitäis':'pitäisi','tarvii':'tarvitsee','ees':'edes','sit':'sitten','tää':'tämä','nää':'nämä',
 'tän':'tämän','siit':'siitä','tääl':'täällä','siel':'siellä','kyl':'kyllä','oikeesti':'oikeasti'
 }));
 const same=(s,v)=>/^\p{Lu}/u.test(s)?v[0].toUpperCase()+v.slice(1):v;
 const phrase=(re,v)=>{text=text.replace(re,(m,left,s)=>left+same(s,v))};
 phrase(/(^|[^\p{L}\p{N}_])(ennen[ \t]+ku)(?![\p{L}\p{N}_])/giu,'ennen kuin');
 phrase(/(^|[^\p{L}\p{N}_])(hommat[ \t]+kaatuu)(?![\p{L}\p{N}_])/giu,'hommat kaatuvat');
 text=text.replace(/(^|[^\p{L}\p{N}_@./-])([\p{L}]+)(?![\p{L}\p{N}_@/-])/gu,(m,left,w,i,s)=>{
  if(w===w.toUpperCase())return m;
  const key=w.toLowerCase(),before=s.slice(Math.max(0,i-45),i),after=s.slice(i+m.length,i+m.length+24);
  let v=forms.get(key);
  if(key==='mut'&&/[,;.!?]\s*$/u.test(before))v='mutta';
  const neg=/(?:^|[^\p{L}])(?:en|et|ei|emme|ette|eivät)(?:[ \t]+(?:siinä|sitä|nyt|kyllä|oikein|edes)){0,2}$/iu.test(before);
  if(neg&&key==='lähe')v='lähde';
  if(neg&&key==='tarvii')v='tarvitse';
  if(neg&&key==='oo')v='ole';
  if(neg&&['tiiä','tiijä'].includes(key)&&/^[ \t]+(?:miten|miksi|missä|milloin|kuka|mistä)(?!\p{L})/iu.test(after))v='tiedä,';
  return v?left+same(w,v):m
 });
 return text
}

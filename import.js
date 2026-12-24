const picker=$('file'),note=$('fileinfo');
let pending=null,reading=false;
function decodeText(data){
 if(data[0]===255&&data[1]===254)return new TextDecoder('utf-16le').decode(data);
 if(data[0]===254&&data[1]===255)return new TextDecoder('utf-16be').decode(data);
 try{return new TextDecoder('utf-8',{fatal:true}).decode(data)}catch{return new TextDecoder('windows-1252').decode(data)}
}
function docText(data){
 const part=fflate.unzipSync(data,{filter:f=>f.name==='word/document.xml'&&f.originalSize<=16000000})['word/document.xml'];
 if(!part)throw Error();
 const xml=new DOMParser().parseFromString(decodeText(part),'application/xml');
 if(xml.querySelector('parsererror'))throw Error();
 return Array.from(xml.getElementsByTagNameNS('*','p'),p=>{
  let t='';
  for(const node of p.getElementsByTagNameNS('*','*')){
   if(node.localName==='t')t+=node.textContent;
   if(node.localName==='tab')t+=' ';
   if(node.localName==='br')t+='\n'
  }
  return t.trim()
 }).filter(Boolean).join('\n\n')
}
async function pdfText(data){
 const pdf=await import('./pdf.js');
 pdf.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.js',location.href).href;
 const task=pdf.getDocument({data,isEvalSupported:false,disableFontFace:true,useSystemFonts:false});
 try{
  const doc=await task.promise,blocks=[];let empty=0;
  for(let i=1;i<=doc.numPages;i++){
   note.textContent='Avataan sivua '+i+' / '+doc.numPages+'…';
   const page=await doc.getPage(i),items=(await page.getTextContent()).items;
   let t='',prev=null;
   for(const a of items){
    if(!a.str?.trim())continue;
    if(prev){
     const dy=Math.abs(a.transform[5]-prev.transform[5]),h=Math.max(1,prev.height,a.height);
     if(dy>h*.55&&/[\p{L}]-$/u.test(t)&&/^\p{Ll}/u.test(a.str))t=t.slice(0,-1);
     else if(dy>h*1.65||dy>h*.55&&/[.!?:]$/.test(t))t+='\n';
     else if(dy>h*.55||a.transform[4]-prev.transform[4]-prev.width>h*.09||/^\s/.test(a.str))t+=' '
    }
    t+=a.str.trimEnd();prev=a
   }
   if(t.trim())blocks.push(t.trim());else empty++;
   page.cleanup()
  }
  return {body:blocks.join('\n\n'),warning:empty?' Ilman tekstiä jäi '+empty+' sivua.':''}
 }finally{await task.destroy()}
}
function useFile(){
 if(!pending)return;
 const {name,body,warning}=pending;pending=null;$('replace').hidden=true;
 txt.value=body;txt.oninput();txt.scrollTop=0;txt.setSelectionRange(0,0);
 note.textContent=name+' avattu.'+warning;msg('Valitse Lue ääneen.')
}
$('yes').onclick=useFile;
$('no').onclick=()=>{pending=null;$('replace').hidden=true;note.textContent='Avaaminen peruttu. Nykyinen teksti säilyi.'};
$('open').onclick=()=>{if(!reading)picker.click()};
picker.onchange=async()=>{
 const file=picker.files[0];picker.value='';if(!file||reading)return;
 pending=null;$('replace').hidden=true;
 if(file.size>32*1024*1024){note.textContent='Valitse enintään 32 Mt:n tiedosto.';return}
 reading=true;$('open').disabled=true;note.textContent='Avataan tiedostoa…';
 try{
  const data=new Uint8Array(await file.arrayBuffer());let body,warning='';
  if(/\.pdf$/i.test(file.name)||file.type==='application/pdf')({body,warning}=await pdfText(data));
  else if(/\.docx$/i.test(file.name)||file.type.endsWith('wordprocessingml.document'))body=docText(data);
  else if(/\.txt$/i.test(file.name)||file.type==='text/plain')body=decodeText(data);
  else{note.textContent='Valitse PDF-, DOCX- tai TXT-tiedosto.';return}
  body=body.replace(/\r\n?/g,'\n').trim();
  if(!/[\p{L}\p{N}]/u.test(body)){note.textContent='Tekstiä ei löytynyt. Kuvaksi skannattua asiakirjaa ei voi lukea.';return}
  if(body.length>2000000){note.textContent='Avaa teksti pienemmissä osissa (enintään 2 miljoonaa merkkiä).';return}
  pending={name:file.name,body,warning};
  if(txt.value.trim()){$('replace').hidden=false;note.textContent=file.name+warning;$('yes').focus()}
  else useFile()
 }catch(e){note.textContent=e.name==='PasswordException'?'Tämä PDF on suojattu salasanalla.':'Tiedostoa ei voitu avata. Kokeile toista tiedostoa tai liitä teksti.'}
 finally{reading=false;$('open').disabled=false}
};

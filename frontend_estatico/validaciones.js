/* Reglas compartidas: vista previa SEFEL v10. No sustituyen la validación del servidor. */
(function(root){
  'use strict';
  const t = v => String(v == null ? '' : v).normalize('NFC').trim().replace(/\s+/g, ' ');
  const letters = s => (t(s).match(/\p{L}/gu) || []).length;
  const uniqueLetters = s => new Set((t(s).match(/\p{L}/gu) || []).map(c=>c.toLocaleLowerCase('es-CL'))).size;
  const wordCount = s => (t(s).match(/[\p{L}\p{N}]+/gu) || []).filter(w=>/[\p{L}]/u.test(w)).length;
// Reglas conservadoras para detectar relleno evidente, no verificar identidades.
const fillerWords=new Set(['caca','popo','asdf','qwer','zxcv','sdfgh','hjkl']);
function contentTokens(value){return String(value??'').normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];}
function noisyWord(word){
 if(!/^[a-z]{8,}$/.test(word))return false;
 const distinct=new Set(word).size,pairs=Array.from({length:word.length-1},(_,i)=>word.slice(i,i+2));
 return distinct<=5&&distinct/word.length<=0.5&&new Set(pairs).size/pairs.length<=0.7;
}
function obviousNoise(value){
 const tokens=contentTokens(value).filter(w=>/\p{L}/u.test(w)),long=tokens.filter(w=>w.length>=8);
 return long.length>=2&&long.length>=tokens.length/2&&long.filter(noisyWord).length>=Math.ceil(long.length*0.75);
}
function fakeName(value){const t=contentTokens(value);return t.length>=2&&t.every(w=>fillerWords.has(w)||noisyWord(w));}
function fakeCompany(value){const t=contentTokens(value).filter(w=>!['spa','ltda','limitada','sa','eirl','s','a'].includes(w));return t.length>0&&t.every(w=>fillerWords.has(w)||noisyWord(w));}
function fakeQuoteEmail(value){const [local,domain]=String(value??'').trim().toLowerCase().split('@');return !!domain&&fillerWords.has(local.split('+')[0])&&fillerWords.has(domain.split('.')[0]);}
  const name = raw => {
    const s=t(raw);
    if(s.length<5 || s.length>120) return 'Escribe nombre y apellido (entre 5 y 120 caracteres).';
    if(!/^[\p{L}\p{M}]+(?:[ .’'\-][\p{L}\p{M}]+)*$/u.test(s) || s.split(/\s+/).length<2 || letters(s)<4)
      return 'El nombre debe contener nombre y apellido con letras, sin números ni símbolos.';
    if(/([\p{L}])\1{3,}/iu.test(s) || lowQuality(s))
      return 'Revisa el nombre: contiene patrones de relleno o repeticiones poco habituales.';
    return null;
  };
  // Registro de clientes: detectar nombres de relleno además de exigir nombre y apellido.
  // No pretende determinar si un nombre es real; evita patrones obviamente erróneos.
  const clientName = raw => {
    const s=t(raw);
    if(/([\p{L}])\1{3,}/iu.test(s))return 'Evita repetir una misma letra cuatro veces seguidas en tu nombre.';
    const basic=name(s);
    if(basic)return basic;
    if(lowQuality(s)||fakeName(s))return 'Escribe tu nombre y apellido reales, sin secuencias de prueba.';
    return null;
  };
  const email = raw => {
    const s=t(raw).toLowerCase();
    if(s.length>200 || s.length<6 || s.includes('..') || !/^[a-z0-9][a-z0-9._%+\-]{0,63}@[a-z0-9](?:[a-z0-9\-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9\-]*[a-z0-9])?)+$/.test(s))
      return 'Ingresa un correo con formato válido (ejemplo: nombre@empresa.cl).';
    const domain=s.split('@')[1];
    if(/^(?:gmail|gmai1|gmial|gmal)\.(?:cl|con|co|com\.cl)$/.test(domain) || /^(?:gmai1|gmial|gmal)\.com$/.test(domain))
      return 'Revisa el dominio. Para cuentas Gmail, normalmente corresponde @gmail.com.';
    if(!/[a-z]{2,}$/.test(domain))return 'Revisa la terminación del dominio del correo.';
    return null;
  };
  const quoteEmail = raw => email(raw)||(fakeQuoteEmail(raw)?'Revisa el correo: parece contener datos de relleno.':null);
  const confirmEmail = (first,second) => t(first).toLowerCase()===t(second).toLowerCase() ? null : 'Los dos correos deben coincidir.';
  const normalizePhone = raw => {
    const compact=String(raw??'').trim().replace(/[\s()\-]/g,'');
    if(!/^\+?\d+$/.test(compact))return null;
    const national=compact.startsWith('+56')?compact.slice(3):compact.startsWith('56')&&compact.length===11?compact.slice(2):compact;
    if(!/^[2-9]\d{8}$/.test(national)||/(\d)\1{7,}/.test(national)||national==='987654321')return null;
    return '+56'+national;
  };
  const phone = raw => normalizePhone(raw)?null:'Ingresa un teléfono chileno de 9 dígitos nacionales (fijo o móvil), sin secuencias repetitivas. Puedes pegar el número con +56.';
  const formatPhone = (raw,includeCountry=true) => {
    const canonical=normalizePhone(raw);
    if(!canonical)return null;
    const national=canonical.slice(3);
    const formatted=/^[29]/.test(national)?national.slice(0,1)+' '+national.slice(1,5)+' '+national.slice(5):national.slice(0,2)+' '+national.slice(2,5)+' '+national.slice(5);
    return (includeCountry?'+56 ':'')+formatted;
  };
  const title = (raw,type='proyecto') => {
    const s=t(raw), max=type==='servicio'?70:160, min=type==='servicio'?4:5;
    if(s.length<min||s.length>max || !/^[\p{L}\p{M}\p{N} .,:'’()&\-\/º°+]+$/u.test(s) || letters(s)<4 || uniqueLetters(s)<3)
      return `El nombre de ${type} debe ser descriptivo, con letras (${min}–${max} caracteres).`;
    if(lowQuality(s))return 'Escribe un nombre descriptivo, sin texto de relleno.';
    return null;
  };
  const company = raw => {
    const s=t(raw);
    if(s.length<3||s.length>200||!/[\p{L}]{3,}/u.test(s)||!/^[\p{L}\p{M}\p{N} .,'’&()\-\/]+$/u.test(s))
      return 'Escribe una razón social válida que contenga letras.';
    if(fakeCompany(s)||lowQuality(s))return 'Escribe una razón social sin contenido de relleno.';
    return null;
  };
  // Heurísticas transparentes: detectan basura evidente, sin pretender verificar la veracidad de un texto.
  const lowQuality = raw => {
    const s=t(raw).toLocaleLowerCase('es-CL');
    const words=(s.match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>/[\p{L}]/u.test(w));
    if(/(?:asdf|qwer|zxcv|sdfgh|hjkl|lorem ipsum|texto de prueba sin sentido)/i.test(s))return true;
    if(words.some(w=>/(.)\1{4,}/u.test(w)))return true;
    if(words.some((w,i)=>i>=2&&w===words[i-1]&&w===words[i-2]))return true;
    if(words.length>=3 && new Set(words).size<=1)return true;
    if(words.length>=4 && new Set(words).size<=2)return true;
    if(words.length>=3 && words.every(w=>w.length<=2))return true;
    return false;
  };
  const uniqueNameKey = raw => String(raw??'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const projectDuplicate=(candidate,entries,ignoreId=null)=>{
    const key=uniqueNameKey(candidate.nombre);
    const original=entries.find(p=>p.id===ignoreId);
    if(original&&uniqueNameKey(original.nombre)===key)return false;
    return entries.some(p=>p.id!==ignoreId&&uniqueNameKey(p.nombre)===key);
  };
  const assetDuplicate=(name,entries)=>entries.some(a=>uniqueNameKey(a.nombre||a.descripcion||'')===uniqueNameKey(name));
  const description = (raw,{minimum=20,words=3,maximum=4000,label='descripción'}={}) => {
    const s=t(raw);
    if(s.length<minimum || s.length>maximum || letters(s)<8 || wordCount(s)<words)
      return `Escribe una ${label} clara, de ${minimum}–${maximum} caracteres y al menos ${words} palabras.`;
    if(/[<>\\{}]/.test(s))return 'El texto incluye símbolos que no corresponden a una descripción.';
    if(lowQuality(s)||obviousNoise(s))return 'Evita textos repetidos o de relleno; explica el trabajo con palabras concretas.';
    return null;
  };
  const service = (v) => ({nombre:title(v.nombre,'servicio'),descripcion:description(v.descripcion,{minimum:20,words:3,maximum:200,label:'descripción del servicio'})});
  const imageSignatures={'image/jpeg': [255,216,255],'image/png':[137,80,78,71,13,10,26,10],'image/webp':[82,73,70,70]};
  function validDocxArchive(bytes){
    if(bytes.length<120||bytes.length>10485760)return false;
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
    if(u32(0)!==0x04034b50)return false;
    let end=-1;
    for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)
      if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){end=i;break;}
    if(end<0||u16(end+4)!==0||u16(end+6)!==0)return false;
    const count=u16(end+10),length=u32(end+12),offset=u32(end+16);
    if(count===0||count>4096||count!==u16(end+8)||!length||offset+length!==end)return false;
    let pos=offset,total=0,hasTypes=false,hasDoc=false,hasRels=false;
    const seen=new Set();
    for(let n=0;n<count;n++){
      if(pos+46>end||u32(pos)!==0x02014b50)return false;
      const flags=u16(pos+8),method=u16(pos+10),compressed=u32(pos+20),original=u32(pos+24);
      const nameLen=u16(pos+28),extraLen=u16(pos+30),commentLen=u16(pos+32),local=u32(pos+42);
      if((flags&1)!==0||![0,8].includes(method)||nameLen===0||nameLen>512||
         compressed===0xffffffff||original===0xffffffff||
         local+30>offset||u32(local)!==0x04034b50)return false;
      if(pos+46+nameLen+extraLen+commentLen>end)return false;
      const name=String.fromCharCode(...bytes.subarray(pos+46,pos+46+nameLen));
      const localNameLen=u16(local+26),localExtraLen=u16(local+28);
      const dataStart=local+30+localNameLen+localExtraLen;
      if(seen.has(name)||name.startsWith('/')||name.includes('..')||name.includes('\\')||
         u16(local+6)!==flags||u16(local+8)!==method||localNameLen!==nameLen||
         dataStart+compressed>offset)return false;
      for(let i=0;i<nameLen;i++)
        if(bytes[local+30+i]!==bytes[pos+46+i])return false;
      seen.add(name);
      if(name==='[Content_Types].xml')hasTypes=true;
      if(name==='_rels/.rels')hasRels=true;
      if(name==='word/document.xml')hasDoc=true;
      if(name.toLowerCase().includes('vbaproject.bin'))return false;
      total+=original;
      if(total>64*1024*1024)return false;
      pos+=46+nameLen+extraLen+commentLen;
    }
    return pos===end&&hasTypes&&hasRels&&hasDoc;
  }
  async function verifyFile(file,{imageOnly=false,allowWebp=false,allowDocx=false}={}) {
    const docx=/\.docx$/i.test(file?.name||'');
    const docxMime='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const allowed=['image/jpeg','image/png',...(allowWebp?['image/webp']:[]),...(imageOnly?[]:['application/pdf',...(allowDocx?[docxMime]:[])])];
    if(!file||file.size===0||file.size>10485760)return 'El archivo debe tener contenido y pesar como máximo 10 MB.';
    if(docx&&!allowDocx)return 'Los archivos Word estarán disponibles cuando se habilite el servicio de cotizaciones.';
    if(!allowed.includes(file.type) && !(docx&&allowDocx&&!imageOnly&&['','application/zip','application/octet-stream'].includes(file.type)))
      return 'Tipo de archivo no admitido.';
    const allowedExt={'image/jpeg':/\.jpe?g$/i,'image/png':/\.png$/i,'image/webp':/\.webp$/i,'application/pdf':/\.pdf$/i};
    const fileMime=docx?docxMime:file.type;
    if(!docx && !allowedExt[fileMime]?.test(file.name))return 'La extensión no coincide con el tipo del archivo.';
    const head=new Uint8Array(await file.slice(0,16).arrayBuffer());
    const tail=new Uint8Array(await file.slice(Math.max(0,file.size-1024)).arrayBuffer());
    if(docx){
      if(imageOnly || !validDocxArchive(new Uint8Array(await file.arrayBuffer())))
        return 'El archivo DOCX no tiene estructura de documento Word válida o contiene contenido no admitido.';
      return null;
    }
    if(file.type==='image/webp'){
      if(file.size<20||![82,73,70,70].every((b,i)=>head[i]===b)||![87,69,66,80].every((b,i)=>head[8+i]===b))return 'Archivo WebP inválido.';
    } else if(file.type==='application/pdf'){
      if(![37,80,68,70,45].every((b,i)=>head[i]===b))return 'El PDF no tiene una firma válida.';
      const suffix=new TextDecoder('latin1').decode(tail);
      if(!suffix.includes('%%EOF'))return 'El PDF parece incompleto.';
    }else if(!imageSignatures[file.type].every((b,i)=>head[i]===b))return 'La imagen no tiene una firma válida.';
    if(file.type.startsWith('image/')){
      try{
        if(typeof createImageBitmap==='function'){
          const image=await createImageBitmap(file);const valid=image.width>0&&image.height>0;image.close();
          if(!valid)return 'La imagen no contiene dimensiones válidas.';
        }else{
          const url=URL.createObjectURL(file);
          try{await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>img.naturalWidth>0?resolve():reject();img.onerror=reject;img.src=url;});}
          finally{URL.revokeObjectURL(url);}
        }
      }catch{return 'No se pudo abrir la imagen. Selecciona un archivo no dañado.';}
    }
    return null;
  }
  root.SEFEL_VALIDATORS={t,letters,name,clientName,email,quoteEmail,confirmEmail,phone,normalizePhone,formatPhone,title,company,description,service,lowQuality,projectDuplicate,uniqueNameKey,assetDuplicate,verifyFile};
  if(typeof module==='object'&&module.exports)module.exports=root.SEFEL_VALIDATORS;
})(typeof window!=='undefined'?window:globalThis);

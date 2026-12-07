/* Reglas compartidas: vista previa SEFEL v10. No sustituyen la validación del servidor. */
(function(root){
  'use strict';
  const t = v => String(v == null ? '' : v).normalize('NFC').trim().replace(/\s+/g, ' ');
  const letters = s => (t(s).match(/\p{L}/gu) || []).length;
  const uniqueLetters = s => new Set((t(s).match(/\p{L}/gu) || []).map(c=>c.toLocaleLowerCase('es-CL'))).size;
  const wordCount = s => (t(s).match(/[\p{L}\p{N}]+/gu) || []).filter(w=>/[\p{L}]/u.test(w)).length;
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
    if(lowQuality(s))return 'Escribe tu nombre y apellido reales, sin secuencias de prueba.';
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
  const confirmEmail = (first,second) => t(first).toLowerCase()===t(second).toLowerCase() ? null : 'Los dos correos deben coincidir.';
  const phone = raw => {
    const s=t(raw), compact=s.replace(/[\s()\-]/g,'');
    if(!/^\+?\d+$/.test(compact)) return 'Usa solo números, espacios, guiones y el prefijo +56.';
    const national=compact.startsWith('+56')?compact.slice(3):compact.startsWith('56')&&compact.length===11?compact.slice(2):compact;
    if(!/^[2-9]\d{8}$/.test(national) || /(\d)\1{7,}/.test(national) ||
       ['123456789','987654321','000000000'].includes(national))
      return 'Ingresa un teléfono chileno válido de 9 dígitos, con +56 opcional.';
    return null;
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
  const projectDuplicate=(candidate,entries,ignoreId=null)=>{
    const normalize=v=>t(v).toLocaleLowerCase('es-CL').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    return entries.some(p=>p.id!==ignoreId && normalize(p.nombre)===normalize(candidate.nombre)
      && normalize(p.comuna)===normalize(candidate.comuna)
      && String(p.cliente_id||'')===String(candidate.cliente_id||''));
  };
  const description = (raw,{minimum=20,words=3,maximum=4000,label='descripción'}={}) => {
    const s=t(raw);
    if(s.length<minimum || s.length>maximum || letters(s)<8 || wordCount(s)<words)
      return `Escribe una ${label} clara, de ${minimum}–${maximum} caracteres y al menos ${words} palabras.`;
    if(/[<>\\{}]/.test(s))return 'El texto incluye símbolos que no corresponden a una descripción.';
    if(lowQuality(s))return 'Evita textos repetidos o de relleno; explica el trabajo con palabras concretas.';
    return null;
  };
  const service = (v) => ({nombre:title(v.nombre,'servicio'),descripcion:description(v.descripcion,{minimum:20,words:3,maximum:200,label:'descripción del servicio'})});
  const imageSignatures={'image/jpeg': [255,216,255],'image/png':[137,80,78,71,13,10,26,10],'image/webp':[82,73,70,70]};
  async function verifyFile(file,{imageOnly=false,allowWebp=false}={}) {
    const docx=/\.docx$/i.test(file?.name||'');
    const docxMime='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const allowed=['image/jpeg','image/png',...(allowWebp?['image/webp']:[]),...(imageOnly?[]:['application/pdf',docxMime])];
    if(!file||file.size===0||file.size>10485760)return 'El archivo debe tener contenido y pesar como máximo 10 MB.';
    if(!allowed.includes(file.type) && !(docx&&!imageOnly&&['','application/zip','application/octet-stream'].includes(file.type)))
      return 'Tipo de archivo no admitido.';
    const allowedExt={'image/jpeg':/\.jpe?g$/i,'image/png':/\.png$/i,'image/webp':/\.webp$/i,'application/pdf':/\.pdf$/i};
    const fileMime=docx?docxMime:file.type;
    if(!docx && !allowedExt[fileMime]?.test(file.name))return 'La extensión no coincide con el tipo del archivo.';
    const head=new Uint8Array(await file.slice(0,16).arrayBuffer());
    const tail=new Uint8Array(await file.slice(Math.max(0,file.size-1024)).arrayBuffer());
    if(docx) {
      if(imageOnly || ![80,75,3,4].every((b,i)=>head[i]===b)) return 'El documento Word no es un archivo DOCX válido.';
      const archive=new Uint8Array(await file.arrayBuffer());
      const hasBytes=needle=>{
        const pattern=new TextEncoder().encode(needle);
        outer: for(let i=0;i<=archive.length-pattern.length;i++){
          for(let j=0;j<pattern.length;j++)if(archive[i+j]!==pattern[j])continue outer;
          return true;
        }
        return false;
      };
      let eocd=false;
      for(let i=archive.length-22;i>=Math.max(0,archive.length-65557);i--)
        if(archive[i]===80&&archive[i+1]===75&&archive[i+2]===5&&archive[i+3]===6){eocd=true;break;}
      if(!eocd || !hasBytes('[Content_Types].xml') || !hasBytes('word/document.xml') || hasBytes('word/vbaProject.bin'))
        return 'El DOCX está incompleto, no parece Word o contiene macros no admitidas.';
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
  root.SEFEL_VALIDATORS={t,letters,name,clientName,email,confirmEmail,phone,title,company,description,service,lowQuality,projectDuplicate,verifyFile};
  if(typeof module==='object'&&module.exports)module.exports=root.SEFEL_VALIDATORS;
})(typeof window!=='undefined'?window:globalThis);

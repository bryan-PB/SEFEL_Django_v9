// Validación acotada de contenedores OOXML. No extrae archivos al disco ni ejecuta contenido.
// No es un antivirus ni una validación completa de Word.
export const DOCX_MIME='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MAX_EXPANDED=64*1024*1024;
const CRC_TABLE=Uint32Array.from({length:256},(_,n)=>{
 let c=n;for(let i=0;i<8;i++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);return c>>>0;
});
function updateCRC(crc:number,bytes:Uint8Array){
 for(const b of bytes)crc=CRC_TABLE[(crc^b)&255]^(crc>>>8);
 return crc>>>0;
}
export async function validDocxArchive(bytes:Uint8Array):Promise<boolean>{
 try{
  if(bytes.length<120||bytes.length>10485760)return false;
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16=(i:number)=>v.getUint16(i,true),u32=(i:number)=>v.getUint32(i,true);
  if(u32(0)!==0x04034b50)return false;
  let end=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)
   if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){end=i;break;}
  if(end<0||u16(end+4)!==0||u16(end+6)!==0)return false;
  const count=u16(end+10),length=u32(end+12),offset=u32(end+16);
  if(count===0||count>2048||count!==u16(end+8)||!length||offset+length!==end)return false;
  let pos=offset,total=0;
  const seen=new Set<string>(),ranges:{start:number;end:number}[]=[];
  const required=new Map<string,string>();
  const decoder=new TextDecoder('utf-8',{fatal:true});
  for(let n=0;n<count;n++){
   if(pos+46>end||u32(pos)!==0x02014b50)return false;
   const flags=u16(pos+8),method=u16(pos+10),crc=u32(pos+16),compressed=u32(pos+20),original=u32(pos+24);
   const nameLen=u16(pos+28),extraLen=u16(pos+30),commentLen=u16(pos+32),local=u32(pos+42);
   if((flags&~0x080e)!==0||![0,8].includes(method)||nameLen===0||nameLen>512||
      u16(pos+34)!==0||compressed===0xffffffff||original===0xffffffff||
      local+30>offset||u32(local)!==0x04034b50)return false;
   if(pos+46+nameLen+extraLen+commentLen>end)return false;
   const name=decoder.decode(bytes.subarray(pos+46,pos+46+nameLen)),lower=name.toLowerCase();
   const localNameLen=u16(local+26),localExtraLen=u16(local+28);
   const dataStart=local+30+localNameLen+localExtraLen;
   if(seen.has(lower)||name.startsWith('/')||name.includes('\\')||name.includes(':')||/[\u0000-\u001f]/.test(name)||
      name.split('/').some(p=>p==='.'||p==='..')||/vbaproject|vbadata|activex|^word\/embeddings\//i.test(name)||
      u16(local+6)!==flags||u16(local+8)!==method||localNameLen!==nameLen||dataStart+compressed>offset)return false;
   for(let i=0;i<nameLen;i++)if(bytes[local+30+i]!==bytes[pos+46+i])return false;
   seen.add(lower);
   let finish=dataStart+compressed;
   if(flags&8){
    if(finish+12>offset)return false;
    if(u32(finish)===0x08074b50)finish+=4;
    if(finish+12>offset||u32(finish)!==crc||u32(finish+4)!==compressed||u32(finish+8)!==original)return false;
    finish+=12;
   }else if(u32(local+14)!==crc||u32(local+18)!==compressed||u32(local+22)!==original)return false;
   ranges.push({start:local,end:finish});
   total+=original;
   if(total>MAX_EXPANDED||original>16*1024*1024||method===0&&compressed!==original)return false;
   // Verificar la expansión real y limitarla antes de acumular datos.
   const mustRead=['[Content_Types].xml','_rels/.rels','word/document.xml'].includes(name);
   if(mustRead&&original===0)return false;
   const content=bytes.slice(dataStart,dataStart+compressed);
   let actual=0,actualCRC=0xffffffff;const parts:Uint8Array[]=[];
   if(method===0){actual=content.length;actualCRC=updateCRC(actualCRC,content);if(mustRead)parts.push(content);}
   else{
    const reader=new Blob([content]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    try{
     while(true){const {done,value}=await reader.read();if(done)break;
      actual+=value.length;
      if(actual>original){await reader.cancel();return false;}
      actualCRC=updateCRC(actualCRC,value);
      if(mustRead)parts.push(value);
     }
    }finally{reader.releaseLock();}
   }
   if(actual!==original||((actualCRC^0xffffffff)>>>0)!==crc)return false;
   if(mustRead){
    const joined=new Uint8Array(actual);let k=0;for(const part of parts){joined.set(part,k);k+=part.length;}
    const xml=decoder.decode(joined);
    if(/<!DOCTYPE|<!ENTITY/i.test(xml))return false;
    required.set(name,xml);
   }
   pos+=46+nameLen+extraLen+commentLen;
  }
  ranges.sort((a,b)=>a.start-b.start);
  if(ranges[0].start!==0||ranges.some((r,i)=>i>0&&r.start!==ranges[i-1].end)||ranges.at(-1)?.end!==offset)return false;
  const types=required.get('[Content_Types].xml')||'',rels=required.get('_rels/.rels')||'',doc=required.get('word/document.xml')||'';
  return pos===end&&/application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document\.main\+xml/.test(types)&&
   !/macroenabled|vbaproject|activex/i.test(types)&&/officeDocument/.test(rels)&&
   /<(?:[\w.-]+:)?document(?:\s|>)/.test(doc)&&/<\/(?:[\w.-]+:)?document\s*>/.test(doc);
 }catch{return false;}
}

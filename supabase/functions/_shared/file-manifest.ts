// Manifiesto de adjuntos ligado a su CONTENIDO, no solo nombre/tamaño/MIME.
// El servidor debe comprobar cantidad y tamaño total ANTES de invocar esta función.
export async function fileManifestWithDigests(files:File[]):Promise<Array<{
 name:string;size:number;type:string;sha256:string
}>>{
 const result=[];
 for(const file of files){
  const bytes=await file.arrayBuffer();
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  const sha256=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
  result.push({name:file.name,size:file.size,type:file.type,sha256});
 }
 return result;
}

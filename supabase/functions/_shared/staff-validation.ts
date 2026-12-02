// Validación de datos de personal. Se comprueba en el navegador y en el servidor.
export function validStaffName(value:string){
 const s=String(value??'').normalize('NFC').trim().replace(/\s+/g,' ');
 if(s.length<5||s.length>120)return false;
 if(!/^[\p{L}\p{M}]+(?:[ .’'\-][\p{L}\p{M}]+)*$/u.test(s))return false;
 return s.split(/\s+/).length>=2&&(s.match(/\p{L}/gu)||[]).length>=4;
}
export function validStaffEmail(value:string){
 const s=String(value??'').trim().toLowerCase();
 if(s.length<6||s.length>200||s.includes('..'))return false;
 if(!/^[a-z0-9][a-z0-9._%+\-]{0,63}@[a-z0-9](?:[a-z0-9\-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9\-]*[a-z0-9])?)+$/.test(s))return false;
 const domain=s.split('@')[1];
 return !/^(?:gmail|gmai1|gmial|gmal)\.(?:cl|con|co|com\.cl)$|^(?:gmai1|gmial|gmal)\.com$/.test(domain);
}

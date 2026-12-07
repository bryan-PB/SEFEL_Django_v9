// Helpers puros para verificar correo de visitantes sin crear usuarios de Supabase Auth.
import {keyedHash, validEmail} from './core.ts';
export const OTP_VALIDITY_SECONDS=600;

export function makeEmailCode(nextBytes:()=>Uint32Array=()=>crypto.getRandomValues(new Uint32Array(1))):string{
 const range=1_000_000, maximum=Math.floor(0x100000000/range)*range;
 let value:number;
 do {value=nextBytes()[0];} while(value>=maximum);
 return String(value%range).padStart(6,'0');
}
export function normalizedEmail(email:unknown):string|null {
 if(typeof email!=='string')return null;
 const value=email.trim().toLowerCase();
 return validEmail(value)?value:null;
}
export const validEmailCode=(value:unknown):value is string=>typeof value==='string'&&/^\d{6}$/.test(value);
export const validChallengeId=(value:unknown):value is string=>
 typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
export function checkEmailOtpSecret(value:unknown):value is string {
 return typeof value==='string'&&value.length>=32;
}
export async function hashEmail(secret:string,email:string):Promise<string>{
 return keyedHash(secret,'sefel-email-otp:email:'+email.trim().toLowerCase());
}
export async function hashIp(secret:string,ip:string):Promise<string>{
 return keyedHash(secret,'sefel-email-otp:ip:'+ip);
}
export async function hashCode(secret:string,challengeId:string,code:string):Promise<string>{
 return keyedHash(secret,'sefel-email-otp:code:'+challengeId+':'+code);
}

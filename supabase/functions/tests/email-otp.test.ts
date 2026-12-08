import {makeEmailCode,normalizedEmail,hashEmail,hashCode,validEmailCode,validChallengeId,OTP_VALIDITY_SECONDS} from '../_shared/email-otp.ts';
Deno.test('OTP: seis dígitos, normalización y límites',()=>{
 if(makeEmailCode(()=>Uint32Array.of(9))!=='000009'||!validEmailCode('012345')||validEmailCode('1234567')||OTP_VALIDITY_SECONDS!==600)throw Error('Código inválido');
 if(normalizedEmail(' PRUEBA@EMPRESA.CL ')!=='prueba@empresa.cl'||normalizedEmail('sin-arroba')!==null||validChallengeId('malformado'))throw Error('Validación');
});
Deno.test('OTP: huellas separadas por correo y desafío',async()=>{
 const secret='secret-de-prueba-sin-valor-productivo-0123456789';
 if(await hashEmail(secret,'uno@example.test')===await hashEmail(secret,'dos@example.test'))throw Error('Colisión de correo');
 if(await hashCode(secret,'a','123456')===await hashCode(secret,'b','123456'))throw Error('Código no ligado a desafío');
});

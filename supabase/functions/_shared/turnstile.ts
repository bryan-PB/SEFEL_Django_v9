// Reglas de verificación del token de Cloudflare Turnstile.
export const TURNSTILE_ACTION = 'sefel_cotizacion';
export function parseHostnames(input:string):string[] {
 return input.split(',').map(x=>x.trim().toLowerCase()).filter(x=>/^[a-z0-9.-]+$/.test(x)&&x.includes('.'));
}
export function isValidTurnstileResult(response:unknown,hosts:string[]):boolean {
 if (!response || typeof response !== 'object') return false;
 const result=response as {success?:boolean;hostname?:string;action?:string};
 return result.success===true && result.action===TURNSTILE_ACTION
  && typeof result.hostname==='string' && hosts.includes(result.hostname.toLowerCase());
}

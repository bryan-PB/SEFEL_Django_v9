import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');
const django=read('static/sefel/js/app.js');

function controlledPromise(){
 let resolve,reject;
 const promise=new Promise((res,rej)=>{resolve=res;reject=rej;});
 return {promise,resolve,reject};
}

function harness({otp=false,expired=false,demoMode=false,captchaResetFails=false,newChallenge=false,challengeResponse={challenge_id:'aaaabbbb-cccc-4ddd-8eee-000000000001',expires_in:600}}={}){
 const pending=controlledPromise(),calls={submit:0,show:0,clear:0,msg:[],reset:0,challenge:0};
 const nodes=new Map();
 const $=id=>{
  if(!nodes.has(id))nodes.set(id,{
   value:id==='req-email-otp'?'123456':'',disabled:false,textContent:'',
   hidden:false,innerHTML:'',files:[],reset(){calls.reset++;}
  });
  return nodes.get(id);
 };
 const input={correo:'cliente@ejemplo.test'};
 const context={
  $,
  cfg:{quoteEmailVerification:otp,quoteReceiptRecovery:false,allowQuoteDocx:false,turnstileSiteKey:'sitekey-prueba'},
  demo:demoMode,
  turnstileToken:'captcha-prueba',
  turnstileWidgetId:captchaResetFails?'widget-prueba':null,
  quoteSubmissionInFlight:false,
  quoteEmailChallenge:otp&&!newChallenge?{
   id:'aaaabbbb-cccc-4ddd-8eee-000000000001',
   email:input.correo,expiresAt:Date.now()+(expired?-10000:600000)
  }:null,
  window:captchaResetFails?{turnstile:{reset(){throw new Error('widget inaccesible')}}}:{},
  Date,
  clearMessage(){calls.clear++},
  getFormValues(){return input},
  validateClient(){return {}},
  formErrors(){},
  message(...args){calls.msg.push(args)},
  V:{verifyFile:async()=>null},
  invokeFunction(name,body){assert.equal(name,'quote-email-challenge');assert.equal(body.correo,input.correo);calls.challenge++;return Promise.resolve(challengeResponse);},
  createRequest(){calls.submit++;return pending.promise},
  showConfirmation(){calls.show++},
  refreshTurnstileState(){},
  formatError:x=>String(x?.message||x)
 };
 const begin=app.indexOf(' async function handleSubmit(event){');
 const end=app.indexOf(' async function fetchPublicProjects(){',begin);
 assert.ok(begin>0&&end>begin);
 const refreshStart=app.indexOf(' function refreshTurnstileState(){');
 const refreshEnd=app.indexOf(' function setupTurnstile(){',refreshStart);
 assert.ok(refreshStart>0&&refreshEnd>refreshStart);
 const fn=runInNewContext(app.slice(refreshStart,refreshEnd)+app.slice(begin,end)+';handleSubmit',context);
 return {context,pending,calls,$,submit:()=>fn({preventDefault(){}})};
}

test('dos envíos simultáneos no crean dos cotizaciones',async()=>{
 const {context,pending,calls,submit}=harness();
 const first=submit();
 await submit();
 assert.equal(calls.submit,1);
 assert.equal(context.quoteSubmissionInFlight,true);
 assert.equal(context.$('request-form').inert,true);
 pending.resolve({id:'solicitud-test',folio:101});
 await first;
 assert.equal(calls.submit,1);
 assert.equal(calls.show,1);
 assert.equal(context.quoteSubmissionInFlight,false);
 assert.equal(calls.reset,1);
});

test('un OTP vencido se invalida antes de enviar y conserva el formulario',async()=>{
 const {context,calls,$,submit}=harness({otp:true,expired:true});
 await submit();
 assert.equal(calls.submit,0);
 assert.equal(context.quoteEmailChallenge,null);
 assert.equal($('request-email-verification').hidden,true);
 assert.equal($('req-email-otp').value,'');
 assert.equal(calls.reset,0);
 assert.match(calls.msg[0][0],/El código venció/);
});

test('el OTP vigente permite el envío y se limpia tras confirmar folio',async()=>{
 const {context,pending,calls,submit}=harness({otp:true});
 const task=submit();
 assert.equal(calls.submit,1);
 pending.resolve({id:'solicitud-test',folio:102});
 await task;
 assert.equal(context.quoteEmailChallenge,null);
 assert.equal(calls.show,1);
 assert.equal(context.quoteSubmissionInFlight,false);
});

test('Django usa exactamente la misma protección de envíos y caducidad',()=>{
 assert.equal(app,django);
 assert.match(app,/if\(quoteSubmissionInFlight\)return/);
 assert.match(app,/quoteSubmissionInFlight=true/);
 assert.match(app,/quoteSubmissionInFlight=false/);
 assert.match(app,/quoteEmailChallenge\.expiresAt/);
 assert.match(app,/expiresAt:Date\.now\(\)/);
 assert.match(read('frontend_estatico/index.html'),/id="req-email-otp-restart"/);
});


test('una desconexión conserva campos y adjuntos y no confirma un folio inexistente',async()=>{
 const {context,pending,calls,$,submit}=harness();
 $('req-nombre').value='Cliente de prueba';
 const attachment={name:'ejemplo.pdf'};
 $('req-files').files=[attachment];
 const task=submit();
 await Promise.resolve();
 pending.reject(new Error('conexión interrumpida'));
 await task;
 assert.equal(calls.show,0);
 assert.equal(calls.reset,0);
 assert.equal($('req-nombre').value,'Cliente de prueba');
 assert.equal($('req-files').files[0],attachment);
 assert.equal(context.quoteSubmissionInFlight,false);
 assert.equal(context.turnstileToken,'');
 assert.equal($('request-submit').textContent,'Enviar solicitud');
 assert.equal($('request-submit').disabled,true);
 assert.match(calls.msg[0][0],/confirma con SEFEL si existe un folio/);
});

test('un fallo al reiniciar Turnstile no deja el formulario en estado guardando',async()=>{
 const {context,pending,calls,$,submit}=harness({captchaResetFails:true});
 const task=submit();
 pending.reject(new Error('conexión interrumpida'));
 await task;
 assert.equal(calls.reset,0);
 assert.equal(context.quoteSubmissionInFlight,false);
 assert.equal(context.turnstileToken,'');
 assert.equal($('request-submit').textContent,'Enviar solicitud');
 assert.equal($('request-submit').disabled,true);
 assert.match($('turnstile-notice').textContent,/No fue posible reiniciar/);
});

test('Turnstile no vuelve a habilitar el botón mientras se está enviando',async()=>{
 const {context,pending,$,submit}=harness();
 const task=submit();
 context.refreshTurnstileState();
 assert.equal($('request-submit').disabled,true);
 pending.resolve({id:'solicitud-test',folio:103});
 await task;
});

test('el modo demo permite volver a enviar después de finalizar',async()=>{
 const {context,pending,$,submit}=harness({demoMode:true});
 const task=submit();
 assert.equal($('request-submit').disabled,true);
 pending.resolve({id:'solicitud-test',folio:104});
 await task;
 assert.equal(context.quoteSubmissionInFlight,false);
 assert.equal($('request-submit').disabled,false);
});

test('solicitar OTP no guarda cotización, muestra el campo y libera el formulario',async()=>{
 const {context,calls,$,submit}=harness({otp:true,newChallenge:true});await submit();
 assert.equal(calls.challenge,1);assert.equal(calls.submit,0);assert.equal(calls.reset,0);
 assert.equal($('request-form').inert,false);assert.equal($('request-email-verification').hidden,false);
 assert.equal($('req-email-otp').value,'');assert.equal($('request-submit').textContent,'Confirmar correo y enviar solicitud');assert.equal(context.turnstileToken,'');
});
test('respuesta OTP malformada no muestra una verificación falsa',async()=>{
 const {context,calls,$,submit}=harness({otp:true,newChallenge:true,challengeResponse:{challenge_id:'------------------------------------',expires_in:600}});
 await submit();assert.equal(context.quoteEmailChallenge,null);assert.equal(calls.submit,0);assert.equal($('request-form').inert,false);assert.equal($('request-submit').textContent,'Solicitar código');
});
test('OTP sin vigencia válida no permite continuar',async()=>{
 const {context,calls,$,submit}=harness({otp:true,newChallenge:true,challengeResponse:{challenge_id:'aaaabbbb-cccc-4ddd-8eee-000000000001',expires_in:0}});
 await submit();assert.equal(context.quoteEmailChallenge,null);assert.equal(calls.submit,0);assert.equal($('request-form').inert,false);
});
test('rechazo de OTP preserva adjuntos y permite corregir el código',async()=>{
 const {context,pending,calls,$,submit}=harness({otp:true});
 const file={name:'plano.pdf'};$('req-files').files=[file];
 const task=submit();await Promise.resolve();pending.reject(Object.assign(new Error('Código incorrecto'),{fields:{email_otp_code:'Código incorrecto'}}));await task;
 assert.equal(calls.show,0);assert.equal(calls.reset,0);assert.equal($('req-files').files[0],file);assert.ok(context.quoteEmailChallenge);
 assert.equal($('request-form').inert,false);assert.match(calls.msg[0][0],/No se confirmó el código/);
});

test('activación del OTP desde el servidor conserva datos aunque la configuración pública siga desactivada',async()=>{
 const {context,pending,calls,$,submit}=harness();
 const attachment={name:'plano.pdf'};$('req-files').files=[attachment];
 const task=submit();await Promise.resolve();
 pending.reject(Object.assign(new Error('Código obligatorio'),{fields:{email_otp_code:'Verifica tu código de seis dígitos.'}}));
 await task;
 assert.equal(context.cfg.quoteEmailVerification,true);
 assert.equal(calls.show,0);assert.equal(calls.reset,0);assert.equal($('req-files').files[0],attachment);
 assert.equal($('request-submit').textContent,'Solicitar código');
 assert.equal($('request-form').inert,false);assert.equal(context.turnstileToken,'');
 assert.match(calls.msg[0][0],/Ahora es necesario verificar tu correo/);
});
